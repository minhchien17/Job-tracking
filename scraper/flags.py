"""Company red flags: signs a posting may be a poor use of your time. Shown as warnings, never used to hide jobs."""
from __future__ import annotations

import re
from datetime import date

UNNAMED_CLIENT = re.compile(r"\bour client\b|\bfor (a|an|one of our) (leading |global |well[- ]known )?client|confidential (company|client)|"
                            r"khách hàng của chúng tôi|công ty bảo mật", re.I)
PAY_RISK = re.compile(r"commission[- ]only|unpaid (internship|trial|position|role|work)|no base salary|pay (a|an) (fee|deposit)|registration fee|training fee|phí đào tạo|đặt cọc", re.I)
NEGATED = re.compile(r"\b(never|not|no|won't|don't|do not|will not|without)\b", re.I)
VAGUE_WORDS = re.compile(r"fast[- ]paced|wear many hats|rockstar|ninja|guru|work hard,? play hard|like a family|other duties as assigned", re.I)


def text_signals(description: str) -> list[str]:
    d = description or ""
    out = []
    if UNNAMED_CLIENT.search(d):
        out.append("unnamed_client")
    for sent in re.split(r"(?<=[.!?])\s+", d):
        if PAY_RISK.search(sent) and not NEGATED.search(sent):  # skip anti-scam notices like "we never ask you to pay a fee"
            out.append("pay_risk")
            break
    if len(VAGUE_WORDS.findall(d)) >= 2:
        out.append("buzzwords")
    return out


def job_flags(job: dict, rec: dict, today: str, company_reposts: int = 0) -> list[dict]:
    flags = []
    posted_seen = sorted(set(rec.get("posted_seen") or []))
    reposts = max(0, len(posted_seen) - 1) + rec.get("reopened", 0)
    if reposts:
        flags.append({"code": "reposted", "level": "warn", "label": f"Reposted {reposts}×",
                      "detail": "The same job was taken down and posted again, or its date was refreshed. It may be hard to fill (high turnover or unclear needs)."})
    first = job.get("posted") or rec.get("first_seen")
    if first:
        try:
            age = (date.fromisoformat(today) - date.fromisoformat(min([first] + posted_seen))).days
        except ValueError:
            age = 0
        if age >= 25 and rec.get("status") == "open":
            flags.append({"code": "long_open", "level": "info", "label": f"Open {age} days",
                          "detail": "Still open after almost a month. Could be a slow process or an always-open (evergreen) posting."})
    if company_reposts >= 3:
        flags.append({"code": "company_reposts", "level": "warn", "label": "Company reposts often",
                      "detail": f"This company reposted {company_reposts} of its jobs in the last 30 days."})
    desc_len = job.get("desc_len")
    few_specifics = len(job.get("topics") or []) < 2 and len(job.get("matched") or []) < 3
    if not job.get("salary") and not job.get("via_email") and ((desc_len is not None and desc_len < 700) or few_specifics):
        flags.append({"code": "vague", "level": "warn", "label": "Vague post, no salary",
                      "detail": "No salary and very few concrete duties or requirements. Ask for the job description and pay range before spending time on it."})
    sig = job.get("text_flags") or []
    if "unnamed_client" in sig:
        flags.append({"code": "unnamed_client", "level": "info", "label": "Unnamed client",
                      "detail": "Posted by a recruiter for a company they don't name. Ask who the employer is before sharing your CV."})
    if "pay_risk" in sig:
        flags.append({"code": "pay_risk", "level": "danger", "label": "Pay risk",
                      "detail": "Mentions commission-only pay or a fee/deposit. Never pay to get a job."})
    if "buzzwords" in sig:
        flags.append({"code": "buzzwords", "level": "info", "label": "Buzzword-heavy",
                      "detail": "Phrases like 'fast-paced', 'wear many hats' or 'like a family' can hint at long hours or unclear scope. Ask about workload in the interview."})
    return flags
