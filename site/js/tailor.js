/* Tailored CV per job. Your full CV is kept only on this device; nothing is uploaded unless you use your own Gemini key. */
(() => {
  "use strict";
  const CV_KEY = "jobtracker.myCvFull.v1";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const load = () => { try { return JSON.parse(localStorage.getItem(CV_KEY)); } catch { return null; } };
  const HEADS = ["PROFESSIONAL SUMMARY", "SUMMARY", "PROFILE", "ABOUT ME", "OBJECTIVE", "WORK EXPERIENCE", "PROFESSIONAL EXPERIENCE", "EXPERIENCE",
    "EMPLOYMENT HISTORY", "KEY SKILLS", "TECHNICAL SKILLS", "SKILLS", "CERTIFICATIONS", "CERTIFICATES", "PROJECTS", "EDUCATION", "LANGUAGES", "ACHIEVEMENTS", "AWARDS",
    "KINH NGHIỆM LÀM VIỆC", "KỸ NĂNG", "HỌC VẤN", "MỤC TIÊU"];
  const DATE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(19|20)\d{2}|\b(19|20)\d{2}\s*[–-]\s*((19|20)\d{2}|present|now|nay)|present\b/i;

  // ------------------------------------------------------------------ parse the CV text into sections
  function parse(text) {
    const t = text.replace(/\r/g, "").replace(/\\~/g, "~").replace(/[ \t]+/g, " ");
    const headRx = new RegExp(`(^|\\n|\\s)(${HEADS.map((h) => h.replace(/ /g, "\\s+")).join("|")})(?=\\s|:|$)`, "g");
    const marks = [];
    let m;
    while ((m = headRx.exec(t))) {
      const word = m[2];
      if (word === word.toUpperCase()) marks.push({ at: m.index + m[1].length, head: word.replace(/\s+/g, " "), end: m.index + m[0].length });
    }
    const header = (marks.length ? t.slice(0, marks[0].at) : t.slice(0, 300)).trim().split("\n").map((l) => l.trim()).filter(Boolean);
    const sections = marks.map((mk, i) => ({ head: mk.head, body: t.slice(mk.end, i + 1 < marks.length ? marks[i + 1].at : t.length).replace(/^\s*:?\s*/, "").trim() }));
    return { header, sections: sections.map(structure) };
  }
  function sentences(s) {
    return s.replace(/\n(?=[a-z(])/g, " ")
      .replace(/(present|now|hiện tại|\b(?:19|20)\d{2})\s+(?=[A-Z][a-z])/gi, "$1\n").split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map((x) => x.replace(/^[-•*·▪]\s*/, "").trim()).filter(Boolean);
  }
  function structure(sec) {
    const h = sec.head.toUpperCase();
    if (/SKILL|KỸ NĂNG|LANGUAGES/.test(h)) {
      const lines = sec.body.split(/\n|(?<=[a-z)])\s+(?=[A-Z][a-z]+(?: [a-z]+)?:)/).map((x) => x.trim()).filter(Boolean);
      return { head: sec.head, kind: "skills", lines };
    }
    if (/EXPERIENCE|EMPLOYMENT|KINH NGHIỆM|PROJECTS/.test(h)) {
      const roles = [];
      let cur = null;
      sentences(sec.body).forEach((s) => {
        // a short piece with a date, or "Company — City", starts a new role
        const isHead = (DATE.test(s) && s.length < 160) || (/ — | – /.test(s) && s.length < 90 && !/[.!?]$/.test(s));
        if (isHead) {
          // "…sentence. Role – Project Apr 2024 – Mar 2026" may be glued to a heading: keep it as a heading
          if (cur && cur.bullets.length === 0 && !DATE.test(cur.lines.join(" "))) cur.lines.push(s);
          else { cur = { lines: [s], bullets: [] }; roles.push(cur); }
        } else {
          if (!cur) { cur = { lines: [], bullets: [] }; roles.push(cur); }
          cur.bullets.push(s);
        }
      });
      return { head: sec.head, kind: "experience", roles };
    }
    return { head: sec.head, kind: "text", paras: sentences(sec.body) };
  }

  // ------------------------------------------------------------------ rule-based tailoring
  function keywordsFor(job, desc) {
    const words = new Set();
    (job.matched || []).forEach((m) => words.add(m.toLowerCase()));
    window.CV.SKILLS.filter((s) => s.rx.test(desc + " " + job.title)).forEach((s) => s.label.split(/\s*\/\s*/).forEach((p) => words.add(p.toLowerCase())));
    ["sharepoint", "microsoft 365", "power automate", "powershell", "sql", "exchange", "teams", "sla", "escalation", "troubleshoot"].forEach((w) => {
      if (new RegExp(w, "i").test(desc)) words.add(w);
    });
    return [...words].filter((w) => w.length > 2);
  }
  const hits = (s, kws) => kws.reduce((n, k) => n + (s.toLowerCase().includes(k) ? 1 : 0), 0);
  const factsOf = (cv) => [cv.header.join("\n")].concat(cv.sections.map((x) => [].concat(x.paras || [], x.lines || [], ...(x.roles || []).map((q) => q.lines.concat(q.bullets))).join("\n"))).join("\n");
  function tailorRules(cv, job, desc) {
    const kws = keywordsFor(job, desc);
    // Facts come from the CV you uploaded and nowhere else: a skill, a title or a number that isn't in it is never added.
    const text = factsOf(cv), low = text.toLowerCase(), vi = /KINH NGHIỆM|KỸ NĂNG|HỌC VẤN/.test(cv.sections.map((x) => x.head).join(" ").toUpperCase());
    const named = window.CV.SKILLS.filter((s) => s.rx.test(text) && !/^(English|Vietnamese)$/.test(s.label) && s.rx.test(desc + " " + job.title));
    const top = named.map((s) => (low.includes(s.label.toLowerCase()) ? s.label : (text.match(s.rx) || [""])[0])).filter(Boolean).slice(0, 4);
    const out = JSON.parse(JSON.stringify(cv));
    out.sections.forEach((sec) => {
      if (sec.kind === "experience") sec.roles.forEach((r) => {
        r.bullets = r.bullets.map((b, i) => ({ b, i, h: hits(b, kws) })).sort((a, z) => z.h - a.h || a.i - z.i).map((x) => x.b);
      });
      if (sec.kind === "skills") {
        sec.lines = sec.lines.map((l, i) => ({ l, i, h: hits(l, kws) })).sort((a, z) => z.h - a.h || a.i - z.i).map((x) => x.l);
        // Only in a real skills section, and only skills your CV itself names
        if (top.length && !/LANGUAGE|NGÔN NGỮ/i.test(sec.head)) sec.lines.unshift(`${vi ? "Kỹ năng chính cho vị trí này" : "Key skills for this role"}: ${top.join(", ")}`);
      }
      if (sec.kind === "text" && /SUMMARY|PROFILE|ABOUT|OBJECTIVE|MỤC TIÊU/i.test(sec.head)) {
        sec.paras = sec.paras.map((p, i) => ({ p, i, h: hits(p, kws) })).sort((a, z) => (a.i === 0 ? -1 : z.i === 0 ? 1 : 0) || z.h - a.h || a.i - z.i).map((x) => x.p);
      }
    });
    out.kws = kws;
    return out;
  }

  async function tailorAi(cv, job, desc) {
    const prompt = `Rewrite this CV for the job below. Rules: do NOT invent employers, dates, numbers, tools or achievements; keep every metric;
reorder and rephrase bullets so the most relevant come first and use the job's wording only where it is true; keep it to the same length or shorter;
plain text in JSON only.
JOB: ${job.title} at ${job.company}
JOB DESCRIPTION (excerpt): ${desc.slice(0, 5000)}
CV (parsed JSON): ${JSON.stringify(cv).slice(0, 9000)}
Use the same language as the CV.
Return JSON with exactly the same shape as the CV JSON (header, sections with head/kind and paras, lines or roles{lines,bullets}).`;
    const txt = await window.CV.gemini(prompt, { json: true, maxTokens: 3500 });
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.sections)) throw new Error("Unexpected answer from Gemini");
    d.kws = keywordsFor(job, desc);
    return d;
  }

  // ------------------------------------------------------------------ render
  function bold(s, kws) {
    let h = esc(s);
    (kws || []).slice().sort((a, b) => b.length - a.length).forEach((k) => {
      if (k.length < 3) return;
      h = h.replace(new RegExp(`(?<![\\w>])(${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?![\\w<])`, "gi"), "<b>$1</b>");
    });
    return h;
  }
  function toHtml(cv) {
    const [name, ...rest] = cv.header;
    const parts = [`<h1>${esc(name || "")}</h1>`, rest.length ? `<p class="cv-sub">${rest.map(esc).join("<br>")}</p>` : ""];
    cv.sections.forEach((sec) => {
      parts.push(`<h2>${esc(sec.head)}</h2>`);
      if (sec.kind === "text") parts.push(`<p>${sec.paras.map((p) => bold(p, cv.kws)).join(" ")}</p>`);
      if (sec.kind === "skills") parts.push(`<ul>${sec.lines.map((l) => `<li>${bold(l, cv.kws)}</li>`).join("")}</ul>`);
      if (sec.kind === "experience") sec.roles.forEach((r) => {
        if (r.lines.length) parts.push(`<p class="role">${r.lines.map(esc).join("<br>")}</p>`);
        if (r.bullets.length) parts.push(`<ul>${r.bullets.map((b) => `<li>${bold(b, cv.kws)}</li>`).join("")}</ul>`);
      });
    });
    return parts.join("\n");
  }
  const WORD_CSS = `body{font-family:Calibri,Arial,sans-serif;font-size:10.5pt;line-height:1.35;color:#111}h1{font-size:20pt;margin:0 0 2pt}
    .cv-sub{color:#444;margin:0 0 8pt}h2{font-size:11pt;text-transform:uppercase;letter-spacing:.5pt;border-bottom:1px solid #999;margin:12pt 0 4pt;padding-bottom:2pt}
    .role{font-weight:bold;margin:8pt 0 2pt}ul{margin:2pt 0 4pt 16pt;padding:0}li{margin:0 0 2pt}p{margin:0 0 4pt}b{font-weight:bold}`;

  async function open(job, host) {
    let box = host.querySelector(".tailor");
    if (box) { box.hidden = !box.hidden; return; }
    host.querySelector(".body").insertAdjacentHTML("beforeend", `<div class="tailor">
      <div class="tl-head"><b>Tailored CV for ${esc(job.title)} at ${esc(job.company)}</b>
        <span class="muted small tl-src"></span></div>
      <div class="tl-setup" hidden>
        <p class="muted small">Choose your full CV once. It's kept <b>only on this device</b> (never uploaded to the website or GitHub) and used to build a version for each job.</p>
        <input type="file" accept=".pdf,.docx,.txt,.md" class="tl-file"> <span class="muted small tl-status"></span>
      </div>
      <div class="tl-tools" hidden>
        <button type="button" class="btn small" data-t="rules">Quick tailor</button>
        <button type="button" class="btn small" data-t="ai">✨ Rewrite with AI</button>
        <button type="button" class="btn small primary" data-t="word">⬇ Word</button>
        <button type="button" class="btn small" data-t="copy">Copy text</button>
        <button type="button" class="link-btn" data-t="change">Use a different CV</button>
        <span class="muted small tl-note"></span>
      </div>
      <div class="tl-paper" contenteditable="true" spellcheck="true" hidden></div>
    </div>`);
    box = host.querySelector(".tailor");
    const paper = box.querySelector(".tl-paper"), note = box.querySelector(".tl-note");
    const desc = job.desc || (await window.JT.description(job.key)) || "";
    const showSetup = () => { box.querySelector(".tl-setup").hidden = false; box.querySelector(".tl-tools").hidden = true; paper.hidden = true; };
    let edited = false;
    paper.addEventListener("input", () => { edited = true; });
    const run = async (mode) => {
      if (edited) { const old = paper.innerHTML; edited = false; window.JT.toast("Your edits were replaced", { label: "Undo", action: () => { paper.innerHTML = old; edited = true; } }); }
      const saved = load(); if (!saved) return showSetup();
      const cv = parse(saved.text);
      box.querySelector(".tl-src").textContent = `From ${saved.file} (on this device)`;
      box.querySelector(".tl-setup").hidden = true; box.querySelector(".tl-tools").hidden = false; paper.hidden = false;
      if (mode === "ai") {
        if (!window.CV.hasKey()) { window.CV.openSettings(); note.textContent = "Add a Gemini key first."; return; }
        note.textContent = "Rewriting with Gemini…";
        try { paper.innerHTML = toHtml(await tailorAi(cv, job, desc)); note.textContent = "AI version. It was told not to invent anything, but read it before you send it. Bold = words from the job ad."; }
        catch (err) { note.textContent = "AI rewrite failed (" + err.message + "). Showing the quick version."; paper.innerHTML = toHtml(tailorRules(cv, job, desc)); }
      } else {
        paper.innerHTML = toHtml(tailorRules(cv, job, desc));
        note.textContent = "Quick version: same facts as your CV, with the most relevant lines first and job-ad words in bold. Click the page to edit.";
      }
    };
    box.querySelector(".tl-file").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const st = box.querySelector(".tl-status"); st.textContent = "Reading…";
      try {
        const text = await window.CV.readFile(f);
        if (text.trim().length < 200) throw new Error("there isn't enough text in it to be a CV");
        localStorage.setItem(CV_KEY, JSON.stringify({ file: f.name, text, saved: new Date().toISOString() }));
        st.textContent = ""; run("rules");
      } catch (err) { st.textContent = "Couldn't read it: " + err.message; }
    });
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-t]"); if (!b) return;
      const t = b.dataset.t;
      if (t === "rules" || t === "ai") return run(t);
      if (t === "change") return showSetup();
      const name = window.STORE.myName();
      const fname = `CV${name ? " - " + name : ""} - ${job.company}`.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 90);
      if (t === "word") window.JT.download(fname + ".doc", `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(fname)}</title><style>${WORD_CSS}</style></head><body>${paper.innerHTML}</body></html>`, "application/msword");
      if (t === "copy") window.STORE.copy(paper.innerText).then((ok) => window.JT.toast(ok ? "Tailored CV copied" : "Your browser blocked copying"));
    });
    run("rules");
  }

  window.TAILOR = { open, parse, tailorRules };
})();
