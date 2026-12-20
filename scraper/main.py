"""Daily run: collect -> filter -> score -> merge -> history -> AI review -> publish JSON -> alerts.

Run from the repository root:  python -m scraper.main
"""
from __future__ import annotations

import json
import os
import re
import statistics
import sys
import time
import urllib.parse
from datetime import date, timedelta
from pathlib import Path

from . import ai_review, cv_profile, flags, gmail_replies, interview, notify
from .companies import CompanyInfo
from .location import assess, detect_mode
from .salary import best_monthly_vnd, load_rates, to_vnd_month
from .scoring import Scorer, role_group
from .sources import SOURCES
from .util import FetchError, now_vn_iso, today_vn

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config"
HISTORY = ROOT / "data" / "history.json"
OUT = ROOT / "site" / "data"
KEEP_DAYS = 30

TERMS = ["technical support", "support engineer", "sharepoint", "microsoft 365", "power automate", "customer success",
         "implementation", "solutions engineer", "application support", "IT support", "technical account manager",
         "customer support"]
VN_TERMS = ["sharepoint", "microsoft 365", "office 365", "technical support", "support engineer", "IT support", "helpdesk",
            "service desk", "power automate", "customer success", "application support", "implementation consultant",
            "system administrator", "IT admin", "technical consultant", "system engineer"]
ITVIEC_TERMS = ["sharepoint", "technical support", "support engineer", "it support", "microsoft 365"]


def log(msg: str):
    print(msg, flush=True)


def load(name, default=None):
    p = CONFIG / name if not str(name).startswith("/") else Path(name)
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


STOP_CO = r"\b(inc|llc|ltd|limited|corp|corporation|co|company|gmbh|jsc|plc|pte|pty|sa|bv|ag|group|holdings|vietnam|viet nam|cong ty|công ty|tnhh|cổ phần|co phan)\b"


def dedupe_key(company: str, title: str) -> str:
    c = re.sub(STOP_CO, " ", (company or "").lower())
    c = re.sub(r"[^a-z0-9à-ỹ]+", "", c)
    t = (title or "").lower()
    t = re.sub(r"\((remote|hybrid|on-?site)[^)]*\)|[-–|,]\s*(remote|hybrid|anywhere|worldwide|vietnam|apac|ho chi minh.*)$", " ", t)
    t = re.sub(r"[^a-z0-9à-ỹ]+", "", t)
    return f"{c}|{t}"


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


def fmt_m(v):
    return f"{v / 1e6:,.1f}M".replace(".0M", "M")


def run():
    debug = os.environ.get("DEBUG") == "1"
    only = set(filter(None, os.environ.get("ONLY_SOURCES", "").split(",")))
    profile = load("profile.json")
    profile, root_cv = cv_profile.build_profile(profile, cv_profile.read_root_cv(), log)
    companies = load("companies.json")
    salary_cfg = load("salary_estimates.json")
    history = load(str(HISTORY), {"jobs": {}}) or {"jobs": {}}
    hjobs = history.setdefault("jobs", {})
    today = today_vn()
    scorer = Scorer(profile)
    cinfo = CompanyInfo(load("company_info.json", {}) or {})
    rates, rates_src = load_rates(log)
    log(f"Exchange rates: {rates_src}")

    def title_prefilter(title):
        fam, _, _ = scorer.title_family(title)
        return bool(fam) or bool(re.search(r"sharepoint|microsoft|m365|office 365|power platform|support", title, re.I))

    ctx = {"terms": TERMS, "vn_terms": VN_TERMS, "itviec_terms": ITVIEC_TERMS, "companies": companies, "notes": {},
           "log": log, "debug": debug, "title_prefilter": title_prefilter}

    statuses, raw = [], []
    for name, fn, kind, access in SOURCES:
        if only and name not in only:
            continue
        st = {"name": name, "kind": kind, "access": access, "status": "ok", "found": 0, "kept": 0, "message": ""}
        t0 = time.time()
        try:
            got = fn(ctx)
            st["found"] = len(got)
            if not got:
                st["status"] = "empty"
                st["message"] = "Reached the site but found no jobs (the page layout may have changed)"
            raw.extend(got)
        except FetchError as e:
            st["status"] = "blocked" if e.blocked or e.status in (401, 403, 429) else "error"
            st["message"] = ("Blocks automated access" if st["status"] == "blocked" else "Request failed") + f" ({e})"
        except Exception as e:
            st["status"] = "error"
            st["message"] = f"Could not read the response ({type(e).__name__}: {str(e)[:120]})"
        key = name.lower()
        notes = ctx["notes"].get(key)
        if notes is not None:
            n_total = len(companies.get(key, []))
            n_bad = len(notes)
            st["message"] = f"{n_total - n_bad} of {n_total} company boards read" + (f"; problems: {'; '.join(notes[:12])}" if notes else "")
            if n_bad == n_total and n_total:
                st["status"] = "error"
        log(f"[{name}] {st['status']} — {st['found']} jobs in {time.time() - t0:.0f}s {st['message']}")
        statuses.append(st)

    # ---------------------------------------------------------------- filter + score
    dropped = {"too_old": 0, "location": 0, "not_relevant": 0, "low_salary": 0, "low_score": 0, "no_link": 0}
    max_age = profile.get("max_posting_age_days", 30)
    age_cutoff = (date.fromisoformat(today) - timedelta(days=max_age)).isoformat()
    kept = []
    for j in raw:
        if not j["title"] or not j["url"]:
            dropped["no_link"] += 1
            continue
        if j["posted"] and j["posted"] < age_cutoff:
            dropped["too_old"] += 1
            continue
        loc = assess(j, profile["home_city_patterns"])
        if loc is None:
            dropped["location"] += 1
            continue
        sc = scorer.score(j, loc)
        if sc is None:
            dropped["not_relevant"] += 1
            continue
        if sc["score"] < profile["keep_min_score"]:
            dropped["low_score"] += 1
            continue
        sal = to_vnd_month(j["salary"], rates)
        top = best_monthly_vnd(sal)
        if top is not None and top < profile["min_salary_vnd_month"]:
            dropped["low_salary"] += 1
            continue
        j.update(sc)
        j["salary"] = sal
        j["location_info"] = loc
        j["key"] = dedupe_key(j["company"], j["title"])
        j["company_info"] = cinfo.profile(j, j.get("board"))
        kept.append(j)
    log(f"Kept {len(kept)} of {len(raw)} postings; dropped {dropped}")

    # ---------------------------------------------------------------- merge duplicates
    merged: dict[str, dict] = {}
    for j in kept:
        cur = merged.get(j["key"])
        link = {"source": j["source"], "url": j["url"]}
        if not cur:
            j["apply_links"] = [link]
            j["sources"] = [j["source"]]
            merged[j["key"]] = j
            continue
        if all(l["url"] != j["url"] for l in cur["apply_links"]):
            cur["apply_links"].append(link)
        if j["source"] not in cur["sources"]:
            cur["sources"].append(j["source"])
        better = (j["salary"] and not cur["salary"]) or (len(j["description"]) > len(cur["description"]) * 1.5 and not cur["salary"])
        if better:
            keep = {k: cur[k] for k in ("apply_links", "sources")}
            j.update(keep)
            j["posted"] = min(filter(None, [j["posted"], cur["posted"]]), default=None)
            merged[j["key"]] = j
        elif j["posted"] and (not cur["posted"] or j["posted"] < cur["posted"]):
            cur["posted"] = j["posted"]
        merged[j["key"]]["score"] = max(cur["score"], j["score"])
    for st in statuses:
        st["kept"] = sum(1 for j in merged.values() if st["name"] in j["sources"])
    log(f"{len(merged)} unique jobs after merging duplicates")
    if debug:
        ms = sorted(merged.values(), key=lambda x: -x["score"])
        for j in ms[:70] + ms[70::max(1, len(ms) // 60)]:
            li = j["location_info"]
            log(f"  {j['score']:3} {li['mode'][:6]:6} {str(li['region_restricted'] or ''):14} {j['title'][:60]:60} | {j['company'][:22]:22} | {j['location'][:30]} | {','.join(j['sources'])}")

    # ---------------------------------------------------------------- interview prep hints from the posts
    topics_cfg = interview.Topics()
    for j in merged.values():
        j["topics"] = topics_cfg.topics(j["title"], j.get("tags"), j.get("description") or "")
        j["process"] = interview.process(j.get("description") or "")
        j["desc_len"] = len(j.get("description") or "")
        j["text_flags"] = flags.text_signals(j.get("description") or "")

    # ---------------------------------------------------------------- history
    ok_sources = {s["name"] for s in statuses if s["status"] in ("ok",)}
    for key, j in merged.items():
        rec = hjobs.get(key) or {"first_seen": today}
        if rec.get("status") == "closed":
            rec.pop("closed_on", None)
            rec["reopened"] = rec.get("reopened", 0) + 1  # taken down, then posted again
        if j.get("posted"):
            rec["posted_seen"] = sorted(set(rec.get("posted_seen") or []) | {j["posted"]})[-6:]
        rec.update({"last_seen": today, "status": "open"})
        rec["job"] = {k: j[k] for k in ("title", "company", "url", "apply_links", "sources", "location", "posted", "score",
                                         "breakdown", "family", "matched", "missing", "salary", "location_info", "tags",
                                         "company_info", "topics", "process", "desc_len", "text_flags")}
        hjobs[key] = rec
    cutoff = (date.fromisoformat(today) - timedelta(days=KEEP_DAYS)).isoformat()
    for key in list(hjobs):
        rec = hjobs[key]
        if key in merged:
            continue
        if rec.get("status") == "open" and set(rec["job"].get("sources", [])) & ok_sources:
            rec["status"] = "closed"
            rec["closed_on"] = today
        if rec.get("last_seen", today) < cutoff:
            del hjobs[key]

    # ---------------------------------------------------------------- AI review (cached per job)
    ai_cache = {k: r["ai"] for k, r in hjobs.items() if r.get("ai")}
    ai_status = ai_review.review(list(merged.values()), profile, ai_cache, log)
    for k, v in ai_cache.items():
        if k in hjobs:
            hjobs[k]["ai"] = v

    # ---------------------------------------------------------------- salary estimates
    open_recs = {k: r for k, r in hjobs.items()}
    by_group, by_company = {}, {}
    for k, r in open_recs.items():
        s = r["job"].get("salary")
        if not s:
            continue
        vals = [v for v in (s.get("min_vnd"), s.get("max_vnd")) if v]
        mid = sum(vals) / len(vals)
        by_group.setdefault(role_group(r["job"]["title"]), []).append(mid)
        by_company.setdefault(dedupe_key(r["job"]["company"], "").split("|")[0], []).append((k, mid))

    def estimates_for(key, jd):
        out = []
        grp = role_group(jd["title"])
        vn = any(s in ("ITviec", "TopDev", "VietnamWorks", "TopCV") for s in jd["sources"]) or jd["location_info"]["home_city"]
        for band in salary_cfg["market_bands"]:
            if grp in band["applies_to"]:
                exp = band.get("by_experience") or {}
                extra = "; ".join(f"{k}: {fmt_m(v)}" for k, v in exp.items() if k in ("3-4 yrs", "5-8 yrs"))
                out.append({"type": "estimate", "source": band["source"], "url": band["url"],
                            "text": f"{band['role']} in Vietnam: median {fmt_m(band['median_vnd'])} VND/month" + (f" ({extra})" if extra else "")})
        g = by_group.get(grp, [])
        if len(g) >= 3:
            out.append({"type": "estimate", "source": "This dashboard's posted salaries", "url": "",
                        "text": f"Similar roles posted here: median {fmt_m(statistics.median(g))} VND/month (from {len(g)} jobs)"})
        ck = dedupe_key(jd["company"], "").split("|")[0]
        others = [m for kk, m in by_company.get(ck, []) if kk != key]
        if others:
            out.append({"type": "estimate", "source": "Same company, other posted jobs", "url": "",
                        "text": f"{jd['company']} posts {fmt_m(min(others))}–{fmt_m(max(others))} VND/month on {len(others)} other job(s)"})
        cq = urllib.parse.quote(jd["company"])
        out.append({"type": "link", "source": "Glassdoor", "url": f"https://www.glassdoor.com/Search/results.htm?keyword={cq}",
                    "text": "Company salaries and reviews"})
        out.append({"type": "link", "source": "Levels.fyi", "url": f"https://www.levels.fyi/companies/{slug(jd['company'])}/salaries",
                    "text": "Company pay data (tech companies)"})
        if vn:
            out.append({"type": "link", "source": "ITviec", "url": f"https://itviec.com/companies?query={cq}", "text": "Company page and reviews"})
        for r in salary_cfg.get("report_links", []):
            out.append({"type": "link", "source": r["source"], "url": r["url"], "text": "Vietnam IT salary report"})
        return out

    # ---------------------------------------------------------------- publish
    OUT.mkdir(parents=True, exist_ok=True)
    jobs_out, descs = [], {}
    for key, r in hjobs.items():
        jd = r["job"]
        if (jd.get("posted") or r["first_seen"]) < age_cutoff:
            continue  # posted more than a month ago: ignored
        rec = dict(jd)
        rec.update({"key": key, "first_seen": r["first_seen"], "last_seen": r["last_seen"], "status": r["status"],
                    "closed_on": r.get("closed_on"), "new_today": r["first_seen"] == today and r["status"] == "open",
                    "ai": r.get("ai"), "estimates": estimates_for(key, jd)})
        jobs_out.append(rec)
        if key in merged:
            descs[key] = merged[key]["description"][:8000]
    jobs_out.sort(key=lambda x: (x["status"] != "open", -x["score"]))
    per_co = {}
    for x in jobs_out:
        if x["status"] == "open":
            ck = dedupe_key(x["company"], "")
            per_co[ck] = per_co.get(ck, 0) + 1
    for x in jobs_out:
        x["company_open_roles"] = per_co.get(dedupe_key(x["company"], ""), 0)
    # ---------------------------------------------------------------- red flags
    reposts_by_co: dict[str, int] = {}
    for x in jobs_out:
        r = hjobs[x["key"]]
        if len(set(r.get("posted_seen") or [])) > 1 or r.get("reopened"):
            ck = dedupe_key(x["company"], "")
            reposts_by_co[ck] = reposts_by_co.get(ck, 0) + 1
    for x in jobs_out:
        x["flags"] = flags.job_flags(x, hjobs[x["key"]], today, reposts_by_co.get(dedupe_key(x["company"], ""), 0))
        x.pop("text_flags", None)

    # ---------------------------------------------------------------- per-company interview prep
    companies_prep: dict[str, dict] = {}
    vn_sources = {"VietnamWorks", "TopDev", "ITviec", "TopCV"}
    for x in jobs_out:
        ck = dedupe_key(x["company"], "").split("|")[0]
        x["company_key"] = ck
        cp = companies_prep.setdefault(ck, {"name": x["company"], "roles": [], "topics": {}, "process": [], "vn": False})
        cp["roles"].append(x["title"])
        cp["vn"] = cp["vn"] or bool(set(x["sources"]) & vn_sources) or x["location_info"].get("home_city", False)
        for tid, n in x.get("topics") or []:
            cp["topics"][tid] = cp["topics"].get(tid, 0) + n
        for sent in x.get("process") or []:
            if len(cp["process"]) < 5 and sent not in cp["process"]:
                cp["process"].append(sent)
    for cp in companies_prep.values():
        cp["topics"] = sorted(cp["topics"].items(), key=lambda kv: -kv[1])[:8]
        cp["links"] = interview.company_links(cp["name"], cp.pop("vn"))
        cp["roles"] = cp["roles"][:12]
    repo = os.environ.get("GITHUB_REPOSITORY", "owner/repo")
    owner, name = repo.split("/", 1)
    dashboard = f"https://{owner.lower()}.github.io/{name}/"
    gmail_status = gmail_replies.run(OUT, now_vn_iso(), log)
    payload = {
        "gmail": gmail_status,
        "generated_at": now_vn_iso(), "today": today, "rates_source": rates_src,
        "vnd_per_usd": round(rates.get("USD", 0)), "min_salary_vnd_month": profile["min_salary_vnd_month"],
        "candidate": {"name": profile.get("name", ""), "summary": profile.get("summary_for_ai", ""),
                      "highlights": profile.get("letter_highlights", [])},
        "root_cv": root_cv, "repo": repo,
        "companies": companies_prep, "prep_topics": topics_cfg.info(),
        "sources": statuses, "dropped": dropped, "ai": ai_status, "total_found": len(raw), "jobs": jobs_out,
    }
    (OUT / "jobs.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # ---------------------------------------------------------------- wide pool for "Match another CV"
    pool, seen = [], set()
    for j in raw:
        if not j["title"] or not j["url"] or (j["posted"] and j["posted"] < age_cutoff):
            continue
        k = dedupe_key(j["company"], j["title"])
        if k in seen:
            continue
        seen.add(k)
        mode = detect_mode(j)
        restr = None
        if mode == "remote":
            a = assess(dict(j, work_mode="remote"), [])
            restr = a["region_restricted"] if a else None
        sal = to_vnd_month(j["salary"], rates) if isinstance(j["salary"], dict) and "min_vnd" not in j["salary"] else j["salary"]
        cp = j.get("company_info") or cinfo.profile(j, j.get("board"))
        desc = re.sub(r"\s+", " ", j["description"] or "")[:1100]
        pool.append({"k": k, "t": j["title"][:140], "c": j["company"][:80], "u": j["url"], "l": (j["location"] or "")[:90], "m": mode,
                     "r": restr, "p": j["posted"], "s": [sal.get("min_vnd"), sal.get("max_vnd")] if sal else None,
                     "g": [t for t in (j.get("tags") or []) if t][:8], "d": desc, "ct": cp["type"], "ci": cp["industry"],
                     "src": j["source"], "a": cp.get("address") or ""})
    (OUT / "pool.json").write_text(json.dumps({"generated_at": now_vn_iso(), "today": today, "jobs": pool}, ensure_ascii=False,
                                              separators=(",", ":")), encoding="utf-8")
    log(f"Wide pool for other CVs: {len(pool)} jobs, {(OUT / 'pool.json').stat().st_size / 1e6:.1f} MB")
    (OUT / "descriptions.json").write_text(json.dumps(descs, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    HISTORY.parent.mkdir(parents=True, exist_ok=True)
    history["updated"] = now_vn_iso()
    HISTORY.write_text(json.dumps(history, ensure_ascii=False, indent=0), encoding="utf-8")
    log(f"Published {len(jobs_out)} jobs ({sum(1 for j in jobs_out if j['new_today'])} new today) to {OUT}")

    # ---------------------------------------------------------------- alerts (email, each job once)
    threshold = profile["alert_score_above"]
    to_alert = [j for j in jobs_out if j["status"] == "open" and j["score"] > threshold and not hjobs[j["key"]].get("alerted")]
    for j in to_alert:
        j["url"] = j["apply_links"][0]["url"]
    if notify.send_alerts(to_alert, dashboard, threshold, log):
        for j in to_alert:
            hjobs[j["key"]]["alerted"] = today
        HISTORY.write_text(json.dumps(history, ensure_ascii=False, indent=0), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(run())
