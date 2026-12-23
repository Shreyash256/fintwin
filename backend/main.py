"""
main.py - FinTwin's web API (the server the Android app will talk to).

Run from the project folder:
    pip install -r requirements.txt
    uvicorn backend.main:app --reload
Then open http://127.0.0.1:8000/docs to try every endpoint in the browser.

NOTE: there is no login yet. Keep it on your own computer and use sample
data only, until login (e.g. Supabase Auth) is added.
"""
from datetime import date
from typing import Literal, Optional

from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend import db, service

app = FastAPI(
    title="FinTwin API",
    version="0.1.0",
    description="The AI money twin that warns students before they run short.",
)
app.add_middleware(  # lets the web app / mobile app call this server during development
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)

Tone = Literal["Chill friend", "Strict coach"]
Lang = Literal["English", "Hinglish"]


def get_conn():
    conn = db.connect()
    try:
        yield conn
    finally:
        conn.close()


def run(fn, *args, **kwargs):
    """Turn service errors into proper HTTP errors."""
    try:
        return fn(*args, **kwargs)
    except service.NotFound as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ------------------------------------------------------------------ request bodies

class UserIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)


class TransactionIn(BaseModel):
    description: str = Field(min_length=1, max_length=100)
    amount: float = Field(gt=0, le=10_000_000)
    type: Literal["income", "expense"] = "expense"
    category: Optional[str] = Field(default=None, max_length=40)
    date: Optional[date] = None


class UpcomingIn(BaseModel):
    payment: str = Field(min_length=1, max_length=60)
    amount: float = Field(gt=0, le=10_000_000)
    due: date


class SmsIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    goal_item: Optional[str] = Field(default=None, max_length=40)
    goal_amount: Optional[float] = Field(default=None, ge=0)


# ------------------------------------------------------------------ routes

@app.get("/")
def home():
    return {"name": "FinTwin API", "docs": "/docs"}


@app.post("/users")
def create_user(body: UserIn, conn=Depends(get_conn)):
    return run(service.create_user, conn, body.name)


@app.get("/users/{user_id}")
def get_user(user_id: int, conn=Depends(get_conn)):
    return run(service.get_user, conn, user_id)


@app.post("/users/{user_id}/import-csv")
def import_csv(user_id: int, file: UploadFile = File(...), conn=Depends(get_conn)):
    return run(service.import_csv, conn, user_id, file.file.read())


@app.get("/users/{user_id}/transactions")
def list_transactions(user_id: int, limit: int = Query(200, ge=1, le=1000), conn=Depends(get_conn)):
    return run(service.list_transactions, conn, user_id, limit)


@app.post("/users/{user_id}/transactions")
def add_transaction(user_id: int, body: TransactionIn, today: Optional[date] = None,
                    lang: Lang = "English", conn=Depends(get_conn)):
    """Save a transaction. For this month's spending, the response also has
    the `alert` the app should show as a notification."""
    return run(service.add_transaction, conn, user_id, body.description, body.amount,
               type=body.type, category=body.category, when=body.date, today=today, lang=lang)


@app.delete("/users/{user_id}/transactions/{tx_id}", status_code=204)
def delete_transaction(user_id: int, tx_id: int, conn=Depends(get_conn)):
    run(service.delete_transaction, conn, user_id, tx_id)


@app.post("/users/{user_id}/sms")
def ingest_sms(user_id: int, body: SmsIn, today: Optional[date] = None,
               lang: Lang = "English", conn=Depends(get_conn)):
    """The Android app sends each bank SMS here: saved + alert, or ignored."""
    return run(service.ingest_sms, conn, user_id, body.text, today=today, lang=lang)


@app.get("/users/{user_id}/upcoming")
def list_upcoming(user_id: int, conn=Depends(get_conn)):
    return run(service.list_upcoming, conn, user_id)


@app.post("/users/{user_id}/upcoming")
def add_upcoming(user_id: int, body: UpcomingIn, conn=Depends(get_conn)):
    return run(service.add_upcoming, conn, user_id, body.payment, body.amount, body.due)


@app.delete("/users/{user_id}/upcoming/{upcoming_id}", status_code=204)
def delete_upcoming(user_id: int, upcoming_id: int, conn=Depends(get_conn)):
    run(service.delete_upcoming, conn, user_id, upcoming_id)


@app.get("/users/{user_id}/safe-to-spend")
def safe_to_spend(user_id: int, today: Optional[date] = None, tone: Tone = "Chill friend",
                  lang: Lang = "English", conn=Depends(get_conn)):
    return run(service.safe_to_spend, conn, user_id, today=today, tone=tone, lang=lang)


@app.get("/users/{user_id}/summary")
def summary(user_id: int, today: Optional[date] = None, tone: Tone = "Chill friend",
            lang: Lang = "English", conn=Depends(get_conn)):
    return run(service.summary, conn, user_id, today=today, tone=tone, lang=lang)


@app.post("/users/{user_id}/ask")
def ask(user_id: int, body: AskIn, today: Optional[date] = None, tone: Tone = "Chill friend",
        lang: Lang = "English", conn=Depends(get_conn)):
    return run(service.ask, conn, user_id, body.question, today=today, tone=tone, lang=lang,
               goal_item=body.goal_item, goal_amount=body.goal_amount)
