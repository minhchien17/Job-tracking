"""The root CV: the CV the daily research is based on.

Only a research profile is stored (cv/root-profile.json): headline, city, years, seniority, job titles,
skills, skill terms, languages, education level, a short professional summary and 3 achievement sentences
for cover letters. Your name, the CV file, its file name and its full text are never stored, because the repository is public.
The dashboard's "Replace root CV" button reads a new CV in the browser and saves only this profile.

build_profile() adapts config/profile.json to the root profile:
- skills in profile.json that the profile mentions keep their weight; others count for less,
- other skills listed in the profile are added,
- its job titles are added to the "core" role family, and exclusions that clash with them are dropped,
- the summary and cover-letter highlights come from the profile.
When the root profile is still the one profile.json was written for (same fingerprint), profile.json is used as it is.
"""
from __future__ import annotations

import copy
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CV_PROFILE = ROOT / "cv" / "root-profile.json"
META_FIELDS = ("saved_at", "saved_by")
PUBLIC_FIELDS = ("headline", "city", "years", "seniority", "titles", "skills", "skill_terms", "languages", "education", "summary", "highlights")
CV_JS = ROOT / "site" / "js" / "cv.js"

def redact(text: str) -> str:
    """Remove contact details (same rules as the dashboard)."""
    t = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "[email removed]", text)
    t = re.sub(r"(?:https?://)?(?:www\.)?(?:linkedin|facebook|github|zalo)\.[\w./-]+", "[link removed]", t, flags=re.I)
    t = re.sub(r"(?<!\d)(?:\+?\d[\d .()-]{7,}\d)(?!\d)", lambda m: m.group(0) if re.fullmatch(r"(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}", m.group(0).strip()) else "[phone removed]", t)
    return t


def load_catalogue() -> list[tuple[str, str]]:
    """The skill list used by the dashboard (site/js/cv.js), so both sides read CVs the same way."""
    try:
        js = CV_JS.read_text(encoding="utf-8")
    except OSError:
        return []
    out = []
    for label, pat in re.findall(r'S\("([^"]+)",\s*"((?:[^"\\]|\\.)*)"', js):
        out.append((label, pat.replace("\\\\", "\\")))
    return out


def read_root_cv() -> dict:
    if not CV_PROFILE.exists():
        return {}
    return json.loads(CV_PROFILE.read_text(encoding="utf-8"))


def profile_fingerprint(fields: dict) -> str:
    """Fingerprint of the research fields (same as the dashboard computes)."""
    core = {k: fields.get(k) for k in PUBLIC_FIELDS if fields.get(k) not in (None, "", [])}
    return hashlib.sha256(json.dumps(core, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()[:16]


def research_text(fields: dict) -> str:
    parts = [fields.get("headline", ""), " | ".join(fields.get("titles") or []), ", ".join(fields.get("skills") or []),
             ", ".join(fields.get("skill_terms") or []), ", ".join(fields.get("languages") or []), fields.get("summary", ""),
             " ".join(fields.get("highlights") or [])]
    return "\n".join(p for p in parts if p)


def build_profile(base: dict, fields: dict, log=print) -> tuple[dict, dict]:
    """Return (effective profile, info about the root CV for the dashboard)."""
    text = research_text(fields)
    fp = profile_fingerprint(fields) if fields else ""
    info = {k: fields.get(k) for k in META_FIELDS + PUBLIC_FIELDS}
    info.update({"fingerprint": fp, "mode": "none"})
    if not text.strip():
        info["mode"] = "missing"
        log("Root CV: cv/root-profile.json is missing, using config/profile.json as it is")
        return base, info
    if base.get("cv_fingerprint") == fp:
        info["mode"] = "baseline"
        log(f"Root CV {fp}: same profile that config/profile.json was written for, using it as it is")
        return base, info

    catalogue = load_catalogue()
    p = copy.deepcopy(base)
    low = text.lower()
    # 1. skills: keep weight if the profile mentions them, a quarter otherwise
    skills, kept, reduced = {}, 0, []
    for pat, w in base["skills"].items():
        if _safe_search(pat, low):
            skills[pat] = w
            kept += 1
        else:
            skills[pat] = max(1, round(w * 0.25))
            reduced.append(pat.split("|")[0].replace("\\b", ""))
    added = []
    for label, pat in catalogue:
        if _safe_search(pat, low) and not any(_safe_search(pat, k) for k in skills):
            skills[pat] = 4
            added.append(label)
    for term in fields.get("skill_terms") or []:  # free-text skills not in any list
        t = term.strip().lower()
        if len(t) > 2 and not any(_safe_search(k, t) for k in skills):
            skills[re.escape(t)] = 2
            added.append(term.strip())
    p["gap_keywords"] = {lab: pat for lab, pat in base.get("gap_keywords", {}).items() if not _safe_search(pat, low)}
    p["skills"] = skills
    on_cv = sum(w for pat, w in skills.items() if _safe_search(pat, low))
    p["skill_points_for_full_marks"] = max(25, min(base.get("skill_points_for_full_marks", 55), round(on_cv * 0.45)))
    # 2. role families: profile titles become core matches; drop exclusions that would hide the CV's own field
    titles = fields.get("titles") or []
    core = p["role_families"]["core"]["patterns"]
    for t in titles:
        pat = re.escape(t.lower()).replace("\\ ", "\\s+")
        if pat not in core:
            core.append(pat)
    title_text = " ".join(titles).lower()
    p["exclude_title_patterns"] = [x for x in base["exclude_title_patterns"] if not _safe_search(x, title_text)]
    # 3. words for the AI review and cover letters
    p["summary_for_ai"] = (f"{fields['headline']}. " if fields.get("headline") else "") + \
        (f"Roles: {', '.join(titles[:5])}. " if titles else "") + (f"{fields['years']}+ years of experience. " if fields.get("years") else "") + \
        (f"Based in {fields['city']}. " if fields.get("city") else "") + (fields.get("summary") or "") + \
        (f" Skills: {', '.join((fields.get('skills') or [])[:25])}." if fields.get("skills") else "")
    p["letter_highlights"] = [redact(h) for h in (fields.get("highlights") or [])][:3]
    p["letter_highlights_vi"] = []  # the Vietnamese sentences describe the old CV
    p["languages"] = fields.get("languages") or base.get("languages", [])
    p["title_penalties"] = [x for x in base.get("title_penalties", []) if not any(_safe_search(x["pattern"], t) for t in titles)]
    info.update({"mode": "derived", "kept_skills": kept, "reduced_skills": reduced[:20], "added_skills": added[:20]})
    log(f"Root CV {fp}: profile adapted — {kept} profile skills found, {len(reduced)} counted less, {len(added)} added; titles {titles}")
    return p, info


def _safe_search(pat: str, text: str) -> bool:
    try:
        return re.search(pat, text, re.I) is not None
    except re.error:
        return False
