from app import create_app


class FakeStore:
    mode = "Test"
    def __init__(self):
        self.items = [{"_id": "1", "title": "Lunch", "category": "Food & Dining", "amount": 250, "date": "2026-07-01"}]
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


def test_expense_crud():
    client = create_app(FakeStore()).test_client()
    assert client.get("/").status_code == 200
    assert len(client.get("/api/expenses").get_json()) == 1
    payload = {"title": "Bus", "category": "Transport", "amount": 40, "date": "2026-07-02"}
    assert client.post("/api/expenses", json=payload).status_code == 201
    payload["amount"] = 50
    assert client.put("/api/expenses/2", json=payload).get_json()["amount"] == 50
    assert client.delete("/api/expenses/2").status_code == 204


def test_validation_and_health():
    client = create_app(FakeStore()).test_client()
    assert client.post("/api/expenses", json={"amount": -1}).status_code == 400
    assert client.get("/health").get_json()["status"] == "healthy"
