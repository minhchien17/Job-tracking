"""The root CV: the CV the daily research is based on.

cv/root-cv.txt holds the CV text (contact details removed, because the repository is public) and
cv/root-cv.json says which file it came from and when. The dashboard's "Replace root CV" button
updates both; editing them on GitHub works too.

build_profile() adapts config/profile.json to the root CV:
- skills in profile.json that the CV mentions keep their weight; skills the CV doesn't mention count for less,
- other skills the CV mentions (from the dashboard's skill list in site/cv.js) are added,
- job titles in the CV are added to the "core" role family, and exclusions that clash with the CV are dropped,
- the summary and cover-letter highlights come from the CV.
When the root CV is still the one profile.json was written for (same fingerprint), profile.json is used as it is.
"""
from __future__ import annotations

import copy
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CV_TXT = ROOT / "cv" / "root-cv.txt"
CV_META = ROOT / "cv" / "root-cv.json"
CV_JS = ROOT / "site" / "cv.js"

ROLE_NOUNS = re.compile(
    r"\b(engineer|specialist|consultant|analyst|manager|developer|administrator|admin|architect|officer|executive|"
    r"coordinator|accountant|designer|lead|technician|representative|associate|assistant|agent|expert|advisor|"
    r"chuyên viên|kỹ sư|nhân viên|trưởng)\b",
    re.I,
)
NOT_TITLE = re.compile(r"@|https?:|\d{5,}|summary|skills|experience|education|languages|reference", re.I)


def fingerprint(text: str) -> str:
    norm = re.sub(r"\s+", " ", text or "").strip().lower()
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()[:16]


def redact(text: str) -> str:
    """Remove contact details (same rules as the dashboard)."""
    t = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "[email removed]", text)
    t = re.sub(r"(?:https?://)?(?:www\.)?(?:linkedin|facebook|github|zalo)\.[\w./-]+", "[link removed]", t, flags=re.I)
    t = re.sub(r"(?<!\d)(?:\+?\d[\d .()-]{7,}\d)(?!\d)", lambda m: m.group(0) if re.fullmatch(r"(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}", m.group(0).strip()) else "[phone removed]", t)
    return t


def load_catalogue() -> list[tuple[str, str]]:
    """The skill list used by the dashboard (site/cv.js), so both sides read CVs the same way."""
    try:
        js = CV_JS.read_text(encoding="utf-8")
    except OSError:
        return []
    out = []
    for label, pat in re.findall(r'S\("([^"]+)",\s*"((?:[^"\\]|\\.)*)"', js):
        out.append((label, pat.replace("\\\\", "\\")))
    return out


def read_root_cv() -> tuple[str, dict]:
    text = CV_TXT.read_text(encoding="utf-8") if CV_TXT.exists() else ""
    meta = json.loads(CV_META.read_text(encoding="utf-8")) if CV_META.exists() else {}
    return text, meta


def guess_name(text: str) -> str:
    for line in text.splitlines():
        l = line.strip()
        if 3 < len(l) < 50 and not re.search(r"@|\d{3}|curriculum|resume|\bcv\b|\[", l, re.I):
            return " ".join(w.capitalize() if w.isupper() else w for w in l.split())
    return ""


def guess_titles(text: str) -> list[str]:
    out: list[str] = []
    for raw in re.split(r"\n|\|", text):
        l = raw.strip(" -•·")
        if not (4 < len(l) < 80) or NOT_TITLE.search(l) or not ROLE_NOUNS.search(l):
            continue
        clean = re.sub(r"\s*[–—-]\s+.*$", "", l)
        clean = re.sub(r"\(.*?\)|\b(19|20)\d{2}\b.*$|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\b.*$", "", clean, flags=re.I).strip(" ,.-")
        if 4 < len(clean) and len(clean.split()) <= 6 and clean.lower() not in (o.lower() for o in out):
            out.append(clean)
        if len(out) >= 6:
            break
    return out


def guess_years(text: str) -> int | None:
    m = re.search(r"(\d{1,2})\+?\s*(years|yrs|năm)", text, re.I)
    return int(m.group(1)) if m else None


VERB_START = re.compile(r"(serve|design|build|built|partner|diagnose|escalate|lead|led|manage|managed|cut|achieved|resolved|created|"
                        r"developed|delivered|improved|reduced|increased|implemented|launched|owned|coordinated|trained|coached|"
                        r"supported|handled|automated|migrated|analy[sz]ed|translated|shared|named|drove|ran|set up|wrote)\b", re.I)


def highlights(text: str) -> list[str]:
    """Up to 3 achievement sentences, turned into first person for cover letters."""
    bullets = [re.sub(r"\s+", " ", l.strip(" -•*·")) for l in text.splitlines() if re.match(r"\s*[-•*·]\s+", l)]
    if not bullets:
        flat = re.sub(r"\s+", " ", text)
        bullets = [x.strip() for x in re.split(r"(?<=[.!?])\s+", flat)]
    out = []
    for b in bullets:
        if not (40 <= len(b) <= 320) or re.search(r"removed\]|@|https?:", b) or not VERB_START.match(b):
            continue
        out.append((b, bool(re.search(r"\d", b))))
    out.sort(key=lambda x: not x[1])  # sentences with numbers first, otherwise CV order
    res = []
    for b, _ in out[:3]:
        b = b.rstrip(".")
        res.append("I " + (b[0].lower() + b[1:]) + ".")
    return res


def summary_paragraph(text: str) -> str:
    m = re.search(r"(?:summary|profile|about me|objective)\s*\n?(.{80,900}?)(?:\n\s*\n|\n[A-Z ]{5,}\n)", text, re.I | re.S)
    return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""


def build_profile(base: dict, text: str, meta: dict, log=print) -> tuple[dict, dict]:
    """Return (effective profile, info about the root CV for the dashboard)."""
    fp = fingerprint(text)
    catalogue = load_catalogue()
    found_catalogue = [label for label, pat in catalogue if _safe_search(pat, text)]
    info = {
        "file_name": meta.get("file_name") or "root-cv.txt", "uploaded_at": meta.get("uploaded_at"), "uploaded_by": meta.get("uploaded_by"),
        "fingerprint": fp, "chars": len(text), "name": guess_name(text), "titles": guess_titles(text), "years": guess_years(text),
        "skills": found_catalogue[:40], "mode": "none",
    }
    if not text.strip():
        info["mode"] = "missing"
        log("Root CV: cv/root-cv.txt is missing, using config/profile.json as it is")
        return base, info
    if base.get("cv_fingerprint") == fp:
        info["mode"] = "baseline"
        info["summary"] = base.get("summary_for_ai", "")
        log(f"Root CV {fp}: same CV that config/profile.json was written for, using it as it is")
        return base, info

    p = copy.deepcopy(base)
    low = text.lower()
    # 1. skills: keep weight if the CV mentions them, a quarter otherwise
    skills, kept, reduced = {}, 0, []
    for pat, w in base["skills"].items():
        if _safe_search(pat, low):
            skills[pat] = w
            kept += 1
        else:
            skills[pat] = max(1, round(w * 0.25))
            reduced.append(pat.split("|")[0])
    added = []
    for label, pat in catalogue:
        if _safe_search(pat, low) and not any(_safe_search(pat, k) for k in skills):
            skills[pat] = 4
            added.append(label)
    # skills the CV now has should no longer be shown as gaps
    p["gap_keywords"] = {lab: pat for lab, pat in base.get("gap_keywords", {}).items() if not _safe_search(pat, low)}
    p["skills"] = skills
    on_cv = sum(w for pat, w in skills.items() if _safe_search(pat, low))
    p["skill_points_for_full_marks"] = max(25, min(base.get("skill_points_for_full_marks", 55), round(on_cv * 0.45)))
    # 2. role families: CV titles become core matches; drop exclusions that would hide the CV's own field
    titles = info["titles"]
    core = p["role_families"]["core"]["patterns"]
    for t in titles:
        pat = re.escape(t.lower()).replace("\\ ", "\\s+")
        if pat not in core:
            core.append(pat)
    title_text = " ".join(titles).lower()
    p["exclude_title_patterns"] = [x for x in base["exclude_title_patterns"] if not _safe_search(x, title_text)]
    # 3. words for the AI review and cover letters
    name = info["name"] or base.get("name", "")
    p["name"] = name
    summ = summary_paragraph(text)
    p["summary_for_ai"] = (f"{name}. " if name else "") + (f"Roles: {', '.join(titles[:4])}. " if titles else "") + \
        (f"{info['years']}+ years of experience. " if info["years"] else "") + (summ or re.sub(r"\s+", " ", text)[:700]) + \
        (f" Skills: {', '.join(found_catalogue[:20])}." if found_catalogue else "")
    p["letter_highlights"] = highlights(text) or base.get("letter_highlights", [])
    info.update({"mode": "derived", "summary": p["summary_for_ai"], "kept_skills": kept, "reduced_skills": reduced[:20], "added_skills": added[:20]})
    log(f"Root CV {fp}: profile adapted — {kept} profile skills found in the CV, {len(reduced)} counted less, {len(added)} added; titles {titles}")
    return p, info


def _safe_search(pat: str, text: str) -> bool:
    try:
        return re.search(pat, text, re.I) is not None
    except re.error:
        return False
