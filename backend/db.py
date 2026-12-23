"""
db.py - where FinTwin stores everything.

SQLite for now: a single file, nothing to install. Later we move to
PostgreSQL (Supabase) with the same tables, so the rest of the code
barely changes.
"""
import os
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("FINTWIN_DB", ROOT / "data" / "fintwin.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transactions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date        TEXT    NOT NULL,                  -- YYYY-MM-DD
    description TEXT    NOT NULL,
    amount      REAL    NOT NULL CHECK (amount > 0),
    type        TEXT    NOT NULL CHECK (type IN ('income', 'expense')),
    category    TEXT    NOT NULL DEFAULT 'Other',
    source      TEXT    NOT NULL DEFAULT 'manual', -- manual | csv | sms
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_transactions_user_date
    ON transactions (user_id, date);

CREATE TABLE IF NOT EXISTS upcoming_payments (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    payment     TEXT    NOT NULL,
    amount      REAL    NOT NULL CHECK (amount > 0),
    due         TEXT    NOT NULL,                  -- YYYY-MM-DD
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
"""


def connect(path=None):
    """Open the database (creating the tables the first time)."""
    path = Path(path or DB_PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row          # rows behave like dicts
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)
    return conn
