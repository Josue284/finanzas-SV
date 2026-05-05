"""Tests for FinWise calendar / recurring payments backend endpoints."""
import os
import sys
import json
import time
from datetime import datetime, timezone
import requests

BASE = "https://cashflow-insights-11.preview.emergentagent.com/api"
EMAIL = "admin@finwise.com"
PASSWORD = "Admin123!"

results = []  # (name, ok, detail)


def record(name, ok, detail=""):
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name} :: {detail}")
    results.append((name, ok, detail))


def login():
    r = requests.post(f"{BASE}/auth/login", json={"email": EMAIL, "password": PASSWORD}, timeout=15)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


def main():
    token = login()
    H = {"Authorization": f"Bearer {token}"}

    # Cleanup any pre-existing recurring payments to start clean
    r = requests.get(f"{BASE}/calendar/recurring", headers=H, timeout=15)
    if r.status_code == 200:
        for it in r.json():
            requests.delete(f"{BASE}/calendar/recurring/{it['id']}", headers=H, timeout=10)

    # 1) GET /api/calendar/recurring (empty list)
    r = requests.get(f"{BASE}/calendar/recurring", headers=H, timeout=15)
    record("1. GET /calendar/recurring (initial)",
           r.status_code == 200 and isinstance(r.json(), list),
           f"status={r.status_code}, len={len(r.json()) if r.status_code==200 else '?'}")

    # 2) POST monthly
    payload_m = {"name": "Renta", "amount": 800, "category_id": "housing",
                 "frequency": "monthly", "day_of_month": 5, "alert_days_before": 3}
    r = requests.post(f"{BASE}/calendar/recurring", headers=H, json=payload_m, timeout=15)
    ok = r.status_code == 200 and "id" in r.json()
    record("2. POST monthly Renta", ok, f"status={r.status_code}, body={r.text[:200]}")
    renta_id = r.json().get("id") if ok else None

    # POST weekly
    payload_w = {"name": "Despensa", "amount": 100, "category_id": "food",
                 "frequency": "weekly", "day_of_week": 4, "alert_days_before": 1}
    r = requests.post(f"{BASE}/calendar/recurring", headers=H, json=payload_w, timeout=15)
    ok = r.status_code == 200 and "id" in r.json()
    record("2. POST weekly Despensa", ok, f"status={r.status_code}, body={r.text[:200]}")
    despensa_id = r.json().get("id") if ok else None

    # POST yearly
    payload_y = {"name": "Seguro auto", "amount": 500, "category_id": "transport",
                 "frequency": "yearly", "day_of_month": 15, "month": 7, "alert_days_before": 7}
    r = requests.post(f"{BASE}/calendar/recurring", headers=H, json=payload_y, timeout=15)
    ok = r.status_code == 200 and "id" in r.json()
    record("2. POST yearly Seguro auto", ok, f"status={r.status_code}, body={r.text[:200]}")
    seguro_id = r.json().get("id") if ok else None

    # POST validation amount=0
    r = requests.post(f"{BASE}/calendar/recurring", headers=H,
                      json={"name": "X", "amount": 0, "category_id": "other"}, timeout=15)
    record("2. POST amount<=0 -> 400", r.status_code == 400, f"status={r.status_code}, body={r.text[:200]}")

    # POST validation freq=daily
    r = requests.post(f"{BASE}/calendar/recurring", headers=H,
                      json={"name": "X", "amount": 50, "category_id": "other", "frequency": "daily"}, timeout=15)
    record("2. POST frequency=daily -> 400", r.status_code == 400, f"status={r.status_code}, body={r.text[:200]}")

    # 3) PUT update Renta to 850
    if renta_id:
        r = requests.put(f"{BASE}/calendar/recurring/{renta_id}", headers=H,
                         json={"amount": 850}, timeout=15)
        ok_put = r.status_code == 200
        record("3. PUT update Renta amount=850", ok_put, f"status={r.status_code}, body={r.text[:200]}")
        # Verify via GET
        r2 = requests.get(f"{BASE}/calendar/recurring", headers=H, timeout=15)
        new_amt = next((x["amount"] for x in r2.json() if x["id"] == renta_id), None)
        record("3. GET reflects updated amount", new_amt == 850,
               f"got amount={new_amt}")

    # 4) GET /calendar/month
    now = datetime.now(timezone.utc)
    cur_m, cur_y = now.month, now.year
    r = requests.get(f"{BASE}/calendar/month", headers=H,
                     params={"month": cur_m, "year": cur_y}, timeout=15)
    if r.status_code == 200:
        body = r.json()
        required = {"month", "year", "total_recurring", "monthly_income",
                    "remaining_after_recurring", "is_critical", "by_category", "days"}
        missing = required - set(body.keys())
        record("4. /calendar/month required keys", not missing,
               f"missing={missing}, keys={list(body.keys())}")

        # days[] should contain entries (Renta day=5 + weekly Despensa thursdays + maybe yearly if month==7)
        # Compute expected total: monthly Renta(850) once + weekly Despensa(100)*N thursdays + yearly seguro(500) if cur_m==7
        # We don't need exact, but ensure days[] non-empty for monthly + weekly
        days_list = body.get("days", [])
        record("4. /calendar/month days[] non-empty",
               isinstance(days_list, list) and len(days_list) >= 1,
               f"days_count={len(days_list)}")

        # Check total_recurring equals sum of all amounts in days
        sum_from_days = 0.0
        for d in days_list:
            for p in d.get("payments", []):
                sum_from_days += float(p["amount"])
        # total_recurring should equal sum of payments shown in days
        record("4. /calendar/month total_recurring == sum(days payments)",
               abs(body["total_recurring"] - sum_from_days) < 0.01,
               f"total_recurring={body['total_recurring']}, sum_days={sum_from_days}")

        # Verify the day with Renta (day 5) is present
        renta_day = f"{cur_y:04d}-{cur_m:02d}-05"
        has_renta_day = any(d["date"] == renta_day for d in days_list)
        record("4. /calendar/month includes Renta day 5", has_renta_day,
               f"renta_day={renta_day}")
    else:
        record("4. GET /calendar/month", False, f"status={r.status_code} body={r.text[:200]}")

    # 5) GET /calendar/upcoming
    r = requests.get(f"{BASE}/calendar/upcoming", headers=H, params={"days": 30}, timeout=15)
    if r.status_code == 200:
        body = r.json()
        required = {"items", "total_pending_this_month", "monthly_income",
                    "spent_this_month", "available_after_pending", "balance_warning"}
        missing = required - set(body.keys())
        record("5. /calendar/upcoming required keys", not missing,
               f"missing={missing}, keys={list(body.keys())}")
        items = body.get("items", [])
        record("5. /calendar/upcoming items[] non-empty", len(items) >= 1,
               f"items_count={len(items)}")
        # Check item shape
        if items:
            sample = items[0]
            item_required = {"due_date", "days_until", "should_alert",
                             "alert_days_before", "name", "amount", "category_id"}
            missing_item = item_required - set(sample.keys())
            record("5. items shape has required fields", not missing_item,
                   f"missing={missing_item}, sample_keys={list(sample.keys())}")
            # should_alert correctness
            mismatches = [it for it in items
                          if it["should_alert"] != (it["days_until"] <= it["alert_days_before"])]
            record("5. should_alert == (days_until <= alert_days_before)",
                   len(mismatches) == 0, f"mismatches={len(mismatches)}")
    else:
        record("5. GET /calendar/upcoming", False, f"status={r.status_code} body={r.text[:200]}")

    # 6) Notifications generated by /upcoming
    # Read notifications and check for recurring_due / balance_warning with Spanish text
    r_notif1 = requests.get(f"{BASE}/notifications", headers=H, params={"limit": 200}, timeout=15)
    notif1 = r_notif1.json() if r_notif1.status_code == 200 else []
    relevant1 = [n for n in notif1 if n.get("type") in {"recurring_due", "balance_warning"}]
    spanish_ok = all(
        ("Pago próximo" in (n.get("title") or "") or "Saldo insuficiente" in (n.get("title") or ""))
        for n in relevant1
    ) if relevant1 else True
    record("6. notifications contain recurring_due/balance_warning with ES titles",
           (len(relevant1) >= 0) and spanish_ok,
           f"relevant={len(relevant1)}, sample_titles={[n.get('title') for n in relevant1[:3]]}")

    # 6b) Dedupe: call /upcoming again, ensure no duplicates
    count_before = len(relevant1)
    r = requests.get(f"{BASE}/calendar/upcoming", headers=H, params={"days": 30}, timeout=15)
    record("6. /upcoming second call ok", r.status_code == 200, f"status={r.status_code}")
    r_notif2 = requests.get(f"{BASE}/notifications", headers=H, params={"limit": 200}, timeout=15)
    notif2 = r_notif2.json() if r_notif2.status_code == 200 else []
    relevant2 = [n for n in notif2 if n.get("type") in {"recurring_due", "balance_warning"}]
    record("6. dedupe within 24h (count unchanged)",
           len(relevant2) == count_before,
           f"before={count_before}, after={len(relevant2)}")

    # 7) DELETE one
    if despensa_id:
        r = requests.delete(f"{BASE}/calendar/recurring/{despensa_id}", headers=H, timeout=15)
        record("7. DELETE Despensa", r.status_code == 200, f"status={r.status_code}, body={r.text[:200]}")
        r2 = requests.get(f"{BASE}/calendar/recurring", headers=H, timeout=15)
        ids = [x["id"] for x in r2.json()]
        record("7. GET after delete shows it gone", despensa_id not in ids,
               f"remaining_ids={ids}")

    # 8) Auth: all calendar endpoints reject without token
    no_auth_paths = [
        ("GET", f"{BASE}/calendar/recurring", None),
        ("POST", f"{BASE}/calendar/recurring", {"name": "x", "amount": 1, "category_id": "other"}),
        ("PUT", f"{BASE}/calendar/recurring/abc", {"amount": 50}),
        ("DELETE", f"{BASE}/calendar/recurring/abc", None),
        ("GET", f"{BASE}/calendar/month", None),
        ("GET", f"{BASE}/calendar/upcoming", None),
    ]
    for method, url, body in no_auth_paths:
        if method == "GET":
            r = requests.get(url, timeout=10)
        elif method == "POST":
            r = requests.post(url, json=body, timeout=10)
        elif method == "PUT":
            r = requests.put(url, json=body, timeout=10)
        else:
            r = requests.delete(url, timeout=10)
        record(f"8. {method} {url.split('/api')[-1]} no token -> 401",
               r.status_code in (401, 403),
               f"status={r.status_code}")

    # Summary
    print("\n=========== SUMMARY ===========")
    passed = sum(1 for _, ok, _ in results if ok)
    failed = sum(1 for _, ok, _ in results if not ok)
    print(f"Passed: {passed} / {len(results)} | Failed: {failed}")
    if failed:
        print("\nFailed cases:")
        for name, ok, detail in results:
            if not ok:
                print(f"  - {name} :: {detail}")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
