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
        if job.get("vn_site") and re.fullmatch(r"\s*(vietnam|việt nam|viet nam|toàn quốc|nationwide)?\s*", loc, re.I):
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
            cs = [SHORT.get(c, c) for c in countries_in(restr_text + " ; " + loc) if c.lower() != "vietnam"]
            if cs:
                label = (cs[0] if len(cs) == 1 else " / ".join(cs[:2]) + (" …" if len(cs) > 2 else "")) + " only"
        if not label and not OK_REGION.search(restr_text + " " + loc):
            m = DESC_RESTRICT.search(desc)
            if m:
                phrase = m.group(0)
                label = region_label(phrase) or "Location restricted"
    label = label or title_region(job.get("title") or "")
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


# ---------------------------------------------------------------- country detection for "Remote, <somewhere>" postings
COUNTRIES = ["Afghanistan", "Argentina", "Australia", "Austria", "Bangladesh", "Belgium", "Brazil", "Bulgaria", "Cambodia", "Canada",
             "Chile", "China", "Colombia", "Costa Rica", "Croatia", "Cyprus", "Czech Republic", "Czechia", "Denmark", "Egypt", "Estonia",
             "Finland", "France", "Germany", "Ghana", "Greece", "Hong Kong", "Hungary", "India", "Indonesia", "Ireland", "Israel", "Italy",
             "Japan", "Kenya", "Latvia", "Lithuania", "Luxembourg", "Malaysia", "Malta", "Mexico", "Morocco", "Netherlands", "New Zealand",
             "Nigeria", "Norway", "Pakistan", "Peru", "Philippines", "Poland", "Portugal", "Romania", "Saudi Arabia", "Serbia", "Singapore",
             "Slovakia", "Slovenia", "South Africa", "South Korea", "Korea", "Spain", "Sri Lanka", "Sweden", "Switzerland", "Taiwan",
             "Thailand", "Turkey", "Türkiye", "Ukraine", "United Arab Emirates", "UAE", "United Kingdom", "United States", "Uruguay"]
CITY_COUNTRY = {
    "san francisco": "United States", "new york": "United States", "nyc": "United States", "seattle": "United States",
    "austin": "United States", "boston": "United States", "chicago": "United States", "denver": "United States",
    "atlanta": "United States", "dallas": "United States", "los angeles": "United States", "san jose": "United States",
    "washington": "United States", "palo alto": "United States", "mountain view": "United States", "columbus": "United States",
    "philadelphia": "United States", "miami": "United States", "portland": "United States", "san diego": "United States",
    "toronto": "Canada", "vancouver": "Canada", "montreal": "Canada", "ontario": "Canada", "london": "United Kingdom",
    "dublin": "Ireland", "berlin": "Germany", "munich": "Germany", "paris": "France", "amsterdam": "Netherlands",
    "barcelona": "Spain", "madrid": "Spain", "lisbon": "Portugal", "warsaw": "Poland", "stockholm": "Sweden",
    "tokyo": "Japan", "osaka": "Japan", "seoul": "South Korea", "sydney": "Australia", "melbourne": "Australia",
    "bengaluru": "India", "bangalore": "India", "hyderabad": "India", "pune": "India", "chennai": "India", "mumbai": "India",
    "manila": "Philippines", "taipei": "Taiwan", "kuala lumpur": "Malaysia", "jakarta": "Indonesia", "bangkok": "Thailand",
    "tel aviv": "Israel", "são paulo": "Brazil", "sao paulo": "Brazil", "mexico city": "Mexico", "bogota": "Colombia",
    "zurich": "Switzerland", "vienna": "Austria", "prague": "Czech Republic", "budapest": "Hungary", "cape town": "South Africa",
    "auckland": "New Zealand", "dubai": "United Arab Emirates", "shanghai": "China", "beijing": "China", "shenzhen": "China",
}
US_STATES = ["Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "Florida", "Georgia",
             "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts",
             "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey",
             "New Mexico", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island",
             "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Wisconsin", "Wyoming"]
US_CODES = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split()
_COUNTRY_RX = re.compile(r"\b(" + "|".join(re.escape(c) for c in sorted(COUNTRIES, key=len, reverse=True)) + r")\b", re.I)
_CITY_RX = re.compile(r"\b(" + "|".join(re.escape(c) for c in sorted(CITY_COUNTRY, key=len, reverse=True)) + r")\b", re.I)
_STATE_RX = re.compile(r"\b(" + "|".join(US_STATES) + r")\b|(?:Remote|Hybrid)\s*[-–,]\s*(?:" + "|".join(US_CODES) + r")\b")
TITLE_REGION = [("Europe only", r"\b(EMEA|EU|DACH|Nordics|Europe|European)\b"), ("Americas only", r"\b(AMER|AMERICAS|NORAM|NA)\b"),
                ("LATAM only", r"\bLATAM\b"), ("UK only", r"\bUK\b"), ("US only", r"\b(US|USA)\b"), ("Australia/NZ only", r"\bANZ\b")]
_NORMALISE = {"korea": "South Korea", "czechia": "Czech Republic", "türkiye": "Turkey", "uae": "United Arab Emirates"}


def countries_in(text: str) -> list[str]:
    found = []
    for m in _COUNTRY_RX.finditer(text or ""):
        c = m.group(1)
        c = _NORMALISE.get(c.lower(), next((x for x in COUNTRIES if x.lower() == c.lower()), c))
        if c not in found:
            found.append(c)
    for m in _CITY_RX.finditer(text or ""):
        c = CITY_COUNTRY[m.group(1).lower()]
        if c not in found:
            found.append(c)
    if _STATE_RX.search(text or "") and "United States" not in found:
        found.append("United States")
    return found


def title_region(title: str) -> str | None:
    t = title or ""
    if re.search(r"\bAPAC\b|Asia|Vietnam|Việt Nam|Global|Worldwide", t, re.I):
        return None
    for label, rx in TITLE_REGION:
        if re.search(rx, t):
            return label
    cs = [c for c in countries_in(re.sub(r"^[^(\-–,]*", "", t)) if c != "Vietnam"]  # only the part after "-", "(" or ","
    return (SHORT.get(cs[0], cs[0]) + " only") if cs else None

SHORT = {"United States": "US", "United Kingdom": "UK", "United Arab Emirates": "UAE"}
