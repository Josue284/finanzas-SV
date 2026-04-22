"""FinWise API tests - covering auth, expenses, budget, goals, reports, AI"""
import pytest
import requests
import os

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL', '').rstrip('/')

ADMIN_EMAIL = "admin@finwise.com"
ADMIN_PASSWORD = "Admin123!"

@pytest.fixture(scope="module")
def admin_token():
    resp = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert resp.status_code == 200, f"Login failed: {resp.text}"
    return resp.json()["access_token"]

@pytest.fixture(scope="module")
def auth_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}

# AUTH TESTS
class TestAuth:
    def test_login_returns_token(self):
        resp = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "user" in data
        assert data["user"]["email"] == ADMIN_EMAIL

    def test_login_invalid_credentials(self):
        resp = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": "wrongpass"})
        assert resp.status_code == 400

    def test_get_me(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/auth/me", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert data["email"] == ADMIN_EMAIL

    def test_register_new_user(self):
        resp = requests.post(f"{BASE_URL}/api/auth/register", json={
            "email": "TEST_newuser_finwise@example.com",
            "password": "Test123!",
            "name": "TEST User"
        })
        # 200 or 400 (already exists)
        assert resp.status_code in [200, 400]

# EXPENSES TESTS
class TestExpenses:
    def test_get_expenses(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/expenses", headers=auth_headers)
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    def test_create_expense(self, auth_headers):
        resp = requests.post(f"{BASE_URL}/api/expenses", headers=auth_headers, json={
            "name": "TEST_Expense Coffee",
            "amount": 5.50,
            "category_id": "food"
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["name"] == "TEST_Expense Coffee"
        assert data["amount"] == 5.50
        return data["id"]

    def test_expenses_have_required_fields(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/expenses", headers=auth_headers)
        expenses = resp.json()
        if expenses:
            e = expenses[0]
            assert "id" in e
            assert "name" in e
            assert "amount" in e
            assert "category_id" in e

# BUDGET TESTS
class TestBudget:
    def test_get_budget_categories(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/budget/categories", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list)
        assert len(data) > 0

    def test_budget_category_fields(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/budget/categories", headers=auth_headers)
        cats = resp.json()
        if cats:
            c = cats[0]
            assert "id" in c
            assert "category_id" in c
            assert "name" in c
            assert "limit" in c
            assert "spent" in c
            assert "percentage" in c

# GOALS TESTS
class TestGoals:
    def test_get_goals(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/goals", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list)
        assert len(data) > 0

    def test_goals_have_progress(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/goals", headers=auth_headers)
        goals = resp.json()
        if goals:
            g = goals[0]
            assert "progress" in g
            assert "target_amount" in g
            assert "current_amount" in g

    def test_contribute_to_goal(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/goals", headers=auth_headers)
        goals = resp.json()
        assert len(goals) > 0
        goal_id = goals[0]["id"]
        resp2 = requests.post(f"{BASE_URL}/api/goals/{goal_id}/contribute",
                              headers=auth_headers, json={"amount": 10.0})
        assert resp2.status_code == 200
        data = resp2.json()
        assert "current_amount" in data

# REPORTS TESTS
class TestReports:
    def test_get_overview(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/reports/overview", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert "total_income" in data
        assert "total_spent" in data
        assert "available" in data
        assert "recent_expenses" in data

    def test_get_monthly_report(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/reports/monthly", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert "total_income" in data
        assert "total_spent" in data
        assert "category_breakdown" in data

# AI TESTS
class TestAI:
    def test_get_recommendations(self, auth_headers):
        resp = requests.get(f"{BASE_URL}/api/ai/recommendations", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert "recommendations" in data
        assert isinstance(data["recommendations"], list)

    def test_categorize_expense(self, auth_headers):
        resp = requests.post(f"{BASE_URL}/api/ai/categorize", headers=auth_headers,
                             json={"name": "McDonald's"})
        assert resp.status_code == 200
        data = resp.json()
        assert "category_id" in data
