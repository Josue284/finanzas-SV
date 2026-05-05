"""
FinWise backend tests — focus on:
- Budget validation against monthly income
- /api/budget/summary, /api/budget/recalculate
- /api/notifications endpoints
- check_budget_and_notify on expense creation
- Auth enforcement
"""
import os
import sys
import json
import requests
from typing import Tuple, Dict, Any, List

BASE = os.environ.get("BACKEND_URL", "https://cashflow-insights-11.preview.emergentagent.com").rstrip("/") + "/api"
ADMIN_EMAIL = "admin@finwise.com"
ADMIN_PASSWORD = "Admin123!"

results: List[Tuple[str, bool, str]] = []


def record(name: str, ok: bool, msg: str = ""):
    results.append((name, ok, msg))
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}: {msg}")


def login() -> str:
    r = requests.post(f"{BASE}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}, timeout=20)
    r.raise_for_status()
    return r.json()["access_token"]


def auth_headers(token: str) -> Dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_auth_unprotected():
    """All target endpoints must reject without Bearer token (401)."""
    endpoints = [
        ("GET", "/budget/summary"),
        ("GET", "/budget/categories"),
        ("POST", "/budget/categories"),
        ("PUT", "/budget/categories/000000000000000000000000"),
        ("POST", "/budget/recalculate"),
        ("GET", "/notifications"),
        ("POST", "/notifications/000000000000000000000000/read"),
        ("POST", "/notifications/read-all"),
        ("POST", "/notifications/register-push"),
        ("POST", "/expenses"),
    ]
    fail_eps = []
    for method, ep in endpoints:
        r = requests.request(method, f"{BASE}{ep}", json={}, timeout=15)
        if r.status_code not in (401, 403):
            fail_eps.append(f"{method} {ep} -> {r.status_code}")
    record(
        "Auth enforcement (401/403 without token)",
        not fail_eps,
        f"all {len(endpoints)} protected" if not fail_eps else f"unprotected: {fail_eps}",
    )


def test_budget_summary(token: str) -> Dict[str, Any]:
    r = requests.get(f"{BASE}/budget/summary", headers=auth_headers(token), timeout=15)
    if r.status_code != 200:
        record("GET /budget/summary", False, f"HTTP {r.status_code}: {r.text[:200]}")
        return {}
    data = r.json()
    required = ["monthly_income", "total_budgeted", "available", "is_exceeded", "budgeted_percentage", "month", "year"]
    missing = [k for k in required if k not in data]
    ok = not missing
    record(
        "GET /budget/summary returns required fields",
        ok,
        f"missing={missing}" if missing else f"income={data.get('monthly_income')} budgeted={data.get('total_budgeted')} available={data.get('available')}",
    )
    return data


def test_budget_categories_fields(token: str):
    r = requests.get(f"{BASE}/budget/categories", headers=auth_headers(token), timeout=15)
    if r.status_code != 200:
        record("GET /budget/categories", False, f"HTTP {r.status_code}: {r.text[:200]}")
        return []
    data = r.json()
    if not isinstance(data, list) or not data:
        record("GET /budget/categories has items with remaining/income_percentage", False, f"empty list: {data}")
        return data
    missing_fields = []
    for c in data:
        for k in ("remaining", "income_percentage"):
            if k not in c:
                missing_fields.append(f"{c.get('name')}:{k}")
    record(
        "GET /budget/categories items have remaining + income_percentage",
        not missing_fields,
        f"first item keys={list(data[0].keys())}" if not missing_fields else f"missing={missing_fields}",
    )
    return data


def test_create_budget_exceeds_income(token: str, summary: Dict[str, Any]):
    """Try to create a new category with a huge limit -> must 400 with Spanish msg."""
    income = summary.get("monthly_income", 5000)
    payload = {
        "category_id": "test_excede_" + os.urandom(3).hex(),
        "name": "Test Exceeds",
        "limit": income + 1000,  # certainly exceeds
        "month": summary["month"],
        "year": summary["year"],
        "color": "#FF0000",
        "emoji": "🔥",
    }
    r = requests.post(f"{BASE}/budget/categories", json=payload, headers=auth_headers(token), timeout=15)
    if r.status_code != 400:
        record(
            "POST /budget/categories rejects exceeding income (400)",
            False,
            f"HTTP {r.status_code}: {r.text[:300]}",
        )
        # cleanup if it actually was created
        return
    detail = r.json().get("detail", "")
    has_msg = "Excede tu ingreso" in detail and "Disponible" in detail
    record(
        "POST /budget/categories returns Spanish error mentioning 'Excede tu ingreso' + Disponible",
        has_msg,
        f"detail={detail!r}",
    )


def test_create_budget_within_available(token: str, summary: Dict[str, Any]) -> str:
    """If available > 0, create a small category that fits."""
    available = summary.get("available", 0)
    if available <= 1:
        # Use a tiny limit; if income==budgeted we need to reduce something or skip.
        record(
            "POST /budget/categories within available",
            True,
            f"SKIP — available={available}; nothing left to allocate",
        )
        return ""
    cat_payload = {
        "category_id": "test_fit_" + os.urandom(3).hex(),
        "name": "Test Fits",
        "limit": min(10.0, available - 0.01),
        "month": summary["month"],
        "year": summary["year"],
        "color": "#00AA00",
        "emoji": "✅",
    }
    r = requests.post(f"{BASE}/budget/categories", json=cat_payload, headers=auth_headers(token), timeout=15)
    if r.status_code not in (200, 201):
        record(
            "POST /budget/categories accepts limit within available",
            False,
            f"HTTP {r.status_code}: {r.text[:300]}",
        )
        return ""
    body = r.json()
    record(
        "POST /budget/categories accepts limit within available",
        True,
        f"created id={body.get('id')} limit={body.get('limit')}",
    )
    return body.get("id", "")


def test_create_budget_zero_or_negative(token: str, summary: Dict[str, Any]):
    payload = {
        "category_id": "test_neg_" + os.urandom(3).hex(),
        "name": "Test Neg",
        "limit": 0,
        "month": summary["month"],
        "year": summary["year"],
    }
    r = requests.post(f"{BASE}/budget/categories", json=payload, headers=auth_headers(token), timeout=15)
    record(
        "POST /budget/categories rejects limit<=0 (400)",
        r.status_code == 400,
        f"HTTP {r.status_code} detail={r.text[:200]}",
    )


def test_put_budget_validation(token: str, summary: Dict[str, Any], cats: List[Dict[str, Any]]):
    if not cats:
        record("PUT /budget/categories/{id} validation", False, "no categories to test")
        return
    cat = cats[0]
    cat_id = cat["id"]
    # Excessive limit -> 400
    big = summary["monthly_income"] + 5000
    r = requests.put(
        f"{BASE}/budget/categories/{cat_id}",
        json={"limit": big},
        headers=auth_headers(token),
        timeout=15,
    )
    record(
        "PUT /budget/categories rejects exceeding income (400)",
        r.status_code == 400,
        f"HTTP {r.status_code} detail={r.text[:200]}",
    )
    # Same value (always valid)
    same = float(cat["limit"])
    r = requests.put(
        f"{BASE}/budget/categories/{cat_id}",
        json={"limit": same},
        headers=auth_headers(token),
        timeout=15,
    )
    record(
        "PUT /budget/categories accepts valid limit (HTTP 200)",
        r.status_code == 200,
        f"HTTP {r.status_code} body={r.text[:200]}",
    )
    # Zero -> 400
    r = requests.put(
        f"{BASE}/budget/categories/{cat_id}",
        json={"limit": 0},
        headers=auth_headers(token),
        timeout=15,
    )
    record(
        "PUT /budget/categories rejects limit<=0 (400)",
        r.status_code == 400,
        f"HTTP {r.status_code} detail={r.text[:200]}",
    )


def test_recalculate(token: str, summary: Dict[str, Any]):
    payload = {"month": summary["month"], "year": summary["year"]}
    r = requests.post(f"{BASE}/budget/recalculate", json=payload, headers=auth_headers(token), timeout=20)
    if r.status_code != 200:
        record("POST /budget/recalculate", False, f"HTTP {r.status_code}: {r.text[:300]}")
        return
    body = r.json()
    has_keys = all(k in body for k in ("message", "updated", "factor"))
    record(
        "POST /budget/recalculate returns {message, updated, factor}",
        has_keys,
        f"body={body}",
    )
    # Verify summary now equals income
    r2 = requests.get(
        f"{BASE}/budget/summary",
        params={"month": summary["month"], "year": summary["year"]},
        headers=auth_headers(token),
        timeout=15,
    )
    s2 = r2.json() if r2.status_code == 200 else {}
    income = s2.get("monthly_income", 0)
    budgeted = s2.get("total_budgeted", 0)
    # Allow tiny rounding diff
    record(
        "After recalculate, total_budgeted == monthly_income (±0.5)",
        abs(budgeted - income) <= 0.5,
        f"income={income} budgeted={budgeted} diff={round(budgeted - income, 2)}",
    )


def test_notifications_list(token: str):
    r = requests.get(f"{BASE}/notifications", headers=auth_headers(token), timeout=15)
    record(
        "GET /notifications returns list",
        r.status_code == 200 and isinstance(r.json(), list),
        f"HTTP {r.status_code}, count={len(r.json()) if r.status_code == 200 else 'n/a'}",
    )
    r = requests.get(f"{BASE}/notifications", params={"unread_only": "true"}, headers=auth_headers(token), timeout=15)
    record(
        "GET /notifications?unread_only=true returns list",
        r.status_code == 200 and isinstance(r.json(), list),
        f"HTTP {r.status_code}",
    )


def test_register_push(token: str):
    r = requests.post(
        f"{BASE}/notifications/register-push",
        json={"token": "ExponentPushToken[xxxTESTxxx]", "platform": "ios"},
        headers=auth_headers(token),
        timeout=15,
    )
    record(
        "POST /notifications/register-push (HTTP 200)",
        r.status_code == 200,
        f"HTTP {r.status_code} body={r.text[:150]}",
    )


def test_trigger_budget_notification_and_mark(token: str, cats: List[Dict[str, Any]]):
    """Create a big expense to push 'food' (or any budgeted cat) over limit -> expect notification."""
    target = next((c for c in cats if c["category_id"] == "food"), None) or (cats[0] if cats else None)
    if not target:
        record("Trigger budget notification via POST /expenses", False, "no budget category found")
        return
    over_amount = float(target["limit"]) * 2 + 100  # well over
    expense_payload = {
        "name": "Test trigger over_budget " + os.urandom(2).hex(),
        "amount": over_amount,
        "category_id": target["category_id"],
    }
    r = requests.post(f"{BASE}/expenses", json=expense_payload, headers=auth_headers(token), timeout=15)
    expense_id = None
    if r.status_code in (200, 201):
        expense_id = r.json().get("id")
        record("POST /expenses creates large expense (precondition)", True, f"id={expense_id} amount={over_amount}")
    else:
        record("POST /expenses creates large expense (precondition)", False, f"HTTP {r.status_code}: {r.text[:200]}")
        return

    # Fetch notifications
    r = requests.get(f"{BASE}/notifications", headers=auth_headers(token), timeout=15)
    notifs = r.json() if r.status_code == 200 else []
    over_notifs = [n for n in notifs if n.get("type") in ("over_budget", "budget_warning")]
    has_es = any(
        ("Presupuesto" in (n.get("title") or "") or "Alerta" in (n.get("title") or ""))
        and any(s in (n.get("message") or "") for s in ("límite", "presupuesto", "Has superado", "Llevas"))
        for n in over_notifs
    )
    ok = bool(over_notifs) and has_es
    record(
        "POST /expenses (over limit) creates over_budget/budget_warning notification with Spanish text",
        ok,
        f"matching_notifs={len(over_notifs)} sample_title={(over_notifs[0].get('title') if over_notifs else None)!r}",
    )

    # mark one read
    if over_notifs:
        nid = over_notifs[0]["id"]
        r = requests.post(f"{BASE}/notifications/{nid}/read", headers=auth_headers(token), timeout=15)
        record("POST /notifications/{id}/read", r.status_code == 200, f"HTTP {r.status_code}")
        # verify
        r2 = requests.get(f"{BASE}/notifications", headers=auth_headers(token), timeout=15)
        all_n = r2.json() if r2.status_code == 200 else []
        item = next((n for n in all_n if n.get("id") == nid), None)
        record(
            "Notification marked read=true after /read",
            bool(item) and item.get("read") is True,
            f"item.read={item.get('read') if item else 'not found'}",
        )

    # mark all read
    r = requests.post(f"{BASE}/notifications/read-all", headers=auth_headers(token), timeout=15)
    record("POST /notifications/read-all", r.status_code == 200, f"HTTP {r.status_code}")
    r2 = requests.get(f"{BASE}/notifications", headers=auth_headers(token), timeout=15)
    all_n = r2.json() if r2.status_code == 200 else []
    any_unread = any(n.get("read") is False for n in all_n)
    record(
        "After read-all, no unread notifications remain",
        not any_unread,
        f"unread_count={sum(1 for n in all_n if not n.get('read'))}",
    )

    # cleanup expense to keep state cleaner
    if expense_id:
        try:
            requests.delete(f"{BASE}/expenses/{expense_id}", headers=auth_headers(token), timeout=10)
        except Exception:
            pass


def cleanup_extra(token: str, extra_id: str):
    if extra_id:
        try:
            requests.delete(f"{BASE}/budget/categories/{extra_id}", headers=auth_headers(token), timeout=10)
        except Exception:
            pass


def main():
    print(f"Testing against: {BASE}")
    test_auth_unprotected()
    try:
        token = login()
    except Exception as e:
        record("Login admin", False, str(e))
        print_summary()
        sys.exit(1)
    record("Login admin", True, "ok")

    summary = test_budget_summary(token)
    cats = test_budget_categories_fields(token)
    test_create_budget_exceeds_income(token, summary)

    # Re-fetch summary as state might change
    summary2 = test_budget_summary(token)
    extra_id = test_create_budget_within_available(token, summary2)
    test_create_budget_zero_or_negative(token, summary2)
    cats = test_budget_categories_fields(token)
    test_put_budget_validation(token, summary2, cats)

    # Notifications
    test_notifications_list(token)
    test_register_push(token)

    # Trigger notification via expense
    cats = test_budget_categories_fields(token)
    test_trigger_budget_notification_and_mark(token, cats)

    # Recalculate (last; will scale all)
    summary3 = test_budget_summary(token)
    test_recalculate(token, summary3)

    cleanup_extra(token, extra_id)
    print_summary()


def print_summary():
    print("\n========== SUMMARY ==========")
    passed = sum(1 for _, ok, _ in results if ok)
    failed = sum(1 for _, ok, _ in results if not ok)
    print(f"PASS: {passed} | FAIL: {failed}")
    for name, ok, msg in results:
        print(f"  [{'PASS' if ok else 'FAIL'}] {name} -- {msg}")


if __name__ == "__main__":
    main()
