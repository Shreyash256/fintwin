
import pandas as pd
from pathlib import Path

# AI FINANCE TWIN
print("\n================================")
print("       MY AI FINANCE TWIN")
print("================================\n")

# Find the folder containing app.py
BASE_DIR = Path(__file__).resolve().parent

# Find the transaction CSV file
csv_file = BASE_DIR / "data" / "transaction.csv"

# Check whether the file exists
if not csv_file.exists():
    print("ERROR: Transaction file not found!")
    print(f"Expected file location: {csv_file}")
    print("Please check the filename and data folder.")
    raise SystemExit(1)

# Load transaction data
try:
    data = pd.read_csv(csv_file)
except Exception as error:
    print("ERROR: Could not read the transaction file.")
    print(error)
    raise SystemExit(1)

# Check required columns
required_columns = {"date", "description", "amount", "type"}

if not required_columns.issubset(data.columns):
    print("ERROR: Your CSV must contain these columns:")
    print("date, description, amount, type")
    raise SystemExit(1)

# Clean transaction data
data["amount"] = pd.to_numeric(data["amount"], errors="coerce")
data["type"] = data["type"].astype(str).str.strip().str.lower()
data = data.dropna(subset=["amount"])

# Calculate income and expenses
income = data.loc[data["type"] == "income", "amount"].sum()
expenses = data.loc[data["type"] == "expense", "amount"].sum()

# Calculate savings and savings rate
savings = income - expenses

if income > 0:
    savings_rate = (savings / income) * 100
else:
    savings_rate = 0

# Determine financial status
if savings_rate >= 30:
    status = "Strong savings"
elif savings_rate >= 15:
    status = "Moderate savings"
else:
    status = "Low savings"

# Display financial summary
print(f"Total Income:   ₹{income:,.2f}")
print(f"Total Expenses: ₹{expenses:,.2f}")
print(f"Total Savings:  ₹{savings:,.2f}")
print(f"Savings Rate:   {savings_rate:.2f}%")
print(f"Financial Status: {status}")

# Display spending breakdown by category
print("\n================================")
print("      SPENDING BREAKDOWN")
print("================================")

if "category" in data.columns:
    expense_data = data[data["type"] == "expense"]

    if not expense_data.empty:
        category_totals = expense_data.groupby("category")["amount"].sum()
        print(category_totals.to_string())
    else:
        print("No expenses found.")
else:
    print("No 'category' column found in your CSV yet.")

print("\n================================")
print("    ANALYSIS COMPLETE")
print("================================")

