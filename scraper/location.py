"""Work mode, Ho Chi Minh City check, remote region restrictions and APAC-friendliness."""
from __future__ import annotations

import re

OK_REGION = re.compile(r"worldwide|anywhere|global|world ?wide|vietnam|việt nam|viet nam|\bvn\b|apac|apj|asean|asia|southeast asia|\bsea\b|"
                       r"gmt ?\+ ?7|utc ?\+ ?7|ict\b|emea ?& ?apac|international|all countries|any location", re.I)
APAC_HINT = re.compile(r"\bapac\b|\bapj\b|\basean\b|asia|southeast asia|vietnam|việt nam|gmt ?\+ ?[5-9]|utc ?\+ ?[5-9]|singapore|philippines|"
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
    ("Americas only", r"\bamers?\b|\bamericas\b"),
    ("Middle East only", r"middle east|\bgcc\b|\bksa\b|\bmena\b"),
]
VIETNAM = re.compile(r"vietnam|việt nam|viet nam|\bvn\b", re.I)
APAC_NAMED = re.compile(r"\bapac\b|\bapj\b|\basean\b|\basia\b|asia[- ]pacific|southeast asia|gmt ?\+ ?7|utc ?\+ ?7", re.I)
ANYWHERE = re.compile(r"worldwide|world ?wide|anywhere|global|all countries|any location|international", re.I)
# "candidates based in Vietnam", "you must live in Singapore or Vietnam". An office or customers in Vietnam don't count.
DESC_VIETNAM = re.compile(
    r"\b(?:(?:candidates|applicants|talent)\b[^.\n]{0,40}\b(?:in|from|across)"
    r"|(?:must|should|need to|have to|required to) (?:currently )?(?:be )?(?:currently )?(?:based|located|live|living|reside|residing) in"
    r"|(?:hiring|hire|recruiting|recruit|open to|work remotely)(?: \w+)? (?:in|from|across|within))\b[^.\n]{0,80}\b(?:vietnam|viet nam)\b", re.I)
_VN = r"(?:vietnam|viet nam|việt nam)"
# In the location field "Asia Pacific excluding Vietnam" is always a rule. In the ad text it has to be about hiring:
# "no applications from outside Vietnam" or "customers everywhere except Vietnam" must not hide a job you can take.
PLACE_NOT_VIETNAM = re.compile(rf"\b(?:except(?: for)?|excluding|other than|outside(?: of)?|not in|not including)\b[^.;\n]{{0,40}}\b{_VN}\b", re.I)
NOT_VIETNAM = re.compile(
    rf"\b(?:hir(?:e|ing)|recruit\w*|open|remote(?:ly)?|work|candidates|applicants|anywhere|worldwide|globally)\b[^.;:\n]{{0,40}}"
    rf"\b(?:except(?: for)?|excluding|other than|not including)\b[^.;:\n]{{0,40}}\b{_VN}\b(?! (?:public )?holidays?)"
    rf"|\b(?:cannot|can't|can not|unable to|do not|don't|does not|doesn't|not (?:currently |able to )?)\s*(?:currently )?"
    rf"(?:hire|hiring|recruit|open to|accept|consider|employ|available (?:to|in|for))\b(?:(?!\b(?:outside|not in|agency|agencies|location|visa)\b)[^.;:\n]){{0,60}}\b{_VN}\b", re.I)
MUST_VIETNAM = re.compile(rf"\b(?:must|need to|have to|required to|only)\b[^.;\n]{{0,40}}\b(?:in|from)\b[^.;\n]{{0,30}}\b{_VN}\b", re.I)
DESC_RESTRICT = re.compile(
    r"(?:must|need to|required to|should) (?:be )?(?:currently )?(?:be )?(?:located|based|reside|residing|live|living) (?:in|within) (?:the )?(?P<place>[A-Z][A-Za-z .]+)"
    r"|(?:must|need to|required to) be (?:a |an )?(?:US|U\.S\.|United States) (?:citizen|person|resident)s?"
    r"|(authorized|authorised|eligible|legally able) to work in (the )?(US|U\.S\.|United States|UK|Canada|EU|Europe|Australia)"
    r"|(US|U\.S\.|UK|EU|Canadian|American)[- ]based (candidates|applicants) only"
    r"|(?-i:\b(?:US|USA|U\.S\.|UK|EU|Canada|Europe))[- ]only (?:role|position|job|opportunity|remote)"
    r"|(?-i:\b(?:US|USA|U\.S\.|UK|EU|Canadian|Canada)) (?:residents|citizens|candidates|applicants) only"
    r"|only (?:able to )?(?:hire|hiring|recruit|employ|(?:accept|accepting|consider|considering)(?: \w+)? (?:candidates|applicants|applications|people|residents)|(?:open|available) to)\b[^.\n]{0,40}?\b(?:in|from|to|within) (?:the )?(?-i:US|USA|U\.S\.|UK|EU|United States|United Kingdom|Canada|Europe)\b"
    r"|right to work in (?:the )?(?-i:US|USA|U\.S\.|UK|EU|United States|United Kingdom|Canada|Europe|Australia)\b"
    r"|open to (candidates|applicants) in (the )?(US|U\.S\.|United States|UK|Canada|Europe|EU|LATAM)( only)?", re.I)

HANOI_ETC = re.compile(r"hà nội|ha noi|hanoi|đà nẵng|da nang|danang|hải phòng|hai phong|cần thơ|can tho|bình dương|binh duong|"
                       r"đồng nai|dong nai|bắc ninh|bac ninh|nha trang|\bhuế|\bhue\b", re.I)

VN_CITY = re.compile(HANOI_ETC.pattern + r"|ho chi minh|hồ chí minh|\bhcmc?\b|saigon|sài gòn", re.I)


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


def text_restriction(desc: str, open_anywhere: bool) -> str | None:
    """A rule in the ad text such as "must be based in the US". Ads tagged "Anywhere" need a named place to be overruled."""
    for m in list(DESC_RESTRICT.finditer(desc))[:6]:
        start = max(desc.rfind(c, 0, m.start()) for c in ".;\n") + 1
        end = min([x for x in (desc.find("\n", m.end()), desc.find(". ", m.end()), desc.find(";", m.end())) if x != -1] or [len(desc)])
        sentence = desc[start:end]
        if re.search(r"\b(?:not|don't|doesn't)\s*$", desc[start:m.start()], re.I):      # "we do not only hire in the US"
            continue
        if OK_REGION.search(sentence):
            continue
        phrase, place = m.group(0), m.group("place") or ""
        if re.search(r"time ?zone", place, re.I) or VN_CITY.search(place):
            continue
        label = region_label(phrase)
        if not label:
            cs = countries_in(phrase)
            label = (SHORT.get(cs[0], cs[0]) + " only") if cs else None
        if label:
            return label
        if not open_anywhere and place[:1].isupper() and not re.match(r"(?:Our|Your|This|These|That|A|An|One)\b", place):
            return "Location restricted"
    return None


def vietnam_status(info: dict, *, vn_site: bool = False, location: str = "", restrictions: str = "", title: str = "", desc: str = "",
                   countries: list[str] | None = None, remote_home: bool = False) -> tuple[str, str]:
    """Can someone living in Vietnam take this job? ("yes" | "check" | "no", reason to show on the card)"""
    where = f"{location} {restrictions}"
    if info.get("home_city"):
        return "yes", "The job is in Ho Chi Minh City."
    if info.get("region_restricted"):
        return "no", f"The ad limits applicants: {info['region_restricted']}."
    if remote_home or HANOI_ETC.search(location):
        return "yes", "The job is in Vietnam."
    if vn_site:
        return "yes", "Posted on a Vietnamese job site."
    if any(VIETNAM.search(c) for c in countries or []) or VIETNAM.search(where) or VIETNAM.search(title):
        return "yes", "The ad lists Vietnam."
    if DESC_VIETNAM.search(desc):
        return "yes", "The ad text says people in Vietnam can apply."
    if APAC_NAMED.search(where) or APAC_NAMED.search(title):
        return "check", "Open to Asia-Pacific, but the ad doesn't name Vietnam. Ask which countries they can hire in."
    if ANYWHERE.search(where):
        return "check", "The ad says anywhere or worldwide, but doesn't name Vietnam. Some companies can only hire where they have an office."
    return "check", "The ad doesn't say which countries they hire from. Ask before you spend time on it."


def assess(job: dict, home_patterns: list[str]) -> dict | None:
    """Return location info, or None if the job's location doesn't fit (e.g. on-site in Hanoi or abroad)."""
    mode = detect_mode(job)
    loc = job.get("location") or ""
    restr_text = job.get("restrictions_text") or ""
    title = job.get("title") or ""
    desc = (job.get("description") or "")[:8000]
    info = {"mode": mode, "region_restricted": None, "apac_friendly": False, "home_city": False}
    vn_site = bool(job.get("vn_site"))

    def done():
        info["vietnam"], info["vn_reason"] = vietnam_status(info, vn_site=vn_site, location=loc, restrictions=restr_text, title=title, desc=desc,
                                                            countries=job.get("location_restrictions"), remote_home=is_home_city(loc, home_patterns))
        return info

    if mode in ("onsite", "hybrid"):
        if is_home_city(loc, home_patterns):
            info["home_city"] = True
            return done()
        # Vietnam-wide postings without a city, from Vietnamese sites: keep unless clearly another city
        if vn_site and re.fullmatch(r"\s*(vietnam|việt nam|viet nam|toàn quốc|nationwide)?\s*", loc, re.I):
            info["home_city"] = True
            return done()
        return None

    # remote
    structured = job.get("location_restrictions")
    label = None
    names_ok = bool(OK_REGION.search(restr_text + " " + loc))
    if structured is not None:
        countries = [c for c in structured if c]
        if countries and not any(VIETNAM.search(c) for c in countries):
            label = (countries[0] + " only") if len(countries) == 1 else ", ".join(countries[:3]) + (" …" if len(countries) > 3 else "") + " only"
        if any(VIETNAM.search(c) for c in countries):
            info["apac_friendly"] = names_ok = True
    else:
        label = region_label(restr_text) or region_label(loc if loc.lower() != "remote" else "")
        if not label and not names_ok:
            cs = [SHORT.get(c, c) for c in countries_in(restr_text + " ; " + loc) if c.lower() != "vietnam"]
            if cs:
                label = (cs[0] if len(cs) == 1 else " / ".join(cs[:2]) + (" …" if len(cs) > 2 else "")) + " only"
    if not label and not VIETNAM.search(f"{restr_text} {loc} {title} {' '.join(structured or [])}"):
        label = title_region(title) or text_restriction(desc, open_anywhere=names_ok)
    if vn_site or is_home_city(loc, home_patterns):
        label = None
        info["apac_friendly"] = True
    elif PLACE_NOT_VIETNAM.search(f"{restr_text} ; {loc} ; {title}") or (NOT_VIETNAM.search(desc) and not MUST_VIETNAM.search(desc)):
        label = "Not open to Vietnam"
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
    # "Open to Asia" must come from the location or the title: a list of offices in the ad text isn't a promise
    if not info["region_restricted"] and APAC_HINT.search(f"{restr_text} {loc} {title}"):
        info["apac_friendly"] = True
    return done()


# ---------------------------------------------------------------- country detection for "Remote, <somewhere>" postings
COUNTRIES = ["Afghanistan", "Argentina", "Australia", "Austria", "Bangladesh", "Belgium", "Brazil", "Bulgaria", "Cambodia", "Canada",
             "Chile", "China", "Colombia", "Costa Rica", "Croatia", "Cyprus", "Czech Republic", "Czechia", "Denmark", "Egypt", "Estonia",
             "Finland", "France", "Germany", "Ghana", "Greece", "Hong Kong", "Hungary", "India", "Indonesia", "Ireland", "Israel", "Italy",
             "Japan", "Kenya", "Latvia", "Lithuania", "Luxembourg", "Malaysia", "Malta", "Mexico", "Morocco", "Netherlands", "New Zealand",
             "Nigeria", "Norway", "Pakistan", "Peru", "Philippines", "Poland", "Portugal", "Qatar", "Romania", "Saudi Arabia", "Serbia", "Singapore",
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
    "auckland": "New Zealand", "brisbane": "Australia", "perth": "Australia", "adelaide": "Australia", "canberra": "Australia",
    "riyadh": "Saudi Arabia", "jeddah": "Saudi Arabia", "doha": "Qatar", "bucharest": "Romania", "krakow": "Poland", "manchester": "United Kingdom", "dubai": "United Arab Emirates", "shanghai": "China", "beijing": "China", "shenzhen": "China",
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
TITLE_REGION = [("Europe only", r"\b(EMEA|EU|DACH|Nordics|Benelux|Europe|European)\b"), ("Americas only", r"\b(AMER|AMERS|AMERICAS|Americas|NORAM|NA)\b"),
                ("LATAM only", r"\bLATAM\b"), ("UK only", r"\b(UK|UKI|UK&I)\b"), ("Middle East only", r"\b(KSA|MEA|MENA|GCC|Middle East)\b"),
                ("US only", r"\b(US|USA|SLED|PubSec|SoCal|NorCal|FedRAMP|Mid-?Atlantic|Midwest|New England)\b|\bU\.S\.|\bPublic Sector\b"), ("Australia/NZ only", r"\bANZ\b"),
                # sales territories: "Customer Success Manager - West", "Solutions Engineer (Northeast)"
                ("US only", r"[-–—,(|]\s*(US )?(East|West|Central|North ?[Ee]ast|North ?[Cc]entral|North ?[Ww]est|South ?[Ee]ast|South ?[Cc]entral|South ?[Ww]est|(East|West) Coast)\)?\s*$")]
_NORMALISE = {"korea": "South Korea", "czechia": "Czech Republic", "türkiye": "Turkey", "uae": "United Arab Emirates"}


ISO = {"us": "United States", "gb": "United Kingdom", "uk": "United Kingdom", "ro": "Romania", "pl": "Poland", "de": "Germany", "fr": "France", "es": "Spain",
       "it": "Italy", "pt": "Portugal", "nl": "Netherlands", "ie": "Ireland", "cz": "Czech Republic", "hu": "Hungary", "bg": "Bulgaria", "gr": "Greece", "se": "Sweden",
       "ca": "Canada", "mx": "Mexico", "br": "Brazil", "in": "India", "ph": "Philippines", "my": "Malaysia", "sg": "Singapore", "au": "Australia", "za": "South Africa",
       "ae": "United Arab Emirates", "sa": "Saudi Arabia", "tr": "Turkey", "ua": "Ukraine", "rs": "Serbia", "jp": "Japan", "kr": "South Korea"}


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
    m = re.search(r",\s*([a-z]{2})\s*$", text or "")  # "Bucharest, ro"
    if m and ISO.get(m.group(1)) and ISO[m.group(1)] not in found:
        found.append(ISO[m.group(1)])
    if _STATE_RX.search(text or "") and "United States" not in found:
        found.append("United States")
    return found


def title_region(title: str) -> str | None:
    t = title or ""
    if re.search(r"\bAPAC\b|\bAPJ\b|\bASEAN\b|Asia|Vietnam|Việt Nam|Global|Worldwide", t, re.I):
        return None
    for label, rx in TITLE_REGION:
        if re.search(rx, t):
            return label
    tail = re.sub(r"^[^(\-–,|]*", "", t) + " " + " ".join(re.findall(r"\bbased in (.*)$", t, re.I))  # after "-", "(" or ",", or "based in ..."
    cs = [c for c in countries_in(tail) if c != "Vietnam"]
    return (SHORT.get(cs[0], cs[0]) + " only") if cs else None


SHORT = {"United States": "US", "United Kingdom": "UK", "United Arab Emirates": "UAE"}
