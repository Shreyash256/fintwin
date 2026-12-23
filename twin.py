"""
twin.py - the brain of the Finance Twin.

Pure Python + pandas (no Streamlit), so every function here can be tested
on its own. dashboard.py imports it.

Golden rule: Python does ALL the math. The AI only turns these numbers
into friendly words, and if there's no AI, the templates below do it.
"""
import math
import re

import pandas as pd

INCOME_TYPES = {"income", "credit", "salary"}
EXPENSE_TYPES = {"expense", "debit", "spending"}

# Needs, not wants (lower-case). The twin never nags about these.
ESSENTIALS = {
    "mess", "housing", "rent", "utilities", "health", "medical", "books",
    "education", "fees", "recharge", "transport",
}


# ------------------------------------------------------------------
# Formatting
# ------------------------------------------------------------------

def inr(value):
    """Indian-style rupees: 134953 -> ₹1,34,953"""
    n = int(round(abs(value)))
    s = str(n)
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        s = ",".join(parts) + "," + tail
    return ("-" if value < 0 and n else "") + "₹" + s


def _say(lang, english, hinglish):
    return hinglish if lang == "Hinglish" else english


def _months(n, lang="English"):
    if lang == "Hinglish":
        return f"{n} mahine"
    return f"{n} month" if n == 1 else f"{n} months"


# ------------------------------------------------------------------
# What the twin knows about you
# ------------------------------------------------------------------

def _prepare(df):
    d = df.copy()
    d["date"] = pd.to_datetime(d["date"], errors="coerce")
    d = d.dropna(subset=["date"])
    d["amt"] = d["amount"].abs()
    d["month"] = d["date"].dt.to_period("M")
    d["category"] = d["category"].astype(str)
    d["type"] = d["type"].astype(str).str.strip().str.lower()
    return d


def build_state(df, today=None):
    """Summarise the user's money as plain numbers. Returns None if the
    data has no usable dates. `today` = the real date (the app passes it);
    without it, the latest transaction date is used as "today"."""
    d = _prepare(df)
    if d.empty:
        return None

    inc = d[d["type"].isin(INCOME_TYPES)]
    exp = d[d["type"].isin(EXPENSE_TYPES)]

    as_of = d["date"].max().normalize()          # the twin's "today"
    if today is not None:
        as_of = max(as_of, pd.Timestamp(today).normalize())
    current = as_of.to_period("M")
    in_progress = as_of.day < as_of.days_in_month

    months = sorted(d["month"].unique())
    complete = [m for m in months if not (in_progress and m == current)]
    if not complete:                              # only one partial month
        complete = months
    n = len(complete)

    exp_c = exp[exp["month"].isin(complete)]
    avg_income = inc[inc["month"].isin(complete)]["amt"].sum() / n
    avg_spend = exp_c["amt"].sum() / n

    state = {
        "as_of": as_of,
        "months_of_data": n,
        "avg_income": avg_income,
        "avg_spend": avg_spend,
        "avg_savings": avg_income - avg_spend,
        "category_avg": (exp_c.groupby("category")["amt"].sum() / n)
                        .sort_values(ascending=False),
        "forecast": None,
        # kept for the breakdown / purchase questions
        "expenses": exp,
        "income": inc,
        "current_month": current,
        "in_progress": in_progress and current not in complete,
        "complete_months": complete,
        "category_avg_txn": exp_c.groupby("category")["amt"].mean(),
    }

    if in_progress and current not in complete:
        state["forecast"] = _forecast(inc, exp, complete, current, as_of,
                                      avg_income, avg_spend)
    return state


def _forecast(inc, exp, complete, current, as_of, avg_income, avg_spend):
    """Predict where this month ends up, based on how your past months
    usually went by this same day."""
    day = as_of.day
    now = exp[exp["month"] == current]
    spent = now["amt"].sum()
    received = inc[inc["month"] == current]["amt"].sum()

    # In a usual month, what share of the spending has happened by today?
    # (Handles rent / mess fees that are paid on day 2.)
    shares = []
    for m in complete:
        month_exp = exp[exp["month"] == m]
        total = month_exp["amt"].sum()
        if total > 0:
            shares.append(month_exp[month_exp["date"].dt.day <= day]["amt"].sum() / total)
    share = sum(shares) / len(shares) if shares else day / as_of.days_in_month
    projected = spent / max(share, 0.05)

    # Each category: spent so far vs. what you usually spend by today
    past = exp[exp["month"].isin(complete) & (exp["date"].dt.day <= day)]
    usual_by_now = past.groupby("category")["amt"].sum() / len(complete)
    so_far = now.groupby("category")["amt"].sum()
    by_cat = pd.DataFrame({"so_far": so_far, "usual_by_now": usual_by_now}).fillna(0)

    # The 'want' category running hottest vs. usual
    hot = None
    min_jump = max(100, 0.03 * avg_spend)
    for cat, row in by_cat.iterrows():
        jump = row["so_far"] - row["usual_by_now"]
        if cat.lower() in ESSENTIALS or jump < min_jump:
            continue
        if hot is None or jump > hot["over_by"]:
            hot = {"category": cat, "so_far": row["so_far"],
                   "usual_by_now": row["usual_by_now"], "over_by": jump}

    income_basis = received if received > 0 else avg_income
    return {
        "month_name": as_of.strftime("%B"),
        "day": day,
        "days_left": as_of.days_in_month - day,
        "spent_so_far": spent,
        "income_received": received,
        "projected_spend": projected,
        "usual_spend": avg_spend,
        "projected_vs_usual": projected - avg_spend,
        "projected_left": income_basis - projected,
        "usual_share_by_now": share,
        "hot_category": hot,
        "by_category": by_cat.sort_values("so_far", ascending=False),
    }


def month_status(fc):
    if fc["projected_left"] < 0:
        return "short"
    if fc["projected_vs_usual"] > 0.10 * fc["usual_spend"]:
        return "over"
    if fc["projected_vs_usual"] < -0.10 * fc["usual_spend"]:
        return "under"
    return "on_track"


# ------------------------------------------------------------------
# The three questions the twin answers
# ------------------------------------------------------------------

def verdict(savings_rate, lowest_balance):
    if lowest_balance < 0 or savings_rate < 0:
        return "not affordable"
    if savings_rate < 10:
        return "risky"
    if savings_rate < 20:
        return "tight but possible"
    return "comfortable"


def monthly_cost_check(state, cost, balance, months=12):
    """'Can I afford a ₹X per month EMI / subscription?'"""
    left = state["avg_income"] - state["avg_spend"] - cost
    rate = left / state["avg_income"] * 100 if state["avg_income"] > 0 else -100
    path, b = [], balance
    for _ in range(months):
        b += left
        path.append(b)
    facts = {
        "avg_monthly_income": round(state["avg_income"]),
        "avg_monthly_spending": round(state["avg_spend"]),
        "new_monthly_cost": round(cost),
        "left_each_month_after_cost": round(left),
        "savings_rate_after_cost_percent": round(rate),
        "balance_now": round(balance),
        "lowest_balance_in_12_months": round(min(path)),
        "balance_after_12_months": round(path[-1]),
        "months_of_data_used": state["months_of_data"],
        "verdict": verdict(rate, min(path)),
    }
    return facts, path


def goal_plan(state, goal, item=None, saved=0, extra_per_month=0):
    """'When can I buy a ₹40,000 laptop?'"""
    monthly = state["avg_savings"] + extra_per_month
    need = max(goal - saved, 0)
    if need == 0:
        months = 0
    elif monthly > 0:
        months = math.ceil(need / monthly)
    else:
        months = None

    facts = {
        "goal_item": f"your {item}" if item else "your goal",
        "goal_amount": round(goal),
        "already_saved": round(saved),
        "still_needed": round(need),
        "avg_monthly_savings": round(state["avg_savings"]),
        "extra_saving_per_month": round(extra_per_month),
        "months_needed": months,
        "target_month": ((state["as_of"] + pd.DateOffset(months=months)).strftime("%B %Y")
                         if months is not None else None),
        "months_of_data_used": state["months_of_data"],
    }

    # Tip: the smallest cut to one 'want' that gets you there a month sooner.
    # Prefer the category that's running hot this month, then the biggest wants.
    if months and months > 1:
        extra_needed = need / (months - 1) - monthly
        wants = [c for c, v in state["category_avg"].items()
                 if c.lower() not in ESSENTIALS and v > 0]
        fc = state["forecast"]
        if fc and fc["hot_category"] and fc["hot_category"]["category"] in wants:
            wants.remove(fc["hot_category"]["category"])
            wants.insert(0, fc["hot_category"]["category"])
        for cat in wants:
            # don't suggest cutting more than half of what you usually spend there
            if extra_needed <= 0.5 * state["category_avg"][cat]:
                cut = int(math.ceil(extra_needed / 10.0) * 10)   # round up to ₹10
                facts["tip_category"] = cat
                facts["tip_cut_per_month"] = cut
                facts["months_needed_with_tip"] = math.ceil(need / (monthly + cut))
                break
    return facts


def month_facts(state):
    """'How's my month going?'"""
    fc = state["forecast"]
    if fc is None:
        return {
            "month_in_progress": False,
            "avg_monthly_income": round(state["avg_income"]),
            "avg_monthly_spending": round(state["avg_spend"]),
            "avg_monthly_savings": round(state["avg_savings"]),
            "months_of_data_used": state["months_of_data"],
        }
    facts = {
        "month_in_progress": True,
        "month": fc["month_name"],
        "day_of_month": fc["day"],
        "days_left": fc["days_left"],
        "spent_so_far": round(fc["spent_so_far"]),
        "income_received_so_far": round(fc["income_received"]),
        "projected_spend_this_month": round(fc["projected_spend"]),
        "usual_monthly_spend": round(fc["usual_spend"]),
        "projected_money_left_at_month_end": round(fc["projected_left"]),
        "status": month_status(fc),
        "months_of_data_used": state["months_of_data"],
    }
    hot = fc["hot_category"]
    if hot:
        facts["biggest_jump_category"] = hot["category"]
        facts["category_spent_so_far"] = round(hot["so_far"])
        facts["category_usual_by_now"] = round(hot["usual_by_now"])
    return facts


def money_breakdown(state):
    """'Where is my money going?' Finds needs vs wants and hidden leaks.
    Looks at this month so far, or the last full month if none is running."""
    exp = state["expenses"]
    if state["in_progress"]:
        period = state["current_month"]
        label = f"{state['as_of']:%B} so far"
    else:
        period = state["complete_months"][-1]
        label = period.strftime("%B %Y")

    m = exp[exp["month"] == period]
    total = m["amt"].sum()
    is_need = m["category"].str.lower().isin(ESSENTIALS)
    needs = m[is_need]["amt"].sum()
    wants = total - needs
    by_cat = (m.groupby("category")["amt"].agg(["sum", "count"])
               .sort_values("sum", ascending=False))
    small = m[~is_need & (m["amt"] < 500)]          # the sneaky little ones
    biggest = m[~is_need].nlargest(1, "amt")

    facts = {
        "period": label,
        "total_spent": round(total),
        "needs": round(needs),
        "wants": round(wants),
        "wants_percent": round(wants / total * 100) if total else 0,
        "top_categories": [
            {"category": c, "amount": round(r["sum"]),
             "percent": round(r["sum"] / total * 100), "times": int(r["count"])}
            for c, r in by_cat.head(3).iterrows()
        ],
        "small_want_buys_count": int(len(small)),
        "small_want_buys_total": round(small["amt"].sum()),
        "months_of_data_used": state["months_of_data"],
    }
    if not biggest.empty:
        facts["biggest_want_buy"] = str(biggest.iloc[0]["description"])
        facts["biggest_want_buy_amount"] = round(biggest.iloc[0]["amt"])
    fc = state["forecast"]
    if state["in_progress"] and fc and fc["hot_category"]:
        hot = fc["hot_category"]
        facts["running_hot_category"] = hot["category"]
        facts["hot_spent_so_far"] = round(hot["so_far"])
        facts["hot_usual_by_now"] = round(hot["usual_by_now"])
    return facts, by_cat["sum"]


def purchase_check(state, price, item=None, goal=None, goal_item=None):
    """'Should I buy this?' Shows the trade-off; the user decides."""
    fc = state["forecast"]
    left_before = fc["projected_left"] if fc else state["avg_savings"]
    left_after = left_before - price

    facts = {
        "item": item or None,
        "price": round(price),
        "money_left_this_month_before": round(left_before),
        "money_left_this_month_after": round(left_after),
        "months_of_data_used": state["months_of_data"],
    }

    # What it does to your savings goal
    if goal and goal > 0:
        without = goal_plan(state, goal)["months_needed"]
        with_it = goal_plan(state, goal + price)["months_needed"]
        facts["goal_item"] = goal_item or "savings goal"
        facts["goal_amount"] = round(goal)
        facts["goal_months_without"] = without
        facts["goal_months_with"] = with_it
        facts["goal_delay_months"] = (with_it - without
                                      if None not in (without, with_it) else None)

    # Put the price in terms you feel: "that's about 8 Swiggy orders"
    wants = [c for c in state["category_avg"].index if c.lower() not in ESSENTIALS]
    if fc and fc["hot_category"] and fc["hot_category"]["category"] in wants:
        wants.remove(fc["hot_category"]["category"])
        wants.insert(0, fc["hot_category"]["category"])
    for cat in wants:
        avg_buy = state["category_avg_txn"].get(cat, 0)
        if avg_buy >= 100 and price >= 2 * avg_buy:
            facts["swap_category"] = cat
            facts["swap_typical_buy"] = round(avg_buy)
            facts["swap_count"] = math.ceil(price / avg_buy)
            break

    if left_after < 0:
        facts["verdict"] = "not this month"
    elif facts.get("goal_delay_months"):
        facts["verdict"] = "yes, but it delays your goal"
    else:
        facts["verdict"] = "go for it"
    return facts


# ------------------------------------------------------------------
# Understanding the question without AI (offline fallback)
# ------------------------------------------------------------------

_AMOUNT = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?)?(?![a-z])", re.I)
_SAFE = ("safe to spend", "can i spend today", "how much can i spend",
         "per day", "daily budget", "aaj kitna", "roz kitna", "spend today")
_MONTHLY = ("emi", "loan", "per month", "/month", "a month", "monthly",
            "every month", "subscription", "rent", "gym", "/mo")
_PURCHASE = ("should i", "worth it", "can i afford", "afford", "is it ok to",
             "lena chahiye", "le loon", "kharid", "lu kya", "loon kya")
_GOAL = ("buy", "save for", "saving for", "goal", "when can", "purchase",
         "trip", "laptop", "phone", "bike", "get a")
_BREAKDOWN = ("where", "money go", "going", "leak", "kahan", "kidhar",
              "breakdown", "spend on what", "spending on")
_MONTH = ("my month", "this month", "how am i", "how's", "hows", "how is my",
          "doing", "overspend", "spent", "spending", "budget", "kaisa", "kitna")
_SKIP_WORDS = {"a", "an", "per", "for", "rupees", "rs", "inr", "month", "months",
               "every", "monthly", "emi", "loan", "the", "on", "of", "to", "k",
               "lakh", "lakhs", "lac", "lacs", "thousand", "rupee"}


def parse_amount(text):
    best = None
    for num, unit in _AMOUNT.findall(text):
        try:
            v = float(num.replace(",", ""))
        except ValueError:
            continue
        unit = unit.lower()
        if unit in ("k", "thousand"):
            v *= 1000
        elif unit.startswith(("lakh", "lac")):
            v *= 100000
        if best is None or v > best:
            best = v
    return best if best and best > 0 else None


def parse_question_rules(question):
    """Returns {'intent': safe|monthly_cost|purchase|goal|breakdown|month|unclear|other,
                'amount': float|None, 'item': str|None}"""
    t = question.lower()
    amount = parse_amount(t)
    item = None
    m = re.search(r"\d[\d,]*\s*(?:k|lakhs?)?\s+([a-z]+)", t)
    if m and m.group(1) not in _SKIP_WORDS:
        item = m.group(1)

    # Money words without an amount still count: the app will ask for it
    if any(w in t for w in _SAFE):
        intent = "safe"
    elif any(w in t for w in _MONTHLY):
        intent = "monthly_cost"
    elif any(w in t for w in _PURCHASE) and (amount or "buy" in t or "spend" in t):
        intent = "purchase"
    elif any(w in t for w in _GOAL):
        intent = "goal"
    elif any(w in t for w in _BREAKDOWN):
        intent = "breakdown"
    elif any(w in t for w in _MONTH):
        intent = "month"
    elif amount:
        intent = "unclear"
    else:
        intent = "other"
    return {"intent": intent, "amount": amount, "item": item}


# ------------------------------------------------------------------
# The twin's voice (used when there's no AI, and for the greeting)
# ------------------------------------------------------------------

def greeting(state, tone="Chill friend", lang="English"):
    """The twin speaks first, before you ask anything."""
    chill = tone.startswith("Chill")
    fc = state["forecast"]

    if fc is None:
        msg = _say(lang,
                   f"On average you save {inr(state['avg_savings'])} a month. "
                   "Ask me anything about your money.",
                   f"Average tum har mahine {inr(state['avg_savings'])} bachate ho. "
                   "Paise ke baare mein kuch bhi pucho.")
        return ("Hey! 👋 " + msg + " 💬") if chill else msg

    status = month_status(fc)
    month, proj = fc["month_name"], inr(fc["projected_spend"])
    usual = inr(fc["usual_spend"])

    if status == "short":
        msg = _say(lang,
                   f"Heads up: at this pace you'll spend about {proj} in {month}, "
                   f"{inr(-fc['projected_left'])} more than you've got this month.",
                   f"Dhyaan do: is speed se {month} mein lagbhag {proj} kharch hoga, "
                   f"jo is mahine ke paise se {inr(-fc['projected_left'])} zyada hai.")
    elif status == "over":
        msg = _say(lang,
                   f"You're spending faster than usual: about {proj} this {month} vs {usual} normally.",
                   f"Is mahine kharcha thoda tez chal raha hai: lagbhag {proj}, normally {usual} hota hai.")
    elif status == "under":
        msg = _say(lang,
                   f"Nice! You're on track to spend only about {proj} in {month}, less than your usual {usual}.",
                   f"Badhiya! {month} mein sirf lagbhag {proj} kharch hoga, normally {usual} hota hai.")
    else:
        msg = _say(lang,
                   f"{month} looks normal so far: you're heading for about {proj}, close to your usual {usual}.",
                   f"{month} abhi tak normal hai: lagbhag {proj} kharch hoga, normally {usual} hota hai.")

    hot = fc["hot_category"]
    if hot and status in ("short", "over"):
        msg += " " + _say(lang,
                          f"Biggest jump: {hot['category']}, {inr(hot['so_far'])} so far "
                          f"vs {inr(hot['usual_by_now'])} by this time usually.",
                          f"Sabse zyada {hot['category']} pe gaya: abhi tak {inr(hot['so_far'])}, "
                          f"normally is time tak {inr(hot['usual_by_now'])}.")

    if status in ("short", "over"):
        end = _say(lang, " Want help fixing it? 🙂", " Fix karne mein help karun? 🙂") if chill \
            else _say(lang, " Cut back this week.", " Is hafte kharcha kam karo.")
    else:
        end = " 🎉" if chill and status == "under" else ""
    return ("Hey! 👋 " if chill else "") + msg + end


def reply_text(intent, facts, tone="Chill friend", lang="English"):
    """Rule-based answer, used when the AI isn't available."""
    chill = tone.startswith("Chill")
    basis = _say(lang,
                 f"(Based on your last {_months(facts.get('months_of_data_used', 1))}, "
                 "assuming income and spending stay about the same.)",
                 f"(Pichhle {facts.get('months_of_data_used', 1)} mahine ke data se, "
                 "maan ke ki income aur kharcha same rahega.)")

    if intent == "monthly_cost":
        v, cost = facts["verdict"], inr(facts["new_monthly_cost"])
        left = facts["left_each_month_after_cost"]
        lines = {
            "comfortable": _say(lang, f"Yes, {cost} a month looks comfortable.",
                                f"Haan, {cost} har mahine aaram se ho jayega."),
            "tight but possible": _say(lang, f"{cost} a month is possible, but it'll be tight.",
                                       f"{cost} har mahine ho sakta hai, par tight rahega."),
            "risky": _say(lang, f"{cost} a month is risky for you right now.",
                          f"Abhi {cost} har mahine risky hai."),
            "not affordable": _say(lang, f"Honestly, {cost} a month isn't affordable right now.",
                                   f"Sach bolun toh, abhi {cost} har mahine afford nahi hoga."),
        }
        detail = _say(lang,
                      f" You'd have {inr(left)} left each month "
                      f"({facts['savings_rate_after_cost_percent']}% of income).",
                      f" Har mahine {inr(left)} bachega "
                      f"(income ka {facts['savings_rate_after_cost_percent']}%).")
        if left < 0:
            detail = _say(lang, f" You'd be short by {inr(-left)} every month.",
                          f" Har mahine {inr(-left)} kam padega.")
        return lines[v] + detail + " " + basis

    if intent == "goal":
        item, goal = facts["goal_item"], inr(facts["goal_amount"])
        m = facts["months_needed"]
        if m is None:
            text = _say(lang,
                        f"Right now you're not saving anything each month, so {item} ({goal}) isn't reachable yet.",
                        f"Abhi har mahine kuch bach nahi raha, toh {item} ({goal}) abhi possible nahi hai.")
        elif m == 0:
            text = _say(lang, f"You already have enough for {item}! 🎉",
                        f"{item} ke liye paise already ho gaye! 🎉")
        else:
            text = _say(lang,
                        f"If you put your usual savings towards it, you can get {item} ({goal}) "
                        f"in about {_months(m)}, around {facts['target_month']}.",
                        f"Agar apni savings isme daalo, toh {item.replace('your ', 'apna ')} ({goal}) lagbhag {m} mahine mein, "
                        f"{facts['target_month']} tak le sakte ho.")
        if "tip_category" in facts and m:
            text += " " + _say(lang,
                               f"Tip: spend {inr(facts['tip_cut_per_month'])} less on "
                               f"{facts['tip_category']} each month and you'll get there in {_months(facts['months_needed_with_tip'])}.",
                               f"Tip: {facts['tip_category']} pe har mahine {inr(facts['tip_cut_per_month'])} "
                               f"kam karo, toh {facts['months_needed_with_tip']} mahine mein.")
        return text + " " + basis

    if intent == "month":
        if not facts.get("month_in_progress"):
            return _say(lang,
                        f"You usually earn {inr(facts['avg_monthly_income'])} and spend "
                        f"{inr(facts['avg_monthly_spending'])}, saving {inr(facts['avg_monthly_savings'])} a month.",
                        f"Tum usually {inr(facts['avg_monthly_income'])} kamate ho aur "
                        f"{inr(facts['avg_monthly_spending'])} kharchte ho, {inr(facts['avg_monthly_savings'])} bachta hai.")
        text = _say(lang,
                    f"Day {facts['day_of_month']} of {facts['month']}: you've spent {inr(facts['spent_so_far'])}. "
                    f"At this pace you'll end around {inr(facts['projected_spend_this_month'])} "
                    f"(usually {inr(facts['usual_monthly_spend'])}).",
                    f"{facts['month']} ka din {facts['day_of_month']}: abhi tak {inr(facts['spent_so_far'])} kharch hua. "
                    f"Isi speed se mahina lagbhag {inr(facts['projected_spend_this_month'])} pe khatam hoga "
                    f"(normally {inr(facts['usual_monthly_spend'])}).")
        left = facts["projected_money_left_at_month_end"]
        text += " " + (_say(lang, f"You'd have about {inr(left)} left.", f"Lagbhag {inr(left)} bachega.")
                       if left >= 0 else
                       _say(lang, f"You'd be short by about {inr(-left)}.", f"Lagbhag {inr(-left)} kam padega."))
        if "biggest_jump_category" in facts:
            text += " " + _say(lang,
                               f"The big one is {facts['biggest_jump_category']}: "
                               f"{inr(facts['category_spent_so_far'])} vs {inr(facts['category_usual_by_now'])} usually by now.",
                               f"Sabse bada {facts['biggest_jump_category']} hai: "
                               f"{inr(facts['category_spent_so_far'])}, normally abhi tak {inr(facts['category_usual_by_now'])}.")
        return text

    if intent == "purchase":
        name, price = facts["item"], inr(facts["price"])
        item = _say(lang, f"the {name}" if name else "this", name or "ye")
        Item = item[0].upper() + item[1:]
        before, after = facts["money_left_this_month_before"], facts["money_left_this_month_after"]
        v = facts["verdict"]
        if v == "not this month":
            if before < 0:
                text = _say(lang,
                            f"Not this month, honestly. You're already heading {inr(-before)} short, "
                            f"so {item} ({price}) would make it {inr(-after)}. Waiting till next month is safer.",
                            f"Is mahine nahi, sach mein. Pehle se {inr(-before)} kam pad raha hai, "
                            f"{item} ({price}) lene se {inr(-after)} kam padega. Agle mahine tak ruko.")
            else:
                text = _say(lang,
                            f"Not this month. {Item} ({price}) would leave you {inr(-after)} short. "
                            "Waiting till next month is safer.",
                            f"Is mahine nahi. {Item} ({price}) lene se {inr(-after)} kam padega. Agle mahine tak ruko.")
        elif v == "yes, but it delays your goal":
            text = _say(lang,
                        f"You can afford {item} ({price}): you'd still have {inr(after)} left this month. "
                        f"But your {facts['goal_item']} goal moves from {_months(facts['goal_months_without'])} "
                        f"to {_months(facts['goal_months_with'])}.",
                        f"{Item} ({price}) le sakte ho, is mahine {inr(after)} bachega. Par {facts['goal_item']} "
                        f"goal {facts['goal_months_without']} se {facts['goal_months_with']} mahine ka ho jayega.")
        else:
            text = _say(lang,
                        f"Go for it! {Item} ({price}) still leaves you {inr(after)} this month"
                        + (f", and your {facts['goal_item']} goal stays on track." if "goal_item" in facts else "."),
                        f"Le lo! {Item} ({price}) ke baad bhi is mahine {inr(after)} bachega"
                        + (f", aur {facts['goal_item']} goal pe koi farak nahi." if "goal_item" in facts else "."))
        if "swap_category" in facts:
            text += " " + _say(lang,
                               f"For perspective, that's about {facts['swap_count']} {facts['swap_category']} orders.",
                               f"Samjho toh ye lagbhag {facts['swap_count']} baar ka {facts['swap_category']} hai.")
        end = (_say(lang, " Your call 🙂", " Tumhari marzi 🙂") if chill
               else _say(lang, " Decide if it's worth it.", " Socho, worth hai ya nahi."))
        return text + end

    if intent == "breakdown":
        tops = ", ".join(f"{c['category']} {inr(c['amount'])} ({c['percent']}%, {c['times']}x)"
                         for c in facts["top_categories"])
        text = _say(lang,
                    f"{facts['period']}: you spent {inr(facts['total_spent'])}. Needs {inr(facts['needs'])}, "
                    f"wants {inr(facts['wants'])} ({facts['wants_percent']}%). Biggest: {tops}.",
                    f"{facts['period']}: total {inr(facts['total_spent'])} kharch. Zaroori {inr(facts['needs'])}, "
                    f"shauk {inr(facts['wants'])} ({facts['wants_percent']}%). Sabse zyada: {tops}.")
        if facts["small_want_buys_count"] >= 3:
            text += " " + _say(lang,
                               f"Sneaky leak: {facts['small_want_buys_count']} small buys under ₹500 "
                               f"added up to {inr(facts['small_want_buys_total'])}.",
                               f"Chupa kharcha: ₹500 se chhote {facts['small_want_buys_count']} kharche "
                               f"milake {inr(facts['small_want_buys_total'])} ho gaye.")
        if "running_hot_category" in facts:
            text += " " + _say(lang,
                               f"{facts['running_hot_category']} is way above usual: "
                               f"{inr(facts['hot_spent_so_far'])} vs {inr(facts['hot_usual_by_now'])} by now.",
                               f"{facts['running_hot_category']} normal se bahut zyada hai: "
                               f"{inr(facts['hot_spent_so_far'])}, normally abhi tak {inr(facts['hot_usual_by_now'])}.")
        return text

    if intent == "safe":
        if facts and "safe_per_day" in facts:
            return safe_to_spend_text(facts, tone, lang)
        return _say(lang, "I need this month's transactions to work out what's safe to spend.",
                    "Safe kharcha batane ke liye is mahine ke transactions chahiye.")

    if intent == "unclear":
        return _say(lang,
                    f"Is {inr(facts['amount'])} a monthly payment (like an EMI) or a one-time buy? "
                    "Try: 'Can I afford ₹2,000 per month?' or 'When can I buy a ₹40,000 laptop?'",
                    f"{inr(facts['amount'])} har mahine dena hai (EMI jaisa) ya ek baar ka kharcha? "
                    "Aise pucho: '₹2,000 per month afford kar sakta hoon?' ya '₹40,000 laptop kab le sakta hoon?'")

    # off-topic
    return _say(lang,
                "I'm your money twin, so I'll stick to money 😄 Try one of the buttons above."
                if chill else "I only answer money questions. Try one of the buttons above.",
                "Main tumhara money twin hoon, paise ki baat karte hain 😄 Upar ke buttons try karo."
                if chill else "Main sirf paise ke sawaal ka jawab deta hoon. Upar ke buttons try karo.")


# ------------------------------------------------------------------
# Safe to spend + transaction alerts
# ------------------------------------------------------------------

# Categories that normally happen once a month: paying again = maybe a repeat
_ONCE_A_MONTH = {"subscriptions", "recharge", "mess", "housing", "rent",
                 "utilities", "fees", "education"}

_KEYWORD_CATEGORIES = {
    "swiggy": "Food delivery", "zomato": "Food delivery", "dominos": "Food delivery",
    "blinkit": "Groceries", "zepto": "Groceries", "bigbasket": "Groceries",
    "uber": "Transport", "ola": "Transport", "rapido": "Transport", "metro": "Transport",
    "amazon": "Shopping", "flipkart": "Shopping", "myntra": "Shopping", "meesho": "Shopping",
    "jio": "Recharge", "airtel": "Recharge", "recharge": "Recharge",
    "netflix": "Subscriptions", "spotify": "Subscriptions", "hotstar": "Subscriptions",
    "pvr": "Entertainment", "movie": "Entertainment", "bookmyshow": "Entertainment",
}


def _ordinal(n):
    if 10 <= n % 100 <= 20:
        return f"{n}th"
    return f"{n}{ {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th') }"


def guess_category(state, description):
    """Same category as last time for a known description, else by keyword."""
    d = description.strip().lower()
    exp = state["expenses"] if state is not None else None
    if exp is not None and "description" in exp.columns:
        seen = exp[exp["description"].astype(str).str.lower() == d]
        if not seen.empty:
            return seen["category"].iloc[-1]
    for word, cat in _KEYWORD_CATEGORIES.items():
        if re.search(rf"\b{word}\b", d):
            return cat
    return "Other"


def _recurring(state, frame, essentials_only):
    """Things that happened in EVERY past month at about the same day and
    haven't happened yet this month."""
    if not state["in_progress"] or "description" not in frame.columns:
        return []
    complete = state["complete_months"]
    if len(complete) < 2:
        return []
    day, cur = state["as_of"].day, state["current_month"]
    keys = frame["description"].astype(str).str.lower()
    out = []
    for key, grp in frame[frame["month"].isin(complete)].groupby(keys):
        if grp["month"].nunique() < len(complete):
            continue
        if essentials_only and grp["category"].iloc[-1].lower() not in (ESSENTIALS | _ONCE_A_MONTH):
            continue
        typical_day = int(grp["date"].dt.day.median())
        done_now = frame[(frame["month"] == cur) & (keys == key)]
        if typical_day > day and done_now.empty:
            due = state["as_of"].replace(day=min(typical_day, state["as_of"].days_in_month))
            out.append({"payment": str(grp["description"].iloc[-1]),
                        "amount": round(grp["amt"].mean()), "due": due.date()})
    return out


def recurring_upcoming(state):
    """Bills you pay every month that haven't come yet (e.g. a subscription)."""
    return _recurring(state, state["expenses"], essentials_only=True)


def safe_to_spend(state, upcoming=()):
    """How much you can spend per day until month-end, after keeping aside
    money for important payments. None if no month is in progress."""
    fc = state["forecast"]
    if fc is None:
        return None
    as_of = state["as_of"]
    month_end = as_of + pd.offsets.MonthEnd(0)
    days_left = max(fc["days_left"], 1)
    left = fc["income_received"] - fc["spent_so_far"]

    kept = []
    for u in upcoming or []:
        try:
            amount = float(u.get("amount") or 0)
            due = pd.Timestamp(u.get("due"))
        except (TypeError, ValueError):
            continue
        name = str(u.get("payment") or "").strip() or "Payment"
        if amount > 0 and pd.notna(due) and as_of < due <= month_end:
            kept.append({"payment": name, "amount": round(amount),
                         "due": due.strftime("%d %b")})
    kept.sort(key=lambda k: pd.Timestamp(f"{k['due']} {as_of.year}"))
    reserved = sum(k["amount"] for k in kept)
    free = left - reserved
    per_day = free / days_left

    usual_rest = state["avg_spend"] * (1 - fc["usual_share_by_now"])
    usual_per_day = usual_rest / days_left
    if free < 0:
        status = "short"
    elif per_day < 0.6 * usual_per_day:
        status = "tight"
    else:
        status = "ok"

    facts = {
        "month": fc["month_name"],
        "days_left": days_left,
        "money_left_this_month": round(left),
        "kept_aside": round(reserved),
        "kept_aside_for": kept,
        "free_to_spend": round(free),
        "safe_per_day": round(per_day),
        "usual_spend_rest_of_month": round(usual_rest),
        "usual_per_day": round(usual_per_day),
        "status": status,
        "months_of_data_used": state["months_of_data"],
    }
    expected = _recurring(state, state["income"], essentials_only=False)
    if expected:
        facts["income_expected_not_counted"] = [
            {"from": e["payment"], "amount": e["amount"], "around": e["due"].strftime("%d %b")}
            for e in expected
        ]
    return facts


def safe_to_spend_text(facts, tone="Chill friend", lang="English"):
    chill = tone.startswith("Chill")
    per, days = inr(facts["safe_per_day"]), facts["days_left"]
    if facts["status"] == "short" and facts["money_left_this_month"] < 0:
        kept = facts["kept_aside"]
        text = _say(lang,
                    f"You've already spent {inr(-facts['money_left_this_month'])} more than you got this month"
                    + (f", and {inr(kept)} is still needed for important payments" if kept else "")
                    + ". Only essentials until money comes in.",
                    f"Is mahine jitna aaya usse {inr(-facts['money_left_this_month'])} zyada kharch ho gaya"
                    + (f", aur {inr(kept)} zaroori payments ke liye abhi chahiye" if kept else "")
                    + ". Paise aane tak sirf zaroori kharcha.")
    elif facts["status"] == "short":
        text = _say(lang,
                    f"You have {inr(facts['money_left_this_month'])} left, but {inr(facts['kept_aside'])} "
                    f"is needed for important payments. You're {inr(-facts['free_to_spend'])} short, "
                    "so only essentials until money comes in.",
                    f"{inr(facts['money_left_this_month'])} bache hain, par {inr(facts['kept_aside'])} zaroori "
                    f"payments ke liye chahiye. {inr(-facts['free_to_spend'])} kam hai, sirf zaroori kharcha karo.")
    else:
        text = _say(lang,
                    f"You can safely spend {per} a day for the next {days} days. "
                    f"You usually spend about {inr(facts['usual_per_day'])} a day at this point in the month.",
                    f"Agle {days} din tak roz {per} tak aaram se kharch kar sakte ho. "
                    f"Normally is time pe tum roz lagbhag {inr(facts['usual_per_day'])} kharchte ho.")
        if facts["status"] == "tight":
            text += " " + (_say(lang, "So slow down a bit 🙂", "Thoda dheere chalo 🙂") if chill
                           else _say(lang, "Cut back now.", "Abhi kharcha kam karo."))
    return text


def transaction_alert(state, amount, description, upcoming=(), category=None, lang="English"):
    """The notification the twin would send right after a payment:
    what it does to your month, and whether anything looks wrong."""
    desc = (description or "Payment").strip()[:60] or "Payment"
    cat = category or guess_category(state, desc)
    exp = state["expenses"]
    lines, level = [], "ok"
    rank = {"ok": 0, "warn": 1, "alert": 2}

    def raise_to(new):
        nonlocal level
        if rank[new] > rank[level]:
            level = new

    cur = exp[exp["month"] == state["current_month"]] if state["in_progress"] else exp.iloc[0:0]
    descs = cur["description"].astype(str).str.lower() if "description" in cur.columns else None

    # 1. Does it look like a repeat charge?
    same_amount = cur["amt"].round() == round(amount)
    monthly_repeat = (cur[same_amount & (cur["category"] == cat)]
                      if cat.lower() in _ONCE_A_MONTH else cur.iloc[0:0])
    if descs is not None:
        same = cur[same_amount & (descs == desc.lower())]
        if not monthly_repeat.empty:
            when = monthly_repeat["date"].iloc[-1].strftime("%d %b")
            lines.append(("Charged twice?", _say(lang,
                f"You already paid {inr(amount)} for {desc} on {when}. If you didn't mean to pay again, contact them or your bank.",
                f"{desc} ke liye {inr(amount)} already {when} ko diya tha. Galti se dobara gaya ho toh unhe ya bank ko batao.")))
            raise_to("alert")
        elif not same.empty and (same["date"] == state["as_of"]).any():
            lines.append(("Paid twice today?", _say(lang,
                f"There's another {inr(amount)} payment for {desc} today. Check it wasn't a double payment.",
                f"Aaj {desc} ka {inr(amount)} ek aur baar gaya hai. Check karo double payment toh nahi.")))
            raise_to("alert")

    # 2. A big payment to someone you've never paid before
    all_descs = set(exp["description"].astype(str).str.lower()) if "description" in exp.columns else set()
    if desc.lower() not in all_descs and cat == "Other" and amount >= 1000:
        lines.append(("New payee", _say(lang,
            f"First time paying '{desc}'. If this wasn't you, call your bank right away and report it on 1930 or cybercrime.gov.in.",
            f"'{desc}' ko pehli baar payment gaya hai. Agar ye tumne nahi kiya, turant bank ko call karo aur 1930 ya cybercrime.gov.in pe report karo.")))
        raise_to("alert")

    # 3. Much bigger than usual for this kind of spend
    usual_buy = state["category_avg_txn"].get(cat, 0)
    if usual_buy and amount >= max(500, 3 * usual_buy):
        lines.append(("Bigger than usual", _say(lang,
            f"Your usual {cat} payment is about {inr(usual_buy)}. This one is {amount / usual_buy:.0f}x that.",
            f"Tumhara normal {cat} payment lagbhag {inr(usual_buy)} hota hai. Ye uska {amount / usual_buy:.0f} guna hai.")))
        raise_to("warn")

    # 4. What it does to the rest of your month
    before = safe_to_spend(state, upcoming)
    after_per_day = None
    if before:
        free_after = before["free_to_spend"] - amount
        after_per_day = free_after / before["days_left"]
        if free_after < 0 <= before["free_to_spend"] and before["kept_aside_for"]:
            k = before["kept_aside_for"][0]
            lines.append(("Uses money kept aside", _say(lang,
                f"This dips into money for {k['payment']} ({inr(k['amount'])}, due {k['due']}). "
                f"You're now {inr(-free_after)} short.",
                f"Ye {k['payment']} ({inr(k['amount'])}, {k['due']} tak) ke paise mein se gaya. "
                f"Ab {inr(-free_after)} kam hai.")))
            raise_to("warn")
        elif free_after < 0:
            lines.append(("Over budget", _say(lang,
                f"You're now {inr(-free_after)} short for the rest of {before['month']}.",
                f"{before['month']} ke baaki din ke liye ab {inr(-free_after)} kam hai.")))
            raise_to("warn")
        else:
            lines.append(("Rest of the month", _say(lang,
                f"Safe to spend goes from {inr(before['safe_per_day'])}/day to "
                f"{inr(after_per_day)}/day for {before['days_left']} days.",
                f"Roz ka safe kharcha {inr(before['safe_per_day'])} se {inr(after_per_day)} ho gaya, "
                f"{before['days_left']} din ke liye.")))
            if after_per_day < 0.5 * before["safe_per_day"]:
                raise_to("warn")   # it ate more than half of your daily budget

    # 5. Pattern: this kind of spend is piling up
    if state["in_progress"] and cat.lower() not in ESSENTIALS:
        n_now = int((cur["category"] == cat).sum()) + 1
        past = exp[exp["month"].isin(state["complete_months"]) & (exp["category"] == cat)
                   & (exp["date"].dt.day <= state["as_of"].day)]
        usual_n = len(past) / len(state["complete_months"])
        if n_now >= 3 and n_now > 2 * max(usual_n, 0.5):
            lines.append(("Pattern", _say(lang,
                f"That's your {_ordinal(n_now)} {cat} payment this month. By now you usually have {usual_n:.0f}.",
                f"Is mahine ka ye {n_now}va {cat} payment hai. Normally abhi tak {usual_n:.0f} hote hain.")))
            raise_to("warn")

    return {
        "level": level,
        "amount": round(amount),
        "description": desc,
        "category": cat,
        "lines": lines,
        "safe_per_day_before": before["safe_per_day"] if before else None,
        "safe_per_day_after": round(after_per_day) if after_per_day is not None else None,
    }

