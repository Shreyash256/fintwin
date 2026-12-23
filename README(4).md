# 💎 FinTwin: your AI money twin

An AI money friend for students that tells you **how much is safe to spend today**
and **warns you right after a payment** if your month is heading for trouble.

Most money apps show charts of what already happened. FinTwin looks ahead.

> Prototype. The sample data is a made-up student, not a real person.

## What it does (built from student interviews)

| Feature | Example |
|---|---|
| **Safe to spend** | "₹35/day for the next 19 days", after keeping ₹500 aside for an exam fee |
| **Payment alerts** | "Safe to spend goes from ₹35/day to ₹12/day. That's your 6th food delivery this month." Also flags repeat charges, unusually big payments and unknown UPI IDs (with the 1930 cyber-fraud helpline) |
| **Bank SMS reader** | Turns "Rs.450 debited ... to VPA swiggy@icici" into a transaction. Ignores OTPs, payment requests and reminders |
| **Where your money goes** | Needs vs wants, categories vs your usual, and sneaky leaks: "5 small buys under ₹500 added up to ₹1,499" |
| **Should I buy this?** | Shows the trade-off, you decide: "Your laptop goal moves from 10 to 11 months. Your call 🙂" |
| **Month-end forecast** | Predicts where the month ends, based on how your past months went by the same day |
| **Ask your twin** | Chat in English or Hinglish, as a chill friend or a strict coach |

## Project structure

```
web-app/            The FinTwin app (HTML + JavaScript), mobile-first
  index.html          screens: Home, Add, Ask, Plan
  app.js              screens, saving data, asking Claude for wording
  twin.js             the twin's brain in JavaScript (same rules as twin.py)
  sample.js           made-up sample student
  test_twin.js        checks twin.js gives the same answers as twin.py

twin.py             The twin's brain in Python: all the money math
backend/            The server the Android app will use
  main.py             web API (FastAPI) with docs at /docs
  service.py          everything FinTwin can do, as plain functions
  db.py               database (SQLite now, PostgreSQL later)
  sms.py              bank SMS reader
  tests/              automated tests (pytest)

dashboard.py        First Streamlit prototype (kept for reference)
app.py              Simple terminal summary
data/transaction.csv  Sample student data
```

**Golden rule:** code does all the math. The AI only turns numbers into
friendly words, and every answer shows the numbers behind it.

## Run the tests

```bash
pip install -r requirements.txt
python -m pytest backend/tests -q      # 25 backend tests
cd web-app && node test_twin.js        # JavaScript twin vs Python twin
```

## Run the backend on your computer

```bash
uvicorn backend.main:app --reload
```

Open http://127.0.0.1:8000/docs to try every endpoint. There is **no login yet**,
so use sample data only and don't put it online.

## Roadmap

- [x] Safe to spend, payment alerts, SMS reader, forecast, goals
- [x] Web app with private per-person saving
- [ ] Android app (React Native / Expo) that reads bank SMS automatically
- [ ] Login (Supabase) and PostgreSQL
- [ ] Bank statement (PDF) upload
- [ ] Monthly "money story" and subscription alerts
- [ ] Test with 20–30 students; measure who comes back after a week
