from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import jwt
import bcrypt
import uuid
import json
import logging
import secrets
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Annotated, Dict, Any
from bson import ObjectId
from pydantic import BaseModel, BeforeValidator, Field
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Body, Query
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# MongoDB
mongo_url = os.environ['MONGO_URL']
db_name = os.environ.get('DB_NAME', 'finwise_db')
client = AsyncIOMotorClient(mongo_url)
db = client[db_name]

# PyObjectId
def validate_object_id(v: Any) -> str:
    if isinstance(v, ObjectId):
        return str(v)
    if isinstance(v, str) and ObjectId.is_valid(v):
        return v
    raise ValueError(f"Invalid ObjectId: {v}")

PyObjectId = Annotated[str, BeforeValidator(validate_object_id)]

# JWT
JWT_SECRET = os.environ.get('JWT_SECRET', secrets.token_hex(32))
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_DAYS = 30

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode('utf-8'), hashed.encode('utf-8'))

def create_token(user_id: str, email: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=JWT_EXPIRY_DAYS)
    return jwt.encode({"sub": user_id, "email": email, "exp": exp, "type": "access"}, JWT_SECRET, algorithm=JWT_ALGORITHM)

async def get_current_user(request: Request) -> Dict:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = auth[7:]
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user["id"] = str(user["_id"])
        user.pop("_id")
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Auth error: {e}")
        raise HTTPException(status_code=401, detail="Authentication failed")

# ====== MODELS ======

class UserCreate(BaseModel):
    email: str
    password: str
    name: str

class UserLogin(BaseModel):
    email: str
    password: str

class OnboardingData(BaseModel):
    monthly_income: float
    fixed_expenses: float = 0.0
    financial_goal: str = "save"

class BudgetCategoryCreate(BaseModel):
    category_id: str
    name: str
    limit: float
    month: int
    year: int
    color: str = "#4338CA"
    emoji: str = "💰"

class ExpenseCreate(BaseModel):
    name: str
    amount: float
    category_id: str
    date: Optional[str] = None
    note: Optional[str] = None
    is_ai_categorized: bool = False

class GoalCreate(BaseModel):
    name: str
    target_amount: float
    target_date: str
    priority: int = 1
    note: Optional[str] = None

class GoalContribution(BaseModel):
    amount: float

class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    monthly_income: Optional[float] = None
    theme: Optional[str] = None
    financial_goal: Optional[str] = None

class RecurringPaymentCreate(BaseModel):
    name: str
    amount: float
    category_id: str
    frequency: str = "monthly"  # monthly, weekly, yearly
    day_of_month: int = 1
    active: bool = True

class RecurringPaymentUpdate(BaseModel):
    name: Optional[str] = None
    amount: Optional[float] = None
    category_id: Optional[str] = None
    frequency: Optional[str] = None
    day_of_month: Optional[int] = None
    active: Optional[bool] = None

# ====== AI SERVICE ======

async def ai_categorize_expense(name: str) -> str:
    api_key = os.environ.get('EMERGENT_LLM_KEY')
    if not api_key:
        return "other"
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        chat = LlmChat(
            api_key=api_key,
            session_id=f"cat-{uuid.uuid4()}",
            system_message="""You categorize financial expenses. Respond with ONLY one category ID:
food, transport, housing, entertainment, health, shopping, education, travel, utilities, subscriptions, savings, other
Examples: McDonald's->food, Uber->transport, Netflix->subscriptions, Gym->health, Amazon->shopping, Electric bill->utilities
Respond ONLY with the category ID."""
        ).with_model("openai", "gpt-4o")
        response = await chat.send_message(UserMessage(text=f"Categorize: {name}"))
        cat = response.strip().lower().split()[0] if response else "other"
        valid = ['food', 'transport', 'housing', 'entertainment', 'health', 'shopping',
                 'education', 'travel', 'utilities', 'subscriptions', 'savings', 'other']
        return cat if cat in valid else "other"
    except Exception as e:
        logger.error(f"AI categorize error: {e}")
        return "other"

async def ai_get_recommendations(user_id: str) -> list:
    api_key = os.environ.get('EMERGENT_LLM_KEY')
    if not api_key:
        return []
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        thirty_days_ago = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
        expenses = await db.expenses.find({"user_id": user_id, "date": {"$gte": thirty_days_ago}}).to_list(100)
        cat_totals: Dict[str, float] = {}
        for e in expenses:
            cat = e.get('category_id', 'other')
            cat_totals[cat] = cat_totals.get(cat, 0) + e.get('amount', 0)
        user = await db.users.find_one({"_id": ObjectId(user_id)})
        income = user.get('monthly_income', 0) if user else 0
        total = sum(cat_totals.values())
        chat = LlmChat(
            api_key=api_key,
            session_id=f"rec-{uuid.uuid4()}",
            system_message="""Eres un asesor financiero personal. Provee 3 recomendaciones accionables EN ESPAÑOL.
Devuelve SOLO un array JSON: [{"title":"título corto","message":"consejo breve máx 20 palabras","type":"warning|tip|success"}]
Sin markdown, solo JSON. Todo el texto debe estar en español neutro de Latinoamérica."""
        ).with_model("openai", "gpt-4o")
        summary = f"Income: ${income}/month. Spent (30 days): ${total:.0f}. By category: {json.dumps({k: round(v,2) for k,v in cat_totals.items()})}"
        response = await chat.send_message(UserMessage(text=summary))
        resp = response.strip()
        if "```" in resp:
            for part in resp.split("```"):
                if part.startswith("json"):
                    resp = part[4:].strip()
                    break
                if part.strip().startswith("["):
                    resp = part.strip()
                    break
        recs = json.loads(resp)
        return recs[:3] if isinstance(recs, list) else []
    except Exception as e:
        logger.error(f"AI recs error: {e}")
        return [
            {"title": "Registra tus gastos a diario", "message": "Revisa tus transacciones cada día para detectar gastos innecesarios temprano", "type": "tip"},
            {"title": "Regla 50/30/20", "message": "Destina 50% a necesidades, 30% a gustos y 20% a ahorro de tus ingresos", "type": "tip"},
            {"title": "Primero el fondo de emergencia", "message": "Ahorra 3 a 6 meses de gastos antes de invertir", "type": "success"},
        ]

# ====== BUDGET NOTIFICATION HELPER ======

async def check_budget_and_notify(user_id: str, category_id: str, month: int, year: int) -> Optional[Dict]:
    """Check if expense pushes category over budget threshold and create notification"""
    now = datetime.now(timezone.utc)
    budget = await db.budget_categories.find_one({"user_id": user_id, "category_id": category_id, "month": month, "year": year})
    if not budget or budget.get("limit", 0) <= 0:
        return None
    limit = budget["limit"]
    start, end = month_range(year, month)
    agg = await db.expenses.aggregate([
        {"$match": {"user_id": user_id, "category_id": category_id, "date": {"$gte": start, "$lt": end}}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}}}
    ]).to_list(1)
    total = agg[0]["total"] if agg else 0
    pct = (total / limit) * 100
    if pct >= 100:
        notif_type, title = "over_budget", f"Presupuesto excedido: {budget['name']}"
        message = f"Has superado el límite de ${limit:.0f} en {budget['name']} ({pct:.0f}%)"
    elif pct >= 80:
        notif_type, title = "budget_warning", f"Alerta de presupuesto: {budget['name']}"
        message = f"Llevas el {pct:.0f}% del presupuesto en {budget['name']}"
    else:
        return None
    # Avoid duplicate notifications of same type in last 24h
    recent = await db.notifications.find_one({
        "user_id": user_id, "category_id": category_id, "type": notif_type,
        "created_at": {"$gte": (now - timedelta(hours=24)).isoformat()}
    })
    if recent:
        return None
    notif = {
        "user_id": user_id, "type": notif_type, "title": title, "message": message,
        "category_id": category_id, "emoji": budget.get("emoji", "💰"),
        "read": False, "created_at": now.isoformat()
    }
    result = await db.notifications.insert_one(notif)
    notif["id"] = str(result.inserted_id)
    notif.pop("_id", None)
    notif.pop("user_id", None)
    return notif

# ====== APP ======

app = FastAPI(title="FinWise API")
api_router = APIRouter(prefix="/api")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ====== AUTH ======

auth_router = APIRouter(prefix="/auth")

@auth_router.post("/register")
async def register(data: UserCreate):
    email = data.email.lower().strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "Email already registered")
    result = await db.users.insert_one({
        "email": email,
        "name": data.name.strip(),
        "password_hash": hash_password(data.password),
        "monthly_income": 0.0,
        "fixed_expenses": 0.0,
        "financial_goal": None,
        "onboarding_done": False,
        "currency": "USD",
        "theme": "system",
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    user_id = str(result.inserted_id)
    return {
        "access_token": create_token(user_id, email),
        "token_type": "bearer",
        "user": {"id": user_id, "email": email, "name": data.name.strip(), "onboarding_done": False, "monthly_income": 0.0}
    }

@auth_router.post("/login")
async def login(data: UserLogin):
    email = data.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(400, "Invalid email or password")
    user_id = str(user["_id"])
    return {
        "access_token": create_token(user_id, email),
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "email": user["email"],
            "name": user["name"],
            "onboarding_done": user.get("onboarding_done", False),
            "monthly_income": user.get("monthly_income", 0.0)
        }
    }

@auth_router.get("/me")
async def get_me(current_user: Dict = Depends(get_current_user)):
    return current_user

# ====== USER ======

user_router = APIRouter(prefix="/user")

@user_router.post("/onboarding")
async def complete_onboarding(data: OnboardingData, current_user: Dict = Depends(get_current_user)):
    user_id = current_user["id"]
    await db.users.update_one(
        {"_id": ObjectId(user_id)},
        {"$set": {"monthly_income": data.monthly_income, "fixed_expenses": data.fixed_expenses,
                  "financial_goal": data.financial_goal, "onboarding_done": True}}
    )
    now = datetime.now(timezone.utc)
    available = max(data.monthly_income - data.fixed_expenses, 100)
    default_cats = [
        ("food", "Food & Dining", "🍔", "#FF6B6B", 0.25),
        ("transport", "Transportation", "🚗", "#4ECDC4", 0.15),
        ("entertainment", "Entertainment", "🎮", "#96CEB4", 0.10),
        ("health", "Healthcare", "💊", "#FF8E53", 0.10),
        ("shopping", "Shopping", "🛍️", "#C7B3FF", 0.15),
        ("utilities", "Utilities", "⚡", "#FFB347", 0.05),
        ("subscriptions", "Subscriptions", "🔄", "#87CEEB", 0.05),
        ("other", "Other", "📦", "#B0BEC5", 0.15),
    ]
    for cat_id, name, emoji, color, pct in default_cats:
        exists = await db.budget_categories.find_one({"user_id": user_id, "category_id": cat_id, "month": now.month, "year": now.year})
        if not exists:
            await db.budget_categories.insert_one({
                "user_id": user_id, "category_id": cat_id, "name": name, "emoji": emoji,
                "color": color, "limit": round(max(available * pct, 50), 2),
                "month": now.month, "year": now.year, "created_at": now.isoformat()
            })
    return {"message": "Onboarding complete", "onboarding_done": True}

@user_router.get("/profile")
async def get_profile(current_user: Dict = Depends(get_current_user)):
    user = await db.users.find_one({"_id": ObjectId(current_user["id"])})
    if not user:
        raise HTTPException(404, "User not found")
    user["id"] = str(user.pop("_id"))
    user.pop("password_hash", None)
    return user

@user_router.put("/profile")
async def update_profile(data: ProfileUpdate, current_user: Dict = Depends(get_current_user)):
    update = {k: v for k, v in data.model_dump().items() if v is not None}
    if update:
        await db.users.update_one({"_id": ObjectId(current_user["id"])}, {"$set": update})
    return {"message": "Profile updated"}

# ====== BUDGET ======

budget_router = APIRouter(prefix="/budget")

def month_range(y: int, m: int):
    start = datetime(y, m, 1, tzinfo=timezone.utc).isoformat()
    ey, em = (y + 1, 1) if m == 12 else (y, m + 1)
    return start, datetime(ey, em, 1, tzinfo=timezone.utc).isoformat()


async def get_user_income(user_id: str) -> float:
    user = await db.users.find_one({"_id": ObjectId(user_id)})
    return float(user.get("monthly_income", 0) or 0) if user else 0


async def total_budgeted(user_id: str, month: int, year: int, exclude_id: Optional[str] = None) -> float:
    query = {"user_id": user_id, "month": month, "year": year}
    if exclude_id:
        query["_id"] = {"$ne": ObjectId(exclude_id)}
    cats = await db.budget_categories.find(query).to_list(200)
    return sum(float(c.get("limit", 0) or 0) for c in cats)


@budget_router.get("/summary")
async def get_budget_summary(month: Optional[int] = Query(None), year: Optional[int] = Query(None),
                             current_user: Dict = Depends(get_current_user)):
    """Resumen del presupuesto: ingreso, presupuestado, disponible."""
    now = datetime.now(timezone.utc)
    m, y = month or now.month, year or now.year
    income = await get_user_income(current_user["id"])
    budgeted = await total_budgeted(current_user["id"], m, y)
    return {
        "monthly_income": round(income, 2),
        "total_budgeted": round(budgeted, 2),
        "available": round(max(income - budgeted, 0), 2),
        "is_exceeded": budgeted > income,
        "budgeted_percentage": round((budgeted / income * 100) if income > 0 else 0, 1),
        "month": m, "year": y,
    }


@budget_router.get("/categories")
async def get_budget_categories(month: Optional[int] = Query(None), year: Optional[int] = Query(None), current_user: Dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    m, y = month or now.month, year or now.year
    start, end = month_range(y, m)
    income = await get_user_income(current_user["id"])
    cats = await db.budget_categories.find({"user_id": current_user["id"], "month": m, "year": y}).to_list(100)
    result = []
    for cat in cats:
        agg = await db.expenses.aggregate([
            {"$match": {"user_id": current_user["id"], "category_id": cat["category_id"], "date": {"$gte": start, "$lt": end}}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}}
        ]).to_list(1)
        spent = round(agg[0]["total"], 2) if agg else 0.0
        limit = float(cat["limit"])
        result.append({
            "id": str(cat["_id"]), "category_id": cat["category_id"], "name": cat["name"],
            "emoji": cat.get("emoji", "💰"), "color": cat.get("color", "#4338CA"),
            "limit": limit, "spent": spent,
            "remaining": round(max(limit - spent, 0), 2),
            "percentage": round(spent / limit * 100, 1) if limit > 0 else 0,
            "income_percentage": round((limit / income * 100) if income > 0 else 0, 1),
            "month": cat["month"], "year": cat["year"]
        })
    return result


@budget_router.post("/categories")
async def create_budget_category(data: BudgetCategoryCreate, current_user: Dict = Depends(get_current_user)):
    income = await get_user_income(current_user["id"])
    if income <= 0:
        raise HTTPException(400, "Configura tu ingreso mensual antes de crear presupuestos")
    if data.limit <= 0:
        raise HTTPException(400, "El límite debe ser mayor a 0")
    if await db.budget_categories.find_one({"user_id": current_user["id"], "category_id": data.category_id, "month": data.month, "year": data.year}):
        raise HTTPException(400, "Ya existe un presupuesto para esta categoría este mes")
    current_total = await total_budgeted(current_user["id"], data.month, data.year)
    new_total = current_total + float(data.limit)
    if new_total > income:
        excess = new_total - income
        raise HTTPException(400, f"Excede tu ingreso por ${excess:,.2f}. Disponible: ${income - current_total:,.2f}")
    doc = {"user_id": current_user["id"], **data.model_dump(), "created_at": datetime.now(timezone.utc).isoformat()}
    result = await db.budget_categories.insert_one(doc)
    doc["id"] = str(result.inserted_id)
    doc.pop("_id", None)
    return doc


@budget_router.put("/categories/{cat_id}")
async def update_budget_category(cat_id: str, data: Dict = Body(...), current_user: Dict = Depends(get_current_user)):
    update = {k: v for k, v in data.items() if k in {"limit", "name", "emoji", "color"}}
    if "limit" in update:
        new_limit = float(update["limit"])
        if new_limit <= 0:
            raise HTTPException(400, "El límite debe ser mayor a 0")
        cat = await db.budget_categories.find_one({"_id": ObjectId(cat_id), "user_id": current_user["id"]})
        if not cat:
            raise HTTPException(404, "Categoría no encontrada")
        income = await get_user_income(current_user["id"])
        other_total = await total_budgeted(current_user["id"], cat["month"], cat["year"], exclude_id=cat_id)
        new_total = other_total + new_limit
        if new_total > income:
            excess = new_total - income
            raise HTTPException(400, f"Excede tu ingreso por ${excess:,.2f}. Disponible: ${income - other_total:,.2f}")
    await db.budget_categories.update_one({"_id": ObjectId(cat_id), "user_id": current_user["id"]}, {"$set": update})
    return {"message": "Updated"}


@budget_router.delete("/categories/{cat_id}")
async def delete_budget_category(cat_id: str, current_user: Dict = Depends(get_current_user)):
    await db.budget_categories.delete_one({"_id": ObjectId(cat_id), "user_id": current_user["id"]})
    return {"message": "Deleted"}


@budget_router.post("/recalculate")
async def recalculate_budget(data: Dict = Body(...), current_user: Dict = Depends(get_current_user)):
    """Reescala todos los presupuestos del mes proporcionalmente al nuevo ingreso.
    body: { month?, year?, target_income? } — si no se envía target_income usa el actual del usuario.
    """
    now = datetime.now(timezone.utc)
    m = int(data.get("month") or now.month)
    y = int(data.get("year") or now.year)
    target_income = float(data.get("target_income") or await get_user_income(current_user["id"]))
    if target_income <= 0:
        raise HTTPException(400, "Ingreso inválido")
    cats = await db.budget_categories.find({"user_id": current_user["id"], "month": m, "year": y}).to_list(200)
    if not cats:
        return {"message": "Sin categorías a recalcular", "updated": 0}
    current_total = sum(float(c.get("limit", 0) or 0) for c in cats)
    if current_total <= 0:
        return {"updated": 0}
    factor = target_income / current_total
    # Solo escalamos si total excede o si user pidió ajustar (factor != 1)
    updated = 0
    for c in cats:
        new_limit = round(float(c["limit"]) * factor, 2)
        await db.budget_categories.update_one({"_id": c["_id"]}, {"$set": {"limit": new_limit}})
        updated += 1
    return {"message": f"Recalculado {updated} categorías", "updated": updated, "factor": round(factor, 4)}


# ====== NOTIFICATIONS ROUTES ======

notif_router = APIRouter(prefix="/notifications")


@notif_router.get("")
async def list_notifications(unread_only: bool = Query(False), limit: int = Query(50),
                             current_user: Dict = Depends(get_current_user)):
    query = {"user_id": current_user["id"]}
    if unread_only:
        query["read"] = False
    cursor = db.notifications.find(query).sort("created_at", -1).limit(limit)
    docs = await cursor.to_list(limit)
    out = []
    for d in docs:
        d["id"] = str(d.pop("_id"))
        d.pop("user_id", None)
        out.append(d)
    return out


@notif_router.post("/{notif_id}/read")
async def mark_notification_read(notif_id: str, current_user: Dict = Depends(get_current_user)):
    await db.notifications.update_one({"_id": ObjectId(notif_id), "user_id": current_user["id"]}, {"$set": {"read": True}})
    return {"message": "ok"}


@notif_router.post("/read-all")
async def mark_all_read(current_user: Dict = Depends(get_current_user)):
    await db.notifications.update_many({"user_id": current_user["id"], "read": False}, {"$set": {"read": True}})
    return {"message": "ok"}


@notif_router.post("/register-push")
async def register_push_token(data: Dict = Body(...), current_user: Dict = Depends(get_current_user)):
    token = (data.get("token") or "").strip()
    platform = data.get("platform") or "unknown"
    if not token:
        raise HTTPException(400, "Token requerido")
    await db.push_tokens.update_one(
        {"user_id": current_user["id"], "token": token},
        {"$set": {"user_id": current_user["id"], "token": token, "platform": platform,
                  "updated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True
    )
    return {"message": "ok"}

# ====== EXPENSES ======

expense_router = APIRouter(prefix="/expenses")

@expense_router.get("")
async def get_expenses(month: Optional[int] = Query(None), year: Optional[int] = Query(None),
                       category_id: Optional[str] = Query(None), limit: int = Query(50),
                       current_user: Dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    m, y = month or now.month, year or now.year
    start, end = month_range(y, m)
    query: Dict = {"user_id": current_user["id"], "date": {"$gte": start, "$lt": end}}
    if category_id:
        query["category_id"] = category_id
    expenses = await db.expenses.find(query).sort("date", -1).to_list(limit)
    return [{"id": str(e["_id"]), "name": e["name"], "amount": e["amount"],
             "category_id": e["category_id"], "date": e["date"],
             "note": e.get("note"), "is_ai_categorized": e.get("is_ai_categorized", False)} for e in expenses]

@expense_router.post("")
async def create_expense(data: ExpenseCreate, current_user: Dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    expense_date = data.date or now.isoformat()
    doc = {"user_id": current_user["id"], "name": data.name, "amount": data.amount,
           "category_id": data.category_id, "date": expense_date,
           "note": data.note, "is_ai_categorized": data.is_ai_categorized, "created_at": now.isoformat()}
    result = await db.expenses.insert_one(doc)
    doc["id"] = str(result.inserted_id)
    doc.pop("_id", None)
    doc.pop("user_id", None)
    # Disparar notificación si llega a 80% o 100% del presupuesto
    try:
        d = datetime.fromisoformat(expense_date.replace("Z", "+00:00")) if isinstance(expense_date, str) else now
        notif = await check_budget_and_notify(current_user["id"], data.category_id, d.month, d.year)
        if notif:
            doc["_notification"] = notif
    except Exception as e:
        logger.warning(f"check_budget_and_notify falló: {e}")
    return doc

@expense_router.put("/{expense_id}")
async def update_expense(expense_id: str, data: Dict = Body(...), current_user: Dict = Depends(get_current_user)):
    update = {k: v for k, v in data.items() if k in {"name", "amount", "category_id", "date", "note"}}
    await db.expenses.update_one({"_id": ObjectId(expense_id), "user_id": current_user["id"]}, {"$set": update})
    # Reverificar presupuesto
    if "category_id" in update or "amount" in update or "date" in update:
        exp = await db.expenses.find_one({"_id": ObjectId(expense_id), "user_id": current_user["id"]})
        if exp:
            try:
                d_str = exp.get("date") or datetime.now(timezone.utc).isoformat()
                d = datetime.fromisoformat(d_str.replace("Z", "+00:00")) if isinstance(d_str, str) else datetime.now(timezone.utc)
                await check_budget_and_notify(current_user["id"], exp["category_id"], d.month, d.year)
            except Exception as e:
                logger.warning(f"check_budget_and_notify (update) falló: {e}")
    return {"message": "Updated"}

@expense_router.delete("/{expense_id}")
async def delete_expense(expense_id: str, current_user: Dict = Depends(get_current_user)):
    await db.expenses.delete_one({"_id": ObjectId(expense_id), "user_id": current_user["id"]})
    return {"message": "Deleted"}

# ====== GOALS ======

goal_router = APIRouter(prefix="/goals")

@goal_router.get("")
async def get_goals(current_user: Dict = Depends(get_current_user)):
    goals = await db.goals.find({"user_id": current_user["id"]}).sort("priority", 1).to_list(50)
    return [{"id": str(g["_id"]), "name": g["name"], "target_amount": g["target_amount"],
             "current_amount": g.get("current_amount", 0), "target_date": g["target_date"],
             "priority": g.get("priority", 1), "note": g.get("note"), "created_at": g.get("created_at"),
             "progress": round(g.get("current_amount", 0) / g["target_amount"] * 100, 1) if g["target_amount"] > 0 else 0}
            for g in goals]

@goal_router.post("")
async def create_goal(data: GoalCreate, current_user: Dict = Depends(get_current_user)):
    doc = {"user_id": current_user["id"], "name": data.name, "target_amount": data.target_amount,
           "current_amount": 0.0, "target_date": data.target_date, "priority": data.priority,
           "note": data.note, "created_at": datetime.now(timezone.utc).isoformat()}
    result = await db.goals.insert_one(doc)
    doc["id"] = str(result.inserted_id)
    doc.pop("_id", None)
    doc.pop("user_id", None)
    doc["progress"] = 0
    return doc

@goal_router.put("/{goal_id}")
async def update_goal(goal_id: str, data: Dict = Body(...), current_user: Dict = Depends(get_current_user)):
    update = {k: v for k, v in data.items() if k in {"name", "target_amount", "target_date", "priority", "note"}}
    await db.goals.update_one({"_id": ObjectId(goal_id), "user_id": current_user["id"]}, {"$set": update})
    return {"message": "Updated"}

@goal_router.delete("/{goal_id}")
async def delete_goal(goal_id: str, current_user: Dict = Depends(get_current_user)):
    await db.goals.delete_one({"_id": ObjectId(goal_id), "user_id": current_user["id"]})
    return {"message": "Deleted"}

@goal_router.post("/{goal_id}/contribute")
async def contribute_to_goal(goal_id: str, data: GoalContribution, current_user: Dict = Depends(get_current_user)):
    goal = await db.goals.find_one({"_id": ObjectId(goal_id), "user_id": current_user["id"]})
    if not goal:
        raise HTTPException(404, "Goal not found")
    new_amount = min(goal.get("current_amount", 0) + data.amount, goal["target_amount"])
    await db.goals.update_one({"_id": ObjectId(goal_id)}, {"$set": {"current_amount": new_amount}})
    return {"current_amount": new_amount, "progress": round(new_amount / goal["target_amount"] * 100, 1)}

# ====== REPORTS ======

reports_router = APIRouter(prefix="/reports")

@reports_router.get("/overview")
async def get_overview(current_user: Dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    m, y = now.month, now.year
    start, end = month_range(y, m)
    agg = await db.expenses.aggregate([
        {"$match": {"user_id": current_user["id"], "date": {"$gte": start, "$lt": end}}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}}}
    ]).to_list(1)
    total_spent = round(agg[0]["total"], 2) if agg else 0.0
    recent = await db.expenses.find({"user_id": current_user["id"]}).sort("date", -1).to_list(5)
    goals = await db.goals.find({"user_id": current_user["id"]}).to_list(5)
    budget_cats = await db.budget_categories.find({"user_id": current_user["id"], "month": m, "year": y}).to_list(50)
    alerts = []
    for cat in budget_cats:
        agg2 = await db.expenses.aggregate([
            {"$match": {"user_id": current_user["id"], "category_id": cat["category_id"], "date": {"$gte": start, "$lt": end}}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}}
        ]).to_list(1)
        spent = agg2[0]["total"] if agg2 else 0
        limit = cat.get("limit", 0)
        if limit > 0 and (spent / limit * 100) >= 80:
            alerts.append({"category": cat["name"], "category_id": cat["category_id"], "emoji": cat.get("emoji", "💰"),
                           "spent": round(spent, 2), "limit": limit, "percentage": round(spent / limit * 100, 1)})
    user = await db.users.find_one({"_id": ObjectId(current_user["id"])})
    income = user.get("monthly_income", 0) if user else 0
    return {
        "total_income": income, "total_spent": total_spent,
        "available": round(income - total_spent, 2),
        "savings_rate": round((income - total_spent) / income * 100, 1) if income > 0 else 0,
        "recent_expenses": [{"id": str(e["_id"]), "name": e["name"], "amount": e["amount"],
                              "category_id": e["category_id"], "date": e["date"]} for e in recent],
        "goals_progress": [{"id": str(g["_id"]), "name": g["name"], "target_amount": g["target_amount"],
                            "current_amount": g.get("current_amount", 0),
                            "progress": round(g.get("current_amount", 0) / g["target_amount"] * 100, 1) if g["target_amount"] > 0 else 0}
                           for g in goals],
        "budget_alerts": alerts
    }

@reports_router.get("/monthly")
async def get_monthly_report(month: Optional[int] = Query(None), year: Optional[int] = Query(None),
                              current_user: Dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    m, y = month or now.month, year or now.year
    start, end = month_range(y, m)
    cat_agg = await db.expenses.aggregate([
        {"$match": {"user_id": current_user["id"], "date": {"$gte": start, "$lt": end}}},
        {"$group": {"_id": "$category_id", "total": {"$sum": "$amount"}, "count": {"$sum": 1}}}
    ]).to_list(50)
    total_spent = sum(c["total"] for c in cat_agg)
    user = await db.users.find_one({"_id": ObjectId(current_user["id"])})
    income = user.get("monthly_income", 0) if user else 0
    return {
        "month": m, "year": y, "total_income": income, "total_spent": round(total_spent, 2),
        "net_savings": round(income - total_spent, 2),
        "savings_rate": round((income - total_spent) / income * 100, 1) if income > 0 else 0,
        "category_breakdown": [{"category_id": c["_id"], "total": round(c["total"], 2),
                                 "count": c["count"],
                                 "percentage": round(c["total"] / total_spent * 100, 1) if total_spent > 0 else 0}
                                for c in sorted(cat_agg, key=lambda x: -x["total"])]
    }

# ====== AI ======

ai_router = APIRouter(prefix="/ai")

@ai_router.post("/categorize")
async def categorize(data: Dict = Body(...), current_user: Dict = Depends(get_current_user)):
    return {"category_id": await ai_categorize_expense(data.get("name", ""))}

@ai_router.get("/recommendations")
async def get_recommendations(current_user: Dict = Depends(get_current_user)):
    return {"recommendations": await ai_get_recommendations(current_user["id"])}

# ====== REGISTER ROUTERS ======

api_router.include_router(auth_router)
api_router.include_router(user_router)
api_router.include_router(budget_router)
api_router.include_router(expense_router)
api_router.include_router(goal_router)
api_router.include_router(reports_router)
api_router.include_router(ai_router)
api_router.include_router(notif_router)
app.include_router(api_router)

# ====== STARTUP ======

@app.on_event("startup")
async def startup_event():
    await db.users.create_index("email", unique=True)
    await db.expenses.create_index([("user_id", 1), ("date", -1)])
    await db.budget_categories.create_index([("user_id", 1), ("month", 1), ("year", 1)])
    await db.goals.create_index([("user_id", 1)])
    await db.notifications.create_index([("user_id", 1), ("created_at", -1)])
    await db.push_tokens.create_index([("user_id", 1), ("token", 1)], unique=True)

    admin_email = os.environ.get("ADMIN_EMAIL", "admin@finwise.com")
    admin_password = os.environ.get("ADMIN_PASSWORD", "Admin123!")
    now = datetime.now(timezone.utc)

    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        result = await db.users.insert_one({
            "email": admin_email, "name": "Admin User",
            "password_hash": hash_password(admin_password),
            "monthly_income": 5000.0, "fixed_expenses": 1500.0,
            "financial_goal": "save", "onboarding_done": True,
            "currency": "USD", "theme": "system", "created_at": now.isoformat()
        })
        admin_id = str(result.inserted_id)

        cats = [
            ("food", "Food & Dining", "🍔", "#FF6B6B", 875),
            ("transport", "Transportation", "🚗", "#4ECDC4", 525),
            ("entertainment", "Entertainment", "🎮", "#96CEB4", 350),
            ("health", "Healthcare", "💊", "#FF8E53", 350),
            ("shopping", "Shopping", "🛍️", "#C7B3FF", 525),
            ("utilities", "Utilities", "⚡", "#FFB347", 175),
            ("subscriptions", "Subscriptions", "🔄", "#87CEEB", 175),
            ("other", "Other", "📦", "#B0BEC5", 525),
        ]
        for cat_id, name, emoji, color, lim in cats:
            await db.budget_categories.insert_one({
                "user_id": admin_id, "category_id": cat_id, "name": name,
                "emoji": emoji, "color": color, "limit": float(lim),
                "month": now.month, "year": now.year, "created_at": now.isoformat()
            })

        sample = [
            ("Whole Foods", 127.50, "food", -5),
            ("Uber to Work", 22.00, "transport", -3),
            ("Netflix", 15.99, "subscriptions", -7),
            ("Gym Membership", 45.00, "health", -10),
            ("Amazon", 89.99, "shopping", -2),
            ("Electric Bill", 85.00, "utilities", -15),
            ("Starbucks", 6.50, "food", -1),
            ("Movie Tickets", 32.00, "entertainment", -8),
            ("Spotify", 9.99, "subscriptions", -12),
            ("Trader Joe's", 95.00, "food", -4),
        ]
        for name, amount, cat_id, days in sample:
            await db.expenses.insert_one({
                "user_id": admin_id, "name": name, "amount": amount,
                "category_id": cat_id, "date": (now + timedelta(days=days)).isoformat(),
                "note": None, "is_ai_categorized": True, "created_at": now.isoformat()
            })

        for g_name, target, current, days_ahead, priority in [
            ("Emergency Fund", 10000, 500, 365, 1),
            ("New Car", 25000, 2000, 730, 2),
            ("Vacation Japan", 5000, 1500, 180, 2),
        ]:
            await db.goals.insert_one({
                "user_id": admin_id, "name": g_name, "target_amount": float(target),
                "current_amount": float(current),
                "target_date": (now + timedelta(days=days_ahead)).isoformat()[:10],
                "priority": priority, "note": None, "created_at": now.isoformat()
            })

        logger.info(f"Admin seeded: {admin_email}")

    os.makedirs("/app/memory", exist_ok=True)
    with open("/app/memory/test_credentials.md", "w") as f:
        f.write(f"""# FinWise Test Credentials

## Admin User
- Email: {admin_email}
- Password: {admin_password}
- Role: admin
- Onboarding: completed
- Monthly Income: $5,000
- Sample Data: expenses, budget categories, goals

## Auth Endpoints
- POST /api/auth/register
- POST /api/auth/login
- GET /api/auth/me

## Key Endpoints
- GET/POST /api/expenses
- GET/POST /api/budget/categories
- GET/POST /api/goals
- POST /api/goals/{{id}}/contribute
- GET /api/reports/overview
- GET /api/reports/monthly
- GET /api/ai/recommendations
- POST /api/ai/categorize
- POST /api/user/onboarding
""")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
