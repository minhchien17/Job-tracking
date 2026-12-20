/* Interview prep for one company: technical focus from its job posts, interview process, review links, practice questions. */
(() => {
  "use strict";
  const PROGRESS_KEY = "jobtracker.prep.v1";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "#");
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  let progress = load(PROGRESS_KEY, {});

  function company(job) {
    const D = window.JT.data();
    const C = D.companies || {};
    if (job.company_key && C[job.company_key]) return C[job.company_key];
    const name = (job.company || "").toLowerCase();
    return Object.values(C).find((c) => (c.name || "").toLowerCase() === name) || null;
  }

  // Used when the company has no stored analysis (e.g. jobs matched to another CV)
  function topicsFromText(text) {
    const T = window.JT.data().prep_topics || {};
    const out = [];
    Object.entries(T).forEach(([id, t]) => {
      try { const n = (text.match(new RegExp(t.pattern, "gi")) || []).length; if (n) out.push([id, n]); } catch {}
    });
    return out.sort((a, b) => b[1] - a[1]).slice(0, 8);
  }
  function linksFor(name, vn) {
    const q = encodeURIComponent, g = (s) => "https://www.google.com/search?q=" + q(s);
    const l = [
      { source: "Glassdoor interviews", url: g(`"${name}" interview questions site:glassdoor.com`), text: "Interview reports and questions from candidates" },
      { source: "Glassdoor reviews", url: `https://www.glassdoor.com/Search/results.htm?keyword=${q(name)}`, text: "Employee reviews and ratings" },
      { source: "Indeed", url: `https://www.indeed.com/companies/search?q=${q(name)}`, text: "Employee reviews and interview tips" },
      { source: "Reddit", url: "https://www.reddit.com/search/?q=" + q(`"${name}" interview`), text: "Candid interview stories" },
    ];
    if (vn) l.splice(1, 0, { source: "ITviec reviews", url: `https://itviec.com/companies?query=${q(name)}`, text: "Vietnamese IT employee reviews" },
      { source: "Review công ty", url: g(`"${name}" review phỏng vấn`), text: "Vietnamese interview experiences" });
    return l;
  }

  function topicHtml(id, n, max, T) {
    const t = T[id]; if (!t) return "";
    const done = progress[id] || {};
    const nDone = t.prep.filter((_, i) => done[i]).length;
    return `<details class="topic"><summary><span class="t-name">${esc(t.name)}</span>
        <span class="t-bar"><i style="width:${Math.max(8, Math.round((n / max) * 100))}%"></i></span>
        <span class="t-meta">${n} mention${n === 1 ? "" : "s"} · ${nDone}/${t.prep.length} revised</span></summary>
      <ul class="prep-list">${t.prep.map((p, i) => `<li><label><input type="checkbox" data-topic="${esc(id)}" data-i="${i}" ${done[i] ? "checked" : ""}> ${esc(p)}</label></li>`).join("")}</ul>
    </details>`;
  }

  async function open(job, host) {
    let box = host.querySelector(".prep");
    if (box) { box.hidden = !box.hidden; return; }
    const D = window.JT.data(), T = D.prep_topics || {};
    let c = company(job);
    let topics = c ? c.topics : [], process = c ? c.process : [], links = c ? c.links : null, roles = c ? c.roles : [job.title];
    if (!topics.length) {
      const desc = job.desc || (await window.JT.description(job.key)) || "";
      topics = topicsFromText([job.title, (job.tags || []).join(" "), desc].join(" "));
    }
    if (!links) links = linksFor(job.company, /viet|hồ chí minh|ho chi minh|hcm/i.test(job.location || ""));
    const max = Math.max(1, ...topics.map((t) => t[1]));
    const missing = job.missing || [];
    host.querySelector(".body").insertAdjacentHTML("beforeend", `<div class="prep">
      <div class="prep-head"><b>Interview prep: ${esc(job.company)}</b><span class="muted">Based on ${roles.length} job post${roles.length === 1 ? "" : "s"} from this company in the last 30 days</span></div>
      <div class="prep-grid">
        <section>
          <h4>Technical focus</h4>
          <p class="muted small">Topics their posts ask for, most-mentioned first. Open one for a revision checklist. Ticks are saved on this device and shared across companies.</p>
          ${topics.length ? topics.map(([id, n]) => topicHtml(id, n, max, T)).join("") : `<p class="muted">The posts don't name specific technical topics.</p>`}
          ${missing.length ? `<div class="gap-box"><b>Revise first:</b> mentioned in this job but not on your CV: ${missing.map((m) => `<span class="chip miss">${esc(m)}</span>`).join(" ")}</div>` : ""}
        </section>
        <section>
          <h4>Interview process</h4>
          ${process && process.length ? `<ul class="quote-list">${process.map((s) => `<li>“${esc(s)}”</li>`).join("")}</ul><p class="muted small">Quoted from their job posts.</p>`
            : `<p class="muted">Their posts don't describe the interview steps. The interview reports below usually do.</p>`}
          <h4>Company feedback and interview reports</h4>
          <ul class="link-list">${links.map((l) => `<li><a href="${safeUrl(l.url)}" target="_blank" rel="noopener">${esc(l.source)} ↗</a> <span class="muted small">${esc(l.text)}</span></li>`).join("")}</ul>
          ${roles.length > 1 ? `<h4>Other open roles here</h4><ul class="roles">${roles.filter((r) => r !== job.title).slice(0, 6).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
        </section>
      </div>
      <div class="prep-ai">
        <button type="button" class="btn" data-prep-ai>✨ Practice questions for this job</button>
        <span class="muted small">${window.CV && window.CV.hasKey() ? "Uses your Gemini key." : `Needs a free Gemini key (<a href="#" data-open-settings>AI settings</a>).`}</span>
        <div class="prep-out" hidden></div>
      </div>
    </div>`);
    box = host.querySelector(".prep");
    box.addEventListener("change", (e) => {
      const cb = e.target.closest("input[data-topic]"); if (!cb) return;
      const id = cb.dataset.topic; progress[id] = progress[id] || {};
      if (cb.checked) progress[id][cb.dataset.i] = true; else delete progress[id][cb.dataset.i];
      try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch {}
      const t = T[id], meta = cb.closest("details").querySelector(".t-meta");
      meta.textContent = meta.textContent.replace(/\d+\/\d+ revised/, `${t.prep.filter((_, i) => progress[id][i]).length}/${t.prep.length} revised`);
    });
    box.addEventListener("click", async (e) => {
      if (e.target.closest("[data-open-settings]")) { e.preventDefault(); window.CV.openSettings(); return; }
      if (!e.target.closest("[data-prep-ai]")) return;
      const out = box.querySelector(".prep-out");
      if (!window.CV || !window.CV.hasKey()) { window.CV.openSettings(); return; }
      out.hidden = false; out.textContent = "Writing practice questions…";
      try {
        const desc = (job.desc || (await window.JT.description(job.key)) || "").slice(0, 6000);
        const cand = window.CV.candidate();
        const prompt = `You are preparing a candidate for a job interview.
Job: ${job.title} at ${job.company} (${job.location || ""}).
Technical topics found in the company's posts: ${topics.map(([id]) => (T[id] || {}).name).filter(Boolean).join(", ") || "not stated"}.
Job description (excerpt):\n${desc || "(not available)"}
Candidate summary: ${cand.text || ""}
Write in English, plain text, no markdown symbols:
1. "Likely technical questions": 8 questions this company is likely to ask for this role, each followed by one line starting with "A good answer covers:".
2. "Scenario / troubleshooting task": 2 realistic support scenarios to talk through.
3. "Behavioural questions": 3 questions, each with which of the candidate's experiences to use.
4. "Questions to ask them": 3 smart questions about the team, tools and process.
Base everything on the job description; don't invent facts about the company.`;
        out.textContent = await window.CV.gemini(prompt, { maxTokens: 2200 });
      } catch (err) { out.textContent = "Couldn't get questions from Gemini: " + err.message; }
    });
  }

  window.PREP = { open };
})();
