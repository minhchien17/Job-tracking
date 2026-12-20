"""Salary parsing and conversion to VND per month."""
from __future__ import annotations

import re

from .util import fetch_json

# Used only if the live exchange-rate API is down (VND per 1 unit).
FALLBACK_VND_PER = {
    "VND": 1, "USD": 26300, "EUR": 30500, "GBP": 35000, "AUD": 17200, "CAD": 19000, "SGD": 20300,
    "JPY": 170, "CNY": 3650, "INR": 300, "PHP": 450, "HKD": 3380, "NZD": 15400, "CHF": 33000,
    "SEK": 2750, "PLN": 7100, "MYR": 6000, "THB": 780, "KRW": 18.5, "IDR": 1.6, "BRL": 4700,
    "MXN": 1400, "DKK": 4100, "NOK": 2500, "CZK": 1200, "ZAR": 1450, "AED": 7160, "TWD": 820,
}

SYMBOLS = [("US$", "USD"), ("A$", "AUD"), ("C$", "CAD"), ("S$", "SGD"), ("NZ$", "NZD"), ("HK$", "HKD"),
           ("$", "USD"), ("€", "EUR"), ("£", "GBP"), ("¥", "JPY"), ("₹", "INR"), ("₱", "PHP"), ("₫", "VND")]

HOURS_PER_MONTH = 160
PERIOD_TO_MONTH = {"hour": HOURS_PER_MONTH, "day": 21.7, "week": 4.33, "biweek": 2.17, "month": 1, "year": 1 / 12}


def load_rates(log) -> tuple[dict, str]:
    """Return (VND per unit for each currency, source description)."""
    try:
        data = fetch_json("https://open.er-api.com/v6/latest/USD", timeout=20)
        rates = data["rates"]  # units of X per 1 USD
        vnd_per_usd = rates["VND"]
        out = {cur: vnd_per_usd / r for cur, r in rates.items() if r}
        out["VND"] = 1
        return out, f"open.er-api.com, updated {data.get('time_last_update_utc', '')[:16]} (1 USD = {vnd_per_usd:,.0f} VND)"
    except Exception as e:
        log(f"Exchange rates: live API failed ({e}); using built-in fallback rates")
        return dict(FALLBACK_VND_PER), "built-in fallback rates (live rate API was unavailable)"


def norm_period(p: str | None) -> str | None:
    if not p:
        return None
    p = p.lower()
    if "hour" in p or p in ("hr", "h", "hourly"):
        return "hour"
    if "day" in p or "daily" in p:
        return "day"
    if "fortnight" in p or "biweek" in p:
        return "biweek"
    if "week" in p:
        return "week"
    if "month" in p or p in ("mo", "monthly"):
        return "month"
    if "year" in p or "annual" in p or p in ("yr", "pa", "y"):
        return "year"
    return None


def guess_period(amount: float, currency: str) -> str:
    """When a posting gives no period, guess from the size of the number."""
    if currency == "VND":
        return "year" if amount >= 1_000_000_000 else "month"
    usd_like = amount * FALLBACK_VND_PER.get(currency, 26300) / 26300
    if usd_like < 300:
        return "hour"
    if usd_like >= 20000:
        return "year"
    return "month"


_NUM = r"(\d[\d.,]*\s*(?:k|K|m|M|tr|triệu|million|mil)?)"


def _to_number(tok: str, currency_hint: str | None) -> float | None:
    t = tok.strip().lower().replace(" ", "")
    mult = 1
    for suf, m in (("triệu", 1e6), ("million", 1e6), ("mil", 1e6), ("tr", 1e6), ("k", 1e3), ("m", 1e6)):
        if t.endswith(suf):
            mult = m
            t = t[: -len(suf)]
            break
    if not t:
        return None
    # "1.500.000" or "1,500,000" -> thousands separators; "1.5" -> decimal
    if re.fullmatch(r"\d{1,3}([.,]\d{3})+", t):
        t = re.sub(r"[.,]", "", t)
    else:
        t = t.replace(",", ".")
        if t.count(".") > 1:
            t = t.replace(".", "")
    try:
        return float(t) * mult
    except ValueError:
        return None


def parse_salary_text(text: str | None, default_currency: str | None = None) -> dict | None:
    """Parse free text like '$50k - $70k / year', '20 - 35 triệu', 'Up to 2,000 USD'."""
    if not text:
        return None
    s = str(text).strip()
    low = s.lower()
    if not re.search(r"\d", s) or any(w in low for w in ("negotiat", "thỏa thuận", "thoả thuận", "competitive", "cạnh tranh")) and not re.search(r"\d{2}", s):
        return None
    cur = None
    m = re.search(r"\b(USD|EUR|GBP|AUD|CAD|SGD|VND|JPY|INR|PHP|NZD|HKD|CHF|SEK|PLN|MYR|THB|KRW|IDR|BRL|MXN|DKK|NOK|CZK|ZAR|AED|TWD|CNY)\b", s, re.I)
    if m:
        cur = m.group(1).upper()
    else:
        for sym, code in SYMBOLS:
            if sym in s:
                cur = code
                break
    if not cur and re.search(r"triệu|\btr\b|vnđ|đồng|đ\b", low):
        cur = "VND"
    cur = cur or default_currency
    if not cur:
        return None
    nums = [n for n in (_to_number(x, cur) for x in re.findall(_NUM, s)) if n]
    # "20 - 35 triệu": unit only on the last number
    if cur == "VND" and len(nums) == 2 and nums[1] >= 1e6 > nums[0]:
        nums[0] *= 1e6
    if cur == "VND" and nums and all(n < 1000 for n in nums) and re.search(r"triệu|tr\b|million", low):
        nums = [n * 1e6 for n in nums]
    if cur != "VND" and len(nums) == 2 and nums[1] >= 1000 > nums[0] and re.search(r"\d\s*k\b", low):
        nums[0] *= 1000
    nums = [n for n in nums if n >= 5]
    if not nums:
        return None
    period = None
    if re.search(r"/\s*h(ou)?r|per hour|hourly|an hour|/h\b", low):
        period = "hour"
    elif re.search(r"/\s*day|per day|daily", low):
        period = "day"
    elif re.search(r"/\s*w(ee)?k|per week|weekly", low):
        period = "week"
    elif re.search(r"/\s*mo|per month|monthly|a month|/tháng|tháng", low):
        period = "month"
    elif re.search(r"/\s*y(ea)?r|per year|annual|yearly|a year|\bpa\b|/năm|năm", low):
        period = "year"
    lo, hi = (min(nums[:2]), max(nums[:2])) if len(nums) >= 2 else (None, nums[0]) if "up to" in low or "tới" in low or "đến" in low else (nums[0], None)
    return {"min": lo, "max": hi, "currency": cur, "period": period, "text": s[:80]}


def to_vnd_month(sal: dict | None, rates: dict) -> dict | None:
    """Add min_vnd/max_vnd per month. Returns None when there is no usable figure."""
    if not sal:
        return None
    cur = (sal.get("currency") or "").upper() or None
    lo, hi = sal.get("min"), sal.get("max")
    try:
        lo = float(lo) if lo not in (None, "", 0) else None
        hi = float(hi) if hi not in (None, "", 0) else None
    except (TypeError, ValueError):
        return None
    if not cur or (lo is None and hi is None):
        return None
    rate = rates.get(cur)
    if not rate:
        return None
    period = norm_period(sal.get("period")) or guess_period(hi or lo, cur)
    f = PERIOD_TO_MONTH[period] * rate
    out = dict(sal)
    out.update({
        "currency": cur,
        "period": period,
        "min_vnd": round(lo * f) if lo else None,
        "max_vnd": round(hi * f) if hi else None,
    })
    # sanity check: drop absurd values (parsing mistakes)
    top = out["max_vnd"] or out["min_vnd"]
    if top < 2_000_000 or top > 2_000_000_000:
        return None
    return out


def best_monthly_vnd(sal: dict | None) -> int | None:
    """Top of the posted range, used for the minimum-salary rule."""
    if not sal:
        return None
    return sal.get("max_vnd") or sal.get("min_vnd")
