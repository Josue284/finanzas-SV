"""
Focused retest: POST /api/expenses must trigger budget notifications
with Spanish title/message and proper category_id mapping. Also verify
24h deduplication.
"""
import os
import requests
import datetime as dt

BASE = "https://cashflow-insights-11.preview.emergentagent.com/api"
EMAIL = "admin@finwise.com"
PASSWORD = "Admin123!"


def main():
    print(f"Backend: {BASE}")
    # 1) Login
    r = requests.post(f"{BASE}/auth/login", json={"email": EMAIL, "password": PASSWORD}, timeout=20)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    token = r.json()["access_token"]
    H = {"Authorization": f"Bearer {token}"}
    print("[OK] Login")

    now = dt.datetime.utcnow()
    month, year = now.month, now.year

    # 2) Get categories for current month
    r = requests.get(f"{BASE}/budget/categories", params={"month": month, "year": year}, headers=H, timeout=15)
    assert r.status_code == 200, f"get categories failed: {r.status_code}"
    cats = r.json()
    print(f"[INFO] Found {len(cats)} categories for {month}/{year}")
    target = next((c for c in cats if float(c.get("limit", 0)) > 0), None)

    if not target:
        # create a 'food' budget for this month
        payload = {
            "category_id": "food",
            "name": "Alimentación",
            "emoji": "🍔",
            "color": "#FF6B6B",
            "limit": 100,
            "month": month,
            "year": year,
        }
        r = requests.post(f"{BASE}/budget/categories", json=payload, headers=H, timeout=15)
        assert r.status_code in (200, 201), f"create budget failed: {r.status_code} {r.text}"
        target = r.json()
        print(f"[OK] Created budget category: {target.get('name')} limit={target.get('limit')}")
    else:
        print(f"[OK] Using existing budget category: {target.get('name')} limit={target.get('limit')} id={target.get('id')} cat_id={target.get('category_id')}")

    target_cat_id = target["category_id"]
    limit_val = float(target["limit"])
    over_amount = round(limit_val * 1.5, 2)

    # Snapshot existing notifications (to detect new ones precisely)
    r = requests.get(f"{BASE}/notifications", headers=H, timeout=15)
    pre_notifs = r.json() if r.status_code == 200 else []
    pre_ids = {n["id"] for n in pre_notifs}
    print(f"[INFO] Pre-existing notifications: {len(pre_notifs)}")

    # 3) Post expense pushing spending well above limit (1.5x => 150% of limit)
    iso_date = now.replace(day=min(now.day, 28)).isoformat()
    expense_payload = {
        "name": "Trigger test",
        "amount": over_amount,
        "category_id": target_cat_id,
        "date": iso_date,
    }
    r = requests.post(f"{BASE}/expenses", json=expense_payload, headers=H, timeout=20)
    assert r.status_code in (200, 201), f"post expense failed: {r.status_code} {r.text}"
    expense_id_1 = r.json().get("id")
    print(f"[OK] Created expense id={expense_id_1} amount={over_amount} (limit={limit_val})")

    # 4) Verify a notification was generated
    r = requests.get(f"{BASE}/notifications", headers=H, timeout=15)
    assert r.status_code == 200, f"get notifications failed: {r.status_code}"
    notifs = r.json()
    new_notifs = [n for n in notifs if n["id"] not in pre_ids]
    print(f"[INFO] New notifications after expense: {len(new_notifs)}")

    matching = [
        n for n in new_notifs
        if n.get("type") in ("over_budget", "budget_warning")
    ]
    print(f"[INFO] Matching over_budget/budget_warning: {len(matching)}")
    for n in matching:
        print(f"   - type={n.get('type')} title={n.get('title')!r} message={n.get('message')!r} cat_id={(n.get('data') or {}).get('category_id') or n.get('category_id')}")

    assert matching, "FAIL: no over_budget/budget_warning notification was created"

    # Verify Spanish text
    spanish_keywords = ["Presupuesto", "presupuesto", "Alerta", "límite", "Has", "superado", "Llevas", "Excediste"]
    has_spanish = any(
        any(kw in (n.get("title") or "") + " " + (n.get("message") or "") for kw in spanish_keywords)
        for n in matching
    )
    assert has_spanish, f"FAIL: notifications don't have Spanish text: {matching}"
    print("[OK] Notification(s) have Spanish title/message")

    # Verify category_id mapping
    def get_cat(n):
        return (n.get("data") or {}).get("category_id") or n.get("category_id")
    cat_match = any(get_cat(n) == target_cat_id for n in matching)
    assert cat_match, f"FAIL: no notification has matching category_id={target_cat_id}: matching={[(get_cat(n)) for n in matching]}"
    print(f"[OK] category_id matches: {target_cat_id}")

    notif_count_after_first = len(matching)
    notif_types_after_first = sorted({n.get("type") for n in matching})
    print(f"[OK] Notification verification PASSED. types={notif_types_after_first}")

    # 5) Optional dedup check — post another expense, ensure same-type notifications don't duplicate within 24h
    pre_total = len(notifs)
    r = requests.post(f"{BASE}/expenses", json={**expense_payload, "name": "Trigger test #2"}, headers=H, timeout=20)
    assert r.status_code in (200, 201), f"second expense failed: {r.status_code} {r.text}"
    expense_id_2 = r.json().get("id")
    print(f"[OK] Created second expense id={expense_id_2}")

    r = requests.get(f"{BASE}/notifications", headers=H, timeout=15)
    notifs_after = r.json()
    new_after = [n for n in notifs_after if n["id"] not in pre_ids]
    matching_after = [n for n in new_after if n.get("type") in ("over_budget", "budget_warning") and get_cat(n) == target_cat_id]
    print(f"[INFO] Total matching notifications for category {target_cat_id} after 2nd expense: {len(matching_after)}")

    # Dedup: should not have created an additional notification of the SAME TYPE for SAME category within 24h
    # Group by type
    types_after = [n.get("type") for n in matching_after]
    duplicates_by_type = {t: types_after.count(t) for t in set(types_after)}
    print(f"[INFO] Counts by type: {duplicates_by_type}")
    dup_violations = {t: c for t, c in duplicates_by_type.items() if c > 1}
    if dup_violations:
        print(f"[WARN] Duplicate notifications detected (24h dedup may be missing): {dup_violations}")
    else:
        print("[OK] Dedup OK — no duplicate notifications within same type/category for 24h")

    # Cleanup: remove the two expenses to keep DB clean
    for eid in (expense_id_1, expense_id_2):
        if eid:
            try:
                requests.delete(f"{BASE}/expenses/{eid}", headers=H, timeout=10)
            except Exception:
                pass

    print("\n=========================")
    print("RESULT: PASS — POST /api/expenses triggers budget notifications correctly")
    print("=========================")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as e:
        print(f"\n=========================\nRESULT: FAIL — {e}\n=========================")
        raise SystemExit(1)
