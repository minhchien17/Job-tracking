"""Daily email alert (Gmail) for new jobs scoring above the alert threshold. Skipped if the email secrets are not set."""
from __future__ import annotations

import html
import os
import smtplib
from email.mime.text import MIMEText


def _fmt_salary(j):
    s = j.get("salary")
    if not s:
        return "Salary not listed"
    lo, hi = s.get("min_vnd"), s.get("max_vnd")
    f = lambda v: f"{v / 1e6:.0f}M"
    return "posted " + (f"{f(lo)}–{f(hi)}" if lo and hi else f(hi or lo)) + " VND/month"


def build_email(jobs: list[dict], dashboard_url: str, threshold: int) -> tuple[str, str]:
    subject = f"Job tracker: {len(jobs)} new job(s) scoring above {threshold}"
    rows = []
    for j in jobs:
        li, ci = j["location_info"], j.get("company_info") or {}
        where = li["mode"].title() + (f" · {li['region_restricted']}" if li.get("region_restricted") else "") \
            + (" · Ho Chi Minh City" if li.get("home_city") else "")
        ai = f"<br><span style='color:#555'>AI fit {j['ai']['fit']}: {html.escape(j['ai']['verdict'])}</span>" if j.get("ai") else ""
        rows.append(
            "<tr><td style='padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:20px;font-weight:700;color:#15803d;vertical-align:top'>"
            f"{j['score']}</td><td style='padding:10px 12px;border-bottom:1px solid #e5e7eb'>"
            f"<a href='{html.escape(j['url'])}' style='font-size:15px;font-weight:600;color:#1d4ed8;text-decoration:none'>{html.escape(j['title'])}</a><br>"
            f"{html.escape(j['company'])} · {html.escape(ci.get('type_label', ''))}<br>"
            f"<span style='color:#555'>{html.escape(where)} · {_fmt_salary(j)} · posted {j.get('posted') or 'date not shown'}</span>{ai}</td></tr>")
    body = (f"<div style='font-family:Segoe UI,Arial,sans-serif;max-width:680px'>"
            f"<h2 style='margin:0 0 4px'>{len(jobs)} new job(s) with a match score above {threshold}</h2>"
            f"<p style='color:#555;margin:0 0 12px'>Only jobs posted within the last month. Each job is emailed once.</p>"
            f"<table style='border-collapse:collapse;width:100%'>{''.join(rows)}</table>"
            f"<p><a href='{dashboard_url}'>Open the dashboard</a></p></div>")
    return subject, body


def send_alerts(jobs: list[dict], dashboard_url: str, threshold: int, log) -> bool:
    """Return True if an email was sent."""
    if not jobs:
        log(f"Alerts: no new jobs scoring above {threshold}, no email sent")
        return False
    addr, pw = os.environ.get("GMAIL_ADDRESS", "").strip(), os.environ.get("GMAIL_APP_PASSWORD", "").strip()
    if not (addr and pw):
        log(f"Alerts: {len(jobs)} job(s) qualify, but email secrets are not set (GMAIL_ADDRESS, GMAIL_APP_PASSWORD)")
        return False
    to = os.environ.get("ALERT_EMAIL_TO", "").strip() or addr
    subject, body = build_email(jobs, dashboard_url, threshold)
    msg = MIMEText(body, "html", "utf-8")
    msg["Subject"], msg["From"], msg["To"] = subject, addr, to
    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30) as s:
            s.login(addr, pw.replace(" ", ""))
            s.sendmail(addr, [x.strip() for x in to.split(",")], msg.as_string())
        log(f"Alerts: email sent with {len(jobs)} job(s)")
        return True
    except Exception as e:
        log(f"Alerts: email failed ({type(e).__name__}: {str(e)[:120]})")
        return False
