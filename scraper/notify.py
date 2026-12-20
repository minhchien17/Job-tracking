"""Optional daily alerts by Telegram and/or email. Each is skipped if its secrets are not set."""
from __future__ import annotations

import html
import os
import smtplib
import urllib.parse
from email.mime.text import MIMEText

from .util import fetch


def _fmt_salary(j):
    s = j.get("salary")
    if not s:
        return "Salary not listed"
    lo, hi = s.get("min_vnd"), s.get("max_vnd")
    f = lambda v: f"{v / 1e6:.0f}M"
    return ("posted " + (f"{f(lo)}–{f(hi)}" if lo and hi else f(hi or lo)) + " VND/month")


def send_alerts(new_jobs: list[dict], dashboard_url: str, statuses: list[dict], log):
    blocked = [s["name"] for s in statuses if s["status"] in ("blocked", "error")]
    if not new_jobs:
        log("Alerts: no new high-scoring jobs today, nothing sent")
        return
    lines_txt = [f"{len(new_jobs)} new matching job(s) today"]
    lines_html = [f"<p><b>{len(new_jobs)} new matching job(s) today</b></p><ul>"]
    for j in new_jobs[:25]:
        mode = j["location_info"]["mode"].title()
        lines_txt.append(f"• {j['score']} | {j['title']} — {j['company']} ({mode}, {_fmt_salary(j)})\n  {j['url']}")
        lines_html.append(f"<li><b>{j['score']}</b> · <a href='{html.escape(j['url'])}'>{html.escape(j['title'])}</a> — "
                          f"{html.escape(j['company'])} ({mode}, {_fmt_salary(j)})</li>")
    lines_html.append("</ul>")
    if blocked:
        lines_txt.append("Sources with problems today: " + ", ".join(blocked))
        lines_html.append("<p>Sources with problems today: " + html.escape(", ".join(blocked)) + "</p>")
    lines_txt.append(f"Dashboard: {dashboard_url}")
    lines_html.append(f"<p><a href='{dashboard_url}'>Open the dashboard</a></p>")

    tg_token, tg_chat = os.environ.get("TELEGRAM_BOT_TOKEN"), os.environ.get("TELEGRAM_CHAT_ID")
    if tg_token and tg_chat:
        text = "\n".join(lines_txt)
        chunks = [text[i:i + 3900] for i in range(0, len(text), 3900)]
        try:
            for c in chunks:
                body = urllib.parse.urlencode({"chat_id": tg_chat, "text": c, "disable_web_page_preview": "true"}).encode()
                fetch(f"https://api.telegram.org/bot{tg_token}/sendMessage", method="POST", data=body,
                      headers={"Content-Type": "application/x-www-form-urlencoded"}, retries=1)
            log("Alerts: Telegram message sent")
        except Exception as e:
            log(f"Alerts: Telegram failed ({e})")

    addr, pw = os.environ.get("GMAIL_ADDRESS"), os.environ.get("GMAIL_APP_PASSWORD")
    if addr and pw:
        to = os.environ.get("ALERT_EMAIL_TO") or addr
        msg = MIMEText("".join(lines_html), "html", "utf-8")
        msg["Subject"] = f"Job tracker: {len(new_jobs)} new matching job(s)"
        msg["From"], msg["To"] = addr, to
        try:
            with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30) as s:
                s.login(addr, pw.replace(" ", ""))
                s.sendmail(addr, [x.strip() for x in to.split(",")], msg.as_string())
            log("Alerts: email sent")
        except Exception as e:
            log(f"Alerts: email failed ({type(e).__name__})")
