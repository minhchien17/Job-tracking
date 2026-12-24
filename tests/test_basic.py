import json, unittest
from pathlib import Path
from scraper.salary import parse_salary_text, to_vnd_month, FALLBACK_VND_PER
from scraper.location import assess
from scraper.scoring import Scorer
from scraper.main import dedupe_key

PROFILE = json.loads((Path(__file__).parent.parent / "config" / "profile.json").read_text())
HOME = PROFILE["home_city_patterns"]
R = FALLBACK_VND_PER


def J(**kw):
    base = {"title": "", "company": "", "location": "", "work_mode": None, "restrictions_text": "", "location_restrictions": None,
            "tz_restrictions": None, "description": "", "tags": [], "vn_site": False}
    base.update(kw)
    return base


class SalaryTests(unittest.TestCase):
    def test_usd_k_year(self):
        s = to_vnd_month(parse_salary_text("$50k - $70k / year"), R)
        self.assertEqual(s["period"], "year")
        self.assertAlmostEqual(s["max_vnd"], 70000 * 26300 / 12, delta=10)

    def test_vnd_trieu(self):
        s = parse_salary_text("20 - 35 triệu")
        self.assertEqual((s["min"], s["max"], s["currency"]), (20e6, 35e6, "VND"))

    def test_usd_month_guess(self):
        s = to_vnd_month({"min": 1500, "max": 2000, "currency": "USD", "period": None}, R)
        self.assertEqual(s["period"], "month")

    def test_hourly(self):
        s = to_vnd_month(parse_salary_text("$25/hr"), R)
        self.assertEqual(s["period"], "hour")
        self.assertAlmostEqual(s["min_vnd"], 25 * 160 * 26300, delta=10)

    def test_negotiable(self):
        self.assertIsNone(parse_salary_text("Thỏa thuận"))

    def test_vnd_dots(self):
        s = parse_salary_text("15.000.000 - 25.000.000 VND")
        self.assertEqual((s["min"], s["max"]), (15e6, 25e6))


class LocationTests(unittest.TestCase):
    def test_us_only(self):
        a = assess(J(title="Support Engineer", work_mode="remote", restrictions_text="USA Only"), HOME)
        self.assertEqual(a["region_restricted"], "US only")

    def test_worldwide(self):
        a = assess(J(work_mode="remote", restrictions_text="Worldwide"), HOME)
        self.assertIsNone(a["region_restricted"])

    def test_hanoi_dropped(self):
        self.assertIsNone(assess(J(location="Hà Nội", vn_site=True), HOME))

    def test_hcm_onsite(self):
        a = assess(J(location="Ho Chi Minh City, Vietnam"), HOME)
        self.assertEqual(a["mode"], "onsite")

    def test_singapore_onsite_dropped(self):
        self.assertIsNone(assess(J(location="Singapore"), HOME))

    def test_structured_vn(self):
        a = assess(J(work_mode="remote", location_restrictions=["Vietnam", "Philippines"]), HOME)
        self.assertIsNone(a["region_restricted"])
        self.assertTrue(a["apac_friendly"])

    def test_join_us_not_us_only(self):
        a = assess(J(work_mode="remote", location="Remote", description="Come join us and help our customers worldwide"), HOME)
        self.assertIsNone(a["region_restricted"])


class ScoringTests(unittest.TestCase):
    s = Scorer(PROFILE)

    def loc(self):
        return {"mode": "remote", "region_restricted": None, "apac_friendly": True, "home_city": False}

    def test_core(self):
        r = self.s.score(J(title="Senior SharePoint Support Engineer",
                           description="Troubleshoot SharePoint Online and Microsoft 365, PowerShell, SQL, HAR files, SLA, escalations"), self.loc())
        self.assertGreaterEqual(r["score"], 80)

    def test_adjacent_without_title(self):
        r = self.s.score(J(title="Customer Success Engineer", description="SaaS enterprise customers, APIs, troubleshoot, SQL"), self.loc())
        self.assertIsNotNone(r)

    def test_skill_only_title(self):
        r = self.s.score(J(title="Modern Workplace Consultant", description="Microsoft 365, SharePoint, Power Automate, Power Apps, Entra ID, PowerShell, workflow automation, requirements"), self.loc())
        self.assertIsNotNone(r)

    def test_excluded(self):
        self.assertIsNone(self.s.score(J(title="Senior Frontend Engineer", description="React SharePoint"), self.loc()))

    def test_unrelated(self):
        self.assertIsNone(self.s.score(J(title="Accountant", description="Excel"), self.loc()))

    def test_gaps(self):
        r = self.s.score(J(title="Technical Support Engineer", description="Salesforce and Japanese required"), self.loc())
        self.assertIn("Salesforce", r["missing"])
        self.assertIn("Japanese", r["missing"])


class DedupeTests(unittest.TestCase):
    def test_same(self):
        self.assertEqual(dedupe_key("Acme Inc.", "Support Engineer (Remote)"), dedupe_key("ACME", "Support Engineer"))


if __name__ == "__main__":
    unittest.main()


class CompanyTests(unittest.TestCase):
    from scraper.companies import CompanyInfo
    info = CompanyInfo(json.loads((Path(__file__).parent.parent / "config" / "company_info.json").read_text()))

    def test_known(self):
        p = self.info.profile({"company": "GitLab", "description": ""})
        self.assertEqual(p["type"], "product")
        self.assertTrue(p["hq"])

    def test_bpo_name(self):
        self.assertEqual(self.info.profile({"company": "Concentrix Vietnam", "description": ""})["type"], "bpo")

    def test_agency_text(self):
        p = self.info.profile({"company": "ABC", "description": "We are recruiting on behalf of our client, a leading bank"})
        self.assertEqual(p["type"], "agency")

    def test_address(self):
        p = self.info.profile({"company": "X", "description": "Địa chỉ: 22 Nguyễn Huệ, Quận 1, TP.HCM\nMore"})
        self.assertIn("Nguyễn Huệ", p["address"])


class RegionTests(unittest.TestCase):
    def test_city_to_country(self):
        a = assess(J(work_mode="remote", location="San Francisco, California", restrictions_text="San Francisco, California"), HOME)
        self.assertEqual(a["region_restricted"], "US only")

    def test_title_region(self):
        a = assess(J(title="Sales Engineer (EMEA)", work_mode="remote", restrictions_text="Anywhere in the World"), HOME)
        self.assertEqual(a["region_restricted"], "Europe only")

    def test_language_penalty(self):
        s = Scorer(PROFILE)
        loc = {"mode": "remote", "region_restricted": None, "apac_friendly": True, "home_city": False}
        a = s.score(J(title="Technical Support Engineer", description="SharePoint Microsoft 365"), loc)
        b = s.score(J(title="Technical Support Engineer (Japanese speaking)", description="SharePoint Microsoft 365"), loc)
        self.assertEqual(a["score"] - b["score"], 15)


class GmailRepliesTest(unittest.TestCase):
    def test_classify_and_filter(self):
        from scraper.gmail_replies import classify, is_recruiting
        self.assertEqual(classify("Interview invitation - Support Engineer at Acme"), "interview")
        self.assertEqual(classify("Thank you for applying to Acme"), "received")
        self.assertEqual(classify("Cảm ơn bạn đã ứng tuyển vị trí Kỹ sư hỗ trợ"), "received")
        self.assertEqual(classify("Your offer from Acme"), "offer")
        self.assertEqual(classify("Update on your application: unfortunately"), "rejected")
        self.assertTrue(is_recruiting("Your application to Acme", "Acme", "no-reply@greenhouse-mail.io"))
        self.assertTrue(is_recruiting("Hello there", "Acme Talent Team", "talent@acme.com"))
        self.assertFalse(is_recruiting("30 new jobs for you", "LinkedIn", "jobalerts-noreply@linkedin.com"))
        self.assertFalse(is_recruiting("Your order has shipped", "Shop", "orders@shop.com"))

    def test_encrypt_roundtrip(self):
        try:
            from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # noqa: F401
        except ImportError:
            self.skipTest("cryptography not installed")
        import base64
        import json
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
        from scraper.gmail_replies import encrypt
        box = encrypt({"replies": [{"subject": "Phỏng vấn"}]}, "secret phrase")
        key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=base64.b64decode(box["salt"]), iterations=box["iterations"]).derive(b"secret phrase")
        plain = AESGCM(key).decrypt(base64.b64decode(box["iv"]), base64.b64decode(box["data"]), None)
        self.assertEqual(json.loads(plain)["replies"][0]["subject"], "Phỏng vấn")


class InterviewPrepTest(unittest.TestCase):
    def test_topics_and_process(self):
        from scraper import interview
        T = interview.Topics()
        tops = T.topics("SharePoint Online Engineer", ["Power Automate"],
                        "You will manage SharePoint Online and OneDrive, build Power Automate flows and write PowerShell scripts. "
                        "Our interview process has three rounds: a recruiter call, a technical interview and a take-home exercise. "
                        "We are an equal opportunity employer and welcome all interview candidates.")
        ids = [t[0] for t in tops]
        self.assertEqual(ids[0], "sharepoint")
        self.assertIn("power_automate", ids)
        self.assertIn("powershell", ids)
        proc = interview.process("Intro text here. Our interview process has three rounds: a recruiter call, a technical interview and a take-home exercise. "
                                 "We are an equal opportunity employer and welcome all interview candidates.")
        self.assertEqual(len(proc), 1)
        self.assertIn("three rounds", proc[0])
        links = interview.company_links("Acme", vn=True)
        self.assertTrue(any("itviec" in l["url"] for l in links))


class RootCvTest(unittest.TestCase):
    def test_baseline_and_derived(self):
        import json
        from scraper import cv_profile
        base = json.load(open("config/profile.json", encoding="utf-8"))
        fields = cv_profile.read_root_cv()
        self.assertNotIn("text", fields)
        p, info = cv_profile.build_profile(base, fields, log=lambda *a: None)
        self.assertEqual(info["mode"], "baseline")  # the committed profile is the one profile.json was written for
        self.assertIs(p, base)
        other = {"name": "Jane Doe", "titles": ["Senior Accountant"], "years": 5, "skills": ["Excel", "Accounting", "Finance", "Power BI"],
                 "skill_terms": ["IFRS", "SAP", "month-end close"], "summary": "Accountant with 5 years in IFRS reporting.",
                 "highlights": ["I reduced closing time by 30% with Excel automation."]}
        p2, info2 = cv_profile.build_profile(base, other, log=lambda *a: None)
        self.assertEqual(info2["mode"], "derived")
        self.assertFalse(any("accountant" in x for x in p2["exclude_title_patterns"]))
        self.assertIn("senior\\s+accountant", p2["role_families"]["core"]["patterns"])
        self.assertEqual(p2["letter_highlights"][0], "I reduced closing time by 30% with Excel automation.")
        self.assertLess(p2["skills"]["sharepoint"], base["skills"]["sharepoint"])

    def test_redact(self):
        from scraper.cv_profile import redact
        out = redact("Call +84 900000000, me@x.com, linkedin.com/in/abc. Worked 2017 - 2022.")
        self.assertNotIn("900000000", out)
        self.assertNotIn("me@x.com", out)
        self.assertNotIn("linkedin.com", out)
        self.assertIn("2017 - 2022", out)


class CatalogueTest(unittest.TestCase):
    def test_skill_list_is_found(self):
        from scraper.cv_profile import load_catalogue
        self.assertGreater(len(load_catalogue()), 50)


class FlagsTest(unittest.TestCase):
    def test_flags(self):
        from scraper import flags
        sig = flags.text_signals("We are hiring for our client, a fast-paced startup where you wear many hats. Commission-only.")
        self.assertEqual(set(sig), {"unnamed_client", "pay_risk", "buzzwords"})
        job = {"posted": "2026-11-20", "salary": None, "desc_len": 400, "topics": [], "matched": ["SharePoint"], "text_flags": sig}
        rec = {"first_seen": "2026-11-20", "posted_seen": ["2026-11-20", "2026-12-05"], "status": "open"}
        codes = [f["code"] for f in flags.job_flags(job, rec, "2026-12-20", company_reposts=3)]
        for c in ("reposted", "long_open", "company_reposts", "vague", "unnamed_client", "pay_risk", "buzzwords"):
            self.assertIn(c, codes)
        clean = flags.job_flags({"posted": "2026-12-18", "salary": {"min_vnd": 1}, "desc_len": 3000, "topics": [["a", 1], ["b", 1]], "matched": ["a", "b", "c"]},
                                {"first_seen": "2026-12-18", "posted_seen": ["2026-12-18"], "status": "open"}, "2026-12-20")
        self.assertEqual(clean, [])


class AppShellTest(unittest.TestCase):
    """The installable app files stay consistent with each other."""

    def test_manifest_and_service_worker(self):
        import json as _json
        import pathlib
        import re as _re
        site = pathlib.Path(__file__).resolve().parent.parent / "site"
        man = _json.loads((site / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(man["display"], "standalone")
        for icon in man["icons"]:
            self.assertTrue((site / icon["src"]).exists(), icon["src"])
        sw = (site / "sw.js").read_text(encoding="utf-8")
        self.assertIn('"__BUILD__"', sw)  # stamped by the workflow
        html = (site / "index.html").read_text(encoding="utf-8")
        self.assertIn('rel="manifest"', html)
        for name in _re.findall(r'<script(?: defer)? src="([a-z/]+\.js)(?:\?v=\d+)?"', html):
            self.assertIn(f'"{name}"', sw, f"{name} missing from the offline cache list")


class VietnamStatusTests(unittest.TestCase):
    """Can someone living in Ho Chi Minh City apply? yes / check / no."""

    def status(self, location="Remote", title="Technical Support Engineer", description="", **kw):
        base = {"title": title, "location": location, "restrictions_text": location, "work_mode": "remote", "description": description}
        return assess({**base, **kw}, HOME)["vietnam"]

    def test_yes(self):
        self.assertEqual(self.status("Vietnam"), "yes")
        self.assertEqual(self.status("Malaysia, Philippines, Vietnam"), "yes")
        self.assertEqual(self.status("Hồ Chí Minh", work_mode="onsite"), "yes")

    def test_check(self):
        self.assertEqual(self.status("Worldwide"), "check")
        self.assertEqual(self.status("Anywhere in the World"), "check")

    def test_no(self):
        for place in ("USA", "Remote, AMER", "Europe", "India", "Philippines"):
            self.assertEqual(self.status(place), "no", place)
        self.assertEqual(self.status("Worldwide", description="You must be authorized to work in the United States."), "no")


    def test_vietnam_excluded_or_only_an_office(self):
        for text in ("We cannot hire in Vietnam.", "This role is not open to candidates in Vietnam.", "We are hiring in every country except Vietnam."):
            self.assertEqual(self.status("Worldwide", description=text), "no", text)
        self.assertEqual(self.status("Asia Pacific excluding Vietnam"), "no")
        self.assertEqual(self.status("Worldwide", description="We are based in Singapore with teams in Vietnam."), "check")
        self.assertEqual(self.status("Worldwide", description="Open to candidates based in Thailand or Vietnam."), "yes")

    def test_vietnam_only_jobs_are_not_hidden(self):
        for text in ("Candidates must be based in Vietnam. We do not accept applications from outside Vietnam.", "We cannot hire outside of Vietnam at this time.",
                     "If you are not in Vietnam, please do not apply. Candidates must live in Vietnam.", "We have offices in 12 countries outside Vietnam.",
                     "Our customers are everywhere except Vietnam and Laos.", "Working hours are 9 to 5, excluding Vietnam public holidays.",
                     "We do not support visa applications for candidates in Vietnam.", "We do not accept agency CVs for our roles in Vietnam.",
                     "Our product is only available in the US right now.", "We only accept payments in the US.", "We do not only hire in the US.",
                     "You must be located in a time zone that overlaps with CET.", "You must be based in Ho Chi Minh City."):
            self.assertEqual(self.status("Vietnam", description=text), "yes", text)
            self.assertNotEqual(self.status("Remote", description=text), "no", text)

    def test_remote_in_a_vietnamese_city(self):
        for place in ("Ho Chi Minh City", "Remote - Hanoi", "Da Nang"):
            self.assertEqual(self.status(place), "yes", place)

    def test_us_only_wordings(self):
        for text in ("This is a US-only role.", "US residents only.", "We only hire in the US and Canada.", "You need the right to work in the UK.",
                     "Applicants must reside in the US; we are a global company."):
            self.assertEqual(self.status("Worldwide", description=text), "no", text)
        self.assertEqual(self.status("Remote", description="You should live in Our values. Come and join us, we only hire people who want to help us."), "check")


class ScorePenaltyTests(unittest.TestCase):
    def test_floor_keeps_the_job_listed(self):
        from scraper.scoring import total_points
        b = {"skills": 20, "role": 10, "level": 4, "location": 3, "language": -15}
        self.assertEqual(total_points(b, 30), 30)
        self.assertEqual(total_points({**b, "skills": 5}, 30), 7)

    def test_language_only_when_required(self):
        from scraper.scoring import language_needed
        self.assertEqual(language_needed("Fluent Japanese is required."), "Japanese")
        self.assertIsNone(language_needed("Fluent Japanese is a plus."))
        self.assertIsNone(language_needed("Fluent English is required."))
        self.assertIsNone(language_needed("You are proficient in polish UI work."))
        self.assertIsNone(language_needed("Fluent in English with a German work ethic."))


class MergeAndHistoryTests(unittest.TestCase):
    @staticmethod
    def posting(source, vietnam, salary=None):
        return {"location_info": {"vietnam": vietnam, "apac_friendly": False}, "apply_links": [{"url": f"https://{source}.example/1", "source": source}],
                "url": "", "sources": [source], "salary": salary, "description": "x" * 10, "company_info": {"type": "product"}, "family": "core",
                "matched": [], "missing": [], "tags": [], "posted": "2026-12-01", "score": 50,
                "breakdown": {"skills": 30, "role": 10, "level": 4, "location": 7 if vietnam == "yes" else 0}}

    def test_vietnam_posting_wins_and_foreign_pay_is_not_borrowed(self):
        from scraper.main import merge_pair
        us, vn = self.posting("us", "no", {"min": 1}), self.posting("vn", "yes")
        for pair in ((us, vn), (vn, us)):
            out = merge_pair(*pair, 30)
            self.assertEqual(out["location_info"]["vietnam"], "yes")
            self.assertEqual(out["url"], "https://vn.example/1")
            self.assertIsNone(out["salary"])
            self.assertEqual(sorted(out["sources"]), ["us", "vn"])

    def test_closes_only_when_really_gone(self):
        from scraper.main import FULL_LISTS, not_seen, FULL_MISSES, FEED_MISSES
        full = sorted(FULL_LISTS)[0]
        rec = {"status": "open", "job": {"sources": [full]}}
        not_seen(rec, "2026-12-01", set(), {})
        self.assertEqual(rec["status"], "open")
        self.assertNotIn("missed", rec)  # the source failed that day
        for d in range(FULL_MISSES):
            self.assertEqual(rec["status"], "open")
            not_seen(rec, f"2026-12-{d + 1:02}", {full}, {})
        self.assertEqual(rec["status"], "closed")
        feed = {"status": "open", "job": {"sources": ["Jobicy"]}}
        for _ in range(3):
            not_seen(feed, "2026-12-01", {"Jobicy"}, {})
        self.assertEqual((feed["missed"], feed["status"]), (1, "open"))  # several runs on one day count once
        for d in range(1, FEED_MISSES):
            not_seen(feed, f"2026-12-{d + 1:02}", {"Jobicy"}, {})
        self.assertEqual(feed["status"], "closed")


class AlertEmailTests(unittest.TestCase):
    def test_vietnamworks(self):
        from scraper.alert_emails import parse_alert
        html = """<p><a href="https://www.vietnamworks.com/it-helpdesk-1234567-jv?utm_source=x&token=abc">IT Helpdesk</a></p>
        <p>Example Co</p><p>15tr-20tr ₫/tháng | Hồ Chí Minh</p><p>Cập nhật: 20/12/2026</p>"""
        j, = parse_alert("VietnamWorks", html)
        self.assertEqual((j["title"], j["company"], j["url"]), ("IT Helpdesk", "Example Co", "https://www.vietnamworks.com/it-helpdesk-1234567-jv"))
        self.assertEqual((j["location"], j["salary"]["max"]), ("Hồ Chí Minh", 20_000_000))

    def test_topcv_tracked_link(self):
        from scraper.alert_emails import parse_alert
        link = "https://abc.awstrack.me/L0/https:%2F%2Fwww.topcv.vn%2Fviec-lam%2Fit-support%2F98765.html%3Fta_source=mail/1/xyz"
        html = f'<a href="{link}">IT Support</a><div>Công ty Mẫu</div><div>Thoả thuận</div><div>Hồ Chí Minh (mới)</div><a href="{link}">Ứng tuyển</a>'
        j, = parse_alert("TopCV", html)
        self.assertEqual((j["title"], j["url"], j["location"], j["salary"]), ("IT Support", "https://www.topcv.vn/viec-lam/it-support/98765.html", "Hồ Chí Minh", None))

    def test_other_links_are_ignored(self):
        from scraper.alert_emails import parse_alert
        self.assertEqual(parse_alert("TopCV", '<a href="https://evil.example/viec-lam/a/1.html">Job</a><p>Co</p>'), [])


class PrivacyTests(unittest.TestCase):
    def test_no_personal_fields_in_public_settings(self):
        root = Path(__file__).resolve().parent.parent
        for f in ("cv/root-profile.json", "config/profile.json"):
            d = json.loads((root / f).read_text(encoding="utf-8"))
            for k in ("name", "file_name", "phone", "email", "candidate_name"):
                self.assertNotIn(k, d, f"{k} in {f}")
