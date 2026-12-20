"""Match score 0-100 against the CV profile.

  Skills in the posting (title + description)   up to 60
  Role family (title)                           up to 25
  Seniority fit + location fit                  up to 15
"""
from __future__ import annotations

import re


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

        if loc["mode"] == "remote":
            loc_pts = 0 if loc["region_restricted"] else (7 if loc["apac_friendly"] else 5)
        else:
            loc_pts = 7 if loc["home_city"] else 2

        lang_pen = 0
        lang = re.search(r"japanese|korean|mandarin|chinese|cantonese|german|french|spanish|portuguese|italian|dutch|thai|"
                         r"indonesian|bahasa|turkish|arabic|hebrew|polish|russian|bilingual|tiếng nhật|tiếng hàn|tiếng trung", title, re.I)
        if lang:
            lang_pen = 15
        total = max(0, min(100, skill_pts + fam_pts + level_pts + loc_pts - lang_pen))
        missing = [label for label, rx in self.gaps if rx.search(text)]
        if lang and "Bilingual" not in missing and lang.group(0).lower() == "bilingual":
            missing.insert(0, "Second language (bilingual role)")
        return {
            "score": total,
            "breakdown": {"skills": skill_pts, "role": fam_pts, "level": level_pts, "location": loc_pts, "language": -lang_pen},
            "family": fam_label or "Skills match",
            "matched": matched[:12],
            "missing": missing[:8],
        }


def role_group(title: str) -> str:
    """Group used to pick a market salary band."""
    t = title.lower()
    if re.search(r"manager|lead|head|director", t) and not re.search(r"account manager|success manager", t):
        return "management"
    if re.search(r"analyst", t):
        return "analyst"
    if re.search(r"implementation|consultant|solutions|onboarding|professional services", t):
        return "consulting"
    if re.search(r"it support|helpdesk|help desk|service desk|desktop", t):
        return "it_support"
    return "support"
