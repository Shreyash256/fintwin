"""
sms.py - turns a bank SMS into a transaction.

Every Indian bank sends an SMS for each debit and credit. On Android, the
FinTwin app will read these (with the user's permission) and send the text
here. This file only understands the text; it never stores the SMS.

Banks word their SMS differently, so this is a best-effort reader: when it
isn't sure, it returns None instead of guessing.
"""
import re
from datetime import date

import pandas as pd

_AMOUNT = re.compile(r"(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)", re.I)
_DEBIT = re.compile(r"\b(debited|spent|sent|paid|withdrawn|purchase|debit)\b", re.I)
_CREDIT = re.compile(r"\b(credited|received|deposited|refund(?:ed)?)\b", re.I)

# Messages that mention money but are NOT a completed payment
_NOT_A_PAYMENT = re.compile(
    r"\botp\b|one[- ]time password|will be debited|is due|due on|due date|"
    r"\brequest(?:ed|ing)?\b|collect request|pre-?approved|\boffer\b|"
    r"\bemi of\b.*\bdue\b|failed|declined|reversed",
    re.I,
)

_PAYEE_END = r"(?=\s+(?:on|via|ref|upi|avl|avbl|bal|info|txn|\()|[.,;](?:\s|$)|\(|\s*$)"
_TO_PAYEE = re.compile(r"\b(?:to|at)\s+(?:vpa\s+)?([A-Za-z0-9@._/\-&' ]+?)" + _PAYEE_END, re.I)
_FROM_PAYEE = re.compile(r"\bfrom\s+(?:vpa\s+)?([A-Za-z0-9@._/\-&' ]+?)" + _PAYEE_END, re.I)
_BY_PAYEE = re.compile(r"\bby\s+(?:vpa\s+)?([A-Za-z0-9@._/\-&' ]+?)" + _PAYEE_END, re.I)

_DATE = re.compile(
    r"\b(\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[- ]?[A-Za-z]{3}[- ]?\d{2,4})\b"
)

_ACCOUNT_WORDS = re.compile(r"^(?:a/?c|account|your|bank|card|upi|imps|neft|the)\b", re.I)


def _clean_payee(text):
    p = re.sub(r"\s+", " ", text).strip(" .-")
    if not p or _ACCOUNT_WORDS.match(p) or re.fullmatch(r"[xX*]+\d+", p):
        return None
    return p[:60]


def parse_bank_sms(text, today=None):
    """Returns {'amount', 'type', 'description', 'date'} or None."""
    if not text or _NOT_A_PAYMENT.search(text):
        return None
    text = re.sub(r"\b(Mr|Mrs|Ms|Dr|M/s)\.\s*", r"\1 ", text)   # "Mr. Sharma" -> "Mr Sharma"

    amount_match = _AMOUNT.search(text)
    if not amount_match:
        return None
    try:
        amount = float(amount_match.group(1).replace(",", ""))
    except ValueError:
        return None
    if amount <= 0:
        return None

    # Debit or credit: whichever word comes FIRST describes your account
    # ("Your A/c is debited ... and credited to raj@ok" is a debit).
    debit, credit = _DEBIT.search(text), _CREDIT.search(text)
    if debit and (not credit or debit.start() < credit.start()):
        kind = "expense"
    elif credit:
        kind = "income"
    else:
        return None

    payee = None
    patterns = (_TO_PAYEE,) if kind == "expense" else (_FROM_PAYEE, _BY_PAYEE)
    for pattern in patterns:
        for m in pattern.finditer(text):
            payee = _clean_payee(m.group(1))
            if payee:
                break
        if payee:
            break

    when = today or date.today()
    date_match = _DATE.search(text)
    if date_match:
        raw = date_match.group(1)
        parsed = pd.to_datetime(raw, dayfirst=not re.match(r"\d{4}-", raw), errors="coerce")
        if pd.notna(parsed) and parsed.date() <= (today or date.today()):
            when = parsed.date()

    return {
        "amount": amount,
        "type": kind,
        "description": payee or ("Bank debit" if kind == "expense" else "Bank credit"),
        "date": when,
    }
