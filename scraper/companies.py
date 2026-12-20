"""Company profile: type (product / enterprise in-house / outsourcing / BPO / agency), industry tags, HQ, address."""
from __future__ import annotations

import re

TYPE_LABEL = {
    "product": "Product company",
    "enterprise": "In-house (enterprise IT)",
    "outsourcing": "IT outsourcing / services",
    "bpo": "BPO / support outsourcing",
    "agency": "Recruitment agency / talent platform",
    "unknown": "Type unclear",
}

BPO_NAMES = r"concentrix|teleperformance|\btp\b|taskus|foundever|sitel|ttec|alorica|telus (international|digital)|majorel|conduent|startek|" \
            r"\bibex\b|transcosmos|sutherland|\bwns\b|genpact|hinduja|\bvxi\b|unity communications|infinit-o|boldr|helpware|peak support|" \
            r"supportninja|support ninja|magellan solutions|openloop|itechwx|\bvads\b|\bkms bpo|nexus fusion|go global"
OUTSOURCING_NAMES = r"fpt software|\bfpt\b|nashtech|\bkms\b|tma solutions|\btma\b|harvey nash|cmc global|rikkeisoft|sun asterisk|sun\*|savvycom|" \
                    r"luxoft|globallogic|\bepam\b|endava|axon active|orient software|saigon technology|enclave|ntt data|accenture|deloitte|" \
                    r"capgemini|\bdxc\b|wipro|\btcs\b|tata consultancy|infosys|\bhcl\b|cognizant|unisys|fujitsu|\bnec\b|zuhlke|netcompany|" \
                    r"\bkpmg\b|\bpwc\b|\bey\b|ernst|softwareone|crayon|\bsmartosc\b|\bvmo\b|\bhitachi\b|lg cns|samsung sds|bosch global software|" \
                    r"\bmsp\b|managed services|solutions jsc|technology solutions"
AGENCY_NAMES = r"robert walters|adecco|manpower|talentnet|navigos|first alliances|hr2b|randstad|michael page|\bhays\b|headhunt|recruit|" \
               r"staffing|talent (solutions|partners|search)|people profilers|\bmicro1\b|crossover|toptal|andela|turing|remote ?bpo|" \
               r"outsource ?staff|employer of record services|jobhopin|vietnamworks|careerviet|anphabe|reeracoen|jac recruitment|pasona"

BPO_TEXT = r"\bbpo\b|business process outsourcing|contact cent(er|re)|call cent(er|re)|outsourced (customer )?support|" \
           r"customer experience (outsourcing|provider)|cx outsourcing|on behalf of (our|a) (global )?(client|partner)s?'? customers|" \
           r"tổng đài|trung tâm liên lạc"
OUTSOURCING_TEXT = r"software outsourcing|it outsourcing|offshore (development|delivery)|outsourcing company|gia công phần mềm|" \
                   r"dedicated (development )?team|our clients'? projects|work on client projects|for our clients in|" \
                   r"it services (company|provider)|managed service provider|system integrator|microsoft (gold|solutions) partner|" \
                   r"consulting firm|professional services firm"
AGENCY_TEXT = r"on behalf of our client|our client(,)? (a|an|is|one of)|khách hàng của chúng tôi|recruitment agency|headhunt|" \
              r"we are hiring for (a|our) client|confidential client|công ty khách hàng"
PRODUCT_TEXT = r"our (own )?(product|platform|app|saas|software)s?\b|we build|we're building|we are building|product company|" \
               r"used by (over |more than )?[\d,.]+ ?(k|m|million|thousand)?\s*(customers|companies|users|businesses)|millions of users|" \
               r"\bsaas\b|series [a-e]\b|backed by|venture[- ]backed|sản phẩm của công ty"
ENTERPRISE_TEXT = r"\bbank\b|ngân hàng|insurance|bảo hiểm|manufactur|nhà máy|factory|hospital|bệnh viện|university|retail chain|" \
                  r"hotel|resort|logistics|airline|oil and gas|dầu khí|pharmaceutical|dược|fmcg|real estate|bất động sản|" \
                  r"tập đoàn|corporation|non-profit|ngo\b"

INDUSTRIES = [
    ("SaaS", r"\bsaas\b|software as a service|cloud platform"),
    ("Fintech", r"fintech|payments?\b|payment platform|neobank|lending|wallet"),
    ("Banking", r"\bbank(ing)?\b|ngân hàng"),
    ("Crypto", r"crypto|blockchain|web3|bitcoin"),
    ("E-commerce", r"e-?commerce|marketplace|thương mại điện tử|online retail"),
    ("Cybersecurity", r"cybersecurity|cyber security|security platform|zero trust|\bsoc\b|siem|identity security"),
    ("Healthcare", r"healthcare|health tech|medical|clinical|hospital|pharma|life sciences|bệnh viện"),
    ("EdTech", r"edtech|education|learning platform|e-learning|students"),
    ("Gaming", r"\bgaming\b|video games?|game studio"),
    ("AI", r"artificial intelligence|machine learning|\bllms?\b|generative ai|ai[- ]powered|ai[- ]native|ai platform|ai company"),
    ("Developer tools", r"developer tools|developer platform|devops|api platform|\bsdk\b"),
    ("HR tech", r"\bhr tech|payroll|human resources platform|employer of record|\beor\b"),
    ("Travel", r"travel (industry|company|platform|technology|agency)|hospitality|booking platform|airline"),
    ("Logistics", r"logistics|supply chain|shipping|freight|vận tải"),
    ("Telecom", r"telecom|telecommunication|viễn thông|\bisp\b"),
    ("Manufacturing", r"manufactur|factory|nhà máy|industrial"),
    ("Insurance", r"insurance|bảo hiểm|insurtech"),
    ("Microsoft partner", r"microsoft (gold|solutions|cloud) partner|microsoft partner|\bcsp\b partner"),
    ("Consulting", r"consulting firm|consultancy|advisory"),
    ("Non-profit", r"non-profit|nonprofit|\bngo\b|charity"),
]

ADDRESS_RX = re.compile(r"(?:địa chỉ(?: làm việc)?|work(?:ing)? (?:location|address)|office address|address)\s*[:\-]\s*([^\n]{8,140})", re.I)


def _key(name: str) -> str:
    return re.sub(r"\s+", " ", (name or "").lower().strip())


class CompanyInfo:
    def __init__(self, cfg: dict):
        self.known = {k.lower(): v for k, v in (cfg.get("companies") or {}).items()}

    def lookup(self, name: str):
        k = _key(name)
        if k in self.known:
            return self.known[k]
        k2 = re.sub(r"[,.]|\b(inc|llc|ltd|limited|corp|corporation|co|gmbh|plc|pte|jsc)\b", "", k).strip()
        k2 = re.sub(r"\s+", " ", k2)
        return self.known.get(k2)

    def profile(self, job: dict, board_name: str | None = None) -> dict:
        name = job.get("company") or ""
        text = (job.get("description") or "")[:12000]
        low = text.lower()
        known = self.lookup(name) or (self.lookup(board_name) if board_name else None)
        ctype, why = None, ""
        if known:
            ctype, why = known.get("type"), "from the company list"
        else:
            n = name.lower()
            if re.search(BPO_NAMES, n):
                ctype, why = "bpo", "known BPO company"
            elif re.search(AGENCY_NAMES, n):
                ctype, why = "agency", "recruitment agency name"
            elif re.search(OUTSOURCING_NAMES, n):
                ctype, why = "outsourcing", "known IT services company"
            elif re.search(AGENCY_TEXT, low):
                ctype, why = "agency", "ad is posted for a client"
            elif re.search(BPO_TEXT, low):
                ctype, why = "bpo", "ad mentions BPO / contact centre work"
            elif re.search(OUTSOURCING_TEXT, low):
                ctype, why = "outsourcing", "ad mentions client projects / outsourcing"
            elif len(re.findall(PRODUCT_TEXT, low)) >= 1:
                ctype, why = "product", "ad describes the company's own product"
            elif re.search(ENTERPRISE_TEXT, low + " " + n):
                ctype, why = "enterprise", "in-house role at a non-software business"
            else:
                ctype, why = "unknown", "not enough information"
        industry = list((known or {}).get("industry") or [])
        if len(industry) < 3:
            hay = low[:6000]
            for label, rx in INDUSTRIES:
                # one mention in the company name, or at least two in the ad, to avoid tagging from passing remarks
                if label not in industry and (re.search(rx, name.lower()) or len(re.findall(rx, hay)) >= 2):
                    industry.append(label)
                if len(industry) >= 4:
                    break
        address = job.get("address") or ""
        if not address:
            m = ADDRESS_RX.search(text)
            if m:
                address = m.group(1).strip(" .;")
        return {
            "type": ctype,
            "type_label": TYPE_LABEL.get(ctype, TYPE_LABEL["unknown"]),
            "type_reason": why,
            "industry": industry[:4],
            "hq": (known or {}).get("hq") or "",
            "site": (known or {}).get("site") or "",
            "address": address[:160],
        }
