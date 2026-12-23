
import html
import json
import os
import re
import streamlit as st
import pandas as pd
from pathlib import Path

import twin  # the twin's brain: all the math lives in twin.py

# The AI chat is optional: the rest of the dashboard works without it
try:
    import anthropic
except ImportError:
    anthropic = None

# ==========================================
# 1. PAGE CONFIGURATION
# ==========================================

st.set_page_config(
    page_title="My AI Finance Twin",
    page_icon="💎",
    layout="wide",
    initial_sidebar_state="expanded"
)

# ==========================================
# 2. CUSTOM DARK THEME
# ==========================================

st.markdown("""
<style>
.stApp {
    background-color: #0B1120;
    color: #F1F5F9;
}

[data-testid="stSidebar"] {
    background-color: #111827;
    border-right: 1px solid #263449;
}

.block-container {
    padding-top: 2rem;
    padding-bottom: 3rem;
}

h1, h2, h3 {
    color: #F8FAFC !important;
}

p, label {
    color: #CBD5E1;
}

.metric-card {
    background: linear-gradient(145deg, #1C2A40, #131D2E);
    border: 1px solid #293B55;
    border-radius: 15px;
    padding: 20px;
    min-height: 125px;
}

.metric-label {
    color: #94A3B8;
    font-size: 13px;
}

.metric-value {
    color: #FFFFFF;
    font-size: 27px;
    font-weight: bold;
    margin-top: 10px;
}

.metric-note {
    color: #60A5FA;
    font-size: 12px;
    margin-top: 5px;
}

.insight-card {
    background-color: #17243A;
    border: 1px solid #293B55;
    border-left: 4px solid #60A5FA;
    border-radius: 12px;
    padding: 18px;
    margin-bottom: 12px;
}

.section-caption {
    color: #94A3B8;
    font-size: 14px;
}

div[data-testid="stDataFrame"] {
    border: 1px solid #293B55;
    border-radius: 10px;
}

.stButton button {
    border-radius: 8px;
}
</style>
""", unsafe_allow_html=True)


# ==========================================
# 3. DATA LOADING
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
CSV_PATH = BASE_DIR / "data" / "transaction.csv"


def load_data(uploaded_file=None):

    if uploaded_file is not None:
        df = pd.read_csv(uploaded_file)

    elif CSV_PATH.exists():
        df = pd.read_csv(CSV_PATH)

    else:
        return pd.DataFrame()

    df.columns = [
        str(column).strip().lower()
        for column in df.columns
    ]

    rename_map = {
        "transaction_date": "date",
        "description": "description",
        "details": "description",
        "transaction_type": "type"
    }

    df = df.rename(columns=rename_map)

    if "amount" not in df.columns or "type" not in df.columns:
        st.error(
            "CSV must contain at least 'amount' and 'type' columns."
        )
        return pd.DataFrame()

    if "description" not in df.columns:
        df["description"] = "Transaction"

    if "category" not in df.columns:
        df["category"] = "Other"

    if "date" not in df.columns:
        df["date"] = ""

    df["amount"] = pd.to_numeric(
        df["amount"], errors="coerce"
    )

    df = df.dropna(subset=["amount"]).copy()

    df["type"] = (
        df["type"].astype(str).str.strip().str.lower()
    )

    df["date"] = pd.to_datetime(df["date"], errors="coerce")

    df["category"] = df["category"].fillna("Other")
    df["description"] = df["description"].fillna("Transaction")

    return df


# ==========================================
# 4. SIDEBAR NAVIGATION
# ==========================================

with st.sidebar:

    st.markdown("# 💎 Finance Twin")

    st.caption("PERSONAL FINANCIAL INTELLIGENCE")

    st.divider()

    page = st.radio(
        "MAIN MENU",
        [
            "Overview",
            "Safe to Spend",
            "Spending Analytics",
            "Transactions",
            "AI Insights",
            "Financial Goals",
            "Ask Your Twin"
        ]
    )

    st.divider()

    st.markdown("### 📂 Your Financial Data")

    uploaded_file = st.file_uploader(
        "Upload your transaction CSV",
        type=["csv"]
    )

    st.caption(
        "Upload transaction data to explore your finances."
    )

    st.divider()

    st.markdown("### 💎 Twin Personality")

    tone = st.selectbox("Style", ["Chill friend", "Strict coach"])

    lang = st.radio("Language", ["English", "Hinglish"], horizontal=True)

    st.markdown("### 🎯 Your Savings Goal")

    my_goal_item = st.text_input("Saving for", value="Laptop")

    my_goal_amount = st.number_input(
        "Goal amount (₹)", min_value=0, value=40000, step=1000
    )

    st.caption("Your twin shows how every purchase affects this goal.")


# ==========================================
# 5. FINANCIAL CALCULATIONS
# ==========================================

df = load_data(uploaded_file)

if df.empty:

    st.warning(
        "No valid transactions found. "
        "Check data/transaction.csv or upload a valid CSV."
    )

    st.stop()

# Test payments added from the alert preview (this session only)
if st.session_state.get("added_txns"):
    df = pd.concat(
        [df, pd.DataFrame(st.session_state.added_txns)],
        ignore_index=True
    )


income_types = ["income", "credit", "salary"]
expense_types = ["expense", "debit", "spending"]

income_df = df[
    df["type"].isin(income_types)
]

expense_df = df[
    df["type"].isin(expense_types)
]

total_income = income_df["amount"].abs().sum()

total_expenses = expense_df["amount"].abs().sum()

savings = total_income - total_expenses

savings_rate = (
    savings / total_income * 100
    if total_income > 0
    else 0
)


def currency(value):
    return twin.inr(value)


# ---- The twin's view of your money: monthly averages + this month's forecast
state = twin.build_state(df)


def default_upcoming():
    """Important payments to keep aside: bills the twin spotted from past
    months, plus one example row the user can edit or delete."""
    if "upcoming_base" not in st.session_state:
        rows = []
        if state is not None and state["forecast"] is not None:
            rows = twin.recurring_upcoming(state)
            as_of = state["as_of"]
            due = min(as_of + pd.Timedelta(days=8), as_of + pd.offsets.MonthEnd(0))
            rows.append({"payment": "Exam form fee (example)",
                         "amount": 500, "due": due.date()})
        st.session_state.upcoming_base = pd.DataFrame(
            rows, columns=["payment", "amount", "due"]
        )
    return st.session_state.upcoming_base


def current_upcoming():
    return st.session_state.get(
        "upcoming_now", default_upcoming().to_dict("records")
    )

# AI is used only if the package AND the key are present. Without them the
# twin still works, with rule-based wording and exactly the same numbers.
AI_READY = anthropic is not None and bool(os.environ.get("ANTHROPIC_API_KEY"))
INTENTS = {"monthly_cost", "purchase", "goal", "breakdown", "month",
           "unclear", "other"}


@st.cache_resource
def twin_client():
    return anthropic.Anthropic()  # reads ANTHROPIC_API_KEY


@st.cache_data(show_spinner=False)
def ai_parse_question(question):
    """AI works out what kind of question it is and pulls out the amount."""
    resp = twin_client().messages.create(
        model="claude-haiku-5-5",
        max_tokens=80,
        system=(
            "Classify a personal-finance question from an Indian student and "
            "extract the rupee amount. Reply ONLY with JSON like "
            '{"intent": "goal", "amount": 40000, "item": "laptop"}. '
            "intent is one of: monthly_cost (a recurring monthly payment such "
            "as an EMI, subscription or rent), purchase (should I buy or "
            "spend on something now, or can I afford a one-time thing), goal "
            "(when can I buy something / saving up for a target), breakdown "
            "(where is my money going, what am I spending on), month (how "
            "this month is going), unclear (an "
            "amount, but not clear if monthly or one-time), other (not about "
            "their money). Convert 15k, 1.5 lakh, fifteen thousand to plain "
            "numbers. Use null for amount or item when not mentioned. The "
            "message may be in English or Hinglish."
        ),
        messages=[{"role": "user", "content": question}],
    )
    match = re.search(r"\{.*\}", resp.content[0].text, re.DOTALL)
    data = json.loads(match.group(0)) if match else {}
    intent = data.get("intent") if data.get("intent") in INTENTS else "other"
    try:
        amount = float(str(data.get("amount")).replace(",", ""))
        amount = amount if amount > 0 else None
    except (TypeError, ValueError):
        amount = None
    item = data.get("item") if isinstance(data.get("item"), str) else None
    return {"intent": intent, "amount": amount, "item": item}


@st.cache_data(show_spinner=False)
def ai_explain(question, facts_json, tone, lang):
    """AI turns Python's numbers into a friendly reply. It never does math."""
    style = (
        "a warm, casual friend who uses an emoji or two"
        if tone == "Chill friend"
        else "a direct, no-nonsense coach who is honest but kind"
    )
    language = (
        "Hinglish (Hindi in Roman script mixed with English, the way Indian "
        "students text)" if lang == "Hinglish" else "simple English"
    )
    resp = twin_client().messages.create(
        model="claude-sonnet-5-5",
        max_tokens=300,
        system=(
            f"You are the user's Finance Twin: {style}. Reply in {language}. "
            "The user is an Indian student. Use ONLY the numbers in the facts; "
            "never calculate, estimate or invent numbers. Write rupees with ₹ "
            "and Indian digit grouping (₹1,34,953). If there is a 'verdict' or "
            "'status', that is the final answer: explain it, don't change it. "
            "If there is a tip, mention it. For 'should I buy' questions, show "
            "the trade-off and let the user decide; never shame or lecture "
            "them about what they enjoy. Mention once that this assumes "
            "income and spending stay like recent months. Never recommend "
            "loans, credit cards or investment products. Under 80 words."
        ),
        messages=[{
            "role": "user",
            "content": f"Question: {question}\nFacts: {facts_json}",
        }],
    )
    return resp.content[0].text


def understand(question):
    """Returns (parsed, used_ai). Falls back to rules if the AI fails."""
    if AI_READY:
        try:
            return ai_parse_question(question), True
        except Exception:
            st.caption("⚠️ AI unavailable right now, so I'm using offline mode.")
    return twin.parse_question_rules(question), False


def twin_say(question, intent, facts, use_ai):
    """Show the twin's answer: AI wording if possible, templates if not."""
    text = None
    if use_ai:
        try:
            with st.spinner("Your twin is thinking..."):
                text = ai_explain(
                    question,
                    json.dumps(facts, sort_keys=True, default=str),
                    tone,
                    lang,
                )
        except Exception:
            text = None
    st.write(text or twin.reply_text(intent, facts, tone, lang))
    st.caption(
        "✨ Words by AI, numbers by Python" if text
        else "⚙️ Offline mode: rule-based words, same numbers"
    )


# ==========================================
# 6. MAIN HEADER
# ==========================================

st.markdown("# 💎 My AI Finance Twin")

st.markdown(
    '<p class="section-caption">'
    'Your personal financial intelligence dashboard'
    '</p>',
    unsafe_allow_html=True
)

st.divider()


# ==========================================
# 7. OVERVIEW PAGE
# ==========================================

if page == "Overview":

    st.subheader("Financial Overview")

    st.caption(
        "Understand your current financial position."
    )

    # The twin speaks first, before you ask anything
    if state is not None:
        with st.chat_message("assistant", avatar="💎"):
            st.write(twin.greeting(state, tone, lang))

        sts = twin.safe_to_spend(state, current_upcoming())
        if sts:
            st.info("🛡️ " + twin.safe_to_spend_text(sts, tone, lang))

    c1, c2, c3, c4 = st.columns(4)

    cards = [
        (c1, "TOTAL INCOME", currency(total_income), "💰"),
        (c2, "TOTAL EXPENSES", currency(total_expenses), "💳"),
        (c3, "TOTAL SAVINGS", currency(savings), "📈"),
        (c4, "SAVINGS RATE", f"{savings_rate:.1f}%", "🎯")
    ]

    for col, label, value, emoji in cards:

        col.markdown(
            f"""
            <div class="metric-card">
                <div class="metric-label">
                    {emoji} {label}
                </div>

                <div class="metric-value">
                    {value}
                </div>

                <div class="metric-note">
                    Based on available transactions
                </div>
            </div>
            """,
            unsafe_allow_html=True
        )

    st.write("")

    left, right = st.columns([1.5, 1])

    with left:

        st.subheader("Expense Breakdown")

        if not expense_df.empty:

            category_data = (
                expense_df.assign(
                    amount=expense_df["amount"].abs()
                )
                .groupby("category")["amount"]
                .sum()
                .sort_values(ascending=False)
            )

            st.bar_chart(category_data)

        else:

            st.info("No expense data available.")

    with right:

        st.subheader("Financial Health")

        if savings_rate >= 30:
            health = "Strong"
            message = "Your current savings rate is healthy."

        elif savings_rate >= 15:
            health = "Moderate"
            message = "There may be room to improve savings."

        else:
            health = "Needs Attention"
            message = "Review your spending and savings habits."

        st.markdown(
            f"""
            <div class="insight-card">
                <h2>{health}</h2>
                <p>{message}</p>
                <p><b>Savings rate:</b> {savings_rate:.1f}%</p>
            </div>
            """,
            unsafe_allow_html=True
        )

        st.metric(
            "Money remaining",
            currency(savings)
        )

    st.divider()

    st.subheader("Recent Transactions")

    st.dataframe(
        df.tail(5),
        width="stretch",
        hide_index=True
    )


# ==========================================
# 8. SPENDING ANALYTICS
# ==========================================

elif page == "Spending Analytics":

    st.subheader("Spending Analytics")

    st.caption(
        "Explore how your money is distributed."
    )

    if expense_df.empty:

        st.info("No expense transactions available.")

    else:

        category_data = (
            expense_df.assign(
                amount=expense_df["amount"].abs()
            )
            .groupby("category")["amount"]
            .sum()
            .sort_values(ascending=False)
        )

        left, right = st.columns(2)

        with left:

            st.markdown("### Spending by Category")

            st.bar_chart(category_data)

        with right:

            st.markdown("### Category Details")

            details = category_data.reset_index()

            details.columns = [
                "Category",
                "Amount"
            ]

            details["Amount"] = details["Amount"].apply(
                currency
            )

            st.dataframe(
                details,
                width="stretch",
                hide_index=True
            )

        st.metric(
            "Total Spending",
            currency(total_expenses)
        )

        if not category_data.empty:

            highest = category_data.idxmax()

            st.info(
                f"Your highest spending category is "
                f"{highest}: {currency(category_data.max())}"
            )


# ==========================================
# 9. TRANSACTION MANAGEMENT
# ==========================================

elif page == "Transactions":

    st.subheader("Transaction Management")

    st.caption(
        "Search and review your financial activity."
    )

    search = st.text_input(
        "Search transactions",
        placeholder="Search by description or category..."
    )

    filtered_df = df.copy()

    if search:

        search_mask = filtered_df.astype(str).apply(
            lambda row: row.str.contains(
                search,
                case=False,
                na=False
            ).any(),
            axis=1
        )

        filtered_df = filtered_df[search_mask]

    st.dataframe(
        filtered_df,
        width="stretch",
        hide_index=True
    )

    st.caption(
        f"Showing {len(filtered_df)} transactions"
    )

    csv_data = filtered_df.to_csv(
        index=False
    ).encode("utf-8")

    st.download_button(
        "⬇️ Download Transactions",
        data=csv_data,
        file_name="finance_twin_transactions.csv",
        mime="text/csv"
    )


# ==========================================
# 10. AI FINANCIAL INSIGHTS
# ==========================================

elif page == "AI Insights":

    st.subheader("🧠 Financial Intelligence")

    st.caption(
        "Data-driven observations from your transactions."
    )

    st.markdown(
        f"""
        <div class="insight-card">
            <h3>💰 Income Analysis</h3>
            <p>Your recorded income is {currency(total_income)}.</p>
        </div>
        """,
        unsafe_allow_html=True
    )

    st.markdown(
        f"""
        <div class="insight-card">
            <h3>💳 Expense Analysis</h3>
            <p>Your recorded expenses are {currency(total_expenses)}.</p>
        </div>
        """,
        unsafe_allow_html=True
    )

    st.markdown(
        f"""
        <div class="insight-card">
            <h3>📊 Savings Analysis</h3>
            <p>Your current savings are {currency(savings)}, 
            with a savings rate of {savings_rate:.1f}%.</p>
        </div>
        """,
        unsafe_allow_html=True
    )

    if savings < 0:

        st.warning(
            "Your recorded expenses exceed your recorded income."
        )

    elif savings_rate >= 30:

        st.success(
            "Your current savings rate is strong based on this dataset."
        )

    else:

        st.info(
            "Consider reviewing your spending and savings targets."
        )

    st.caption(
        "These are rule-based observations, not predictions from "
        "a trained AI model or professional financial advice."
    )


# ==========================================
# 11. FINANCIAL GOALS
# ==========================================

elif page == "Financial Goals":

    st.subheader("🎯 Financial Goal Planner")

    st.caption(
        "Plan how regular savings can help reach your target."
    )

    goal_name = st.text_input(
        "What are you saving for?",
        value=my_goal_item
    )

    c1, c2 = st.columns(2)

    with c1:

        goal_amount = st.number_input(
            "Target Amount (₹)",
            min_value=1,
            value=max(int(my_goal_amount), 1),
            step=1000
        )

    with c2:

        your_avg = int(round(state["avg_savings"])) if state else 5000

        monthly_saving = st.number_input(
            "Planned Monthly Savings (₹)",
            min_value=1,
            value=max(your_avg, 1),
            step=500,
            help="Starts at your real average monthly savings."
        )

    months = goal_amount / monthly_saving

    years = months / 12

    st.divider()

    st.markdown("### Goal Projection")

    g1, g2 = st.columns(2)

    g1.metric(
        "Time Required",
        f"{months:.1f} months"
    )

    g2.metric(
        "Approximate Duration",
        f"{years:.1f} years"
    )

    progress = (
        min(max(savings / goal_amount, 0), 1)
    )

    st.markdown("### Existing Savings Progress")

    st.progress(progress)

    st.write(
        f"{progress * 100:.1f}% of your goal, "
        "based on current calculated savings."
    )

    st.info(
        f"At {currency(monthly_saving)} per month, "
        f"you could reach your {goal_name} target in "
        f"approximately {months:.1f} months, "
        "assuming no interest or withdrawals."
    )


# ==========================================
# 12. ASK YOUR TWIN
# ==========================================

elif page == "Ask Your Twin":

    st.subheader("💬 Ask Your Twin")

    st.caption(
        "Python does all the math; AI only puts it into words. Only summary "
        "numbers are sent to the AI, never your transactions."
    )

    if state is None:
        st.warning("Your CSV needs a 'date' column for the twin to work.")
        st.stop()

    # 1. The twin speaks first
    with st.chat_message("assistant", avatar="💎"):
        st.write(twin.greeting(state, tone, lang))

    # 2. Quick replies, or type your own
    st.session_state.setdefault("twin_q", "")

    def ask(q):
        st.session_state.twin_q = q
        st.session_state.twin_active = q.strip()

    chips = [
        "How's my month?",
        "Where is my money going?",
        "Should I buy ₹2,500 sneakers?",
        "When can I buy a ₹40,000 laptop?",
        "Can I afford a ₹999/month gym?",
    ]

    for row in (chips[:3], chips[3:]):
        for col, chip in zip(st.columns(3), row):
            col.button(chip, on_click=ask, args=(chip,))

    st.text_input(
        "Or type your own question",
        key="twin_q",
        placeholder="e.g. Can I afford a ₹2,000 per month phone EMI?"
    )

    st.button(
        "Ask",
        type="primary",
        on_click=lambda: ask(st.session_state.twin_q)
    )

    question = st.session_state.get("twin_active", "")

    if question:

        with st.chat_message("user"):
            st.write(question)

        parsed, used_ai = understand(question)
        intent, amount = parsed["intent"], parsed["amount"]

        with st.chat_message("assistant", avatar="💎"):

            facts = None

            if intent in ("monthly_cost", "purchase", "goal") and not amount:
                st.write(
                    "Tell me the amount too, like ₹2,000 per month or "
                    "a ₹40,000 laptop 🙂"
                )

            # ---- "Can I afford ₹X per month?"
            elif intent == "monthly_cost":
                balance = st.number_input(
                    "Money in your account right now (₹)",
                    min_value=0,
                    value=int(max(savings, 0)),
                    step=500,
                    key="twin_balance"
                )
                facts, _ = twin.monthly_cost_check(state, amount, balance)
                twin_say(question, intent, facts, used_ai)

                st.markdown("**Play with it 👇**")
                top = int(max(amount * 2, state["avg_income"]))
                cost = st.slider(
                    "Monthly amount (₹)",
                    0, top, int(amount),
                    step=50 if top <= 20000 else 500,
                    key=f"cost_{question}"
                )
                live, path = twin.monthly_cost_check(state, cost, balance)
                c1, c2, c3 = st.columns(3)
                c1.metric("Verdict", live["verdict"].title())
                c2.metric("Left each month",
                          currency(live["left_each_month_after_cost"]))
                c3.metric("Savings rate",
                          f"{live['savings_rate_after_cost_percent']}%")
                st.line_chart(pd.DataFrame(
                    {"Projected balance (₹)": path},
                    index=pd.Index(range(1, 13), name="Month")
                ))

            # ---- "When can I buy X?"
            elif intent == "goal":
                saved = st.number_input(
                    "Already saved for this (₹)",
                    min_value=0, value=0, step=500,
                    key=f"saved_{question}"
                )
                facts = twin.goal_plan(state, amount, parsed["item"],
                                       saved=saved)
                twin_say(question, intent, facts, used_ai)

                st.markdown("**Play with it 👇**")
                extra = st.slider(
                    "Save this much extra every month (₹)",
                    0, max(int(state["avg_spend"] * 0.5), 500), 0,
                    step=50,
                    key=f"extra_{question}"
                )
                live = twin.goal_plan(state, amount, parsed["item"],
                                      saved=saved, extra_per_month=extra)
                c1, c2, c3 = st.columns(3)
                before, after = facts["months_needed"], live["months_needed"]
                c1.metric(
                    "Months needed",
                    "—" if after is None else after,
                    delta=(after - before) if extra and None not in (before, after) else None,
                    delta_color="inverse"
                )
                c2.metric("You'll have it by", live["target_month"] or "—")
                c3.metric("Saving per month",
                          currency(state["avg_savings"] + extra))
                st.progress(
                    min(saved / amount, 1.0),
                    text=f"{currency(saved)} of {currency(amount)} saved"
                )

            # ---- "How's my month?"
            elif intent == "month":
                facts = twin.month_facts(state)
                twin_say(question, intent, facts, used_ai)
                fc = state["forecast"]
                if fc:
                    c1, c2, c3 = st.columns(3)
                    c1.metric("Spent so far", currency(fc["spent_so_far"]))
                    c2.metric(
                        "Heading for",
                        currency(fc["projected_spend"]),
                        delta=f"{currency(fc['projected_vs_usual'])} vs usual",
                        delta_color="inverse"
                    )
                    c3.metric("Left at month end",
                              currency(fc["projected_left"]))
                    table = fc["by_category"].reset_index()
                    table.columns = ["Category", "This month so far",
                                     f"Usual by day {fc['day']}"]
                    for col in table.columns[1:]:
                        table[col] = table[col].apply(currency)
                    st.dataframe(table, width="stretch", hide_index=True)

            # ---- "Should I buy this?"
            elif intent == "purchase":
                facts = twin.purchase_check(
                    state, amount, parsed["item"],
                    goal=my_goal_amount, goal_item=my_goal_item
                )
                twin_say(question, intent, facts, used_ai)
                c1, c2, c3 = st.columns(3)
                c1.metric("Verdict", facts["verdict"].capitalize())
                c2.metric("Left this month after",
                          currency(facts["money_left_this_month_after"]))
                if facts.get("goal_months_with") is not None:
                    delay = facts["goal_delay_months"] or 0
                    c3.metric(
                        f"{my_goal_item} goal",
                        f"{facts['goal_months_with']} months",
                        delta=f"+{twin._months(delay)} later" if delay else None,
                        delta_color="inverse"
                    )
                if "swap_category" in facts:
                    st.info(
                        f"💡 {currency(facts['price'])} ≈ {facts['swap_count']} "
                        f"{facts['swap_category']} orders "
                        f"(you usually spend {currency(facts['swap_typical_buy'])} each time)"
                    )

            # ---- "Where is my money going?"
            elif intent == "breakdown":
                facts, by_category = twin.money_breakdown(state)
                twin_say(question, intent, facts, used_ai)
                c1, c2, c3 = st.columns(3)
                c1.metric(f"Spent ({facts['period']})",
                          currency(facts["total_spent"]))
                c2.metric("Needs", currency(facts["needs"]))
                c3.metric("Wants", currency(facts["wants"]),
                          delta=f"{facts['wants_percent']}% of spending",
                          delta_color="off")
                st.bar_chart(by_category.rename("Spent (₹)"))

            # ---- unclear amount / off-topic
            else:
                st.write(twin.reply_text(
                    intent, {"amount": amount or 0}, tone, lang
                ))

            if facts:
                with st.expander("Numbers behind this answer"):
                    st.json(facts)

# ==========================================
# 13. SAFE TO SPEND + TRANSACTION ALERTS
# ==========================================

elif page == "Safe to Spend":

    st.subheader("🛡️ Safe to Spend")

    st.caption(
        "How much you can spend each day without running short, with "
        "important payments kept aside."
    )

    if state is None or state["forecast"] is None:
        st.info(
            "Safe to spend needs a month that's still running. Add this "
            "month's transactions (or upload a CSV that includes them)."
        )
        st.stop()

    # ---- 1. Important payments coming up (the twin keeps this money aside)
    st.markdown("### 📌 Important payments coming up")

    st.caption(
        "Fees, bills, anything you must pay before the month ends. "
        "Edit, add or delete rows."
    )

    edited = st.data_editor(
        default_upcoming(),
        num_rows="dynamic",
        hide_index=True,
        key="upcoming_editor",
        column_config={
            "payment": st.column_config.TextColumn("Payment"),
            "amount": st.column_config.NumberColumn(
                "Amount (₹)", min_value=0, step=50
            ),
            "due": st.column_config.DateColumn(
                "Due date", format="DD MMM YYYY"
            ),
        },
    )

    st.session_state.upcoming_now = edited.to_dict("records")

    sts = twin.safe_to_spend(state, st.session_state.upcoming_now)

    # ---- 2. The big number
    colour = {"ok": "#34D399", "tight": "#FBBF24", "short": "#F87171"}[sts["status"]]
    big = (
        f"{currency(sts['safe_per_day'])} / day"
        if sts["free_to_spend"] >= 0
        else f"{currency(sts['free_to_spend'])} short"
    )
    note = html.escape(twin.safe_to_spend_text(sts, tone, lang))

    st.markdown(
        f"""<div class="metric-card" style="border-left: 6px solid {colour}; min-height: 0;">
<div class="metric-label">SAFE TO SPEND · NEXT {sts['days_left']} DAYS</div>
<div class="metric-value" style="font-size: 40px; color: {colour};">{big}</div>
<div class="metric-note" style="color: #CBD5E1; font-size: 14px;">{note}</div>
</div>""",
        unsafe_allow_html=True
    )

    st.write("")

    m1, m2, m3 = st.columns(3)
    m1.metric("Left this month", currency(sts["money_left_this_month"]))
    m2.metric("Kept aside", currency(sts["kept_aside"]))
    m3.metric("Free to spend", currency(sts["free_to_spend"]))

    for k in sts["kept_aside_for"]:
        st.caption(
            f"📌 {k['payment']}: {currency(k['amount'])} kept aside, due {k['due']}"
        )

    for e in sts.get("income_expected_not_counted", []):
        st.caption(
            f"💡 You usually get {currency(e['amount'])} from {e['from']} "
            f"around {e['around']}. It isn't counted until it arrives, so "
            "you never spend money you don't have yet."
        )

    with st.expander("Numbers behind this"):
        st.json(sts)

    # ---- 3. Transaction alerts (what the real app would send after each payment)
    st.divider()

    st.markdown("### 🔔 Transaction alerts (preview)")

    st.caption(
        "In the real app this pops up by itself right after every payment. "
        "For now, try one:"
    )

    def try_payment(amount, desc):
        st.session_state.alert_try = {"amount": amount, "description": desc}

    samples = [(450, "Swiggy order"), (59, "Spotify student"), (2000, "raj.k@okaxis")]

    for col, (amt, desc) in zip(st.columns(len(samples)), samples):
        col.button(
            f"{currency(amt)} · {desc}",
            on_click=try_payment,
            args=(amt, desc),
            key=f"sample_{desc}"
        )

    with st.form("custom_payment"):
        f1, f2 = st.columns([1, 2])
        custom_amt = f1.number_input("Amount (₹)", min_value=1, value=300, step=50)
        custom_desc = f2.text_input("Paid to / for", value="Zomato order")
        if st.form_submit_button("Simulate this payment"):
            try_payment(custom_amt, custom_desc)

    trial = st.session_state.get("alert_try")

    if trial:

        alert = twin.transaction_alert(
            state, trial["amount"], trial["description"],
            st.session_state.upcoming_now, lang=lang
        )

        icon, bar, head = {
            "ok": ("✅", "#34D399", "All good"),
            "warn": ("⚠️", "#FBBF24", "Heads up"),
            "alert": ("🚨", "#F87171", "Check this payment"),
        }[alert["level"]]

        body = "".join(
            f"<div style='margin-top: 8px;'><b>{html.escape(label)}</b><br>"
            f"{html.escape(text)}</div>"
            for label, text in alert["lines"]
        )

        st.markdown(
            f"""<div style="max-width: 440px; background: #1E293B; border: 1px solid #334155; border-left: 5px solid {bar}; border-radius: 16px; padding: 14px 16px; box-shadow: 0 8px 24px rgba(0,0,0,.35);">
<div style="font-size: 12px; color: #94A3B8;">💎 FINTWIN · now</div>
<div style="font-size: 16px; font-weight: 700; color: #F8FAFC; margin-top: 4px;">{icon} {head}: {currency(alert['amount'])} · {html.escape(alert['description'])}</div>
<div style="font-size: 12px; color: #94A3B8;">{html.escape(alert['category'])}</div>
<div style="font-size: 14px; color: #E2E8F0;">{body}</div>
</div>""",
            unsafe_allow_html=True
        )

        st.write("")

        b1, b2 = st.columns(2)

        if b1.button("➕ Add to my transactions", key="add_txn"):
            st.session_state.setdefault("added_txns", []).append({
                "date": state["as_of"],
                "description": alert["description"],
                "amount": alert["amount"],
                "type": "expense",
                "category": alert["category"],
            })
            st.session_state.alert_try = None
            st.rerun()

        if b2.button("Dismiss", key="dismiss_txn"):
            st.session_state.alert_try = None
            st.rerun()

    added_now = st.session_state.get("added_txns", [])

    if added_now:
        st.caption(
            f"You've added {len(added_now)} test payment(s) this session. "
            "Every page now includes them."
        )
        if st.button("Remove test payments", key="clear_added"):
            st.session_state.added_txns = []
            st.rerun()


# ==========================================
# 14. FOOTER
# ==========================================

st.divider()

st.caption(
    "💎 AI Finance Twin | Personal Financial Intelligence | Prototype v1.0"
)

