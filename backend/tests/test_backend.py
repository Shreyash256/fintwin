"""
Tests for the FinTwin backend. Run from the project folder with:

    python -m pytest backend/tests -q

They use the sample student data and pretend "today" is 12 Dec 2026,
so the numbers are always the same.
"""
import json
from datetime import date
from pathlib import Path

import pytest

from backend import db, service
from backend.sms import parse_bank_sms

TODAY = date(2026, 12, 12)
SAMPLE_CSV = Path(__file__).resolve().parents[2] / "data" / "transaction.csv"


@pytest.fixture
def conn(tmp_path):
    c = db.connect(tmp_path / "test.db")
    yield c
    c.close()


@pytest.fixture
def user(conn):
    u = service.create_user(conn, "Aarav")
    result = service.import_csv(conn, u["id"], SAMPLE_CSV.read_bytes())
    assert result == {"imported": 47, "skipped": 0}
    return u


# ---------------------------------------------------------------- safe to spend

def test_safe_to_spend_keeps_exam_fee_aside(conn, user):
    service.add_upcoming(conn, user["id"], "Exam form fee", 500, "2026-12-20")
    s = service.safe_to_spend(conn, user["id"], today=TODAY)
    assert s["available"]
    assert s["money_left_this_month"] == 1172      # 8,000 in - 6,828 out
    assert s["kept_aside"] == 500
    assert s["free_to_spend"] == 672
    assert s["safe_per_day"] == 35                  # 672 / 19 days
    assert s["status"] == "tight"
    assert s["income_expected_not_counted"][0]["from"] == "Tutoring income"
    assert "₹35 a day" in s["text"]


def test_payment_after_month_end_is_not_kept_aside(conn, user):
    service.add_upcoming(conn, user["id"], "Next month rent", 900, "2027-01-03")
    s = service.safe_to_spend(conn, user["id"], today=TODAY)
    assert s["kept_aside"] == 0


# ---------------------------------------------------------------- alerts

def test_swiggy_payment_alert_and_new_daily_budget(conn, user):
    service.add_upcoming(conn, user["id"], "Exam form fee", 500, "2026-12-20")
    r = service.add_transaction(conn, user["id"], "Swiggy order", 450, today=TODAY)
    assert r["transaction"]["category"] == "Food delivery"
    assert r["alert"]["level"] == "warn"
    labels = [label for label, _ in r["alert"]["lines"]]
    assert "Pattern" in labels                      # 6th food order already
    after = service.safe_to_spend(conn, user["id"], today=TODAY)
    assert after["safe_per_day"] == 12              # (722 - 500) / 19


def test_repeat_subscription_is_flagged_even_with_different_name(conn, user):
    r = service.add_transaction(conn, user["id"], "SPOTIFY", 59, today=TODAY)
    assert r["transaction"]["category"] == "Subscriptions"
    assert r["alert"]["level"] == "alert"
    assert r["alert"]["lines"][0][0] == "Charged twice?"


def test_old_payment_gets_no_alert(conn, user):
    r = service.add_transaction(conn, user["id"], "Swiggy order", 300,
                                when=date(2026, 11, 3), today=TODAY)
    assert r["alert"] is None


# ---------------------------------------------------------------- SMS

def test_sms_to_unknown_upi_id_is_saved_and_flagged(conn, user):
    sms = ("Your A/c XX1234 is debited for INR 2,000.00 on 12/12/2026 and "
           "credited to raj.k@okaxis. UPI Ref 1234567.")
    r = service.ingest_sms(conn, user["id"], sms, today=TODAY)
    assert r["understood"]
    assert r["transaction"]["source"] == "sms"
    assert r["transaction"]["description"] == "raj.k@okaxis"
    assert r["alert"]["level"] == "alert"
    assert any(label == "New payee" for label, _ in r["alert"]["lines"])


def test_otp_sms_is_ignored_and_nothing_saved(conn, user):
    before = len(service.list_transactions(conn, user["id"]))
    r = service.ingest_sms(conn, user["id"],
                           "123456 is your OTP for Rs 500 at FLIPKART. Do not share.",
                           today=TODAY)
    assert r["understood"] is False
    assert len(service.list_transactions(conn, user["id"])) == before


def test_income_sms_has_no_alert(conn, user):
    r = service.ingest_sms(conn, user["id"],
                           "Rs 500 credited to A/c XX1234 from Rahul Kumar on 12-12-26",
                           today=TODAY)
    assert r["transaction"]["type"] == "income"
    assert r["alert"] is None


@pytest.mark.parametrize("text, amount, kind, who", [
    ("Rs.450.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici (UPI Ref No 6345)",
     450, "expense", "swiggy@icici"),
    ("INR 59.00 spent on HDFC Bank Card x1234 at SPOTIFY on 2026-12-10. Avl bal INR 1,200",
     59, "expense", "SPOTIFY"),
    ("Sent Rs.120.00 From HDFC Bank A/C x1234 To CANTEEN On 12/12/26 Ref 6345",
     120, "expense", "CANTEEN"),
    ("Rs 8000.00 credited to A/c XX1234 on 01-12-26 by UPI from PAPA@okhdfc. Avl Bal Rs 9100",
     8000, "income", "PAPA@okhdfc"),
    ("Rs.99 paid to Mr. Sharma Stores via UPI", 99, "expense", "Mr Sharma Stores"),
])
def test_sms_reader_understands_common_formats(text, amount, kind, who):
    p = parse_bank_sms(text, today=TODAY)
    assert (p["amount"], p["type"], p["description"]) == (amount, kind, who)


@pytest.mark.parametrize("text", [
    "123456 is your OTP for a transaction of Rs 500 at FLIPKART.",
    "Rs 1500 will be debited on 15-12-26 for your mandate NETFLIX",
    "raj@okaxis has requested money Rs 999 from you on UPI.",
    "Your EMI of Rs 2,999 is due on 05-01-27",
    "Get a pre-approved loan of Rs 2,00,000 now!",
    "Hello, how are you",
])
def test_sms_reader_ignores_non_payments(text):
    assert parse_bank_sms(text, today=TODAY) is None


# ---------------------------------------------------------------- asking

def test_ask_safe_to_spend(conn, user):
    r = service.ask(conn, user["id"], "How much can I spend today?", today=TODAY)
    assert r["intent"] == "safe"
    assert r["facts"]["safe_per_day"] == 62        # 1,172 / 19 with nothing kept aside


def test_ask_should_i_buy_shows_goal_tradeoff(conn, user):
    r = service.ask(conn, user["id"], "Should I buy ₹2,500 sneakers?", today=TODAY,
                    goal_item="Laptop", goal_amount=40000)
    assert r["intent"] == "purchase"
    assert r["facts"]["verdict"] == "not this month"
    assert r["facts"]["goal_delay_months"] == 1


def test_ask_needs_an_amount(conn, user):
    r = service.ask(conn, user["id"], "Should I buy a laptop?", today=TODAY)
    assert "amount" in r["reply"]


# ---------------------------------------------------------------- basics

def test_new_user_first_payment(conn):
    u = service.create_user(conn, "Diya")
    r = service.add_transaction(conn, u["id"], "Uber ride", 180, today=TODAY)
    assert r["transaction"]["category"] == "Transport"
    assert r["alert"] is None                      # nothing to compare with yet
    assert service.summary(conn, u["id"], today=TODAY)["has_data"]


def test_errors(conn, user):
    with pytest.raises(service.NotFound):
        service.get_user(conn, 999)
    with pytest.raises(ValueError):
        service.add_transaction(conn, user["id"], "Bad", 0, today=TODAY)
    with pytest.raises(ValueError):
        service.import_csv(conn, user["id"], b"name,price\na,1\n")


def test_everything_is_json_safe(conn, user):
    service.add_upcoming(conn, user["id"], "Exam form fee", 500, "2026-12-20")
    for result in (service.summary(conn, user["id"], today=TODAY),
                   service.safe_to_spend(conn, user["id"], today=TODAY),
                   service.ask(conn, user["id"], "Where is my money going?", today=TODAY),
                   service.add_transaction(conn, user["id"], "Swiggy order", 450, today=TODAY)):
        json.dumps(result)
