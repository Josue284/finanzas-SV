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
    group_id: Optional[str] = None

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
    category_id: str = "other"
    frequency: str = "monthly"  # monthly, weekly, yearly
    day_of_month: int = 1       # para monthly/yearly (1-31)
    day_of_week: int = 0        # para weekly (0=lunes, 6=domingo)
    month: int = 1              # para yearly (1-12)
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    alert_days_before: int = 2
    note: Optional[str] = None
    active: bool = True

class RecurringPaymentUpdate(BaseModel):
    name: Optional[str] = None
    amount: Optional[float] = None
    category_id: Optional[str] = None
    frequency: Optional[str] = None
    day_of_month: Optional[int] = None
    day_of_week: Optional[int] = None
    month: Optional[int] = None
    end_date: Optional[str] = None
    alert_days_before: Optional[int] = None
    note: Optional[str] = None
    active: Optional[bool] = None

class GroupCreate(BaseModel):
    name: str
    description: Optional[str] = None

class GroupUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None

class GroupJoin(BaseModel):
    invite_code: str

class GroupRoleUpdate(BaseModel):
    role: str  # admin | editor | viewer

VALID_ROLES = {"admin", "editor", "viewer"}
WRITE_ROLES = {"admin", "editor"}


def gen_invite_code(length: int = 6) -> str:
    import string, random
    chars = string.ascii_uppercase + string.digits
    chars = chars.replace("O", "").replace("0", "").replace("I", "").replace("1", "")  # evitar confusiones
    return "".join(random.choice(chars) for _ in range(length))


async def get_user_role_in_group(user_id: str, group_id: str) -> Optional[str]:
    """Devuelve 'admin'|'editor'|'viewer' o None si no es miembro activo."""
    try:
        member = await db.group_members.find_one({
            "group_id": group_id, "user_id": user_id, "status": "active"
        })
        return member.get("role") if member else None
    except Exception:
        return None


async def require_group_access(user_id: str, group_id: Optional[str], write: bool = False) -> Optional[str]:
    """Si group_id está presente verifica que el usuario tenga acceso. Devuelve el rol."""
    if not group_id:
        return None
    role = await get_user_role_in_group(user_id, group_id)
    if not role:
        raise HTTPException(403, "No tienes acceso a este grupo")
    if write and role not in WRITE_ROLES:
        raise HTTPException(403, "Solo administradores y editores pueden modificar")
    return role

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
                       group_id: Optional[str] = Query(None),
                       current_user: Dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    m, y = month or now.month, year or now.year
    start, end = month_range(y, m)
    if group_id:
        await require_group_access(current_user["id"], group_id, write=False)
        query: Dict = {"group_id": group_id, "date": {"$gte": start, "$lt": end}}
    else:
        # Personal: gastos sin group_id (o que pertenezcan al usuario sin grupo)
        query = {"user_id": current_user["id"], "group_id": None, "date": {"$gte": start, "$lt": end}}
    if category_id:
        query["category_id"] = category_id
    expenses = await db.expenses.find(query).sort("date", -1).to_list(limit)
    # Cargar nombres de creadores para gastos de grupo
    creator_names: Dict[str, str] = {}
    if group_id and expenses:
        creator_ids = list({e.get("created_by_user_id") or e.get("user_id") for e in expenses if (e.get("created_by_user_id") or e.get("user_id"))})
        users = await db.users.find({"_id": {"$in": [ObjectId(cid) for cid in creator_ids]}}).to_list(len(creator_ids))
        creator_names = {str(u["_id"]): u.get("name", "Usuario") for u in users}
    out = []
    for e in expenses:
        creator_id = e.get("created_by_user_id") or e.get("user_id")
        out.append({
            "id": str(e["_id"]), "name": e["name"], "amount": e["amount"],
            "category_id": e["category_id"], "date": e["date"],
            "note": e.get("note"), "is_ai_categorized": e.get("is_ai_categorized", False),
            "group_id": e.get("group_id"),
            "created_by_user_id": creator_id,
            "created_by_name": creator_names.get(creator_id) if group_id else None,
            "is_mine": creator_id == current_user["id"],
        })
    return out

@expense_router.post("")
async def create_expense(data: ExpenseCreate, current_user: Dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    expense_date = data.date or now.isoformat()
    # Si se envía group_id, validar permisos de escritura
    if data.group_id:
        await require_group_access(current_user["id"], data.group_id, write=True)
    doc = {
        "user_id": current_user["id"],
        "created_by_user_id": current_user["id"],
        "group_id": data.group_id,
        "name": data.name, "amount": data.amount,
        "category_id": data.category_id, "date": expense_date,
        "note": data.note, "is_ai_categorized": data.is_ai_categorized,
        "created_at": now.isoformat()
    }
    result = await db.expenses.insert_one(doc)
    doc["id"] = str(result.inserted_id)
    doc.pop("_id", None)
    doc.pop("user_id", None)
    # Notificación de presupuesto solo en modo personal
    if not data.group_id:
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
    # Buscar el gasto y verificar permisos
    exp = await db.expenses.find_one({"_id": ObjectId(expense_id)})
    if not exp:
        raise HTTPException(404, "Gasto no encontrado")
    if exp.get("group_id"):
        await require_group_access(current_user["id"], exp["group_id"], write=True)
    elif exp.get("user_id") != current_user["id"]:
        raise HTTPException(403, "No tienes permisos sobre este gasto")
    update = {k: v for k, v in data.items() if k in {"name", "amount", "category_id", "date", "note"}}
    await db.expenses.update_one({"_id": ObjectId(expense_id)}, {"$set": update})
    if "category_id" in update or "amount" in update or "date" in update:
        exp2 = await db.expenses.find_one({"_id": ObjectId(expense_id)})
        if exp2 and not exp2.get("group_id"):
            try:
                d_str = exp2.get("date") or datetime.now(timezone.utc).isoformat()
                d = datetime.fromisoformat(d_str.replace("Z", "+00:00")) if isinstance(d_str, str) else datetime.now(timezone.utc)
                await check_budget_and_notify(current_user["id"], exp2["category_id"], d.month, d.year)
            except Exception as e:
                logger.warning(f"check_budget_and_notify (update) falló: {e}")
    return {"message": "Updated"}

@expense_router.delete("/{expense_id}")
async def delete_expense(expense_id: str, current_user: Dict = Depends(get_current_user)):
    exp = await db.expenses.find_one({"_id": ObjectId(expense_id)})
    if not exp:
        raise HTTPException(404, "Gasto no encontrado")
    if exp.get("group_id"):
        # Editores y admins del grupo pueden eliminar
        await require_group_access(current_user["id"], exp["group_id"], write=True)
    elif exp.get("user_id") != current_user["id"]:
        raise HTTPException(403, "No tienes permisos")
    await db.expenses.delete_one({"_id": ObjectId(expense_id)})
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

# ====== CALENDAR / RECURRING PAYMENTS ======

calendar_router = APIRouter(prefix="/calendar")


def _last_day_of_month(year: int, month: int) -> int:
    if month == 12: return 31
    next_first = datetime(year if month < 12 else year + 1, month + 1, 1)
    return (next_first - timedelta(days=1)).day


def get_payment_dates_in_month(rp: Dict, year: int, month: int) -> List[str]:
    """Devuelve las fechas (YYYY-MM-DD) en las que se pagaría rp dentro de [year, month]."""
    if not rp.get("active", True):
        return []
    freq = rp.get("frequency", "monthly")
    start = rp.get("start_date")
    end = rp.get("end_date")
    try:
        start_dt = datetime.fromisoformat(start.replace("Z", "+00:00")) if start else None
    except Exception:
        start_dt = None
    try:
        end_dt = datetime.fromisoformat(end.replace("Z", "+00:00")) if end else None
    except Exception:
        end_dt = None

    last_day = _last_day_of_month(year, month)
    dates: List[str] = []

    def _normalize(dt: Optional[datetime]) -> Optional[datetime]:
        if dt is None:
            return None
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)

    start_dt = _normalize(start_dt)
    end_dt = _normalize(end_dt)

    if freq == "monthly":
        day = max(1, min(int(rp.get("day_of_month", 1)), last_day))
        d = datetime(year, month, day, tzinfo=timezone.utc)
        if (not start_dt or d >= start_dt) and (not end_dt or d <= end_dt):
            dates.append(d.strftime("%Y-%m-%d"))
    elif freq == "yearly":
        if int(rp.get("month", 1)) == month:
            day = max(1, min(int(rp.get("day_of_month", 1)), last_day))
            d = datetime(year, month, day, tzinfo=timezone.utc)
            if (not start_dt or d >= start_dt) and (not end_dt or d <= end_dt):
                dates.append(d.strftime("%Y-%m-%d"))
    elif freq == "weekly":
        target_dow = int(rp.get("day_of_week", 0))  # 0=lunes
        first = datetime(year, month, 1, tzinfo=timezone.utc)
        offset = (target_dow - first.weekday()) % 7
        d = first + timedelta(days=offset)
        while d.month == month:
            if (not start_dt or d >= start_dt) and (not end_dt or d <= end_dt):
                dates.append(d.strftime("%Y-%m-%d"))
            d += timedelta(days=7)
    return dates


def get_next_due_date(rp: Dict, from_date: datetime) -> Optional[datetime]:
    """Calcula la próxima fecha de pago a partir de from_date (incluyente)."""
    if not rp.get("active", True):
        return None
    freq = rp.get("frequency", "monthly")
    end = rp.get("end_date")
    try:
        end_dt = datetime.fromisoformat(end.replace("Z", "+00:00")) if end else None
    except Exception:
        end_dt = None

    if freq == "monthly":
        day = int(rp.get("day_of_month", 1))
        y, m = from_date.year, from_date.month
        last_day = _last_day_of_month(y, m)
        d = datetime(y, m, min(day, last_day), tzinfo=timezone.utc)
        if d < from_date:
            ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
            ld = _last_day_of_month(ny, nm)
            d = datetime(ny, nm, min(day, ld), tzinfo=timezone.utc)
    elif freq == "yearly":
        target_m = int(rp.get("month", 1))
        day = int(rp.get("day_of_month", 1))
        y = from_date.year
        last_day = _last_day_of_month(y, target_m)
        d = datetime(y, target_m, min(day, last_day), tzinfo=timezone.utc)
        if d < from_date:
            y += 1
            last_day = _last_day_of_month(y, target_m)
            d = datetime(y, target_m, min(day, last_day), tzinfo=timezone.utc)
    elif freq == "weekly":
        target_dow = int(rp.get("day_of_week", 0))
        offset = (target_dow - from_date.weekday()) % 7
        d = (from_date + timedelta(days=offset)).replace(hour=0, minute=0, second=0, microsecond=0)
    else:
        return None

    if end_dt and d > end_dt:
        return None
    return d


@calendar_router.get("/recurring")
async def list_recurring(current_user: Dict = Depends(get_current_user)):
    items = await db.recurring_payments.find({"user_id": current_user["id"]}).sort("created_at", -1).to_list(200)
    return [{
        "id": str(it["_id"]),
        "name": it["name"], "amount": it["amount"],
        "category_id": it.get("category_id", "other"),
        "frequency": it.get("frequency", "monthly"),
        "day_of_month": it.get("day_of_month", 1),
        "day_of_week": it.get("day_of_week", 0),
        "month": it.get("month", 1),
        "start_date": it.get("start_date"),
        "end_date": it.get("end_date"),
        "alert_days_before": it.get("alert_days_before", 2),
        "note": it.get("note"),
        "active": it.get("active", True),
    } for it in items]


@calendar_router.post("/recurring")
async def create_recurring(data: RecurringPaymentCreate, current_user: Dict = Depends(get_current_user)):
    if data.amount <= 0:
        raise HTTPException(400, "Monto debe ser mayor a 0")
    if data.frequency not in {"monthly", "weekly", "yearly"}:
        raise HTTPException(400, "Frecuencia inválida")
    now = datetime.now(timezone.utc)
    doc = {"user_id": current_user["id"], **data.model_dump(), "created_at": now.isoformat()}
    if not doc.get("start_date"):
        # Normalizar a inicio del día para que el pago sea visible si se crea el mismo día
        doc["start_date"] = now.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    result = await db.recurring_payments.insert_one(doc)
    doc["id"] = str(result.inserted_id)
    doc.pop("_id", None); doc.pop("user_id", None)
    return doc


@calendar_router.put("/recurring/{rp_id}")
async def update_recurring(rp_id: str, data: RecurringPaymentUpdate, current_user: Dict = Depends(get_current_user)):
    update = {k: v for k, v in data.model_dump(exclude_none=True).items()}
    if not update:
        return {"message": "ok"}
    await db.recurring_payments.update_one({"_id": ObjectId(rp_id), "user_id": current_user["id"]}, {"$set": update})
    return {"message": "Updated"}


@calendar_router.delete("/recurring/{rp_id}")
async def delete_recurring(rp_id: str, current_user: Dict = Depends(get_current_user)):
    await db.recurring_payments.delete_one({"_id": ObjectId(rp_id), "user_id": current_user["id"]})
    return {"message": "Deleted"}


@calendar_router.get("/month")
async def calendar_month(month: Optional[int] = Query(None), year: Optional[int] = Query(None),
                          current_user: Dict = Depends(get_current_user)):
    """Devuelve días del mes con sus pagos + total del mes + impacto en presupuesto."""
    now = datetime.now(timezone.utc)
    m, y = month or now.month, year or now.year
    rps = await db.recurring_payments.find({"user_id": current_user["id"], "active": True}).to_list(200)
    days_map: Dict[str, List[Dict]] = {}
    total = 0.0
    by_category: Dict[str, float] = {}
    for rp in rps:
        dates = get_payment_dates_in_month(rp, y, m)
        for d in dates:
            entry = {
                "id": str(rp["_id"]),
                "name": rp["name"],
                "amount": rp["amount"],
                "category_id": rp.get("category_id", "other"),
                "frequency": rp.get("frequency", "monthly"),
                "alert_days_before": rp.get("alert_days_before", 2),
            }
            days_map.setdefault(d, []).append(entry)
            total += float(rp["amount"])
            by_category[rp.get("category_id", "other")] = by_category.get(rp.get("category_id", "other"), 0) + float(rp["amount"])

    income = await get_user_income(current_user["id"])
    days = [{"date": k, "total": round(sum(p["amount"] for p in v), 2), "payments": v} for k, v in sorted(days_map.items())]
    return {
        "month": m, "year": y,
        "total_recurring": round(total, 2),
        "monthly_income": round(income, 2),
        "remaining_after_recurring": round(max(income - total, 0), 2),
        "is_critical": total > income,
        "by_category": [{"category_id": k, "total": round(v, 2)} for k, v in sorted(by_category.items(), key=lambda x: -x[1])],
        "days": days,
    }


@calendar_router.get("/upcoming")
async def upcoming_payments(days: int = Query(30), current_user: Dict = Depends(get_current_user)):
    """Próximos pagos en los siguientes `days` días + verifica saldo."""
    now = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    horizon = now + timedelta(days=days)
    rps = await db.recurring_payments.find({"user_id": current_user["id"], "active": True}).to_list(200)
    out: List[Dict] = []
    for rp in rps:
        # Recorre próximas ocurrencias dentro del horizonte
        d = get_next_due_date(rp, now)
        guard = 0
        while d and d <= horizon and guard < 60:
            days_until = (d - now).days
            out.append({
                "id": str(rp["_id"]),
                "name": rp["name"], "amount": rp["amount"],
                "category_id": rp.get("category_id", "other"),
                "frequency": rp.get("frequency", "monthly"),
                "due_date": d.strftime("%Y-%m-%d"),
                "days_until": days_until,
                "alert_days_before": rp.get("alert_days_before", 2),
                "should_alert": days_until <= rp.get("alert_days_before", 2),
            })
            # avanzar
            if rp.get("frequency") == "weekly":
                d = d + timedelta(days=7)
            elif rp.get("frequency") == "monthly":
                d = get_next_due_date(rp, d + timedelta(days=1))
            else:  # yearly
                break
            guard += 1
    out.sort(key=lambda x: x["due_date"])

    # Verificar saldo: ingreso - gastado mes - pagos pendientes este mes
    income = await get_user_income(current_user["id"])
    start, end = month_range(now.year, now.month)
    agg = await db.expenses.aggregate([
        {"$match": {"user_id": current_user["id"], "date": {"$gte": start, "$lt": end}}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}}}
    ]).to_list(1)
    spent = float(agg[0]["total"]) if agg else 0.0
    pending_this_month = sum(p["amount"] for p in out if p["due_date"][:7] == now.strftime("%Y-%m"))
    available = income - spent - pending_this_month

    # Disparar notificaciones para pagos en alerta (dedup por día)
    for p in out:
        if p["should_alert"] and p["days_until"] >= 0:
            await _notify_recurring_alert(current_user["id"], p, available)

    return {
        "items": out,
        "total_pending_this_month": round(pending_this_month, 2),
        "monthly_income": round(income, 2),
        "spent_this_month": round(spent, 2),
        "available_after_pending": round(available, 2),
        "balance_warning": available < 0,
    }


async def _notify_recurring_alert(user_id: str, payment: Dict, available_after: float):
    """Crea notificación pre-pago si no existe en últimas 24h."""
    now = datetime.now(timezone.utc)
    # ID único por día y pago
    notif_key = f"recurring_due_{payment['id']}_{payment['due_date']}"
    existing = await db.notifications.find_one({
        "user_id": user_id, "dedupe_key": notif_key,
        "created_at": {"$gte": (now - timedelta(hours=24)).isoformat()},
    })
    if existing:
        return
    days_until = payment["days_until"]
    when_text = "hoy" if days_until == 0 else f"en {days_until} día{'s' if days_until > 1 else ''}"
    insufficient = available_after < payment["amount"]
    if insufficient:
        title = f"Saldo insuficiente: {payment['name']}"
        msg = f"Pago de ${payment['amount']:.0f} {when_text}. Disponible: ${max(available_after,0):.0f}"
        ntype = "balance_warning"
    else:
        title = f"Pago próximo: {payment['name']}"
        msg = f"Se debita ${payment['amount']:.0f} {when_text}"
        ntype = "recurring_due"
    await db.notifications.insert_one({
        "user_id": user_id, "type": ntype, "title": title, "message": msg,
        "category_id": payment.get("category_id"),
        "emoji": "⚠️" if insufficient else "📅",
        "dedupe_key": notif_key,
        "read": False, "created_at": now.isoformat(),
    })


# ====== SHARED GROUPS ======

groups_router = APIRouter(prefix="/groups")


async def _group_with_members(group: Dict, current_user_id: str) -> Dict:
    members = await db.group_members.find({"group_id": str(group["_id"]), "status": "active"}).to_list(50)
    member_user_ids = [m["user_id"] for m in members]
    users = await db.users.find({"_id": {"$in": [ObjectId(uid) for uid in member_user_ids]}}).to_list(50)
    users_map = {str(u["_id"]): u for u in users}
    members_out = []
    my_role = None
    for m in members:
        u = users_map.get(m["user_id"])
        members_out.append({
            "user_id": m["user_id"],
            "name": (u or {}).get("name", "Usuario"),
            "email": (u or {}).get("email", ""),
            "role": m["role"],
            "joined_at": m.get("joined_at"),
            "is_owner": m["user_id"] == group["owner_id"],
        })
        if m["user_id"] == current_user_id:
            my_role = m["role"]
    return {
        "id": str(group["_id"]),
        "name": group["name"],
        "description": group.get("description"),
        "owner_id": group["owner_id"],
        "invite_code": group.get("invite_code"),
        "created_at": group.get("created_at"),
        "members": members_out,
        "members_count": len(members_out),
        "my_role": my_role,
        "is_owner": group["owner_id"] == current_user_id,
    }


@groups_router.post("")
async def create_group(data: GroupCreate, current_user: Dict = Depends(get_current_user)):
    if not data.name.strip():
        raise HTTPException(400, "Nombre requerido")
    now = datetime.now(timezone.utc).isoformat()
    # Generar código único
    invite_code = gen_invite_code()
    while await db.shared_groups.find_one({"invite_code": invite_code}):
        invite_code = gen_invite_code()
    doc = {
        "name": data.name.strip(),
        "description": (data.description or "").strip() or None,
        "owner_id": current_user["id"],
        "invite_code": invite_code,
        "created_at": now,
    }
    res = await db.shared_groups.insert_one(doc)
    gid = str(res.inserted_id)
    await db.group_members.insert_one({
        "group_id": gid, "user_id": current_user["id"],
        "role": "admin", "status": "active", "joined_at": now,
    })
    group = await db.shared_groups.find_one({"_id": res.inserted_id})
    return await _group_with_members(group, current_user["id"])


@groups_router.get("")
async def list_my_groups(current_user: Dict = Depends(get_current_user)):
    memberships = await db.group_members.find({"user_id": current_user["id"], "status": "active"}).to_list(50)
    if not memberships:
        return []
    group_ids = [ObjectId(m["group_id"]) for m in memberships]
    groups = await db.shared_groups.find({"_id": {"$in": group_ids}}).to_list(50)
    out = []
    for g in groups:
        out.append(await _group_with_members(g, current_user["id"]))
    return out


@groups_router.get("/{group_id}")
async def get_group(group_id: str, current_user: Dict = Depends(get_current_user)):
    role = await get_user_role_in_group(current_user["id"], group_id)
    if not role:
        raise HTTPException(403, "No tienes acceso a este grupo")
    group = await db.shared_groups.find_one({"_id": ObjectId(group_id)})
    if not group:
        raise HTTPException(404, "Grupo no encontrado")
    return await _group_with_members(group, current_user["id"])


@groups_router.put("/{group_id}")
async def update_group(group_id: str, data: GroupUpdate, current_user: Dict = Depends(get_current_user)):
    role = await get_user_role_in_group(current_user["id"], group_id)
    if role != "admin":
        raise HTTPException(403, "Solo administradores pueden editar el grupo")
    update = {k: v for k, v in data.model_dump(exclude_none=True).items()}
    if update:
        await db.shared_groups.update_one({"_id": ObjectId(group_id)}, {"$set": update})
    return {"message": "ok"}


@groups_router.delete("/{group_id}")
async def delete_group(group_id: str, current_user: Dict = Depends(get_current_user)):
    group = await db.shared_groups.find_one({"_id": ObjectId(group_id)})
    if not group:
        raise HTTPException(404, "Grupo no encontrado")
    if group["owner_id"] != current_user["id"]:
        raise HTTPException(403, "Solo el dueño puede eliminar el grupo")
    # Eliminar grupo, miembros y datos asociados (gastos/presupuestos/metas con group_id)
    await db.shared_groups.delete_one({"_id": ObjectId(group_id)})
    await db.group_members.delete_many({"group_id": group_id})
    await db.expenses.delete_many({"group_id": group_id})
    await db.budget_categories.delete_many({"group_id": group_id})
    await db.goals.delete_many({"group_id": group_id})
    return {"message": "Grupo eliminado"}


@groups_router.post("/{group_id}/regenerate-code")
async def regenerate_invite_code(group_id: str, current_user: Dict = Depends(get_current_user)):
    role = await get_user_role_in_group(current_user["id"], group_id)
    if role != "admin":
        raise HTTPException(403, "Solo administradores")
    new_code = gen_invite_code()
    while await db.shared_groups.find_one({"invite_code": new_code}):
        new_code = gen_invite_code()
    await db.shared_groups.update_one({"_id": ObjectId(group_id)}, {"$set": {"invite_code": new_code}})
    return {"invite_code": new_code}


@groups_router.post("/join")
async def join_group(data: GroupJoin, current_user: Dict = Depends(get_current_user)):
    code = data.invite_code.strip().upper()
    if not code:
        raise HTTPException(400, "Código requerido")
    group = await db.shared_groups.find_one({"invite_code": code})
    if not group:
        raise HTTPException(404, "Código inválido o expirado")
    gid = str(group["_id"])
    existing = await db.group_members.find_one({"group_id": gid, "user_id": current_user["id"]})
    if existing and existing.get("status") == "active":
        raise HTTPException(400, "Ya eres miembro de este grupo")
    now = datetime.now(timezone.utc).isoformat()
    if existing:
        await db.group_members.update_one(
            {"_id": existing["_id"]},
            {"$set": {"role": "viewer", "status": "active", "joined_at": now}}
        )
    else:
        await db.group_members.insert_one({
            "group_id": gid, "user_id": current_user["id"],
            "role": "viewer", "status": "active", "joined_at": now,
        })
    return await _group_with_members(group, current_user["id"])


@groups_router.put("/{group_id}/members/{user_id}")
async def update_member_role(group_id: str, user_id: str, data: GroupRoleUpdate,
                              current_user: Dict = Depends(get_current_user)):
    my_role = await get_user_role_in_group(current_user["id"], group_id)
    if my_role != "admin":
        raise HTTPException(403, "Solo administradores")
    if data.role not in VALID_ROLES:
        raise HTTPException(400, "Rol inválido")
    group = await db.shared_groups.find_one({"_id": ObjectId(group_id)})
    if not group:
        raise HTTPException(404, "Grupo no encontrado")
    if user_id == group["owner_id"] and data.role != "admin":
        raise HTTPException(400, "El dueño debe ser admin")
    res = await db.group_members.update_one(
        {"group_id": group_id, "user_id": user_id, "status": "active"},
        {"$set": {"role": data.role}}
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Miembro no encontrado")
    return {"message": "ok"}


@groups_router.delete("/{group_id}/members/{user_id}")
async def remove_member(group_id: str, user_id: str, current_user: Dict = Depends(get_current_user)):
    my_role = await get_user_role_in_group(current_user["id"], group_id)
    group = await db.shared_groups.find_one({"_id": ObjectId(group_id)})
    if not group:
        raise HTTPException(404, "Grupo no encontrado")
    # Permitir auto-remoción O admin removiendo a otro
    if user_id != current_user["id"] and my_role != "admin":
        raise HTTPException(403, "No tienes permisos")
    if user_id == group["owner_id"]:
        raise HTTPException(400, "El dueño no puede salir del grupo. Elimínalo en su lugar.")
    await db.group_members.delete_one({"group_id": group_id, "user_id": user_id})
    return {"message": "Miembro removido"}


# ====== REGISTER ROUTERS ======

api_router.include_router(auth_router)
api_router.include_router(user_router)
api_router.include_router(budget_router)
api_router.include_router(expense_router)
api_router.include_router(goal_router)
api_router.include_router(reports_router)
api_router.include_router(ai_router)
api_router.include_router(notif_router)
api_router.include_router(calendar_router)
api_router.include_router(groups_router)
app.include_router(api_router)

# ====== STARTUP ======

@app.on_event("startup")
async def startup_event():
    await db.users.create_index("email", unique=True)
    await db.expenses.create_index([("user_id", 1), ("date", -1)])
    await db.budget_categories.create_index([("user_id", 1), ("month", 1), ("year", 1)])
    await db.goals.create_index([("user_id", 1)])
    await db.notifications.create_index([("user_id", 1), ("created_at", -1)])
    await db.notifications.create_index([("user_id", 1), ("dedupe_key", 1)])
    await db.push_tokens.create_index([("user_id", 1), ("token", 1)], unique=True)
    await db.recurring_payments.create_index([("user_id", 1), ("active", 1)])
    await db.shared_groups.create_index("invite_code", unique=True)
    await db.group_members.create_index([("group_id", 1), ("user_id", 1)], unique=True)
    await db.group_members.create_index([("user_id", 1), ("status", 1)])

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
