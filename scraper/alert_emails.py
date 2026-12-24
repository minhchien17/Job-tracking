"""Jobs from the alert emails that Vietnamese job sites send you (VietnamWorks and TopCV).

TopCV blocks automated reading of its website, but it's happy to email you new jobs. When the Gmail secrets are set,
the daily run opens only messages from the two alert senders below and picks out the job title, company, salary,
location and link. Tracking codes are removed from the links. Nothing else in the mailbox is opened by this file.
"""
from __future__ import annotations

import email
import imaplib
import os
import re
import urllib.parse
from html.parser import HTMLParser

from .salary import parse_salary_text
from .sources import job
from .util import FetchError, parse_date

SENDERS = {"VietnamWorks": "jobalert@vietnamworks.com", "TopCV": "notify@information.topcv.vn"}
LINKS = {
    "VietnamWorks": re.compile(r"^https://(?:www\.)?vietnamworks\.com/[^/?#]+-(\d+)-jv$"),
    "TopCV": re.compile(r"^https://(?:www\.)?topcv\.vn/(?:viec-lam|brand)/[^?#]*?(\d+)\.html$"),
}
DAYS = 3
APPLY = re.compile(r"^(ứng tuyển|apply|xem)", re.I)
SALARY = re.compile(r"\d.*(triệu|tr\b|₫|vnd|usd|\$)|thương lượng|tho[ảả] ?thuận|thỏa thuận|negotiable|competitive|cạnh tranh|hấp dẫn|đăng nhập|sign in|login", re.I)
BLOCKS = {"p", "div", "td", "tr", "table", "li", "br", "h1", "h2", "h3", "h4"}


class _Lines(HTMLParser):
    """Turns the email into lines of text; a line that is a link keeps its address."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lines: list[tuple[str, str]] = []
        self.buf, self.href, self.skip = "", "", 0

    def flush(self):
        t = re.sub(r"\s+", " ", self.buf).strip()
        if t:
            self.lines.append((t, self.href))
        self.buf = ""

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script", "title"):
            self.skip += 1
        if tag in BLOCKS or tag == "a":
            self.flush()
        if tag == "a":
            self.href = dict(attrs).get("href") or ""

    def handle_endtag(self, tag):
        if tag in ("style", "script", "title"):
            self.skip = max(0, self.skip - 1)
        if tag in BLOCKS or tag == "a":
            self.flush()
        if tag == "a":
            self.href = ""

    def handle_data(self, data):
        if not self.skip:
            self.buf += data


def clean_link(href: str) -> str:
    """The job's own address: click-tracking wrappers and everything after "?" are dropped."""
    m = re.match(r"https?://[\w.-]+\.awstrack\.me/L0/([^/]+)/", href or "")
    url = urllib.parse.unquote(m.group(1)) if m else (href or "")
    return url.split("?")[0].split("#")[0].replace("http://", "https://", 1)


def parse_alert(site: str, html: str, sent: str | None = None) -> list[dict]:
    p = _Lines()
    p.feed(html)
    p.close()
    p.flush()
    out, seen = [], set()
    for i, (title, href) in enumerate(p.lines):
        url = clean_link(href)
        m = LINKS[site].match(url)
        if not m or m.group(1) in seen or APPLY.match(title):
            continue
        rest = []
        for t, h in p.lines[i + 1:i + 7]:
            if h:
                break
            rest.append(t)
        rest = [x.strip() for line in rest for x in line.split("|") if x.strip()]
        if not rest:
            continue
        company, details = rest[0], rest[1:]
        salary = next((x for x in details if SALARY.search(x)), "")
        date = next((x for x in details if re.search(r"\d{1,2}/\d{1,2}/\d{4}", x)), "")
        place = next((x for x in details if x not in (salary, date)), "")
        d = re.search(r"\d{1,2}/\d{1,2}/\d{4}", date)
        seen.add(m.group(1))
        out.append(job(source=site, source_id=m.group(1), title=title, company=company, url=url, location=re.sub(r"\s*\(mới\)", "", place),
                       posted=(parse_date(d.group(0)) if d else None) or sent, salary=parse_salary_text(salary, "VND") if re.search(r"\d", salary) else None,
                       vn_site=True, via_email=True))
    return out


def _html_part(msg) -> str:
    for part in msg.walk():
        if part.get_content_type() == "text/html":
            return (part.get_payload(decode=True) or b"").decode(part.get_content_charset() or "utf-8", errors="replace")
    return ""


def alert_emails(ctx) -> list[dict]:
    address, password = os.environ.get("GMAIL_ADDRESS", "").strip(), os.environ.get("GMAIL_APP_PASSWORD", "").strip()
    if not (address and password):
        raise FetchError("off: add the Gmail secrets to turn it on", status=0)
    out, seen = [], set()
    imap = imaplib.IMAP4_SSL("imap.gmail.com", 993, timeout=60)
    try:
        imap.login(address, password.replace(" ", ""))
        if imap.select('"[Gmail]/All Mail"', readonly=True)[0] != "OK":
            imap.select("INBOX", readonly=True)
        for site, sender in SENDERS.items():
            typ, data = imap.uid("SEARCH", "X-GM-RAW", f'"from:{sender} newer_than:{DAYS}d"')
            for uid in ((data[0] or b"").split() if typ == "OK" else [])[-10:]:
                typ, rows = imap.uid("FETCH", uid.decode(), "(BODY.PEEK[])")
                raw = next((r[1] for r in rows or [] if isinstance(r, tuple)), None)
                if typ != "OK" or not raw:
                    continue
                msg = email.message_from_bytes(raw)
                for j in parse_alert(site, _html_part(msg), parse_date(msg.get("Date"))):
                    if (site, j["source_id"]) not in seen:
                        seen.add((site, j["source_id"]))
                        out.append(j)
    except imaplib.IMAP4.error:
        raise FetchError("Gmail sign-in failed") from None  # never echo the server's reply: it can contain the address
    finally:
        try:
            imap.logout()
        except Exception:
            pass
    return out
