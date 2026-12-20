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
