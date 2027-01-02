/* "Match another CV" and "Cover letter" features. Everything runs in the browser:
   the CV file is read on this device and is only sent to Google Gemini if you added your own Gemini key. */
(() => {
  "use strict";
  const KEY_STORE = "jobtracker.geminiKey";
  const CV_STORE = "jobtracker.otherCv.v1";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ------------------------------------------------------------------ skill dictionary (many professions)
  const S = (label, rx) => [label, rx];
  const SKILLS = [
    // IT support / Microsoft
    S("SharePoint", "sharepoint"), S("Microsoft 365", "microsoft 365|office 365|\\bm365\\b|\\bo365\\b"), S("Power Automate", "power automate|microsoft flow"),
    S("Power Apps / Power Platform", "power ?apps|power platform|dataverse"), S("Power BI", "power ?bi"), S("Exchange", "exchange online|exchange server"),
    S("Teams", "microsoft teams|\\bteams admin"), S("Entra ID / Active Directory", "azure ad|entra id|active directory|\\bldap\\b"), S("Intune", "intune|\\bmdm\\b|endpoint manager"),
    S("Azure", "\\bazure\\b"), S("AWS", "\\baws\\b|amazon web services"), S("Google Cloud", "\\bgcp\\b|google cloud"), S("Google Workspace", "google workspace|g suite"),
    S("PowerShell", "powershell"), S("Bash / shell", "\\bbash\\b|shell script"), S("Windows Server", "windows server"), S("Linux", "\\blinux\\b|ubuntu|red hat|centos"),
    S("macOS / Jamf", "macos|\\bjamf\\b"), S("Networking", "networking|tcp/ip|\\bdns\\b|\\bdhcp\\b|\\bvpn\\b|firewall|\\bccna\\b|routing|switching"),
    S("ITIL", "\\bitil\\b"), S("ServiceNow", "servicenow"), S("Jira", "\\bjira\\b"), S("Zendesk", "zendesk"), S("Freshdesk", "freshdesk"), S("Salesforce", "salesforce"),
    S("Help desk / service desk", "help ?desk|service desk"), S("Technical support", "technical support|tech support|support engineer"),
    S("Troubleshooting", "troubleshoot"), S("Root-cause analysis", "root cause"), S("SLA management", "\\bsla\\b|service level"), S("Incident management", "incident management|incident response|on-call"),
    S("Log analysis", "log analysis|\\blogs\\b|splunk|kibana|elk stack"), S("HAR / browser dev tools", "\\bhar\\b|dev ?tools|fiddler|network trace"),
    S("Customer success", "customer success"), S("Customer service", "customer service|customer support|client support"), S("Account management", "account management|account manager"),
    S("Onboarding / implementation", "onboarding|implementation"), S("Knowledge base", "knowledge base|documentation"), S("Training", "training|coaching|mentoring"),
    // Software / data
    S("Python", "\\bpython\\b"), S("JavaScript", "javascript|\\bes6\\b"), S("TypeScript", "typescript"), S("Java", "\\bjava\\b(?!script)"), S("C#", "c#|\\.net\\b|dotnet"),
    S("C / C++", "\\bc\\+\\+|\\bc language\\b"), S("Go", "\\bgolang\\b|\\bgo\\b(?= developer| engineer)"), S("PHP", "\\bphp\\b|laravel"), S("Ruby", "\\bruby\\b|rails"),
    S("Kotlin / Android", "kotlin|android"), S("Swift / iOS", "\\bswift\\b|\\bios\\b"), S("React", "react"), S("Angular", "angular"), S("Vue", "vue\\.?js|\\bvue\\b"),
    S("Node.js", "node\\.?js"), S("HTML / CSS", "\\bhtml\\b|\\bcss\\b"), S("SQL", "\\bsql\\b|mysql|postgres|sql server|oracle db|t-sql"), S("NoSQL", "mongodb|nosql|dynamodb|redis|cassandra"),
    S("REST APIs", "\\bapis?\\b|rest api|graphql"), S("Docker", "docker"), S("Kubernetes", "kubernetes|\\bk8s\\b"), S("Terraform", "terraform"), S("CI/CD", "ci/cd|jenkins|github actions|gitlab ci"),
    S("Git", "\\bgit\\b|github|gitlab"), S("Microservices", "microservice"), S("Testing / QA", "\\bqa\\b|quality assurance|test automation|selenium|cypress|testing"),
    S("Data analysis", "data analysis|data analyst|analytics"), S("Excel", "\\bexcel\\b|spreadsheet"), S("Tableau", "tableau"), S("Machine learning", "machine learning|\\bml\\b|deep learning"),
    S("AI / LLM", "\\bllms?\\b|generative ai|prompt engineering|\\bai\\b"), S("Data engineering", "etl|data pipeline|airflow|spark|databricks|snowflake|dbt"),
    S("Statistics", "statistic"), S("Cybersecurity", "cybersecurity|security|\\bsiem\\b|\\bsoc\\b|penetration|vulnerability"),
    // Business
    S("Project management", "project management|project manager|\\bpmp\\b|prince2"), S("Agile / Scrum", "agile|scrum|kanban"), S("Product management", "product management|product manager|roadmap"),
    S("Business analysis", "business analysis|business analyst|requirements"), S("Stakeholder management", "stakeholder"), S("Process improvement", "process improvement|lean|six sigma"),
    S("Sales", "\\bsales\\b|business development|b2b sales|quota"), S("CRM", "\\bcrm\\b|hubspot"), S("Marketing", "marketing"), S("SEO / SEM", "\\bseo\\b|\\bsem\\b|google ads"),
    S("Content writing", "content writing|copywriting|copywriter|content creation"), S("Social media", "social media"), S("Graphic design", "graphic design|photoshop|illustrator|figma|adobe"),
    S("UX / UI design", "\\bux\\b|\\bui\\b|user experience|user research|wireframe"), S("Accounting", "accounting|accountant|bookkeeping|\\bifrs\\b|\\bvas\\b|general ledger"),
    S("Finance", "financial analysis|finance|budgeting|forecasting|\\bfp&a\\b"), S("Audit", "\\baudit"), S("Tax", "\\btax\\b"), S("Payroll", "payroll"),
    S("Recruitment / HR", "recruit|talent acquisition|human resources|\\bhr\\b"), S("Operations", "operations"), S("Supply chain / logistics", "supply chain|logistics|procurement|purchasing|warehouse"),
    S("Legal / compliance", "legal|compliance|regulatory|contract"), S("Teaching", "teaching|teacher|tutor|curriculum"), S("Healthcare", "nurse|nursing|clinical|patient|medical"),
    S("Customer experience", "customer experience|\\bcx\\b"), S("Call center", "call center|contact center"), S("Translation", "translation|translator|interpreter"),
    // Languages
    S("English", "english|ielts|toeic|toefl"), S("Vietnamese", "vietnamese|tiếng việt"), S("Japanese", "japanese|jlpt|tiếng nhật"), S("Korean", "korean|topik|tiếng hàn"),
    S("Chinese", "chinese|mandarin|hsk|tiếng trung"), S("French", "\\bfrench\\b"), S("German", "\\bgerman\\b"), S("Spanish", "spanish"),
  ].map(([label, rx]) => ({ label, rx: new RegExp(rx, "i"), rxg: new RegExp(rx, "gi") }));

  const ROLE_NOUNS = /(engineer|developer|manager|analyst|specialist|consultant|administrator|admin|designer|accountant|architect|officer|executive|coordinator|assistant|lead|director|associate|representative|agent|technician|teacher|nurse|writer|recruiter|scientist|tester|support|expert|strategist|marketer|planner|auditor|editor|translator)\b/i;
  const STOP = new Set("and or of the a an to in for with at on by from as is are be senior junior lead sr jr i ii iii iv head chief principal staff remote hybrid full time part team global".split(" "));

  // ------------------------------------------------------------------ CV reading
  async function readFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".pdf")) {
      const pdfjs = await import("../vendor/pdf.min.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.mjs";
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      let text = "";
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const c = await page.getTextContent();
        let lastY = null;
        for (const it of c.items) {
          const y = it.transform ? it.transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) text += "\n";
          text += it.str + (it.hasEOL ? "\n" : " ");
          lastY = y;
        }
        text += "\n";
      }
      return text;
    }
    if (name.endsWith(".docx")) {
      await loadScript("vendor/mammoth.browser.min.js");
      const r = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return r.value;
    }
    if (name.endsWith(".doc")) throw new Error("Old .doc files can't be read. Please save the CV as PDF or .docx first.");
    return await file.text();
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) return res();
      const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not load " + src));
      document.head.appendChild(s);
    });
  }

  function guessName(text) {
    const first = text.split("\n").map((l) => l.trim()).find((l) => l.length > 3 && l.length < 50 && !/@|\d{4}|curriculum|resume|cv\b/i.test(l));
    return first ? first.replace(/\s+/g, " ") : "this candidate";
  }
  function guessTitles(text) {
    const lines = text.split(/\n|\|/).map((l) => l.trim()).filter((l) => l.length > 4 && l.length < 70 && ROLE_NOUNS.test(l));
    const out = [];
    for (const l of lines) {
      const clean = l.replace(/[–—-]\s*.*$/, "").replace(/\(.*?\)/g, "").replace(/\b(19|20)\d{2}\b.*$/, "").trim();
      if (clean.length > 4 && clean.split(" ").length <= 6 && !out.some((o) => o.toLowerCase() === clean.toLowerCase())) out.push(clean);
      if (out.length >= 6) break;
    }
    return out;
  }
  function guessYears(text) {
    const m = text.match(/(\d{1,2})\+?\s*(years|yrs|năm)/i);
    return m ? +m[1] : null;
  }

  // ------------------------------------------------------------------ matching
  function profileFromText(text, extra) {
    const skills = [];
    for (const s of SKILLS) {
      const n = (text.match(s.rxg) || []).length;
      if (n) skills.push({ label: s.label, rx: s.rx, w: 1 + Math.log(1 + n) });
    }
    for (const label of (extra && extra.skills) || []) {
      if (!skills.some((s) => s.label.toLowerCase() === label.toLowerCase()) && label.length > 1) {
        const rx = new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*"), "i");
        skills.push({ label, rx, w: 1.6 });
      }
    }
    return skills;
  }

  function tokens(s) { return (s || "").toLowerCase().replace(/[^a-z0-9à-ỹ+#. ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)); }

  function scorePool(pool, prof) {
    const { skills, titles, city, remoteOk, today } = prof;
    const N = pool.length;
    const text = (j) => (j.t + " " + (j.g || []).join(" ") + " " + j.d);
    // rarer skills say more about a match (inverse document frequency)
    for (const s of skills) {
      let df = 0;
      for (const j of pool) if (s.rx.test(text(j))) df++;
      s.idf = Math.log((N + 1) / (df + 1)) + 0.3;
      s.weight = s.w * s.idf;
    }
    const top = [...skills].sort((a, b) => b.weight - a.weight).slice(0, 15);
    const denom = Math.max(1, 0.4 * top.reduce((a, s) => a + s.weight, 0));
    const titleTok = new Set(titles.flatMap(tokens));
    const cityRx = city ? new RegExp(city.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*"), "i") : null;
    const out = [];
    for (const j of pool) {
      const onsite = j.m !== "remote";
      const inCity = cityRx ? cityRx.test(j.l + " " + (j.a || "")) : false;
      if (onsite && !inCity) continue;
      if (!onsite && !remoteOk) continue;
      const tx = text(j);
      const matched = skills.filter((s) => s.rx.test(tx));
      const sk = Math.min(60, Math.round(60 * matched.reduce((a, s) => a + s.weight, 0) / denom));
      const jt = tokens(j.t);
      const overlap = jt.filter((w) => titleTok.has(w)).length;
      const role = titleTok.size ? Math.min(25, Math.round(25 * overlap / Math.min(2, Math.max(1, jt.length)))) : 0;
      const loc = onsite ? 15 : j.r ? 0 : 15;
      const score = sk + role + loc;
      if (score < 30 || (sk < 12 && role < 12)) continue;
      out.push(toJob(j, score, { skills: sk, role, location: loc, kind: "cv" }, matched.map((s) => s.label).slice(0, 12), inCity, today));
    }
    return out;
  }

  const TYPE_LABEL = { product: "Product company", enterprise: "In-house (enterprise IT)", outsourcing: "IT outsourcing / services",
    bpo: "BPO / support outsourcing", agency: "Recruitment agency / talent platform", unknown: "Company type unknown" };
  function toJob(j, score, breakdown, matched, inCity, today) {
    return {
      key: "p:" + j.k, title: j.t, company: j.c, url: j.u, apply_links: [{ source: j.src, url: j.u }], sources: [j.src], location: j.l,
      posted: j.p, first_seen: today, status: "open", new_today: false, score, breakdown, family: "Matched to uploaded CV", matched, missing: [],
      salary: j.s && (j.s[0] || j.s[1]) ? { min_vnd: j.s[0], max_vnd: j.s[1] } : null, tags: j.g || [], ai: null, company_open_roles: 0, desc: j.d,
      location_info: { mode: j.m, region_restricted: j.r, apac_friendly: /asia|apac|vietnam|gmt\+7/i.test(j.l), home_city: inCity },
      company_info: { type: j.ct || "unknown", type_label: TYPE_LABEL[j.ct] || TYPE_LABEL.unknown, type_reason: "auto-detected", industry: j.ci || [], address: j.a || "" },
      estimates: [],
    };
  }

  // ------------------------------------------------------------------ Gemini (only with the user's own key)
  const getKey = () => { try { return localStorage.getItem(KEY_STORE) || ""; } catch { return ""; } };
  let MODEL = null;
  async function pickModel(key) {
    if (MODEL) return MODEL;
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(key)}`);
      const d = await r.json();
      const names = (d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => m.name.split("/").pop());
      MODEL = ["gemini-2.5-flash", "gemini-flash-latest", "gemini-2.5-flash-lite"].find((n) => names.includes(n))
        || names.find((n) => /flash/.test(n) && !/image|tts|live|audio|exp/.test(n)) || names[0] || "gemini-2.5-flash";
    } catch { MODEL = "gemini-2.5-flash"; }
    return MODEL;
  }
  async function gemini(prompt, { json = false, maxTokens = 1200 } = {}) {
    const key = getKey();
    if (!key) throw new Error("no key");
    const model = await pickModel(key);
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }],
        generationConfig: Object.assign({ temperature: 0.5, maxOutputTokens: maxTokens }, json ? { responseMimeType: "application/json" } : {}) }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error((d.error && d.error.message) || `Gemini error ${r.status}`);
    const t = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
    if (!t) throw new Error("Gemini returned an empty answer");
    return t;
  }

  // ------------------------------------------------------------------ cover letters
  function candidate() {
    const other = JT.otherCv();
    if (other) return { name: other.name, text: other.text.slice(0, 7000), skills: other.skills.map((s) => s.label), titles: other.titles, highlights: cvSentences(other.text) };
    const c = JT.data().candidate || {}, rc = JT.data().root_cv || {};
    return { name: window.STORE.myName(), text: c.summary || "", skills: rc.skills || [], titles: rc.titles || [], highlights: c.highlights || [], highlightsVi: c.highlights_vi || [], years: rc.years };
  }

  // Pick 2-3 achievement-like sentences from a CV for the template letter
  function cvSentences(text) {
    const flat = text.replace(/\r/g, "").replace(/([a-z,])\n(?=[a-z])/g, "$1 ").replace(/\n+/g, ". ").replace(/\s+/g, " ");
    const sents = flat.split(/(?<=[.!?])\s+/).map((x) => x.replace(/^[•\-–\s.]+/, "").trim())
      .filter((x) => x.length >= 50 && x.length <= 320 && !/@|https?:|\+?\d[\d\s]{8,}|linkedin/i.test(x));
    const good = sents.filter((x) => /\d|experience|led|managed|built|improv|reduc|increas|responsible|delivered|achiev/i.test(x));
    return (good.length ? good : sents).slice(0, 3).map((x) => /[.!?]$/.test(x) ? x : x + ".");
  }

  function templateLetter(job, cand, lang) {
    const today = new Date().toLocaleDateString(lang === "vi" ? "vi-VN" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
    const skills = (job.matched || []).filter((x) => !/^(english|vietnamese)$/i.test(x)).slice(0, 5);
    const years = cand.years || guessYears(cand.text);
    const name = cand.name || (lang === "vi" ? "[Họ và tên]" : "[Your name]");
    const sum = (cand.highlights && cand.highlights.length ? cand.highlights : cvSentences(cand.text)).join(" ");
    if (lang === "vi") {
      return `${today}\n\nKính gửi Bộ phận Tuyển dụng ${job.company},\n\nTôi xin ứng tuyển vị trí ${job.title} tại ${job.company}. ` +
        `${years ? `Với hơn ${years} năm kinh nghiệm` : "Với kinh nghiệm thực tế"}${skills.length ? ` về ${skills.join(", ")}` : ""}, tôi tin rằng mình có thể đóng góp ngay cho đội ngũ.\n\n` +
        `${cand.highlightsVi && cand.highlightsVi.length ? cand.highlightsVi.join(" ") : "[Viết 2–3 thành tích nổi bật của bạn bằng tiếng Việt, có số liệu cụ thể]"}\n\nTôi đặc biệt quan tâm đến ${job.company} vì [lý do cụ thể: sản phẩm, khách hàng hoặc giá trị của công ty]. ` +
        `Tôi mong có cơ hội trao đổi thêm về cách tôi có thể đóng góp cho quý công ty.\n\n` +
        `Trân trọng,\n${name}\n[Số điện thoại] · [Email] · [LinkedIn]`;
    }
    return `${today}\n\nDear ${job.company} Hiring Team,\n\nI am writing to apply for the ${job.title} position at ${job.company}. ` +
      `${years ? `With more than ${years} years of experience` : "With hands-on experience"}${skills.length ? ` in ${skills.slice(0, -1).join(", ")}${skills.length > 1 ? " and " : ""}${skills.slice(-1)}` : ""}, ` +
      `I am confident I can contribute to your team from day one.\n\n${sum}\n\n` +
      `What draws me to ${job.company} is [one specific reason: its product, its customers or a recent achievement]. ` +
      `I would bring reliability, clear communication and a habit of continuously improving how the work gets done.\n\n` +
      `I would welcome the chance to discuss how I can help ${job.company}. Thank you for your time and consideration.\n\n` +
      `Sincerely,\n${name}\n[Phone] · [Email] · [LinkedIn]`;
  }

  function withoutName(cand) {
    const parts = (cand.name || "").trim().split(/\s+/).filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return parts.length ? cand.text.replace(new RegExp(`(?<!\\p{L})${parts.join("\\s+")}(?!\\p{L})`, "giu"), "[Your name]") : cand.text;
  }
  async function aiLetter(job, cand, lang, desc) {
    const ci = job.company_info || {};
    const prompt = `Write a professional, warm and specific cover letter${lang === "vi" ? " in Vietnamese" : " in English"} for the candidate below, applying to the job below.
Rules: 250-350 words. Use ONLY facts from the candidate profile (never invent employers, numbers, degrees or skills). Pick the 2-3 most relevant achievements for this job and connect them to the job's needs.
Mention the company by name and one plausible reason to want to work there based only on the job ad and company info. No generic filler. Start with today's date and a greeting to the hiring team; end with the candidate's name and the line "[Phone] · [Email] · [LinkedIn]". Plain text only, no markdown.

CANDIDATE NAME: [Your name] (write it exactly like this)
${withoutName(cand)}

JOB: ${job.title}
COMPANY: ${job.company} (${ci.type_label || ""}${ci.industry && ci.industry.length ? ", " + ci.industry.join(", ") : ""}${ci.hq ? ", HQ " + ci.hq : ""})
LOCATION: ${job.location} (${job.location_info.mode})
JOB AD:
${(desc || "").slice(0, 5000)}`;
    const text = (await gemini(prompt, { maxTokens: 1400 })).trim();
    return cand.name ? text.replace(/\[(Your name|Họ và tên|Tên của bạn)\]/gi, () => cand.name) : text;      // your name is filled in here, not sent to Google
  }

  async function openLetter(job, host) {
    let box = host.querySelector(".letter");
    if (box) { box.hidden = !box.hidden; return; }
    host.querySelector(".body").insertAdjacentHTML("beforeend", `<div class="letter">
      <div class="letter-head"><b>Cover letter</b>
        <select class="letter-lang" aria-label="Language"><option value="en">English</option><option value="vi">Tiếng Việt</option></select>
        <button class="btn small" data-l="gen">↻ Regenerate</button>
        <button class="btn small" data-l="copy">⧉ Copy</button>
        <button class="btn small" data-l="word">⬇ Word</button>
        <button class="btn small" data-l="txt">⬇ .txt</button>
        <span class="letter-status muted"></span></div>
      <textarea class="letter-text" rows="16" spellcheck="true"></textarea></div>`);
    box = host.querySelector(".letter");
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-l]"); if (!b) return;
      const ta = box.querySelector(".letter-text");
      if (b.dataset.l === "gen") box.dispatchEvent(new Event("regenerate"));
      if (b.dataset.l === "copy") { window.STORE.copy(ta.value).then((ok) => JT.toast(ok ? "Cover letter copied" : "Your browser blocked copying")); }
      const fname = `Cover letter - ${job.company} - ${job.title}`.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 90);
      if (b.dataset.l === "txt") JT.download(fname + ".txt", ta.value, "text/plain");
      if (b.dataset.l === "word") {
        const html = `<html><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial;font-size:11pt;line-height:1.4">${ta.value.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}</body></html>`;
        JT.download(fname + ".doc", html, "application/msword");
      }
    });
    const ta = box.querySelector(".letter-text"), lang = box.querySelector(".letter-lang");
    // Your edits are kept while you switch language or press Regenerate by mistake
    const kept = {}; let shown = lang.value;
    ta.addEventListener("input", () => { kept[shown] = ta.value; });
    lang.addEventListener("change", () => { shown = lang.value; if (kept[shown]) { ta.value = kept[shown]; box.querySelector(".letter-status").textContent = "Your edited version."; } else generate(job, box); });
    box.addEventListener("regenerate", () => { const old = kept[shown]; delete kept[shown]; generate(job, box);
      if (old) JT.toast("Letter rewritten", { label: "Undo", action: () => { kept[shown] = old; ta.value = old; } }); });
    generate(job, box);
  }

  async function generate(job, box) {
    const ta = box.querySelector(".letter-text"), st = box.querySelector(".letter-status");
    const lang = box.querySelector(".letter-lang").value;
    const cand = candidate();
    if (!cand.text) { ta.value = "No CV information is available."; return; }
    if (!getKey()) {
      ta.value = templateLetter(job, cand, lang);
      st.innerHTML = `Template letter. Fill in the [brackets]. <button class="link-btn" data-open-settings>Add a free Gemini key</button> for a tailored AI letter.`;
      st.querySelector("[data-open-settings]").onclick = openSettings;
      return;
    }
    st.textContent = "Writing a tailored letter with Gemini…";
    ta.value = "";
    try {
      const desc = job.desc || (await JT.description(job.key)) || "";
      const text = await aiLetter(job, cand, lang, desc);
      if (box.querySelector(".letter-lang").value !== lang || ta.value) return;      // you switched language or started typing meanwhile
      ta.value = text;
      st.textContent = "Written by Gemini from the CV and the job ad. Check every fact before sending.";
    } catch (e) {
      if (box.querySelector(".letter-lang").value !== lang || ta.value) return;
      ta.value = templateLetter(job, cand, lang);
      st.textContent = `AI letter failed (${e.message}). Showing a template instead.`;
    }
  }

  // ------------------------------------------------------------------ settings + CV panel UI
  function openSettings() {
    const p = document.getElementById("settingsPanel");
    p.hidden = false;
    document.getElementById("cvPanel").hidden = true;
    document.getElementById("geminiKey").value = getKey();
    p.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function initUi() {
    try { localStorage.removeItem(CV_STORE); } catch {}          // older versions kept someone else's CV here
    const cvPanel = document.getElementById("cvPanel"), setPanel = document.getElementById("settingsPanel");
    document.getElementById("openCv").addEventListener("click", () => { cvPanel.hidden = !cvPanel.hidden; setPanel.hidden = true; if (!cvPanel.hidden) cvPanel.scrollIntoView({ behavior: "smooth", block: "start" }); });
    document.getElementById("openSettings").addEventListener("click", () => { if (setPanel.hidden) openSettings(); else setPanel.hidden = true; });
    document.getElementById("saveKey").addEventListener("click", () => {
      const v = document.getElementById("geminiKey").value.trim();
      try { v ? localStorage.setItem(KEY_STORE, v) : localStorage.removeItem(KEY_STORE); } catch {}
      MODEL = null;
      JT.toast(v ? "Gemini key saved on this device" : "Gemini key removed");
      setPanel.hidden = true;
    });
    document.getElementById("removeKey").addEventListener("click", () => { try { localStorage.removeItem(KEY_STORE); } catch {} document.getElementById("geminiKey").value = ""; JT.toast("Gemini key removed"); });
    document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => (document.getElementById(b.dataset.close).hidden = true)));

    const file = document.getElementById("cvFile"), paste = document.getElementById("cvText"), status = document.getElementById("cvStatus");
    file.addEventListener("change", async () => {
      const f = file.files[0]; if (!f) return;
      status.textContent = `Reading ${f.name}…`;
      try {
        const text = await readFile(f);
        if (text.trim().length < 50) throw new Error("no text found in it. A scanned PDF has only pictures; export a text version first.");
        ["cvCity"].forEach((id) => (document.getElementById(id).value = ""));       // don't mix in fields from the previous CV
        paste.value = text.trim();
        fillGuesses(text);
        status.textContent = `Read ${text.length.toLocaleString()} characters from ${f.name}. Check the boxes below, then click Find matching jobs.`;
      } catch (e) { status.textContent = "Could not read that file: " + e.message; }
    });
    paste.addEventListener("change", () => {
      const t = paste.value; if (t.trim().length <= 50) return;
      const nameBox = document.getElementById("cvName"), someoneElse = filledName && guessName(t) !== filledName;
      if (someoneElse) document.getElementById("cvCity").value = "";
      if (someoneElse || !document.getElementById("cvTitles").value || !nameBox.value) fillGuesses(t);
    });
    document.getElementById("cvAi").addEventListener("click", () => aiRead(paste.value, status));
    document.getElementById("cvRun").addEventListener("click", () => run(status));
    document.getElementById("cvBack").addEventListener("click", () => { JT.useMine(); try { localStorage.removeItem(CV_STORE); } catch {} });
    document.getElementById("cvAi").hidden = false;
  }

  let filledName = "";                                       // whose CV the boxes were filled from
  function fillGuesses(text) {
    document.getElementById("cvName").value = filledName = guessName(text);
    document.getElementById("cvTitles").value = guessTitles(text).join(", ");
    const sk = profileFromText(text).sort((a, b) => b.w - a.w).map((s) => s.label);
    document.getElementById("cvSkills").value = sk.slice(0, 25).join(", ");
    if (!document.getElementById("cvCity").value) {
      const m = text.match(/ho chi minh|hồ chí minh|hcmc|saigon|ha noi|hà nội|hanoi|da nang|đà nẵng|singapore|bangkok|manila|london|sydney/i);
      if (m) document.getElementById("cvCity").value = m[0];
    }
  }

  async function aiRead(text, status) {
    if (!text || text.trim().length < 50) { status.textContent = "Upload or paste a CV first."; return; }
    if (!getKey()) { status.textContent = "AI reading needs your free Gemini key (⚙ AI settings). Without it, the boxes are filled automatically from keywords."; return; }
    status.textContent = "Gemini is reading the CV…";
    try {
      const t = await gemini(`Read this CV and answer ONLY with JSON: {"name": "...", "target_titles": ["5-8 job titles this person is a strong fit for, including adjacent roles"], "skills": ["15-30 concrete skills, tools and languages"], "city": "home city or empty", "summary": "4-6 sentence factual professional summary"}\n\nCV:\n${text.slice(0, 12000)}`, { json: true, maxTokens: 1500 });
      const d = JSON.parse(t.match(/\{[\s\S]*\}/)[0]);
      if (d.name) document.getElementById("cvName").value = d.name;
      if (d.target_titles) document.getElementById("cvTitles").value = d.target_titles.join(", ");
      if (d.skills) document.getElementById("cvSkills").value = d.skills.join(", ");
      if (d.city) document.getElementById("cvCity").value = d.city;
      status.textContent = "Done. Check the boxes, then click Find matching jobs.";
    } catch (e) { status.textContent = "AI reading failed: " + e.message; }
  }

  async function run(status) {
    const text = document.getElementById("cvText").value.trim();
    if (text.length < 50) { status.textContent = "Upload or paste a CV first."; return; }
    status.textContent = "Loading all recent jobs and scoring them against this CV…";
    const pool = await JT.pool();
    if (!pool) { status.textContent = "The job pool isn't available yet. It's created by the next daily run."; return; }
    if (text.length < 200 && !document.getElementById("cvTitles").value.trim() && !document.getElementById("cvSkills").value.trim()) { status.textContent = "That's too short to be a CV. Add job titles or skills on the right, or paste the whole CV."; return; }
    const name = document.getElementById("cvName").value.trim() || guessName(text);
    const titles = document.getElementById("cvTitles").value.split(",").map((x) => x.trim()).filter(Boolean);
    const extraSkills = document.getElementById("cvSkills").value.split(",").map((x) => x.trim()).filter(Boolean);
    const skillsText = text + "\n" + extraSkills.join("\n");
    const skills = profileFromText(skillsText, { skills: extraSkills });
    const city = document.getElementById("cvCity").value.trim();
    const remoteOk = document.getElementById("cvRemote").checked;
    const jobs = scorePool(pool.jobs, { skills, titles, city, remoteOk, today: pool.today });
    const other = { name, text, titles, skills: skills.map((s) => ({ label: s.label })), city, remoteOk };
    JT.useOther(jobs, other);
    status.textContent = `Found ${jobs.length} matching jobs out of ${pool.jobs.length.toLocaleString()} recent postings.`;
    document.getElementById("cvPanel").hidden = true;
  }

  window.CV = { initUi, openLetter, openSettings, gemini, hasKey: () => !!getKey(), candidate, readFile, guessTitles, guessName, guessYears, SKILLS };
})();
