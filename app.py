import csv
import io
import os
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

from bson import ObjectId
from flask import Flask, Response, jsonify, render_template, request
from pymongo import MongoClient
from pymongo.errors import PyMongoError

CATEGORIES = {
    "Food & Dining": "#ff7a59", "Transport": "#7667f5", "Shopping": "#14b88a",
    "Bills & Utilities": "#f6b93b", "Entertainment": "#ec5c9d", "Health": "#35a7ff",
    "Education": "#8a5cf6", "Housing": "#3c8dbc", "Subscriptions": "#6c5ce7",
    "Travel": "#00a8a8", "Insurance": "#e17055", "Personal Care": "#fd79a8", "Other": "#93a0b4",
}

def demo_expenses():
    today = date.today()
    rows = [
        (0, "Morning coffee", "Food & Dining", 180, "UPI"),
        (1, "Weekly groceries", "Food & Dining", 1850, "Card"),
        (2, "Metro recharge", "Transport", 1200, "UPI"),
        (3, "Cloud storage", "Subscriptions", 650, "Card"),
        (4, "Electricity bill", "Bills & Utilities", 2400, "Net Banking"),
        (5, "Online course", "Education", 2999, "UPI"),
    ]
    return [
        ((today - timedelta(days=offset)).isoformat(), title, category, amount, payment)
        for offset, title, category, amount, payment in rows
    ]


class ExpenseStore:
    def __init__(self):
        self.collection = None
        self.settings_collection = None
        self.memory = []
        self.memory_settings = {"monthlyBudget": 40000, "currency": "INR"}
        uri = os.getenv("MONGO_URI", "mongodb://localhost:27017/")
        try:
            client = MongoClient(uri, serverSelectionTimeoutMS=1200)
            client.admin.command("ping")
            self.collection = client[os.getenv("MONGO_DB", "expense_tracker")]["expenses"]
            self.settings_collection = client[os.getenv("MONGO_DB", "expense_tracker")]["settings"]
            self.collection.create_index([("date", -1)])
            self.collection.create_index([("category", 1), ("date", -1)])
        except PyMongoError:
            for index, item in enumerate(demo_expenses(), 1):
                expense_date, title, category, amount, payment = item
                self.memory.append({
                    "_id": str(index), "date": expense_date, "title": title,
                    "category": category, "amount": amount, "paymentMethod": payment,
                    "recurring": category == "Subscriptions", "notes": "",
                    "createdAt": datetime.now(timezone.utc),
                })

    @property
    def mode(self):
        return "MongoDB" if self.collection is not None else "Demo mode"

    def all(self):
        if self.collection is not None:
            return list(self.collection.find().sort("date", -1))
        return list(reversed(self.memory))

    def insert(self, expense):
        if self.collection is not None:
            return str(self.collection.insert_one(expense).inserted_id)
        next_id = str(max([int(x["_id"]) for x in self.memory] + [0]) + 1)
        self.memory.append({"_id": next_id, **expense})
        return next_id

    def get_settings(self):
        if self.settings_collection is not None:
            return self.settings_collection.find_one({"_id": "primary"}) or {"monthlyBudget": 40000, "currency": "INR"}
        return dict(self.memory_settings)

    def save_settings(self, settings):
        if self.settings_collection is not None:
            self.settings_collection.update_one({"_id": "primary"}, {"$set": settings}, upsert=True)
        else:
            self.memory_settings.update(settings)
        return settings

    def update(self, expense_id, expense):
        if self.collection is not None:
            try:
                return self.collection.update_one(
                    {"_id": ObjectId(expense_id)}, {"$set": expense}
                ).matched_count == 1
            except Exception:
                return False
        for item in self.memory:
            if item["_id"] == expense_id:
                item.update(expense)
                return True
        return False

    def delete(self, expense_id):
        if self.collection is not None:
            try:
                return self.collection.delete_one(
                    {"_id": ObjectId(expense_id)}
                ).deleted_count == 1
            except Exception:
                return False
        before = len(self.memory)
        self.memory = [item for item in self.memory if item["_id"] != expense_id]
        return len(self.memory) < before


def create_app(store=None):
    app = Flask(__name__)
    app.config["JSON_SORT_KEYS"] = False
    expense_store = store or ExpenseStore()

    def serialize(item):
        return {
            "id": str(item["_id"]),
            "title": item["title"],
            "category": item["category"],
            "amount": float(item["amount"]),
            "date": item["date"],
            "paymentMethod": item.get("paymentMethod", "UPI"),
            "recurring": bool(item.get("recurring", False)),
            "notes": item.get("notes", ""),
        }

    def validate(payload):
        title = str(payload.get("title", "")).strip()
        category = str(payload.get("category", "")).strip()
        date = str(payload.get("date", "")).strip()
        try:
            amount = float(Decimal(str(payload.get("amount", ""))))
            if amount <= 0:
                raise ValueError
        except (InvalidOperation, ValueError):
            raise ValueError("Enter an amount greater than zero.")
        if not title or len(title) > 80:
            raise ValueError("Description must be between 1 and 80 characters.")
        if category not in CATEGORIES:
            raise ValueError("Choose a valid category.")
        try:
            datetime.strptime(date, "%Y-%m-%d")
        except ValueError:
            raise ValueError("Choose a valid date.")
        payment_method = str(payload.get("paymentMethod", "UPI")).strip()
        if payment_method not in {"UPI", "Card", "Cash", "Net Banking", "Wallet"}:
            raise ValueError("Choose a valid payment method.")
        if amount > 10000000:
            raise ValueError("Amount is above the supported limit.")
        return {
            "title": title, "category": category, "amount": amount, "date": date,
            "paymentMethod": payment_method, "recurring": bool(payload.get("recurring")),
            "notes": str(payload.get("notes", "")).strip()[:240],
            "updatedAt": datetime.now(timezone.utc),
        }

    @app.get("/")
    def index():
        return render_template("index.html", categories=CATEGORIES, store_mode=expense_store.mode)

    @app.get("/api/expenses")
    def list_expenses():
        return jsonify([serialize(item) for item in expense_store.all()])

    @app.post("/api/expenses")
    def add_expense():
        try:
            expense = validate(request.get_json(silent=True) or {})
        except ValueError as error:
            return jsonify({"error": str(error)}), 400
        expense["createdAt"] = datetime.now(timezone.utc)
        expense_id = expense_store.insert(expense)
        return jsonify({"id": expense_id, **serialize({"_id": expense_id, **expense})}), 201

    @app.put("/api/expenses/<expense_id>")
    def edit_expense(expense_id):
        try:
            expense = validate(request.get_json(silent=True) or {})
        except ValueError as error:
            return jsonify({"error": str(error)}), 400
        if not expense_store.update(expense_id, expense):
            return jsonify({"error": "Expense not found."}), 404
        return jsonify({"id": expense_id, **expense})

    @app.delete("/api/expenses/<expense_id>")
    def delete_expense(expense_id):
        if not expense_store.delete(expense_id):
            return jsonify({"error": "Expense not found."}), 404
        return "", 204

    @app.get("/api/export")
    def export_expenses():
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Date", "Description", "Category", "Payment Method", "Recurring", "Amount (INR)", "Notes"])
        for item in expense_store.all():
            writer.writerow([item["date"], item["title"], item["category"], item.get("paymentMethod", "UPI"), "Yes" if item.get("recurring") else "No", item["amount"], item.get("notes", "")])
        return Response(
            output.getvalue(),
            mimetype="text/csv",
            headers={"Content-Disposition": "attachment; filename=expenses.csv"},
        )

    @app.get("/api/settings")
    def get_settings():
        settings = expense_store.get_settings()
        settings.pop("_id", None)
        return jsonify(settings)

    @app.put("/api/settings")
    def save_settings():
        try:
            monthly_budget = float(Decimal(str((request.get_json(silent=True) or {}).get("monthlyBudget", ""))))
            if not 100 <= monthly_budget <= 100000000:
                raise ValueError
        except (InvalidOperation, ValueError):
            return jsonify({"error": "Monthly budget must be between ₹100 and ₹10 crore."}), 400
        return jsonify(expense_store.save_settings({"monthlyBudget": monthly_budget, "currency": "INR", "updatedAt": datetime.now(timezone.utc)}))

    @app.get("/api/analytics")
    def analytics():
        items = [serialize(item) for item in expense_store.all()]
        month = request.args.get("month") or date.today().strftime("%Y-%m")
        selected = [item for item in items if item["date"].startswith(month)]
        total = round(sum(item["amount"] for item in selected), 2)
        categories = defaultdict(float)
        daily = defaultdict(float)
        for item in selected:
            categories[item["category"]] += item["amount"]
            daily[item["date"]] += item["amount"]
        top = max(categories, key=categories.get) if categories else None
        return jsonify({
            "month": month, "total": total, "count": len(selected),
            "dailyAverage": round(total / max(len(daily), 1), 2),
            "topCategory": top, "categoryTotals": dict(categories), "dailyTotals": dict(sorted(daily.items())),
            "recurringTotal": round(sum(item["amount"] for item in selected if item["recurring"]), 2),
        })

    @app.get("/health")
    def health():
        return jsonify({"status": "healthy", "database": expense_store.mode})

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG") == "1", port=int(os.getenv("PORT", "5000")))
