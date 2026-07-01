import csv
import io
import os
from datetime import datetime
from decimal import Decimal, InvalidOperation

from bson import ObjectId
from flask import Flask, Response, jsonify, render_template, request
from pymongo import MongoClient
from pymongo.errors import PyMongoError

CATEGORIES = {
    "Food & Dining": "#ff7a59",
    "Transport": "#7868e6",
    "Shopping": "#24b47e",
    "Bills & Utilities": "#f5b942",
    "Entertainment": "#ec5c9d",
    "Health": "#35a7ff",
    "Education": "#8a5cf6",
    "Other": "#93a0b4",
}

DEMO_EXPENSES = [
    ("2026-07-01", "Morning coffee", "Food & Dining", 180),
    ("2026-07-02", "Monthly metro pass", "Transport", 1500),
    ("2026-07-03", "Electricity bill", "Bills & Utilities", 2400),
    ("2026-07-04", "Grocery run", "Food & Dining", 1850),
    ("2026-07-05", "Online course", "Education", 2999),
    ("2026-07-06", "Movie night", "Entertainment", 850),
    ("2026-07-08", "Pharmacy", "Health", 620),
    ("2026-07-10", "Running shoes", "Shopping", 3200),
]


class ExpenseStore:
    def __init__(self):
        self.collection = None
        self.memory = []
        uri = os.getenv("MONGO_URI", "mongodb://localhost:27017/")
        try:
            client = MongoClient(uri, serverSelectionTimeoutMS=1200)
            client.admin.command("ping")
            self.collection = client[os.getenv("MONGO_DB", "expense_tracker")]["expenses"]
            self.collection.create_index("date")
        except PyMongoError:
            for index, item in enumerate(DEMO_EXPENSES, 1):
                date, title, category, amount = item
                self.memory.append({
                    "_id": str(index), "date": date, "title": title,
                    "category": category, "amount": amount,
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
        return {"title": title, "category": category, "amount": amount, "date": date}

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
        expense_id = expense_store.insert(expense)
        return jsonify({"id": expense_id, **expense}), 201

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
        writer.writerow(["Date", "Description", "Category", "Amount (INR)"])
        for item in expense_store.all():
            writer.writerow([item["date"], item["title"], item["category"], item["amount"]])
        return Response(
            output.getvalue(),
            mimetype="text/csv",
            headers={"Content-Disposition": "attachment; filename=expenses.csv"},
        )

    @app.get("/health")
    def health():
        return jsonify({"status": "healthy", "database": expense_store.mode})

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG") == "1", port=int(os.getenv("PORT", "5000")))
