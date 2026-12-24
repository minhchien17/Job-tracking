/* Interview prep for one company: technical focus from its job posts, interview process, review links, practice questions. */
(() => {
  "use strict";
  const PROGRESS_KEY = "jobtracker.prep.v1";
  const S = window.STORE;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "#");
  let progress = S.read(PROGRESS_KEY);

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
      { source: "Blind", url: "https://www.teamblind.com/search/" + encodeURIComponent(name), text: "Anonymous employee posts (mostly tech companies)" },
      { source: "LinkedIn", url: "https://www.linkedin.com/search/results/companies/?keywords=" + q(name), text: "Company page, size and people who work there" },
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

  // ------------------------------------------------------------------ referrals
  function referralHtml(job) {
    const q = encodeURIComponent, D = window.JT.data() || {}, rc = D.root_cv || {}, me = S.myName() || "[Your name]";
    const core = (job.title || "").replace(/\(.*?\)|[-–|,].*$/g, "").replace(/\b(senior|sr\.?|junior|jr\.?|lead|principal|staff|ii|iii|i)\b/gi, "").trim().split(/\s+/).slice(0, 3).join(" ");
    const li = (kw) => "https://www.linkedin.com/search/results/people/?keywords=" + q(kw);
    const links = [
      [`People in ${core || "this team"} at ${job.company}`, li(`${job.company} ${core}`), "Future teammates: the best referrers"],
      [`Recruiters at ${job.company}`, li(`${job.company} recruiter talent acquisition`), "They can tell you where your application stands"],
      [`${job.company} people in Vietnam`, li(`${job.company} Vietnam`), "Easier to connect with someone from home"],
    ];
    const myRole = (rc.titles || [])[1] || (rc.titles || [])[0] || "[your job title]";
    const ms = (job.matched || []).filter((m, i, arr) => !arr.some((o, k) => k < i && (m.includes(o) || o.includes(m))));
    const skills = ms.slice(0, 2).join(" and ") || (rc.skills || []).slice(0, 2).join(" and ") || "[your main skills]";
    // LinkedIn cuts connection notes at 300 characters, so long titles fall back to shorter wording
    const fit = (...versions) => versions.find((v) => v.length <= 300) || versions[versions.length - 1].slice(0, 297) + "…";
    const city = rc.city ? ` in ${rc.city}` : "", role = job.title.length > 70 ? core || "open" : job.title, yrs = rc.years ? `I have ${rc.years}+ years of experience with ${skills}. ` : `I work with ${skills}. `;
    const n1 = fit(`Hi {name}, I'm a ${myRole.toLowerCase()}${city} working on ${skills}. I'm applying for the ${job.title} role at ${job.company} and would value a quick word about the team. Thank you!`,
      `Hi {name}, I'm applying for the ${role} role at ${job.company} and would value a quick word about the team. I'm a ${myRole.toLowerCase()}${city}. Thank you!`,
      `Hi {name}, I'm applying for a role at ${job.company} and would value a quick word about the team. Thank you!`);
    const n2 = fit(`Hi {name}, I've applied for the ${job.title} role at ${job.company}. ${yrs}Happy to share more if helpful. Thank you for your time!`,
      `Hi {name}, I've applied for the ${role} role at ${job.company}. ${yrs}Thank you for your time!`,
      `Hi {name}, I've applied for a role at ${job.company} and would be glad to share more about my experience. Thank you for your time!`);
    const n3 = `Hi {name}, thanks for connecting! I'm very interested in the ${job.title} role at ${job.company}${((job.apply_links || [])[0] || {}).url ? " (" + job.apply_links[0].url + ")" : ""}. ` +
      `My background: ${rc.summary ? rc.summary.split(/\.\s/)[0] : "[one sentence about your experience]"}. ` +
      `If you think I'd be a good fit, would you be open to referring me, or pointing me to the right person? I can send my CV and a short summary to make it easy. Thanks a lot,\n${me}`;
    const msg = (title, text, limit) => `<div class="ref-msg"><div class="ref-head"><b>${esc(title)}</b>${limit ? `<span class="muted small">${text.length}/${limit} characters (LinkedIn note limit)</span>` : ""}<button type="button" class="link-btn" data-copy-msg>Copy</button></div><textarea rows="${limit ? 3 : 6}">${esc(text)}</textarea></div>`;
    return `<ul class="link-list">${links.map(([t, u, d]) => `<li><a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a> <span class="muted small">${esc(d)}</span></li>`).join("")}</ul>
      ${window.CONTACTS ? window.CONTACTS.html(job.company) : ""}
      <details class="ref-box"><summary>Connection messages (replace {name})</summary>
        ${msg("Note to a future teammate", n1, 300)}${msg("Note to a recruiter", n2, 300)}${msg("Referral ask, after they accept", n3, 0)}</details>`;
  }

  // ------------------------------------------------------------------ mock interview
  function startMock(el, job, topics, T) {
    el.hidden = false;
    const ai = window.CV && window.CV.hasKey();
    const behavioural = ["Tell me about a time you handled a difficult escalation. What did you do and what was the result?",
      "Describe a process you improved. How did you measure the impact?"];
    const bank = [];
    topics.slice(0, 5).forEach(([id]) => { const t = T[id]; if (t && t.questions && t.questions.length) bank.push({ q: t.questions[bank.length % t.questions.length], topic: t.name, prep: t.prep }); });
    bank.push({ q: behavioural[0], topic: "Behavioural", prep: ["Use STAR: situation, task, action, result", "Give numbers (SLA, CSAT, time saved)", "Say what you learned"] });
    const state = { i: 0, results: [], ai, qs: bank.slice(0, 6), history: [] };
    el.innerHTML = `<div class="mock-head"><b>Mock interview: ${esc(job.title)} at ${esc(job.company)}</b>
      <span class="muted small">${ai ? "AI interviewer (your Gemini key): it asks, scores each answer 1 to 10 and explains." : "Practice mode: answer, then compare with what a strong answer covers and rate yourself. Add a Gemini key in AI settings for an AI interviewer."}</span>
      <button type="button" class="link-btn" data-mock-close>End</button></div><div class="mock-log"></div>
      <div class="mock-input"><textarea rows="4" placeholder="Type your answer as you would say it…"></textarea>
      <div class="frow"><button type="button" class="btn primary small" data-mock-send>Submit answer</button><span class="muted small mock-status"></span></div></div>`;
    const log = el.querySelector(".mock-log"), ta = el.querySelector("textarea"), status = el.querySelector(".mock-status");
    const say = (who, html) => { log.insertAdjacentHTML("beforeend", `<div class="m-msg ${who}"><span class="m-who">${who === "bot" ? "Interviewer" : who === "you" ? "You" : "Feedback"}</span><div>${html}</div></div>`); log.scrollTop = log.scrollHeight; };
    const ask = () => { const q = state.qs[state.i]; say("bot", `<span class="muted small">Question ${state.i + 1} of ${state.qs.length} · ${esc(q.topic)}</span><br>${esc(q.q)}`); ta.value = ""; ta.focus(); };
    const finish = () => {
      const scores = state.results.filter((r) => r.score != null);
      const avg = scores.length ? (scores.reduce((a, b) => a + b.score, 0) / scores.length).toFixed(1) : "–";
      const weak = state.results.filter((r) => r.score != null && r.score < (ai ? 6 : 3)).map((r) => r.topic);
      say("fb", `<b>Done. Average ${avg}${ai ? "/10" : "/5"}.</b> ${weak.length ? "Revise: " + esc([...new Set(weak)].join(", ")) + " (open those topics above for the checklist)." : "Solid across the board."}`);
      el.querySelector(".mock-input").hidden = true;
    };
    async function aiQuestions() {
      status.textContent = "Preparing questions…";
      try {
        const desc = (job.desc || (await window.JT.description(job.key)) || "").slice(0, 5000);
        const txt = await window.CV.gemini(`You are a technical interviewer at ${job.company} hiring for "${job.title}". Job description excerpt:\n${desc}\n` +
          `Topics: ${topics.map(([id]) => (T[id] || {}).name).filter(Boolean).join(", ")}.\nReturn JSON: {"questions":[{"q":"...","topic":"..."}]} with 5 realistic interview questions (4 technical or scenario, 1 behavioural), ordered easy to hard.`, { json: true, maxTokens: 900 });
        const d = JSON.parse(txt);
        if (Array.isArray(d.questions) && d.questions.length) state.qs = d.questions.slice(0, 6).map((x) => ({ q: x.q, topic: x.topic || "Technical", prep: [] }));
      } catch (err) { say("fb", "Couldn't get AI questions (" + esc(err.message) + "). Using the practice questions instead."); state.ai = false; }
      status.textContent = "";
    }
    async function grade(q, answer) {
      if (!state.ai) {
        say("fb", `<b>A strong answer covers:</b><ul>${(q.prep || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
          <div class="rate">Rate your answer: ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="btn small" data-rate="${n}">${n}</button>`).join("")}</div>`);
        return new Promise((res) => { log.lastElementChild.querySelector(".rate").addEventListener("click", (e) => { const b = e.target.closest("[data-rate]"); if (b) { b.parentElement.innerHTML = `You rated ${b.dataset.rate}/5`; res(+b.dataset.rate); } }); });
      }
      status.textContent = "Scoring…";
      try {
        const txt = await window.CV.gemini(`You are interviewing a candidate for "${job.title}" at ${job.company}.\nQuestion: ${q.q}\nCandidate's answer: ${answer}\n` +
          `Evaluate fairly and specifically. Return JSON: {"score": 1-10, "strengths": "...", "improve": "...", "model_answer": "3-5 short bullet points separated by ' | '"}`, { json: true, maxTokens: 700 });
        const d = JSON.parse(txt);
        say("fb", `<b>Score ${esc(d.score)}/10.</b> <span class="good">${esc(d.strengths)}</span><br><span class="warn">To improve: ${esc(d.improve)}</span>
          <div class="muted small">A strong answer: ${esc(String(d.model_answer || "").split("|").map((x) => x.trim()).filter(Boolean).join(" · "))}</div>`);
        status.textContent = ""; return +d.score || null;
      } catch (err) { status.textContent = ""; say("fb", "Couldn't score this answer: " + esc(err.message)); return null; }
    }
    el.querySelector("[data-mock-close]").addEventListener("click", () => { el.hidden = true; });
    el.querySelector("[data-mock-send]").addEventListener("click", async () => {
      if (state.busy || state.i >= state.qs.length) return;                    // still scoring the last answer
      const answer = ta.value.trim(); if (!answer) { ta.focus(); return; }
      const sendBtn = el.querySelector("[data-mock-send]"); state.busy = true; sendBtn.disabled = true;
      const q = state.qs[state.i];
      say("you", esc(answer).replace(/\n/g, "<br>"));
      ta.value = "";
      const score = await grade(q, answer);
      state.busy = false; sendBtn.disabled = false;
      state.results.push({ topic: q.topic, score });
      state.i++;
      if (state.i < state.qs.length) ask(); else finish();
    });
    (async () => { if (ai) await aiQuestions(); ask(); })();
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
    if (!links) links = linksFor(job.company, (job.sources || []).some((x) => ["ITviec", "TopDev", "VietnamWorks", "TopCV"].includes(x)) || (job.location_info || {}).home_city || /viet|hồ chí minh|ho chi minh|hcm/i.test(job.location || ""));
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
          <h4>Find a referral</h4>
          ${referralHtml(job)}
          ${roles.length > 1 ? `<h4>Other open roles here</h4><ul class="roles">${roles.filter((r) => r !== job.title).slice(0, 6).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
        </section>
      </div>
      <div class="prep-ai">
        <button type="button" class="btn primary" data-mock>🎤 Start mock interview</button>
        <button type="button" class="btn" data-prep-ai>✨ Practice questions for this job</button>
        <span class="muted small">${window.CV && window.CV.hasKey() ? "Uses your Gemini key." : `Needs a free Gemini key (<a href="#" data-open-settings>AI settings</a>).`}</span>
        <div class="prep-out" hidden></div>
        <div class="mock" hidden></div>
      </div>
    </div>`);
    box = host.querySelector(".prep");
    box.addEventListener("change", (e) => {
      const cb = e.target.closest("input[data-topic]"); if (!cb) return;
      const id = cb.dataset.topic; progress[id] = progress[id] || {};
      if (cb.checked) progress[id][cb.dataset.i] = true; else delete progress[id][cb.dataset.i];
      progress = S.mutate(PROGRESS_KEY, (o) => { o[id] = o[id] || {}; if (cb.checked) o[id][cb.dataset.i] = true; else delete o[id][cb.dataset.i]; });
      const t = T[id], meta = cb.closest("details").querySelector(".t-meta");
      meta.textContent = meta.textContent.replace(/\d+\/\d+ revised/, `${t.prep.filter((_, i) => (progress[id] || {})[i]).length}/${t.prep.length} revised`);
    });
    box.addEventListener("click", async (e) => {
      if (e.target.closest("[data-open-settings]")) { e.preventDefault(); window.CV.openSettings(); return; }
      const cp = e.target.closest("[data-copy-msg]");
      if (cp) { const t = cp.closest(".ref-msg").querySelector("textarea").value; S.copy(t).then((ok) => window.JT.toast(ok ? "Message copied" : "Your browser blocked copying")); return; }
      if (e.target.closest("[data-mock]")) { startMock(box.querySelector(".mock"), job, topics, T); return; }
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
