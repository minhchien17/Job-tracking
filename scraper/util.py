"""Shared helpers: HTTP with retries, HTML to text, date parsing."""
from __future__ import annotations

import gzip
import html
import json
import re
import time
import urllib.error
import urllib.request
import zlib
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser

VN_TZ = timezone(timedelta(hours=7))

BOT_UA = "PersonalJobTracker/1.0 (+https://github.com; personal job search dashboard, runs once a day)"
BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)


class FetchError(Exception):
    def __init__(self, message: str, status: int | None = None, blocked: bool = False):
        super().__init__(message)
        self.status = status
        self.blocked = blocked


def _decode(body: bytes, encoding: str | None) -> str:
    if encoding == "gzip":
        body = gzip.decompress(body)
    elif encoding == "deflate":
        body = zlib.decompress(body)
    return body.decode("utf-8", errors="replace")


def _looks_blocked(status: int, text: str) -> bool:
    t = text[:5000].lower()
    markers = ["just a moment", "cf-chl", "cloudflare", "attention required", "captcha",
               "access denied", "request blocked", "are you a robot", "perimeterx", "datadome"]
    return status in (401, 403, 429, 503) and any(m in t for m in markers) or status == 429


def fetch(url: str, *, method: str = "GET", headers: dict | None = None, data: dict | bytes | None = None,
          timeout: int = 30, retries: int = 2, browser: bool = False) -> str:
    """Return the response body as text. Raises FetchError (with .blocked) on failure."""
    hdrs = {
        "User-Agent": BROWSER_UA if browser else BOT_UA,
        "Accept": "application/json, text/html, application/xml;q=0.9, */*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9,vi;q=0.8",
        "Accept-Encoding": "gzip, deflate",
    }
    if headers:
        hdrs.update(headers)
    body = None
    if isinstance(data, dict):
        body = json.dumps(data).encode()
        hdrs.setdefault("Content-Type", "application/json")
    elif isinstance(data, bytes):
        body = data
    last: FetchError | None = None
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return _decode(resp.read(), resp.headers.get("Content-Encoding"))
        except urllib.error.HTTPError as e:
            try:
                text = _decode(e.read(), e.headers.get("Content-Encoding"))
            except Exception:
                text = ""
            blocked = _looks_blocked(e.code, text + str(e.headers))
            last = FetchError(f"HTTP {e.code}", status=e.code, blocked=blocked)
            if e.code in (400, 401, 403, 404, 410) or blocked:
                break
        except Exception as e:  # timeouts, DNS, TLS, connection reset
            last = FetchError(f"{type(e).__name__}: {e}")
        time.sleep(2 * (attempt + 1))
    raise last or FetchError("unknown error")


def fetch_json(url: str, **kw):
    text = fetch(url, **kw)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        blocked = _looks_blocked(403, text)
        raise FetchError("response was not JSON" + (" (bot protection page)" if blocked else ""), blocked=blocked)


class _Stripper(HTMLParser):
    BLOCK = {"p", "div", "br", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "section"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        elif tag in self.BLOCK:
            self.parts.append("\n")
        if tag == "li":
            self.parts.append("• ")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        elif tag in self.BLOCK:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def html_to_text(s: str | None) -> str:
    if not s:
        return ""
    if "&lt;" in s and "<" not in s:  # Greenhouse double-escapes HTML
        s = html.unescape(s)
    p = _Stripper()
    try:
        p.feed(s)
        p.close()
        text = "".join(p.parts)
    except Exception:
        text = re.sub(r"<[^>]+>", " ", s)
    text = html.unescape(text)
    text = re.sub(r"[ \t\r\f\v\u00a0]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return text.strip()


def parse_date(v) -> str | None:
    """Return ISO date (YYYY-MM-DD) in Vietnam time, or None."""
    if v is None or v == "":
        return None
    try:
        if isinstance(v, (int, float)):
            ts = float(v)
            if ts > 1e12:
                ts /= 1000
            dt = datetime.fromtimestamp(ts, tz=timezone.utc)
        else:
            s = str(v).strip()
            if re.fullmatch(r"\d{10,13}", s):
                return parse_date(int(s))
            try:
                dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
            except ValueError:
                try:
                    dt = parsedate_to_datetime(s)
                except Exception:
                    m = re.match(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", s)  # dd/mm/yyyy (Vietnamese sites)
                    if not m:
                        return None
                    dt = datetime(int(m.group(3)), int(m.group(2)), int(m.group(1)), tzinfo=VN_TZ)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(VN_TZ).date().isoformat()
    except Exception:
        return None


def today_vn() -> str:
    return datetime.now(VN_TZ).date().isoformat()


def now_vn_iso() -> str:
    return datetime.now(VN_TZ).isoformat(timespec="minutes")


def norm(s: str | None) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())
