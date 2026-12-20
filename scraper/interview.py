"""Interview preparation hints taken from the job posts themselves.

- topics(): which technical areas a post asks for (see config/interview_topics.json), ranked by how often they're mentioned.
- process(): sentences that describe the hiring or interview process (rounds, tests, take-home tasks).
- company_links(): search links to reviews and interview reports on sites that don't allow automated reading.
"""
from __future__ import annotations

import json
import re
import urllib.parse
from pathlib import Path

CFG = Path(__file__).resolve().parent.parent / "config" / "interview_topics.json"

PROCESS_RX = re.compile(
    r"interview|hiring process|recruitment process|selection process|our process|next steps?|take[- ]home|assessment|"
    r"technical (test|exercise|screen|task|challenge)|coding (test|challenge)|case study|presentation|\brounds?\b|"
    r"background check|reference check|phỏng vấn|vòng|bài test|quy trình tuyển dụng",
    re.I,
)
NOT_PROCESS = re.compile(r"equal opportunity|accommodation|disabilit|e-?verify|privacy notice|we do not discriminate|veteran", re.I)


class Topics:
    def __init__(self, path: Path = CFG):
        data = json.loads(path.read_text(encoding="utf-8"))
        self.items = data["topics"]
        self.rx = [(t["id"], re.compile(t["pattern"], re.I)) for t in self.items]

    def info(self) -> dict:
        return {t["id"]: {"name": t["name"], "prep": t["prep"], "pattern": t["pattern"]} for t in self.items}

    def topics(self, title: str, tags: list | None, description: str) -> list[list]:
        text = " ".join([title or "", " ".join(t for t in (tags or []) if t), description or ""])
        out = []
        for tid, rx in self.rx:
            n = len(rx.findall(text))
            if n:
                # the title counts extra: it's what the job is about
                out.append([tid, n + (3 if rx.search(title or "") else 0)])
        out.sort(key=lambda x: -x[1])
        return out[:10]


def process(description: str, limit: int = 4) -> list[str]:
    """Sentences about the interview / hiring process, as written in the post."""
    text = re.sub(r"\s+", " ", description or "")
    sentences = re.split(r"(?<=[.!?])\s+|\s+[•·▪]\s+|\s+-\s+(?=[A-Z])", text)
    out = []
    for s in sentences:
        s = s.strip(" -•")
        if 30 <= len(s) <= 400 and PROCESS_RX.search(s) and not NOT_PROCESS.search(s):
            if not any(s[:60] == o[:60] for o in out):
                out.append(s)
        if len(out) >= limit:
            break
    return out


def company_links(company: str, vn: bool) -> list[dict]:
    q = urllib.parse.quote_plus
    g = lambda query: "https://www.google.com/search?q=" + q(query)
    links = [
        {"source": "Glassdoor interviews", "url": g(f'"{company}" interview questions site:glassdoor.com'), "text": "Interview reports and questions from candidates"},
        {"source": "Glassdoor reviews", "url": f"https://www.glassdoor.com/Search/results.htm?keyword={q(company)}", "text": "Employee reviews and ratings"},
        {"source": "Indeed", "url": f"https://www.indeed.com/companies/search?q={q(company)}", "text": "Employee reviews and interview tips"},
        {"source": "Reddit", "url": "https://www.reddit.com/search/?q=" + q(f'"{company}" interview'), "text": "Candid interview stories"},
        {"source": "Blind", "url": "https://www.teamblind.com/search/" + urllib.parse.quote(company), "text": "Anonymous employee posts (mostly tech companies)"},
        {"source": "LinkedIn", "url": "https://www.linkedin.com/search/results/companies/?keywords=" + q(company), "text": "Company page, size and people who work there"},
    ]
    if vn:
        links[1:1] = [
            {"source": "ITviec reviews", "url": f"https://itviec.com/companies?query={q(company)}", "text": "Vietnamese IT employee reviews"},
            {"source": "1900.com.vn", "url": g(f'"{company}" review site:1900.com.vn'), "text": "Vietnamese company reviews and salary"},
            {"source": "Review công ty", "url": g(f'"{company}" review phỏng vấn'), "text": "Vietnamese interview experiences"},
        ]
    return links
