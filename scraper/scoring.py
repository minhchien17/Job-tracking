"""Match score 0-100 against the CV profile.

  Skills in the posting (title + description)   up to 60
  Role family (title)                           up to 25
  Seniority fit + location fit                  up to 15
  Minus: titles for a different kind of role, and languages you don't list
"""
from __future__ import annotations

import re


LANGS = r"japanese|korean|mandarin|chinese|cantonese|german|french|spanish|portuguese|italian|dutch|thai|indonesian|bahasa|turkish|arabic|hebrew|polish|russian|tiếng nhật|tiếng hàn|tiếng trung"
LANG_NEEDED = re.compile(
    rf"\b(fluent|fluency|native|proficien\w+|business[- ]level|thành thạo|bắt buộc)\b(?:[ \t]+[\w/-]+){{0,4}}?[ \t]+(?P<a>{LANGS})\b"
    rf"|\b(?P<b>{LANGS})\b[^.\n]{{0,25}}\b(required|mandatory|is a must|native|fluent|fluency|n[123]\b|bắt buộc|thành thạo)|\bjlpt[ -]?n[123]\b|\btopik\b", re.I)
LANG_OPTIONAL = re.compile(r"\b(plus|preferred|nice to have|bonus|advantage|asset|desirable|ideally|not required|or|lợi thế|ưu tiên|hoặc)\b", re.I)


def language_needed(desc: str) -> str | None:
    """A language the ad insists on, other than English and Vietnamese. "Japanese is a plus" doesn't count."""
    for m in LANG_NEEDED.finditer(desc or ""):
        # "fluent in English with a German team" and "proficient in polish work" aren't language demands
        if m.group("a") and (re.search(r"\bwith (?:an? |our |the )", m.group(0), re.I) or m.group("a") == "polish"):
            continue
        start = max(desc.rfind(".", 0, m.start()), desc.rfind("\n", 0, m.start())) + 1
        ends = [x for x in (desc.find("\n", m.end()), desc.find(".", m.end())) if x != -1]
        if not LANG_OPTIONAL.search(desc[start:min(ends) if ends else len(desc)]):
            w = (m.group("a") or m.group("b") or ("Japanese" if "jlpt" in m.group(0).lower() else "Korean")).lower()
            return {"tiếng nhật": "Japanese", "tiếng hàn": "Korean", "tiếng trung": "Chinese"}.get(w, w.title())
    return None


def location_points(loc: dict) -> int:
    v = loc.get("vietnam") or ("no" if loc.get("region_restricted") else "yes" if loc.get("home_city") else "check")
    return {"yes": 7, "no": 0}.get(v, 6 if loc.get("apac_friendly") else 3)


def total_points(b: dict, keep_min: int) -> int:
    base = b["skills"] + b["role"] + b["level"] + b["location"]
    minus = b.get("language", 0) + b.get("penalty", 0)
    total = base + minus
    # penalties move a job down the list but never out of it, or it would look as if the company had closed it
    if minus and base >= keep_min:
        total = max(total, keep_min)
    return max(0, min(100, total))


class Scorer:
    def __init__(self, profile: dict):
        self.p = profile
        self.skills = [(k, re.compile(k, re.I), w) for k, w in profile["skills"].items()]
        self.full = profile.get("skill_points_for_full_marks", 45)
        self.families = []
        for key, fam in profile["role_families"].items():
            pats = [re.compile(r"\b" + p if not p.startswith("\\b") else p, re.I) for p in fam["patterns"]]
            self.families.append((key, fam["label"], fam["points"], pats))
        self.excl = [re.compile(p, re.I) for p in profile["exclude_title_patterns"]]
        self.excl_unless = [w.lower() for w in profile["exclude_unless_title_has"]]
        self.senior = [re.compile(p, re.I) for p in profile["senior_patterns"]]
        self.too_senior = [re.compile(p, re.I) for p in profile["too_senior_patterns"]]
        self.too_junior = [re.compile(p, re.I) for p in profile["too_junior_patterns"]]
        self.keep_min = profile.get("keep_min_score", 0)
        self.penalties = [(re.compile(x["pattern"], re.I), re.compile(x["unless"], re.I) if x.get("unless") else None, x["points"], x["reason"])
                          for x in profile.get("title_penalties", [])]
        self.needs_skills = [re.compile(p, re.I) for p in profile.get("needs_skills_patterns", [])]
        self.own_langs = " ".join(profile.get("languages", [])).lower()
        self.gaps = [(label, re.compile(p, re.I)) for label, p in profile["gap_keywords"].items()]

    @staticmethod
    def _label(skill_key: str) -> str:
        first = skill_key.split("|")[0].replace("\\b", "")
        nice = {"sql": "SQL", "har": "HAR traces", "api": "APIs", "sla": "SLA", "itsm": "ITSM/ticketing",
                "saas": "SaaS", "microsoft 365": "Microsoft 365", "power automate": "Power Automate",
                "power platform": "Power Platform", "sharepoint": "SharePoint", "powershell": "PowerShell",
                "exchange online": "Exchange", "azure ad": "Entra ID / Intune", "azure": "Azure",
                "microsoft teams": "Teams", "onedrive": "OneDrive", "troubleshoot": "Troubleshooting",
                "root cause": "Root-cause analysis", "log analysis": "Log analysis", "escalat": "Escalation",
                "csat": "CSAT", "enterprise": "Enterprise clients", "knowledge base": "Knowledge base",
                "training": "Training/coaching", "workflow": "Workflow automation", "requirements": "Business analysis",
                "microsoft": "Microsoft stack", "windows": "Windows", "customer-facing": "Customer-facing",
                "vietnamese": "Vietnamese", "english": "English", "sharepoint online": "SharePoint Online",
                "sharepoint on-prem": "SharePoint On-Prem"}
        return nice.get(first, first.title())

    def title_family(self, title: str):
        for key, label, pts, pats in self.families:
            if any(p.search(title) for p in pats):
                return key, label, pts
        return None, None, 0

    def excluded(self, title: str) -> bool:
        t = title.lower()
        if any(w in t for w in self.excl_unless):
            return False
        return any(p.search(title) for p in self.excl)

    def score(self, job: dict, loc: dict) -> dict | None:
        title = job.get("title") or ""
        text = title + "\n" + " ".join(job.get("tags") or []) + "\n" + (job.get("description") or "")[:15000]
        if self.excluded(title):
            return None
        fam_key, fam_label, fam_pts = self.title_family(title)

        matched, raw = [], 0
        for key, rx, w in self.skills:
            if rx.search(text):
                raw += w
                lab = self._label(key)
                if lab not in matched:
                    matched.append(lab)
        skill_pts = min(60, round(60 * raw / self.full))

        # A job with an unrelated title only gets in if it really uses the CV skills.
        if not fam_key and raw < 22:
            return None
        # Vietnamese titles such as "hỗ trợ kỹ thuật" also cover machinery and construction, so the ad must mention IT skills
        if fam_key and raw < 6 and job.get("description") and any(p.search(title) for p in self.needs_skills):
            return None
        if fam_key == "stretch" and raw < 10:
            return None

        level_pts = 8
        if any(p.search(title) for p in self.too_senior):
            level_pts = 3
        elif any(p.search(title) for p in self.too_junior):
            level_pts = 3
        elif any(p.search(title) for p in self.senior):
            level_pts = 8
        else:
            level_pts = 6

        loc_pts = location_points(loc)

        lang_pen, lang_name = 0, None
        lang = re.search(rf"{LANGS}|bilingual", title, re.I)
        if lang:
            lang_name = lang.group(0).title() if lang.group(0).lower() != "bilingual" else None
        else:
            lang_name = language_needed((job.get("description") or "")[:15000])
        if (lang or lang_name) and not (lang_name and lang_name.lower() in self.own_langs):
            lang_pen = 15
        penalty, why = 0, None
        for rx, unless, pts, reason in self.penalties:
            if pts > penalty and rx.search(title) and not (unless and unless.search(title)):
                penalty, why = pts, reason
        breakdown = {"skills": skill_pts, "role": fam_pts, "level": level_pts, "location": loc_pts, "language": -lang_pen}
        if lang_pen and lang_name:
            breakdown["language_name"] = lang_name
        if penalty:
            breakdown.update({"penalty": -penalty, "penalty_reason": why})
        total = total_points(breakdown, self.keep_min)
        missing = [label for label, rx in self.gaps if rx.search(text)]
        if lang and "Bilingual" not in missing and lang.group(0).lower() == "bilingual":
            missing.insert(0, "Second language (bilingual role)")
        return {
            "score": total,
            "breakdown": breakdown,
            "family": fam_label or "Skills match",
            "matched": matched[:12],
            "missing": missing[:8],
        }


def role_group(title: str) -> str:
    """Group used to pick a market salary band."""
    t = title.lower()
    if re.search(r"manager|lead|head|director", t) and not re.search(r"account manager|success manager", t):
        return "management"
    if re.search(r"system(s)? admin|sysadmin|network admin|it admin|quản trị (hệ thống|mạng)", t):
        return "sysadmin"
    if re.search(r"system(s)? engineer|infrastructure engineer|kỹ sư hệ thống", t):
        return "system_engineer"
    if re.search(r"business analyst|\bba\b", t):
        return "analyst"
    if re.search(r"implementation|consultant|solutions|onboarding|professional services|triển khai", t):
        return "consulting"
    if re.search(r"it support|helpdesk|help desk|service desk|desktop|hỗ trợ (kỹ thuật|it)|nhân viên it|chuyên viên it|it (staff|executive|officer)", t):
        return "it_support"
    return "support"
