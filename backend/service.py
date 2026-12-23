"""
service.py - everything FinTwin can do, as plain Python functions.

main.py (the web API) is a thin layer on top of these. Keeping the logic
here makes it easy to test, and easy to reuse when the mobile app arrives.
All the money math still lives in twin.py.
"""
import io
from datetime import date, datetime

import numpy as np
import pandas as pd

import twin
from backend.sms import parse_bank_sms

INCOME_WORDS = {"income", "credit", "salary"}
EXPENSE_WORDS = {"expense", "debit", "spending"}


class NotFound(Exception):
    pass


def clean(obj):
    """Make results safe to send as JSON (no numpy or pandas types)."""
    if isinstance(obj, dict):
        return {str(k): clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, np.floating):
        return None if np.isnan(obj) else float(obj)
    if isinstance(obj, (pd.Timestamp, datetime)):
        return obj.date().isoformat()
    if isinstance(obj, date):
        return obj.isoformat()
    if isinstance(obj, (pd.Series, pd.DataFrame)):
        return clean(obj.to_dict())
    return obj


# ------------------------------------------------------------------
# Users
# ------------------------------------------------------------------

def create_user(conn, name):
    name = (name or "").strip()
    if not name:
        raise ValueError("Name can't be empty.")
    cur = conn.execute("INSERT INTO users (name) VALUES (?)", (name[:60],))
    conn.commit()
    return get_user(conn, cur.lastrowid)


def get_user(conn, user_id):
    row = conn.execute(
        "SELECT id, name, created_at FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    if row is None:
        raise NotFound(f"User {user_id} not found.")
    return dict(row)


# ------------------------------------------------------------------
# Reading a user's money into the twin
# ------------------------------------------------------------------

def _frame(conn, user_id):
    rows = conn.execute(
        "SELECT date, description, amount, type, category FROM transactions "
        "WHERE user_id = ? ORDER BY date, id", (user_id,)
    ).fetchall()
    df = pd.DataFrame([dict(r) for r in rows],
                      columns=["date", "description", "amount", "type", "category"])
    df["date"] = pd.to_datetime(df["date"])
    return df


def _state(conn, user_id, today=None):
    get_user(conn, user_id)
    df = _frame(conn, user_id)
    if df.empty:
        return None
    return twin.build_state(df, today=today or date.today())


# ------------------------------------------------------------------
# Transactions
# ------------------------------------------------------------------

def list_transactions(conn, user_id, limit=200):
    get_user(conn, user_id)
    rows = conn.execute(
        "SELECT id, date, description, amount, type, category, source "
        "FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT ?",
        (user_id, int(limit)),
    ).fetchall()
    return [dict(r) for r in rows]


def add_transaction(conn, user_id, description, amount, type="expense",
                    category=None, when=None, source="manual", today=None,
                    lang="English"):
    """Save a transaction. For this month's spending, also returns the
    alert the twin would send as a notification."""
    get_user(conn, user_id)
    if type not in ("income", "expense"):
        raise ValueError("type must be 'income' or 'expense'.")
    amount = float(amount)
    if not amount > 0:
        raise ValueError("amount must be more than 0.")
    description = (description or "").strip()[:100] or (
        "Payment" if type == "expense" else "Income")
    today = today or date.today()
    when = when or today

    state = _state(conn, user_id, today=today)
    alert = None
    if type == "expense":
        category = category or twin.guess_category(state, description)
        is_this_month = (state is not None and state["in_progress"]
                         and pd.Timestamp(when).to_period("M") == state["current_month"])
        if is_this_month:
            alert = twin.transaction_alert(
                state, amount, description,
                upcoming=list_upcoming(conn, user_id),
                category=category, lang=lang,
            )
    else:
        category = category or "Income"

    cur = conn.execute(
        "INSERT INTO transactions (user_id, date, description, amount, type, category, source) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user_id, pd.Timestamp(when).date().isoformat(), description, amount,
         type, category[:40], source),
    )
    conn.commit()
    tx = dict(conn.execute(
        "SELECT id, date, description, amount, type, category, source "
        "FROM transactions WHERE id = ?", (cur.lastrowid,)).fetchone())
    return clean({"transaction": tx, "alert": alert})


def delete_transaction(conn, user_id, tx_id):
    cur = conn.execute("DELETE FROM transactions WHERE id = ? AND user_id = ?",
                       (tx_id, user_id))
    conn.commit()
    if cur.rowcount == 0:
        raise NotFound(f"Transaction {tx_id} not found.")


def import_csv(conn, user_id, data):
    """Import a CSV with date, description, amount, type, category."""
    get_user(conn, user_id)
    try:
        df = pd.read_csv(io.BytesIO(data))
    except Exception as e:
        raise ValueError(f"Couldn't read that CSV: {e}")
    df.columns = [str(c).strip().lower() for c in df.columns]
    df = df.rename(columns={"transaction_date": "date", "details": "description",
                            "transaction_type": "type"})
    missing = {"date", "amount", "type"} - set(df.columns)
    if missing:
        raise ValueError(f"CSV is missing column(s): {', '.join(sorted(missing))}")

    df["amount"] = pd.to_numeric(df["amount"], errors="coerce").abs()
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    kind = df["type"].astype(str).str.strip().str.lower()
    df["type"] = np.where(kind.isin(INCOME_WORDS), "income",
                          np.where(kind.isin(EXPENSE_WORDS), "expense", None))
    if "description" not in df.columns:
        df["description"] = "Transaction"
    if "category" not in df.columns:
        df["category"] = np.where(df["type"] == "income", "Income", "Other")

    good = df.dropna(subset=["date", "amount", "type"])
    good = good[good["amount"] > 0]
    rows = [
        (user_id, r.date.date().isoformat(), str(r.description)[:100] or "Transaction",
         float(r.amount), r.type, str(r.category)[:40] or "Other", "csv")
        for r in good.itertuples()
    ]
    conn.executemany(
        "INSERT INTO transactions (user_id, date, description, amount, type, category, source) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)", rows)
    conn.commit()
    return {"imported": len(rows), "skipped": int(len(df) - len(rows))}


# ------------------------------------------------------------------
# Important upcoming payments (money the twin keeps aside)
# ------------------------------------------------------------------

def list_upcoming(conn, user_id):
    get_user(conn, user_id)
    rows = conn.execute(
        "SELECT id, payment, amount, due FROM upcoming_payments "
        "WHERE user_id = ? ORDER BY due, id", (user_id,)).fetchall()
    return [dict(r) for r in rows]


def add_upcoming(conn, user_id, payment, amount, due):
    get_user(conn, user_id)
    payment = (payment or "").strip()[:60]
    if not payment:
        raise ValueError("Payment name can't be empty.")
    if not float(amount) > 0:
        raise ValueError("amount must be more than 0.")
    cur = conn.execute(
        "INSERT INTO upcoming_payments (user_id, payment, amount, due) VALUES (?, ?, ?, ?)",
        (user_id, payment, float(amount), pd.Timestamp(due).date().isoformat()))
    conn.commit()
    return dict(conn.execute("SELECT id, payment, amount, due FROM upcoming_payments "
                             "WHERE id = ?", (cur.lastrowid,)).fetchone())


def delete_upcoming(conn, user_id, upcoming_id):
    cur = conn.execute("DELETE FROM upcoming_payments WHERE id = ? AND user_id = ?",
                       (upcoming_id, user_id))
    conn.commit()
    if cur.rowcount == 0:
        raise NotFound(f"Upcoming payment {upcoming_id} not found.")


# ------------------------------------------------------------------
# What the twin tells you
# ------------------------------------------------------------------

def safe_to_spend(conn, user_id, today=None, tone="Chill friend", lang="English"):
    state = _state(conn, user_id, today=today)
    if state is None or state["forecast"] is None:
        return {"available": False,
                "reason": "Add this month's transactions to see what's safe to spend."}
    facts = twin.safe_to_spend(state, list_upcoming(conn, user_id))
    return clean({
        "available": True,
        **facts,
        "text": twin.safe_to_spend_text(facts, tone, lang),
        "bills_spotted": twin.recurring_upcoming(state),
    })


def summary(conn, user_id, today=None, tone="Chill friend", lang="English"):
    state = _state(conn, user_id, today=today)
    if state is None:
        return {"has_data": False,
                "greeting": "Hi! Add your transactions or import a CSV to get started."}
    return clean({
        "has_data": True,
        "as_of": state["as_of"],
        "greeting": twin.greeting(state, tone, lang),
        "month": twin.month_facts(state),
        "breakdown": twin.money_breakdown(state)[0],
        "averages": {
            "monthly_income": round(state["avg_income"]),
            "monthly_spending": round(state["avg_spend"]),
            "monthly_savings": round(state["avg_savings"]),
            "months_of_data": state["months_of_data"],
        },
    })


def ask(conn, user_id, question, today=None, tone="Chill friend", lang="English",
        goal_item=None, goal_amount=None):
    """Answer a question in words + the numbers behind it. Rule-based for
    now; the AI wording from the prototype can be added on top later."""
    state = _state(conn, user_id, today=today)
    if state is None:
        return {"intent": "no_data", "facts": None,
                "reply": "Add some transactions first, then ask me anything."}

    parsed = twin.parse_question_rules(question or "")
    intent, amount = parsed["intent"], parsed["amount"]
    facts, reply = None, None

    if intent in ("monthly_cost", "purchase", "goal") and not amount:
        reply = "Tell me the amount too, like ₹2,000 per month or a ₹40,000 laptop 🙂"
    elif intent == "safe":
        facts = twin.safe_to_spend(state, list_upcoming(conn, user_id)) or {}
    elif intent == "monthly_cost":
        df = _frame(conn, user_id)
        balance = max(df.loc[df["type"] == "income", "amount"].sum()
                      - df.loc[df["type"] == "expense", "amount"].sum(), 0)
        facts, _ = twin.monthly_cost_check(state, amount, balance)
    elif intent == "goal":
        facts = twin.goal_plan(state, amount, parsed["item"])
    elif intent == "purchase":
        facts = twin.purchase_check(state, amount, parsed["item"],
                                    goal=goal_amount, goal_item=goal_item)
    elif intent == "breakdown":
        facts = twin.money_breakdown(state)[0]
    elif intent == "month":
        facts = twin.month_facts(state)
    else:
        reply = twin.reply_text(intent, {"amount": amount or 0}, tone, lang)

    if reply is None:
        reply = twin.reply_text(intent, facts, tone, lang)
    return clean({"intent": intent, "reply": reply, "facts": facts})


def ingest_sms(conn, user_id, text, today=None, lang="English"):
    """A bank SMS arrived on the phone: save it as a transaction and return
    the alert to show as a notification."""
    parsed = parse_bank_sms(text, today=today)
    if parsed is None:
        return {"understood": False,
                "message": "Not a completed payment (OTP, request, reminder or an "
                           "unknown format). Nothing was saved."}
    result = add_transaction(
        conn, user_id, parsed["description"], parsed["amount"], type=parsed["type"],
        when=parsed["date"], source="sms", today=today, lang=lang,
    )
    return {"understood": True, **result}
