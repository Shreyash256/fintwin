# FinTwin

An AI money friend for **everyone**: students, working professionals, self-employed people and retired people.
You chat with it on the Home screen and upload your bank statement (PDF, Excel or CSV, including password-protected PDFs).
FinTwin then tells you **how much is safe to spend today**, **what you'll have left at month end**, warns you after
payments, and answers "should I buy this?" in plain words.

> Prototype. All sample data is made up, not real people.

## What it does (built from user interviews)

- **Chat on Home**: ask anything ("How much can I spend today?", "Can I buy a ₹15,000 phone?", "Where is my money going?")
- **Bank statement upload**: reads statements from most Indian banks, right inside your phone's browser.
  Your statement is never sent to a server.
- **Month-end prediction** from your own spending pattern (or your current pace in the first month)
- **Safe to spend today**, after keeping money aside for important payments (rent, EMI, fees, bills)
- **Alerts after each payment**: repeat charges, new unknown payees (with the 1930 cybercrime helpline),
  unusually big spends, and what the payment does to your daily safe-to-spend
- **Future You (new)**: plays your money forward 15 years from your own habits, in careful / likely / good cases,
  and lets you chat with your future self
- **Two Lives (new)**: test a decision before you make it ("What if I buy a ₹90,000 bike on EMI?") and see
  your future with and without it
- **4 demo profiles**: student, working professional, self-employed, retired
- **Golden rule**: code does all the maths; the AI only words the answer, and every answer shows "Numbers behind this"

## Project structure

```
web-app/              The FinTwin app (HTML + JavaScript), mobile-first, chat on Home
  index.html            the app screens (Home chat, Money, Add, Plan)
  app.js                chat, statement upload flow, screens
  twin.js               the twin brain (same maths as twin.py)
  future.js             Future You + Two Lives: 15-year projection and decision testing
  statement.js          turns bank statement rows/lines into transactions
  reader.js             opens PDF (incl. password), Excel (.xlsx / .xls) and CSV files
  sample.js             made-up demo people (student, professional, self-employed, retired)
  lib/                  PDF reader (pdf.js, Apache-2.0 licence)
  test_twin.js          checks the JavaScript brain gives the same answers as Python
  test_statement.js     checks 9 bank statement layouts
  test_future.js        checks the 15-year maths and the "what if" reader
  reference.json        Python answers used by test_twin.js
twin.py               The twin brain in Python
dashboard.py          The first Streamlit prototype
app.py                Older Streamlit chat prototype
backend/              FastAPI backend (database, bank SMS reader, API) + tests
data/transaction.csv  Sample student data used by the tests
```

## Run the tests

```bash
pip install -r requirements.txt
python -m pytest backend/tests -q      # 25 backend tests
cd web-app && node test_twin.js        # JavaScript twin vs Python twin
cd web-app && node test_statement.js   # bank statement reader
cd web-app && node test_future.js      # Future You + Two Lives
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
- [x] Chat on Home + bank statement upload (PDF, Excel, CSV) for everyone
- [ ] Monthly "money story" and subscription alerts
- [ ] Test with 20–30 people (students, professionals, self-employed, retired); measure who comes back after a week
