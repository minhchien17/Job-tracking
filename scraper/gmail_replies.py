"""Daily check of your Gmail for replies from companies you applied to.

Only email *headers* are read (subject, sender, date), never the message text. Emails that look
recruitment-related are kept, encrypted with your TRACKER_KEY passphrase and published as
site/data/replies.enc.json. The dashboard asks for the same passphrase once and matches the replies
to your applications on your own device. Without the passphrase the file is unreadable, so the
public website does not reveal your email subjects.

Needs the secrets GMAIL_ADDRESS, GMAIL_APP_PASSWORD and TRACKER_KEY. Skipped if any is missing.
"""
from __future__ import annotations

import base64
import datetime as dt
import email.header
import email.utils
import imaplib
import json
import os
import re

LOOKBACK_DAYS = 90
PBKDF2_ITERATIONS = 250_000

# Senders used by hiring systems and job sites
ATS_DOMAINS = re.compile(
    r"greenhouse(-mail)?\.io|lever\.co|hire\.lever|ashbyhq\.com|workablemail\.com|workable\.com|smartrecruiters\.com|recruitee\.com|"
    r"myworkday(jobs)?\.com|workday\.com|icims\.com|bamboohr\.com|teamtailor(-mail)?\.com|personio\.(de|com)|breezy(mail)?\.hr|jobvite\.com|"
    r"successfactors|taleo\.net|jazzhr|applytojob\.com|pinpointhq\.com|rippling\.com|dover\.com|gem\.com|hirebridge|recruiterbox|"
    r"vietnamworks\.com|topcv\.vn|itviec\.com|topdev\.vn|careerviet\.vn|careerlink\.vn|glints\.com|indeed\.com|linkedin\.com|"
    r"himalayas\.app|remotive\.com|weworkremotely\.com|remoteok\.com|wellfound\.com|otta\.com",
    re.I,
)
RECRUIT_SUBJECT = re.compile(
    r"applica|apply|applied|candida|interview|recruit|hiring|position|role\b|opportunit|offer|assessment|assignment|screening|"
    r"next step|your profile|your cv|resume|talent|job\b|vacanc|career|"
    r"ứng tuyển|ung tuyen|phỏng vấn|phong van|hồ sơ|tuyển dụng|tuyen dung|thư mời|vị trí|kết quả|bài test|nhận việc",
    re.I,
)
# Job alert newsletters and marketing: not replies to an application
NOISE = re.compile(
    r"job alert|jobs? for you|new jobs|recommended jobs|jobs? (you|that) may|similar jobs|is hiring\b|are hiring\b|top jobs|"
    r"jobs matching|weekly digest|newsletter|webinar|việc làm (mới|phù hợp|gợi ý)|gợi ý việc làm|việc làm hot|"
    r"your job search|profile views|who viewed|people you may know|invitation to connect|premium|unsubscribe",
    re.I,
)
NOISE_SENDERS = re.compile(r"jobalerts?|job-alerts?|jobs-listings|messages-noreply@linkedin|notifications?-noreply@linkedin|newsletter|marketing|digest", re.I)

STATUS_RULES = [
    ("offer", re.compile(r"\boffer\b|thư mời nhận việc|offer letter|congratulations|chúc mừng", re.I)),
    ("rejected", re.compile(r"unfortunately|not (be )?moving forward|regret|unsuccessful|not selected|position (has been )?filled|"
                            r"other candidates|không phù hợp|rất tiếc", re.I)),
    ("interview", re.compile(r"interview|phỏng vấn|phong van|schedule|availability|call with|chat with|meet (with|the)|invitation|"
                             r"lịch hẹn|next step", re.I)),
    ("assessment", re.compile(r"assessment|assignment|test\b|challenge|hackerrank|codility|testgorilla|bài test|bài kiểm tra|questionnaire", re.I)),
    ("received", re.compile(r"thank(s| you) for (your )?(applying|application|interest)|application (received|submitted|confirmation)|"
                            r"we('ve| have) received|received your|đã nhận|cảm ơn bạn đã ứng tuyển|ứng tuyển thành công|"
                            r"your application (to|for)", re.I)),
]


def classify(subject: str) -> str:
    for status, rx in STATUS_RULES:
        if rx.search(subject or ""):
            return status
    return "reply"


def _decode(value: str | None) -> str:
    if not value:
        return ""
    try:
        return str(email.header.make_header(email.header.decode_header(value))).strip()
    except Exception:
        return value.strip()


def is_recruiting(subject: str, from_name: str, from_addr: str) -> bool:
    if NOISE.search(subject) or NOISE_SENDERS.search(from_addr):
        return False
    domain = from_addr.rsplit("@", 1)[-1]
    return bool(ATS_DOMAINS.search(domain) or RECRUIT_SUBJECT.search(subject) or re.search(r"talent|recruit|careers?|hiring|hr\b", from_name + " " + from_addr, re.I))


def parse_headers(raw: bytes) -> dict | None:
    msg = email.message_from_bytes(raw)
    subject = _decode(msg.get("Subject"))
    from_name, from_addr = email.utils.parseaddr(_decode(msg.get("From")))
    from_addr = (from_addr or "").lower()
    try:
        when = email.utils.parsedate_to_datetime(msg.get("Date")).astimezone(dt.timezone(dt.timedelta(hours=7)))
    except Exception:
        return None
    if not is_recruiting(subject, from_name, from_addr):
        return None
    return {"date": when.isoformat(timespec="minutes"), "subject": subject[:200], "from_name": from_name[:80],
            "from_domain": from_addr.rsplit("@", 1)[-1], "status": classify(subject)}


def fetch_replies(address: str, password: str, log=print) -> list[dict]:
    imap = imaplib.IMAP4_SSL("imap.gmail.com", 993, timeout=60)
    try:
        imap.login(address, password.replace(" ", ""))
        box = '"[Gmail]/All Mail"'
        if imap.select(box, readonly=True)[0] != "OK":
            imap.select("INBOX", readonly=True)
        # Gmail search: recent, not sent by you, not promotions/social/spam
        query = f"newer_than:{LOOKBACK_DAYS}d -in:sent -in:chats -category:promotions -category:social"
        typ, data = imap.uid("SEARCH", "X-GM-RAW", f'"{query}"')
        if typ != "OK":
            since = (dt.date.today() - dt.timedelta(days=LOOKBACK_DAYS)).strftime("%d-%b-%Y")
            typ, data = imap.uid("SEARCH", None, "SINCE", since)
        uids = (data[0] or b"").split()[-3000:]
        log(f"Gmail: checking the subjects of {len(uids)} recent emails")
        out = []
        for i in range(0, len(uids), 200):
            chunk = b",".join(uids[i:i + 200]).decode()
            typ, rows = imap.uid("FETCH", chunk, "(BODY.PEEK[HEADER.FIELDS (SUBJECT FROM DATE)])")
            if typ != "OK":
                continue
            for row in rows:
                if isinstance(row, tuple):
                    rec = parse_headers(row[1])
                    if rec:
                        out.append(rec)
        out.sort(key=lambda r: r["date"], reverse=True)
        return out
    finally:
        try:
            imap.logout()
        except Exception:
            pass


def encrypt(obj, passphrase: str) -> dict:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

    salt, iv = os.urandom(16), os.urandom(12)
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=PBKDF2_ITERATIONS).derive(passphrase.encode())
    data = AESGCM(key).encrypt(iv, json.dumps(obj, ensure_ascii=False).encode(), None)
    b64 = lambda b: base64.b64encode(b).decode()
    return {"v": 1, "kdf": "PBKDF2-SHA256", "iterations": PBKDF2_ITERATIONS, "salt": b64(salt), "iv": b64(iv), "data": b64(data)}


def run(out_dir, now_iso: str, log=print) -> dict:
    """Write replies.enc.json (or a status-only file). Returns a status dict for the dashboard."""
    address, password, key = (os.environ.get(k, "").strip() for k in ("GMAIL_ADDRESS", "GMAIL_APP_PASSWORD", "TRACKER_KEY"))
    path = out_dir / "replies.enc.json"
    if not (address and password and key):
        missing = [n for n, v in (("GMAIL_ADDRESS", address), ("GMAIL_APP_PASSWORD", password), ("TRACKER_KEY", key)) if not v]
        status = {"status": "off", "message": "Add the secrets " + ", ".join(missing) + " to turn on Gmail reply tracking."}
    else:
        try:
            replies = fetch_replies(address, password, log)
            status = {"status": "ok", "message": f"{len(replies)} recruiting emails from the last {LOOKBACK_DAYS} days", "count": len(replies)}
            path.write_text(json.dumps(dict(encrypt({"updated": now_iso, "replies": replies}, key), updated=now_iso)), encoding="utf-8")
            log(f"Gmail: {len(replies)} recruiting emails found and encrypted")
            return status
        except ImportError:
            status = {"status": "error", "message": "The 'cryptography' package is missing in the workflow."}
        except imaplib.IMAP4.error as e:
            status = {"status": "error", "message": f"Gmail sign-in failed ({str(e)[:120]}). Check GMAIL_ADDRESS and the app password."}
        except Exception as e:  # network etc.
            status = {"status": "error", "message": f"Gmail check failed: {type(e).__name__}: {str(e)[:160]}"}
        log("Gmail: " + status["message"])
    path.write_text(json.dumps({"v": 0, "updated": now_iso}), encoding="utf-8")
    return status
