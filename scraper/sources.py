"""Job collectors. Each returns a list of raw job dicts:

  source, source_id, title, company, url, location, work_mode, restrictions_text,
  location_restrictions (list|None), tz_restrictions (list|None), posted (YYYY-MM-DD|None),
  description (plain text), salary ({min,max,currency,period,text}|None), tags, vn_site
"""
from __future__ import annotations

import json
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET

from .salary import parse_salary_text
from .util import FetchError, fetch, fetch_json, html_to_text, parse_date

q = urllib.parse.quote


def job(**kw) -> dict:
    base = {"source": "", "source_id": "", "title": "", "company": "", "url": "", "location": "", "work_mode": None,
            "restrictions_text": "", "location_restrictions": None, "tz_restrictions": None, "posted": None,
            "description": "", "salary": None, "tags": [], "vn_site": False, "address": "", "board": None, "via_email": False}
    base.update(kw)
    base["title"] = re.sub(r"\s+", " ", (base["title"] or "")).strip()
    base["company"] = re.sub(r"\s+", " ", (base["company"] or "")).strip()
    return base


# ---------------------------------------------------------------- remote job boards

def remotive(ctx):
    # Remotive asks for no more than a few requests a day; 4 calls.
    items, seen = [], set()
    for qs in ("category=customer-support", "category=devops", "category=all-others", "search=sharepoint"):
        data = fetch_json(f"https://remotive.com/api/remote-jobs?{qs}")
        for j in data.get("jobs", []):
            if j.get("id") not in seen:
                seen.add(j.get("id"))
                items.append(j)
        time.sleep(1)
    out = []
    for j in items:
        out.append(job(source="Remotive", source_id=str(j.get("id")), title=j.get("title"), company=j.get("company_name"),
                       url=j.get("url"), location=j.get("candidate_required_location") or "Remote", work_mode="remote",
                       restrictions_text=j.get("candidate_required_location") or "", posted=parse_date(j.get("publication_date")),
                       description=html_to_text(j.get("description")), salary=parse_salary_text(j.get("salary")),
                       tags=(j.get("tags") or []) + [j.get("category") or ""]))
    return out


def remoteok(ctx):
    data = fetch_json("https://remoteok.com/api")
    out = []
    for j in data:
        if not isinstance(j, dict) or not j.get("position"):
            continue
        sal = None
        if j.get("salary_min") or j.get("salary_max"):
            sal = {"min": j.get("salary_min") or None, "max": j.get("salary_max") or None, "currency": "USD", "period": "year",
                   "text": ""}
        out.append(job(source="Remote OK", source_id=str(j.get("id")), title=j.get("position"), company=j.get("company"),
                       url=j.get("apply_url") or j.get("url"), location=j.get("location") or "Remote", work_mode="remote",
                       restrictions_text=j.get("location") or "", posted=parse_date(j.get("date") or j.get("epoch")),
                       description=html_to_text(j.get("description")), salary=sal, tags=j.get("tags") or []))
    return out


def weworkremotely(ctx):
    out = []
    feeds = ["https://weworkremotely.com/remote-jobs.rss",
             "https://weworkremotely.com/categories/remote-customer-support-jobs.rss",
             "https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss"]
    seen = set()
    for url in feeds:
        xml = fetch(url)
        root = ET.fromstring(xml.encode("utf-8"))
        for it in root.iter("item"):
            link = (it.findtext("link") or "").strip()
            if link in seen:
                continue
            seen.add(link)
            raw_title = it.findtext("title") or ""
            company, _, title = raw_title.partition(":")
            if not title:
                company, title = "", raw_title
            region = it.findtext("region") or ""
            desc = html_to_text(it.findtext("description"))
            out.append(job(source="We Work Remotely", source_id=link, title=title, company=company, url=link,
                           location=region or "Remote", work_mode="remote", restrictions_text=region,
                           posted=parse_date(it.findtext("pubDate")), description=desc,
                           salary=parse_salary_text(_find_salary_line(desc)),
                           tags=[it.findtext("category") or ""]))
    return out


def _find_salary_line(text: str) -> str | None:
    m = re.search(r"(salary|compensation|pay)[^\n]{0,20}[:\-]?[^\n]{0,80}\d[^\n]{0,60}", text or "", re.I)
    return m.group(0) if m else None


def himalayas(ctx):
    out, seen = [], set()
    for term in ctx["terms"]:
        for page in (1, 2):
            url = f"https://himalayas.app/jobs/api/search?q={q(term)}&country=VN&sort=recent&page={page}"
            data = fetch_json(url)
            jobs = data.get("jobs") or []
            for j in jobs:
                gid = j.get("guid") or j.get("applicationLink")
                if gid in seen:
                    continue
                seen.add(gid)
                sal = None
                if j.get("minSalary") or j.get("maxSalary"):
                    sal = {"min": j.get("minSalary"), "max": j.get("maxSalary"), "currency": j.get("currency") or "USD",
                           "period": j.get("salaryPeriod") or "annual", "text": ""}
                restr = j.get("locationRestrictions") or []
                out.append(job(source="Himalayas", source_id=gid, title=j.get("title"), company=j.get("companyName"),
                               url=j.get("applicationLink"), location=", ".join(restr) or "Remote (worldwide)",
                               work_mode="remote", location_restrictions=restr, tz_restrictions=j.get("timezoneRestrictions") or None,
                               posted=parse_date(j.get("pubDate")), description=html_to_text(j.get("description") or j.get("excerpt")),
                               salary=sal, tags=(j.get("categories") or []) + (j.get("seniority") or [])))
            if len(jobs) < 20:
                break
            time.sleep(1.2)
        time.sleep(1.2)
    return out


def jobicy(ctx):
    out, seen = [], set()
    urls = ["https://jobicy.com/api/v2/remote-jobs?count=100",
            "https://jobicy.com/api/v2/remote-jobs?count=100&industry=supporting",
            "https://jobicy.com/api/v2/remote-jobs?count=100&geo=apac"]
    for t in ("sharepoint", "microsoft 365", "technical support", "customer success"):
        urls.append(f"https://jobicy.com/api/v2/remote-jobs?count=50&tag={q(t)}")
    for url in urls:
        try:
            data = fetch_json(url)
        except FetchError as e:
            if e.status in (400, 404):
                continue
            raise
        for j in data.get("jobs") or []:
            if j.get("id") in seen:
                continue
            seen.add(j.get("id"))
            sal = None
            if j.get("annualSalaryMin") or j.get("annualSalaryMax"):
                sal = {"min": j.get("annualSalaryMin"), "max": j.get("annualSalaryMax"), "currency": j.get("salaryCurrency") or "USD",
                       "period": j.get("salaryPeriod") or "year", "text": ""}
            geo = j.get("jobGeo") or ""
            out.append(job(source="Jobicy", source_id=str(j.get("id")), title=html_to_text(j.get("jobTitle")),
                           company=j.get("companyName"), url=j.get("url"), location=geo or "Remote", work_mode="remote",
                           restrictions_text=geo, posted=parse_date(j.get("pubDate")),
                           description=html_to_text(j.get("jobDescription") or j.get("jobExcerpt")), salary=sal,
                           tags=_as_list(j.get("jobIndustry")) + _as_list(j.get("jobLevel"))))
        time.sleep(1)
    return out


def _as_list(v):
    if isinstance(v, list):
        return [html_to_text(str(x)) for x in v]
    return [html_to_text(str(v))] if v else []


def arbeitnow(ctx):
    out = []
    for page in (1, 2, 3):
        data = fetch_json(f"https://www.arbeitnow.com/api/job-board-api?page={page}")
        for j in data.get("data") or []:
            remote = bool(j.get("remote"))
            out.append(job(source="Arbeitnow", source_id=j.get("slug"), title=j.get("title"), company=j.get("company_name"),
                           url=j.get("url"), location=j.get("location") or "", work_mode="remote" if remote else None,
                           restrictions_text=(j.get("location") or "") + " (Europe)",  # Arbeitnow lists European jobs
                           posted=parse_date(j.get("created_at")),
                           description=html_to_text(j.get("description")), tags=j.get("tags") or []))
        time.sleep(1)
    return out


# ---------------------------------------------------------------- company career boards (ATS)

def _disp(ctx, name):
    return ctx["companies"].get("display_names", {}).get(name) or name.replace("-", " ").title()


def _each_company(ctx, kind, fn):
    """Run fn(name) for each company; collect per-company problems without failing the whole source."""
    out, problems, failed = [], [], set()
    for name in ctx["companies"].get(kind, []):
        try:
            got = fn(name)
            for j in got:
                j["board"] = name
            out.extend(got)
        except FetchError as e:
            failed.add(name)
            problems.append(f"{name}: {'not found' if e.status == 404 else str(e)}")
        except Exception as e:
            failed.add(name)
            problems.append(f"{name}: {type(e).__name__}")
        time.sleep(0.4)
    ctx["notes"][kind] = problems
    ctx.setdefault("failed_boards", {})[kind] = failed
    return out


def greenhouse(ctx):
    def one(name):
        data = fetch_json(f"https://boards-api.greenhouse.io/v1/boards/{name}/jobs?content=true")
        res = []
        for j in data.get("jobs") or []:
            loc = (j.get("location") or {}).get("name") or ""
            company = j.get("company_name") or _disp(ctx, name)
            res.append(job(source="Greenhouse", source_id=f"gh-{name}-{j.get('id')}", title=j.get("title"), company=company,
                           url=j.get("absolute_url"), location=loc, restrictions_text=loc,
                           posted=parse_date(j.get("first_published") or j.get("updated_at")),
                           description=html_to_text(j.get("content")), salary=_salary_from_text(j.get("content"))))
        return res
    return _each_company(ctx, "greenhouse", one)


def _salary_from_text(html_or_text):
    t = html_to_text(html_or_text) if html_or_text and "<" in str(html_or_text) else (html_or_text or "")
    m = re.search(r"([$€£]\s?\d[\d,.]*\s?[kK]?\s?(?:-|–|to)\s?[$€£]?\s?\d[\d,.]*\s?[kK]?(?:\s?(?:USD|EUR|GBP|CAD|AUD|SGD))?(?:\s?(?:per|/|a)\s?(?:year|yr|annum|hour|hr|month))?)", t)
    return parse_salary_text(m.group(1)) if m else None


def lever(ctx):
    def one(name):
        data = fetch_json(f"https://api.lever.co/v0/postings/{name}?mode=json")
        res = []
        for j in data if isinstance(data, list) else []:
            cats = j.get("categories") or {}
            loc = cats.get("location") or ", ".join(cats.get("allLocations") or [])
            wt = (j.get("workplaceType") or "").lower()
            mode = {"remote": "remote", "hybrid": "hybrid", "onsite": "onsite", "on-site": "onsite"}.get(wt)
            sr = j.get("salaryRange") or {}
            sal = None
            if sr.get("min") or sr.get("max"):
                sal = {"min": sr.get("min"), "max": sr.get("max"), "currency": sr.get("currency"),
                       "period": (sr.get("interval") or "").replace("per-", ""), "text": ""}
            desc = (j.get("descriptionPlain") or "") + "\n" + "\n".join(
                html_to_text(x.get("content")) for x in (j.get("lists") or [])) + "\n" + (j.get("additionalPlain") or "")
            res.append(job(source="Lever", source_id=f"lv-{name}-{j.get('id')}", title=j.get("text"), company=_disp(ctx, name),
                           url=j.get("hostedUrl") or j.get("applyUrl"), location=loc, work_mode=mode, restrictions_text=loc,
                           posted=parse_date(j.get("createdAt")), description=desc, salary=sal or _salary_from_text(desc)))
        return res
    return _each_company(ctx, "lever", one)


def ashby(ctx):
    def one(name):
        data = fetch_json(f"https://api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true")
        res = []
        for j in data.get("jobs") or []:
            if j.get("isListed") is False:
                continue
            loc = j.get("location") or ""
            extra = [a.get("location") for a in (j.get("secondaryLocations") or []) if isinstance(a, dict)]
            wt = (j.get("workplaceType") or "").lower()
            mode = "remote" if j.get("isRemote") or wt == "remote" else ("hybrid" if wt == "hybrid" else ("onsite" if wt == "onsite" else None))
            sal = None
            comp = j.get("compensation") or {}
            for c in comp.get("summaryComponents") or []:
                if (c.get("compensationType") or "").lower() == "salary" and (c.get("minValue") or c.get("maxValue")):
                    sal = {"min": c.get("minValue"), "max": c.get("maxValue"), "currency": c.get("currencyCode"),
                           "period": c.get("interval") or "year", "text": comp.get("compensationTierSummary") or ""}
                    break
            locs = ", ".join([loc] + [e for e in extra if e])
            res.append(job(source="Ashby", source_id=f"ab-{name}-{j.get('id')}", title=j.get("title"), company=_disp(ctx, name),
                           url=j.get("jobUrl") or j.get("applyUrl"), location=locs, work_mode=mode, restrictions_text=locs,
                           posted=parse_date(j.get("publishedAt")), description=j.get("descriptionPlain") or html_to_text(j.get("descriptionHtml")),
                           salary=sal))
        return res
    return _each_company(ctx, "ashby", one)


def workable(ctx):
    def one(name):
        data = fetch_json(f"https://apply.workable.com/api/v1/widget/accounts/{name}?details=true")
        res = []
        company = data.get("name") or _disp(ctx, name)
        if ctx["debug"]:
            ctx["log"](f"  Workable {name}: keys {list(data)[:8]}, {len(data.get('jobs') or [])} jobs")
        for j in data.get("jobs") or []:
            loc = ", ".join(x for x in [j.get("city"), j.get("state"), j.get("country")] if x)
            locs = j.get("locations") or []
            if locs and not loc:
                loc = "; ".join(", ".join(x for x in [l.get("city"), l.get("country")] if x) for l in locs)
            mode = "remote" if j.get("telecommuting") else None
            res.append(job(source="Workable", source_id=f"wk-{name}-{j.get('shortcode')}", title=j.get("title"), company=company,
                           url=j.get("application_url") or j.get("url") or j.get("shortlink"), location=loc, work_mode=mode,
                           restrictions_text=loc, posted=parse_date(j.get("published_on") or j.get("created_at")),
                           description=html_to_text(j.get("description"))))
        return res
    return _each_company(ctx, "workable", one)


def smartrecruiters(ctx):
    profile_terms = ctx["title_prefilter"]

    def one(name):
        rows, total = [], 1
        while len(rows) < min(total, 5000):       # every page: a job missing from the list is later marked as closed
            data = fetch_json(f"https://api.smartrecruiters.com/v1/companies/{name}/postings?limit=100&offset={len(rows)}")
            page = data.get("content") or []
            rows, total = rows + page, int(data.get("totalFound") or 0)
            if not page:
                break
        res = []
        for j in rows:
            title = j.get("name") or ""
            if not profile_terms(title):
                continue  # descriptions need one request per job, so only fetch likely matches
            l = j.get("location") or {}
            loc = ", ".join(x for x in [l.get("city"), l.get("region"), l.get("country")] if x)
            mode = "remote" if l.get("remote") else ("hybrid" if l.get("hybrid") else None)
            desc = ""
            try:
                d = fetch_json(f"https://api.smartrecruiters.com/v1/companies/{name}/postings/{j.get('id')}")
                secs = ((d.get("jobAd") or {}).get("sections") or {})
                desc = "\n\n".join(html_to_text((secs.get(k) or {}).get("text")) for k in ("jobDescription", "qualifications", "additionalInformation"))
                url = d.get("applyUrl") or d.get("postingUrl")
            except FetchError:
                url = None
            res.append(job(source="SmartRecruiters", source_id=f"sr-{name}-{j.get('id')}", title=title,
                           company=(j.get("company") or {}).get("name") or name,
                           url=url or f"https://jobs.smartrecruiters.com/{name}/{j.get('id')}", location=loc, work_mode=mode,
                           restrictions_text=loc, posted=parse_date(j.get("releasedDate")), description=desc))
        return res
    return _each_company(ctx, "smartrecruiters", one)


def recruitee(ctx):
    def one(name):
        data = fetch_json(f"https://{name}.recruitee.com/api/offers/")
        res = []
        for j in data.get("offers") or []:
            loc = j.get("location") or ", ".join(x for x in [j.get("city"), j.get("country")] if x)
            mode = "remote" if j.get("remote") else ("hybrid" if j.get("hybrid") else None)
            s = j.get("salary") or {}
            sal = None
            if s.get("min") or s.get("max"):
                sal = {"min": s.get("min"), "max": s.get("max"), "currency": s.get("currency"), "period": s.get("period"), "text": ""}
            res.append(job(source="Recruitee", source_id=f"rc-{name}-{j.get('id')}", title=j.get("title"),
                           company=j.get("company_name") or _disp(ctx, name), url=j.get("careers_apply_url") or j.get("careers_url"),
                           location=loc, work_mode=mode, restrictions_text=loc, posted=parse_date(j.get("published_at") or j.get("created_at")),
                           description=html_to_text((j.get("description") or "") + (j.get("requirements") or "")), salary=sal))
        return res
    return _each_company(ctx, "recruitee", one)


# ---------------------------------------------------------------- Vietnamese job sites (no official public APIs)

def vietnamworks(ctx):
    """Uses the same search service the VietnamWorks website calls. Not an official public API."""
    out, seen = [], set()
    size = 100

    def pages(term):
        for page in range(ctx.get("vn_pages", 3)):
            body = {"userId": 0, "query": term, "filter": [], "ranges": [], "order": [{"field": "approvedOn", "value": "desc"}],
                    "hitsPerPage": size, "page": page, "retrieveFields": [
                        "jobId", "jobTitle", "companyName", "jobUrl", "salaryMin", "salaryMax", "salaryCurrency", "prettySalary",
                        "isSalaryVisible", "workingLocations", "approvedOn", "createdOn", "jobDescription", "jobRequirement",
                        "skills", "jobLevel", "typeWorkingId", "address"]}
            data = fetch_json("https://ms.vietnamworks.com/job-search/v1.0/search", method="POST", data=body, browser=True,
                              headers={"Origin": "https://www.vietnamworks.com", "Referer": "https://www.vietnamworks.com/"})
            items = data.get("data") or []
            if not items and page == 0 and ctx["debug"]:
                ctx["log"](f"  VietnamWorks '{term}': 0 items; response keys: {list(data)[:10]}")
            yield items
            oldest = parse_date(items[-1].get("approvedOn")) if items else None
            if len(items) < size or (oldest and oldest < ctx.get("age_cutoff", "")):
                return
            time.sleep(1)

    for term in ctx["vn_terms"]:
        items = []
        try:
            for got in pages(term):
                items.extend(got)
        except FetchError as e:
            if e.blocked or not (out or items):  # nothing read so far: report the source as failed
                raise
            ctx.setdefault("partial", set()).add("VietnamWorks")
        for j in items:
            jid = j.get("jobId")
            if jid in seen:
                continue
            seen.add(jid)
            locs = j.get("workingLocations") or []
            loc = "; ".join(filter(None, ((l.get("cityNameVI") or l.get("cityName") or "") + (" - " + l["address"] if l.get("address") else "")
                                          for l in locs if isinstance(l, dict))))
            address = "; ".join(l.get("address") for l in locs if isinstance(l, dict) and l.get("address"))
            sal = None
            if j.get("isSalaryVisible", True) and (j.get("salaryMin") or j.get("salaryMax")):
                sal = {"min": j.get("salaryMin") or None, "max": j.get("salaryMax") or None,
                       "currency": (j.get("salaryCurrency") or "VND").upper(), "period": "month", "text": j.get("prettySalary") or ""}
            mode = {2: "remote", 3: "hybrid"}.get(j.get("typeWorkingId")) if isinstance(j.get("typeWorkingId"), int) else None
            skills = [s.get("skillName") for s in (j.get("skills") or []) if isinstance(s, dict)]
            url = j.get("jobUrl") or f"https://www.vietnamworks.com/{jid}-jv"
            out.append(job(source="VietnamWorks", source_id=str(jid), title=j.get("jobTitle"), company=j.get("companyName"),
                           url=url, location=loc or "Vietnam", work_mode=mode, posted=parse_date(j.get("approvedOn") or j.get("createdOn")),
                           description=html_to_text((j.get("jobDescription") or "") + "\n" + (j.get("jobRequirement") or "")),
                           salary=sal, tags=[s for s in skills if s], vn_site=True, address=address))
        time.sleep(1.5)
    return out


def topdev(ctx):
    """TopDev's website API (not an official public API)."""
    out, seen = [], set()
    for term in ctx["vn_terms"]:
        url = (f"https://api.topdev.vn/td/v2/jobs?keyword={q(term)}&page=1&page_size=50&locale=en_US"
               "&fields[job]=id,title,slug,content,requirements,company,salary,addresses,published,detail_url,job_types_str,skills_str")
        data = fetch_json(url, browser=True, headers={"Origin": "https://topdev.vn", "Referer": "https://topdev.vn/"})
        items = data.get("data") or []
        if ctx["debug"] and items:
            ctx["log"](f"  TopDev sample keys: {list(items[0])[:25]}")
        for j in items:
            jid = j.get("id")
            if jid in seen:
                continue
            seen.add(jid)
            comp = j.get("company") or {}
            addrs = j.get("addresses") or {}
            loc = ", ".join(addrs.get("sort_addresses") or []) if isinstance(addrs, dict) else str(addrs)
            if isinstance(addrs, dict) and not loc:
                loc = ", ".join(a.get("province", {}).get("value", "") if isinstance(a.get("province"), dict) else "" for a in addrs.get("full_addresses") or [])
            s = j.get("salary") or {}
            sal = None
            if isinstance(s, dict) and (s.get("min") or s.get("max")) and not s.get("is_negotiable"):
                sal = {"min": _num(s.get("min")), "max": _num(s.get("max")), "currency": (s.get("currency") or "VND").upper(),
                       "period": s.get("unit") or "month", "text": s.get("value") or ""}
            elif isinstance(s, dict) and s.get("value"):
                sal = parse_salary_text(s.get("value"), "VND")
            pub = j.get("published") or {}
            posted = parse_date(pub.get("date") if isinstance(pub, dict) else pub) or parse_date(j.get("refreshed", {}).get("date") if isinstance(j.get("refreshed"), dict) else None)
            types = (j.get("job_types_str") or "").lower()
            mode = "remote" if "remote" in types else ("hybrid" if "hybrid" in types else None)
            out.append(job(source="TopDev", source_id=str(jid), title=j.get("title"),
                           company=comp.get("display_name") or comp.get("name") if isinstance(comp, dict) else str(comp),
                           url=j.get("detail_url") or f"https://topdev.vn/viec-lam/{j.get('slug')}-{jid}", location=loc or "Vietnam",
                           work_mode=mode, posted=posted,
                           description=html_to_text((j.get("content") or "") + "\n" + (j.get("requirements") or "")),
                           salary=sal, tags=[x.strip() for x in (j.get("skills_str") or "").split(",") if x.strip()], vn_site=True))
        time.sleep(1.5)
    return out


def _num(v):
    try:
        return float(str(v).replace(",", ""))
    except (TypeError, ValueError):
        return None


def itviec(ctx):
    """ITviec has no public API. Reads the public search pages; usually blocked by Cloudflare for automated access."""
    out, seen = [], set()
    for term in ctx["itviec_terms"]:
        slug = re.sub(r"[^a-z0-9]+", "-", term.lower()).strip("-")
        page = fetch(f"https://itviec.com/it-jobs/{slug}/ho-chi-minh-hcm", browser=True,
                     headers={"Accept": "text/html,application/xhtml+xml"})
        if "just a moment" in page[:3000].lower() or "cf-chl" in page[:5000]:
            raise FetchError("Cloudflare bot check page", status=403, blocked=True)
        cards = re.split(r'data-search--job-selection-job-slug-value="', page)[1:]
        for c in cards:
            jslug = c.split('"', 1)[0]
            if jslug in seen:
                continue
            seen.add(jslug)
            t = re.search(r"<h3[^>]*>(.*?)</h3>", c, re.S)
            comp = re.search(r'href="/companies/[^"]+"[^>]*>([^<]+)</a>', c)
            date = re.search(r"Posted\s+([^<]+?)\s*<", c)
            title = html_to_text(t.group(1)) if t else jslug.replace("-", " ")
            out.append(job(source="ITviec", source_id=jslug, title=title, company=html_to_text(comp.group(1)) if comp else "",
                           url=f"https://itviec.com/it-jobs/{jslug}", location="Ho Chi Minh", posted=_relative_date(date.group(1)) if date else None,
                           description=html_to_text(c[:4000]), vn_site=True))
        time.sleep(2)
    return out


def _relative_date(s: str):
    from datetime import timedelta, datetime
    from .util import VN_TZ
    m = re.search(r"(\d+)\s*(minute|hour|day|week|month)", s)
    if not m:
        return None
    n, unit = int(m.group(1)), m.group(2)
    days = {"minute": 0, "hour": 0, "day": n, "week": 7 * n, "month": 30 * n}[unit]
    return (datetime.now(VN_TZ) - timedelta(days=days)).date().isoformat()


def topcv(ctx):
    """TopCV has no public API. Reads public search pages; usually blocked by Cloudflare."""
    out, seen = [], set()
    for term in ctx["vn_terms"][:4]:
        slug = re.sub(r"[^a-z0-9]+", "-", term.lower()).strip("-")
        page = fetch(f"https://www.topcv.vn/tim-viec-lam-{slug}-tai-ho-chi-minh-kl2", browser=True,
                     headers={"Accept": "text/html,application/xhtml+xml"})
        if "just a moment" in page[:3000].lower() or "cf-chl" in page[:5000]:
            raise FetchError("Cloudflare bot check page", status=403, blocked=True)
        for m in re.finditer(r'<h3 class="title[^"]*">\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>(.*?)(?=<h3 class="title|$)', page, re.S):
            href, t, rest = m.group(1), m.group(2), m.group(3)[:3000]
            if href in seen:
                continue
            seen.add(href)
            comp = re.search(r'class="company[^"]*"[^>]*>.*?<a[^>]*>(.*?)</a>', rest, re.S)
            salary = re.search(r'class="title-salary[^"]*"[^>]*>(.*?)<', rest, re.S) or re.search(r'class="salary[^"]*"[^>]*>(.*?)<', rest, re.S)
            loc = re.search(r'class="address[^"]*"[^>]*>(.*?)<', rest, re.S)
            out.append(job(source="TopCV", source_id=href.split("?")[0], title=html_to_text(t), company=html_to_text(comp.group(1)) if comp else "",
                           url=href.split("?")[0], location=html_to_text(loc.group(1)) if loc else "Hồ Chí Minh",
                           salary=parse_salary_text(html_to_text(salary.group(1)), "VND") if salary else None,
                           description=html_to_text(rest), vn_site=True))
        time.sleep(2)
    return out


SOURCES = [
    # (name, function, kind, official?)
    ("Remotive", remotive, "Remote board", "Official API"),
    ("Remote OK", remoteok, "Remote board", "Official API"),
    ("We Work Remotely", weworkremotely, "Remote board", "Official RSS"),
    ("Himalayas", himalayas, "Remote board", "Official API"),
    ("Jobicy", jobicy, "Remote board", "Official API"),
    ("Arbeitnow", arbeitnow, "Remote board", "Official API"),
    ("ITviec", itviec, "Vietnam site", "No public API (website pages)"),
    ("TopDev", topdev, "Vietnam site", "No public API (website's own API)"),
    ("VietnamWorks", vietnamworks, "Vietnam site", "No public API (website's own API)"),
    ("TopCV", topcv, "Vietnam site", "No public API (website pages)"),
    ("Greenhouse", greenhouse, "Company boards", "Official API"),
    ("Lever", lever, "Company boards", "Official API"),
    ("Ashby", ashby, "Company boards", "Official API"),
    ("Workable", workable, "Company boards", "Official API"),
    ("SmartRecruiters", smartrecruiters, "Company boards", "Official API"),
    ("Recruitee", recruitee, "Company boards", "Official API"),
]
