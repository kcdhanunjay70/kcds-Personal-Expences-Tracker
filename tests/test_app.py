from app import create_app


class FakeStore:
    mode = "Test"
    def __init__(self):
        self.items = [{"_id": "1", "title": "Lunch", "category": "Food & Dining", "amount": 250, "date": "2026-07-01", "paymentMethod": "UPI", "recurring": False, "notes": ""}]
        self.settings = {"monthlyBudget": 30000, "currency": "INR"}
    def all(self): return self.items
    def insert(self, expense):
        self.items.append({"_id": "2", **expense})
        return "2"
    def update(self, expense_id, expense):
        for item in self.items:
            if item["_id"] == expense_id:
                item.update(expense)
                return True
        return False
    def delete(self, expense_id):
        before = len(self.items)
        self.items = [x for x in self.items if x["_id"] != expense_id]
        return len(self.items) < before
    def get_settings(self): return dict(self.settings)
    def save_settings(self, settings):
        self.settings.update(settings)
        return settings


def test_expense_crud():
    client = create_app(FakeStore()).test_client()
    assert client.get("/").status_code == 200
    assert len(client.get("/api/expenses").get_json()) == 1
    payload = {"title": "Bus", "category": "Transport", "amount": 40, "date": "2026-07-02", "paymentMethod": "UPI", "recurring": False}
    assert client.post("/api/expenses", json=payload).status_code == 201
    payload["amount"] = 50
    assert client.put("/api/expenses/2", json=payload).get_json()["amount"] == 50
    assert client.delete("/api/expenses/2").status_code == 204


def test_validation_and_health():
    client = create_app(FakeStore()).test_client()
    assert client.post("/api/expenses", json={"amount": -1}).status_code == 400
    assert client.get("/health").get_json()["status"] == "healthy"
    assert client.post("/api/expenses", json={"title": "Huge", "category": "Other", "amount": 99999999, "date": "2026-07-01"}).status_code == 400


def test_budget_settings_and_analytics():
    client = create_app(FakeStore()).test_client()
    assert client.get("/api/settings").get_json()["monthlyBudget"] == 30000
    response = client.put("/api/settings", json={"monthlyBudget": 45000})
    assert response.status_code == 200
    assert response.get_json()["monthlyBudget"] == 45000
    analytics = client.get("/api/analytics?month=2026-07").get_json()
    assert analytics["total"] == 250
    assert analytics["topCategory"] == "Food & Dining"
    assert analytics["count"] == 1


def test_csv_export_includes_modern_fields():
    response = create_app(FakeStore()).test_client().get("/api/export")
    text = response.get_data(as_text=True)
    assert response.status_code == 200
    assert "Payment Method" in text
    assert "Recurring" in text
