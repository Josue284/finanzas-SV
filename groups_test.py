"""FinWise — Shared Groups backend test."""
import os
import sys
import time
import json
import uuid
import requests

BASE = "https://cashflow-insights-11.preview.emergentagent.com/api"

ADMIN_EMAIL = "admin@finwise.com"
ADMIN_PASSWORD = "Admin123!"

BOB_EMAIL = "bob+groups@finwise.com"
BOB_NAME = "Bob Pérez"
BOB_PASSWORD = "Bob123456!"

# Third user for unrelated access tests
CARLA_EMAIL = "carla+groups@finwise.com"
CARLA_NAME = "Carla López"
CARLA_PASSWORD = "Carla123456!"

results = []

def record(name, ok, detail=""):
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))
    results.append((name, ok, detail))


def req(method, path, token=None, json_body=None, params=None, expected=None):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    url = f"{BASE}{path}"
    r = requests.request(method, url, headers=headers, json=json_body, params=params, timeout=30)
    return r


def login(email, password):
    r = req("POST", "/auth/login", json_body={"email": email, "password": password})
    if r.status_code != 200:
        return None, r
    return r.json(), r


def register(email, name, password):
    r = req("POST", "/auth/register", json_body={"email": email, "name": name, "password": password})
    if r.status_code == 200:
        return r.json(), r
    # Already exists → login
    if r.status_code == 400 and "registered" in r.text.lower():
        lg, lr = login(email, password)
        return lg, lr
    return None, r


def main():
    # --- Login User A ---
    a, ra = login(ADMIN_EMAIL, ADMIN_PASSWORD)
    if not a:
        record("Login User A (admin)", False, f"{ra.status_code} {ra.text}")
        return
    token_a = a["access_token"]
    user_a_id = a["user"]["id"]
    record("Login User A (admin)", True, f"id={user_a_id}")

    # --- Register/Login User B (Bob) ---
    b, rb = register(BOB_EMAIL, BOB_NAME, BOB_PASSWORD)
    if not b:
        record("Register/Login User B (Bob)", False, f"{rb.status_code} {rb.text}")
        return
    token_b = b["access_token"]
    user_b_id = b["user"]["id"]
    record("Register/Login User B (Bob)", True, f"id={user_b_id}")

    # --- Register/Login User C (Carla, unrelated) ---
    c, rc = register(CARLA_EMAIL, CARLA_NAME, CARLA_PASSWORD)
    if not c:
        record("Register/Login User C (Carla)", False, f"{rc.status_code} {rc.text}")
        return
    token_c = c["access_token"]
    user_c_id = c["user"]["id"]
    record("Register/Login User C (Carla)", True, f"id={user_c_id}")

    # ===================================================================
    # 1. POST /api/groups (User A)
    # ===================================================================
    r = req("POST", "/groups", token=token_a,
            json_body={"name": "Familia García", "description": "Gastos del hogar"})
    ok = r.status_code == 200
    gid = None
    invite_code = None
    if ok:
        j = r.json()
        gid = j.get("id")
        invite_code = j.get("invite_code")
        checks = {
            "id present": bool(gid),
            "name=='Familia García'": j.get("name") == "Familia García",
            "owner_id==user_a_id": j.get("owner_id") == user_a_id,
            "invite_code len==6": isinstance(invite_code, str) and len(invite_code) == 6,
            "members has 1": len(j.get("members", [])) == 1,
            "my_role=='admin'": j.get("my_role") == "admin",
            "is_owner==True": j.get("is_owner") is True,
        }
        failed = [k for k, v in checks.items() if not v]
        ok = not failed
        record("1. POST /api/groups (create)", ok,
               f"gid={gid} code={invite_code}" + (f" failed={failed}" if failed else ""))
    else:
        record("1. POST /api/groups (create)", False, f"{r.status_code} {r.text}")
        return

    # ===================================================================
    # 2. GET /api/groups (User A)
    # ===================================================================
    r = req("GET", "/groups", token=token_a)
    ok = r.status_code == 200 and isinstance(r.json(), list) and any(g.get("id") == gid for g in r.json())
    record("2. GET /api/groups (list, includes new)", ok,
           f"count={len(r.json()) if r.status_code == 200 else '?'}")

    # ===================================================================
    # 3. POST /api/groups/join (User B)
    # ===================================================================
    r = req("POST", "/groups/join", token=token_b, json_body={"invite_code": invite_code})
    ok = r.status_code == 200
    if ok:
        j = r.json()
        ok = j.get("members_count") == 2 and any(m["user_id"] == user_b_id and m["role"] == "viewer" for m in j.get("members", []))
    record("3. POST /api/groups/join (User B joins as viewer)", ok,
           f"status={r.status_code} members_count={r.json().get('members_count') if r.status_code==200 else '?'}")

    # ===================================================================
    # 4. POST /api/groups/{id}/regenerate-code (User A)
    # ===================================================================
    r = req("POST", f"/groups/{gid}/regenerate-code", token=token_a)
    ok = r.status_code == 200
    new_code = None
    if ok:
        new_code = r.json().get("invite_code")
        ok = isinstance(new_code, str) and new_code != invite_code and len(new_code) == 6
    record("4. POST regenerate-code", ok, f"old={invite_code} new={new_code}")

    # ===================================================================
    # 5. POST /api/groups/join (User B with OLD code)
    # ===================================================================
    # Remove Bob first? No — the brief says "old code should not work". Bob is still a member.
    # Try with a temporary fresh user to see the code-invalid error clearly.
    # But the spec says User B — and Bob is already member, so server would say "Ya eres miembro".
    # Use Carla (not yet in group) to really test the OLD code.
    r = req("POST", "/groups/join", token=token_c, json_body={"invite_code": invite_code})
    ok = r.status_code in (400, 404)
    record("5. POST /groups/join with OLD code (unrelated user)", ok,
           f"status={r.status_code} detail={r.json().get('detail') if r.headers.get('content-type','').startswith('application/json') else r.text[:60]}")

    # ===================================================================
    # 6. PUT /api/groups/{id}/members/{userB_id} (User A) — role transitions
    # ===================================================================
    r = req("PUT", f"/groups/{gid}/members/{user_b_id}", token=token_a,
            json_body={"role": "editor"})
    ok = r.status_code == 200
    record("6a. PUT member role -> editor", ok, f"status={r.status_code}")

    r = req("PUT", f"/groups/{gid}/members/{user_b_id}", token=token_a,
            json_body={"role": "owner_invalid"})
    ok = r.status_code == 400
    record("6b. PUT member role -> owner_invalid (expect 400)", ok, f"status={r.status_code}")

    # ===================================================================
    # 7. PUT /api/groups/{id} (User A desc update; User B editor -> 403)
    # ===================================================================
    r = req("PUT", f"/groups/{gid}", token=token_a, json_body={"description": "Nuevo desc"})
    ok = r.status_code == 200
    record("7a. PUT group description (admin)", ok, f"status={r.status_code}")

    r = req("PUT", f"/groups/{gid}", token=token_b, json_body={"description": "Hack"})
    ok = r.status_code == 403
    detail = ""
    if r.headers.get("content-type","").startswith("application/json"):
        detail = str(r.json().get("detail", ""))
    ok_msg = "administradores" in detail.lower()
    record("7b. PUT group by editor -> 403 'Solo administradores'", ok and ok_msg,
           f"status={r.status_code} detail={detail}")

    # ===================================================================
    # 8. Permissions on /api/expenses with group_id
    # ===================================================================
    # 8a. Bob (editor) creates a group expense
    r = req("POST", "/expenses", token=token_b,
            json_body={"name": "Renta compartida", "amount": 800, "category_id": "housing", "group_id": gid})
    ok = r.status_code == 200
    bob_expense_id = None
    if ok:
        bob_expense_id = r.json().get("id")
        ok = bool(bob_expense_id) and r.json().get("group_id") == gid
    record("8a. POST /expenses group_id (editor Bob)", ok,
           f"status={r.status_code} expense_id={bob_expense_id}")

    # 8b. Admin lists expenses filtered by group_id — sees Renta, is_mine=False, created_by_name=Bob
    r = req("GET", "/expenses", token=token_a,
            params={"group_id": gid})
    ok = r.status_code == 200
    found = None
    if ok:
        for e in r.json():
            if e.get("id") == bob_expense_id:
                found = e
                break
        ok = (found is not None
              and found.get("is_mine") is False
              and found.get("created_by_name") == BOB_NAME)
    record("8b. GET /expenses?group_id=... (admin sees Bob's expense, is_mine=false, created_by_name)",
           ok,
           f"status={r.status_code} found={'yes' if found else 'no'} "
           f"is_mine={found.get('is_mine') if found else '?'} "
           f"created_by_name={found.get('created_by_name') if found else '?'}")

    # 8c. Unrelated user (Carla) tries to POST expense to group -> 403
    r = req("POST", "/expenses", token=token_c,
            json_body={"name": "Infiltracion", "amount": 10, "category_id": "other", "group_id": gid})
    ok = r.status_code == 403
    detail = ""
    if r.headers.get("content-type","").startswith("application/json"):
        detail = str(r.json().get("detail", ""))
    ok_msg = "acceso" in detail.lower()
    record("8c. POST /expenses group_id (unrelated user) -> 403 'No tienes acceso'",
           ok and ok_msg, f"status={r.status_code} detail={detail}")

    # Also test with FAKE group_id from User A
    fake_gid = str(uuid.uuid4()).replace("-", "")[:24]
    try:
        # ObjectId-safe fake
        from bson import ObjectId
        fake_gid = str(ObjectId())
    except Exception:
        pass
    r = req("POST", "/expenses", token=token_a,
            json_body={"name": "Fake", "amount": 1, "category_id": "other", "group_id": fake_gid})
    ok = r.status_code == 403
    record("8c2. POST /expenses with FAKE group_id (User A) -> 403",
           ok, f"status={r.status_code}")

    # ===================================================================
    # 9. Demote to viewer, then Bob cannot write
    # ===================================================================
    r = req("PUT", f"/groups/{gid}/members/{user_b_id}", token=token_a,
            json_body={"role": "viewer"})
    ok = r.status_code == 200
    record("9a. PUT member role -> viewer", ok, f"status={r.status_code}")

    r = req("POST", "/expenses", token=token_b,
            json_body={"name": "No debería", "amount": 50, "category_id": "other", "group_id": gid})
    ok = r.status_code == 403
    detail = ""
    if r.headers.get("content-type","").startswith("application/json"):
        detail = str(r.json().get("detail", ""))
    # Spec says 'Solo administradores y editores'
    ok_msg = ("administradores" in detail.lower() and "editores" in detail.lower()) or ("modificar" in detail.lower())
    record("9b. POST /expenses by viewer Bob -> 403 'Solo administradores y editores'",
           ok and ok_msg, f"status={r.status_code} detail={detail}")

    # ===================================================================
    # 10. Member removal
    # ===================================================================
    r = req("DELETE", f"/groups/{gid}/members/{user_b_id}", token=token_a)
    ok = r.status_code == 200
    record("10a. DELETE member (Bob)", ok, f"status={r.status_code}")

    r = req("GET", f"/groups/{gid}", token=token_a)
    ok = r.status_code == 200
    if ok:
        j = r.json()
        ok = (j.get("members_count") == 1
              and not any(m["user_id"] == user_b_id for m in j.get("members", [])))
    record("10b. GET /groups/{id} after removal (members_count=1, Bob gone)", ok)

    # ===================================================================
    # 11. Owner safeguards — admin cannot remove themselves (owner)
    # ===================================================================
    r = req("DELETE", f"/groups/{gid}/members/{user_a_id}", token=token_a)
    ok = r.status_code == 400
    detail = ""
    if r.headers.get("content-type","").startswith("application/json"):
        detail = str(r.json().get("detail", ""))
    ok_msg = "dueño" in detail.lower() or "owner" in detail.lower()
    record("11. DELETE self as owner -> 400 'dueño no puede salir'",
           ok and ok_msg, f"status={r.status_code} detail={detail}")

    # ===================================================================
    # 12. Personal data isolation
    # ===================================================================
    # Create a personal expense (no group_id) by User A
    personal_name = f"Personal {uuid.uuid4().hex[:6]}"
    r = req("POST", "/expenses", token=token_a,
            json_body={"name": personal_name, "amount": 33.33, "category_id": "other"})
    ok = r.status_code == 200
    personal_id = r.json().get("id") if ok else None
    record("12a. POST /expenses (personal, no group)", ok, f"status={r.status_code}")

    # GET without group_id — should return only personal expenses, none with group_id
    r = req("GET", "/expenses", token=token_a)
    ok = r.status_code == 200
    if ok:
        items = r.json()
        leaked = [e for e in items if e.get("group_id")]
        has_personal = any(e.get("id") == personal_id for e in items)
        ok = (not leaked) and has_personal
    record("12b. GET /expenses (no group_id) excludes group expenses, includes personal",
           ok,
           f"items={len(items) if r.status_code==200 else '?'} leaked_group={len(leaked) if r.status_code==200 else '?'}"
           f" has_personal={has_personal if r.status_code==200 else '?'}")

    # ===================================================================
    # 13. Delete group (User A)
    # ===================================================================
    r = req("DELETE", f"/groups/{gid}", token=token_a)
    ok = r.status_code == 200
    record("13a. DELETE /groups/{id} (owner)", ok, f"status={r.status_code}")

    r = req("GET", f"/groups/{gid}", token=token_a)
    ok = r.status_code == 403
    record("13b. GET /groups/{id} after delete -> 403", ok, f"status={r.status_code}")

    # ---- Summary ----
    print("\n=========== SUMMARY ===========")
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"Passed: {passed}/{total}")
    fails = [(n, d) for n, ok, d in results if not ok]
    if fails:
        print("\nFAILED:")
        for n, d in fails:
            print(f"  ❌ {n} — {d}")
    else:
        print("All good.")

    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
