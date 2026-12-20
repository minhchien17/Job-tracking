"""Work mode, Ho Chi Minh City check, remote region restrictions and APAC-friendliness."""
from __future__ import annotations

import re

OK_REGION = re.compile(r"worldwide|anywhere|global|world ?wide|vietnam|việt nam|viet nam|\bvn\b|apac|asia|southeast asia|\bsea\b|"
                       r"gmt ?\+ ?7|utc ?\+ ?7|ict\b|emea ?& ?apac|international|all countries|any location", re.I)
APAC_HINT = re.compile(r"\bapac\b|asia|southeast asia|vietnam|việt nam|gmt ?\+ ?[5-9]|utc ?\+ ?[5-9]|singapore|philippines|"
                       r"malaysia|indonesia|thailand|australia|new zealand|japan|korea|hong kong|taiwan|india", re.I)
REGIONS = [
    ("US only", r"(?-i:\bUSA?\b|\bU\.S\.)|united states|\bamerica\b|north america|us-based|us based|usa only|us only|"
                r"\b(est|pst|cst|mst)\b|eastern time|pacific time"),
    ("Canada only", r"\bcanada\b"),
    ("UK only", r"(?-i:\bUK\b|\bU\.K\.)|united kingdom|\bbritain\b|england"),
    ("Europe only", r"europe|(?-i:\bEU\b|\bEEA\b)|emea|\bcet\b|germany|france|spain|netherlands|poland|portugal|ireland|italy|"
                    r"sweden|denmark|norway|finland|austria|belgium|switzerland|romania|czech"),
    ("LATAM only", r"latam|latin america|south america|brazil|mexico|argentina|colombia|chile|peru"),
    ("Africa only", r"africa|nigeria|kenya|south africa|egypt"),
    ("Australia/NZ only", r"australia|new zealand|\banz\b"),
    ("India only", r"\bindia\b"),
    ("Philippines only", r"philippines"),
]
DESC_RESTRICT = re.compile(
    r"(must|need to|required to|should) (be )?(be )?(located|based|reside|residing|live|living) in (the )?([A-Z][A-Za-z .]+)"
    r"|(authorized|authorised|eligible|legally able) to work in (the )?(US|U\.S\.|United States|UK|Canada|EU|Europe|Australia)"
    r"|(US|U\.S\.|UK|EU|Canadian|American)[- ]based (candidates|applicants) only"
    r"|open to (candidates|applicants) in (the )?(US|U\.S\.|United States|UK|Canada|Europe|EU|LATAM)( only)?", re.I)

HANOI_ETC = re.compile(r"hà nội|ha noi|hanoi|đà nẵng|da nang|danang|hải phòng|hai phong|cần thơ|can tho|bình dương|binh duong|"
                       r"đồng nai|dong nai|bắc ninh|bac ninh|nha trang|huế|hue\b", re.I)


def is_home_city(text: str, patterns: list[str]) -> bool:
    t = (text or "").lower()
    return any(p in t for p in patterns)


def detect_mode(job: dict) -> str:
    """remote / hybrid / onsite."""
    if job.get("work_mode") in ("remote", "hybrid", "onsite"):
        return job["work_mode"]
    blob = " ".join(str(job.get(k) or "") for k in ("title", "location")).lower()
    if "hybrid" in blob or "linh hoạt" in blob:
        return "hybrid"
    if re.search(r"remote|work from home|wfh|từ xa|anywhere|distributed", blob):
        return "remote"
    desc = (job.get("description") or "")[:3000].lower()
    if "hybrid" in desc and "remote" not in blob:
        return "hybrid"
    if re.search(r"fully remote|100% remote|remote-first|remote first|work from anywhere", desc):
        return "remote"
    return "onsite"


def region_label(text: str) -> str | None:
    """Return e.g. 'US only' if the text restricts to regions that exclude Vietnam, else None."""
    t = (text or "").strip()
    if not t:
        return None
    if OK_REGION.search(t):
        return None
    hits = [label for label, pat in REGIONS if re.search(pat, t, re.I)]
    if not hits:
        return None
    if len(hits) == 1:
        return hits[0]
    return " / ".join(h.replace(" only", "") for h in hits[:3]) + " only"


def assess(job: dict, home_patterns: list[str]) -> dict | None:
    """Return location info, or None if the job's location doesn't fit (e.g. on-site in Hanoi or abroad)."""
    mode = detect_mode(job)
    loc = job.get("location") or ""
    restr_text = job.get("restrictions_text") or ""
    desc = (job.get("description") or "")[:6000]
    info = {"mode": mode, "region_restricted": None, "apac_friendly": False, "home_city": False}

    if mode in ("onsite", "hybrid"):
        if is_home_city(loc, home_patterns):
            info["home_city"] = True
            return info
        # Vietnam-wide postings without a city, from Vietnamese sites: keep unless clearly another city
        if job.get("vn_site") and not HANOI_ETC.search(loc):
            info["home_city"] = True
            return info
        return None

    # remote
    structured = job.get("location_restrictions")
    label = None
    if structured is not None:
        countries = [c for c in structured if c]
        if countries and not any(re.search(r"vietnam|viet nam", c, re.I) for c in countries):
            label = (countries[0] + " only") if len(countries) == 1 else ", ".join(countries[:3]) + (" …" if len(countries) > 3 else "") + " only"
        if any(re.search(r"vietnam|viet nam", c, re.I) for c in countries):
            info["apac_friendly"] = True
    else:
        label = region_label(restr_text) or region_label(loc if loc.lower() != "remote" else "")
        if not label and not OK_REGION.search(restr_text + " " + loc):
            m = DESC_RESTRICT.search(desc)
            if m:
                phrase = m.group(0)
                label = region_label(phrase) or "Location restricted"
    if job.get("vn_site") or is_home_city(loc, home_patterns):
        label = None
        info["apac_friendly"] = True
    info["region_restricted"] = label

    tz = job.get("tz_restrictions")
    if tz:
        try:
            if any(4 <= float(x) <= 10 for x in tz):
                info["apac_friendly"] = True
            elif not label:
                info["region_restricted"] = "Time zone UTC" + ", ".join(f"{float(x):+g}" for x in tz[:3]) + " only"
        except (TypeError, ValueError):
            pass
    if not label and APAC_HINT.search(restr_text + " " + loc + " " + desc[:2500]):
        info["apac_friendly"] = True
    return info
