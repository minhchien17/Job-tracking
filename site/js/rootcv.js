/* Root CV: the research profile the daily run uses. View it, and replace it from a new CV.
   Only the research fields are saved to the (public) repository, never the CV file or its full text. */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const TOKEN_KEY = "jobtracker.ghToken.v1";
  const PATH = "cv/root-profile.json";
  const META = ["saved_at", "saved_by"];               // the name and the file name stay on this device
  const FIELDS = ["headline", "city", "years", "seniority", "titles", "skills", "skill_terms", "languages", "education", "summary", "highlights"];
  const LABELS = { headline: "Headline", city: "City", years: "Years of experience", seniority: "Seniority", titles: "Job titles",
    skills: "Skills (from the skill list)", skill_terms: "Skill terms (as written in the CV)", languages: "Languages", education: "Education level",
    summary: "Professional summary", highlights: "Achievements for cover letters" };
  const LISTS = ["titles", "skills", "skill_terms", "languages"];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const S = window.STORE;
  let pendingFp = null;

  // same rules as scraper/cv_profile.py
  function redact(t) {
    return String(t || "").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email removed]")
      .replace(/(?:https?:\/\/)?(?:www\.)?(?:linkedin|facebook|github|zalo)\.[\w./-]+/gi, "[link removed]")
      .replace(/(?<!\d)(?:\+?\d[\d .()-]{7,}\d)(?!\d)/g, (m) => (/^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(m.trim()) ? m : "[phone removed]"));
  }
  async function fingerprint(f) {
    const core = {};
    FIELDS.slice().sort().forEach((k) => { const v = f[k]; if (v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length)) core[k] = v; });
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(core)));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
  }
  const repo = () => { const r = (window.JT.data() || {}).repo; if (r && r !== "owner/repo") return r;
    const owner = location.hostname.split(".")[0], name = location.pathname.split("/").filter(Boolean)[0]; return owner && name ? `${owner}/${name}` : ""; };
  const when = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) : "unknown");
  const chips = (arr) => (arr || []).map((x) => `<span class="chip">${esc(x)}</span>`).join(" ");

  async function checkPending() {
    const r = repo(), info = (window.JT.data() || {}).root_cv;
    if (!r || !info) return;
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${r}/main/${PATH}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const fp = await fingerprint(await res.json());
      pendingFp = fp !== info.fingerprint ? fp : null;
    } catch { pendingFp = null; }
    render();
  }

  function fieldRow(k, v) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return "";
    let val;
    if (k === "highlights") val = `<ul class="hl">${v.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>`;
    else if (LISTS.includes(k)) val = chips(v);
    else val = esc(k === "years" ? v + "+ years" : v);
    return `<div class="${["summary", "highlights", "skills", "skill_terms", "titles", "headline"].includes(k) ? "wide" : ""}"><span class="k">${LABELS[k]}</span><span>${val}</span></div>`;
  }

  function render() {
    const D = window.JT.data(); if (!D) return;
    const i = D.root_cv || {};
    const btn = $("#openRoot"); if (btn) btn.title = `Daily research uses: ${i.headline || "your CV profile"}`;
    if ($("#rootPanel").hidden) return;
    const mode = { baseline: "Using the hand-tuned matching settings written for this CV.", derived: "Matching settings adapted automatically from this profile.",
      missing: "No CV profile found; using the settings file only." }[i.mode] || "";
    $("#rootInfo").innerHTML = `
      <div class="root-card">
        <div class="root-file"><span class="file-ico">CV</span><div><b>${esc((i.titles || [])[0] || "My CV")}</b>
          <div class="muted small">Saved ${esc(when(i.saved_at))}${i.saved_by ? " · " + esc(i.saved_by) : ""} · fingerprint <code>${esc(i.fingerprint || "")}</code></div>
          <div class="muted small">Used by today's research (data built ${esc((D.generated_at || "").replace("T", " ").slice(0, 16))}, Vietnam time). ${esc(mode)}</div></div></div>
        ${pendingFp ? `<div class="root-pending">A newer CV profile is saved (fingerprint <code>${esc(pendingFp)}</code>). The jobs switch to it when the refresh finishes, usually within 5 to 10 minutes.
          <a href="https://github.com/${esc(repo())}/actions" target="_blank" rel="noopener">See the refresh ↗</a></div>` : ""}
        <p class="stored-note">Everything below is <b>all</b> that's stored from the CV. The CV file and its full text are never saved, and your name and contact details are always left out.</p>
        <div class="kv root-kv">${FIELDS.map((k) => fieldRow(k, i[k])).join("")}</div>
        ${i.mode === "derived" ? `<p class="muted small">Adapted: ${i.kept_skills} matching skills kept at full weight${i.added_skills && i.added_skills.length ? `; added: ${esc(i.added_skills.join(", "))}` : ""}${i.reduced_skills && i.reduced_skills.length ? `; counted less (not in the profile): ${esc(i.reduced_skills.join(", "))}` : ""}.</p>` : ""}
      </div>`;
  }

  // ------------------------------------------------------------------ read a new CV into research fields (in the browser)
  const CITIES = [["Ho Chi Minh City", /h[oồ] ch[ií] minh|\bhcmc?\b|s[aà]i g[oò]n|tp\.? ?hcm/i], ["Hanoi", /h[aà] ?n[oộ]i/i], ["Da Nang", /đ[aà] n[aẵ]ng|da nang/i],
    ["Singapore", /singapore/i], ["Bangkok", /bangkok/i], ["Kuala Lumpur", /kuala lumpur/i], ["Manila", /manila/i]];
  function section(text, heads) {
    const rx = new RegExp(`(?:^|\\n)\\s*(?:${heads})\\s*:?\\s*\\n?([\\s\\S]{20,1500}?)(?=\\n\\s*[A-ZÀ-Ỹ][A-ZÀ-Ỹ &]{4,}\\s*(?:\\n|$)|$)`, "i");
    const m = text.match(rx); return m ? m[1].trim() : "";
  }
  const VERB = /^(serve|design|build|built|partner|diagnose|escalate|lead|led|manage|managed|cut|achieved|resolved|created|developed|delivered|improved|reduced|increased|implemented|launched|owned|coordinated|trained|coached|supported|handled|automated|migrated|analy[sz]ed|translated|shared|named|drove|ran|wrote)\b/i;
  function extract(raw) {
    const text = redact(raw);
    const C = window.CV;
    const titles = C.guessTitles(text);
    const years = C.guessYears(text);
    const city = (CITIES.find(([, rx]) => rx.test(text.slice(0, 600))) || [""])[0];
    const seniority = /\b(head|director|manager)\b/i.test(titles[0] || "") ? "Manager" : /\b(senior|sr|lead|principal|expert)\b/i.test(titles.join(" ")) || (years || 0) >= 5 ? "Senior" : (years || 0) >= 2 ? "Mid-level" : "Junior";
    const skills = C.SKILLS.filter((s) => s.rx.test(text)).map((s) => s.label);
    const skBlock = section(text, "skills|technical skills|kỹ năng");
    const skill_terms = [...new Set(skBlock.replace(/(^|\n|[.;]\s*|\s)[A-Z][\w /&-]{1,25}:\s/g, "$1, ").replace(/[()]/g, ",").split(/[,;\n•·|]/).map((x) => x.trim())
      .filter((x) => x.length > 1 && x.length < 45 && !/removed\]/.test(x)))].slice(0, 45);
    const langLine = (text.match(/languages?\s*:?\s*([^\n]{3,160})/i) || [])[1] || "";
    const languages = langLine ? langLine.split(/[,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 5) : skills.filter((s) => /English|Vietnamese|Japanese|Korean|Chinese|French|German|Spanish/.test(s));
    const education = ((text.match(/\b(bachelor|master|mba|ph\.?d|cử nhân|thạc sĩ|kỹ sư)\b[^\n—–|]{0,80}/i) || [])[0] || "").trim();
    const summary = section(text, "summary|profile|about me|objective|giới thiệu").replace(/\s+/g, " ").slice(0, 900);
    const bullets = text.split("\n").map((l) => l.replace(/^\s*[-•*·▪]\s*/, "").trim()).filter((l) => l.length >= 40 && l.length <= 320 && VERB.test(l) && !/removed\]/.test(l));
    const sents = bullets.length ? bullets : text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter((l) => l.length >= 40 && l.length <= 320 && VERB.test(l));
    const highlights = sents.sort((a, b) => /\d/.test(b) - /\d/.test(a)).slice(0, 3).map((h) => "I " + h[0].toLowerCase() + h.slice(1).replace(/\.$/, "") + ".");
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const headline = (lines.slice(1, 4).find((l) => /\||·/.test(l) && !/removed\]/.test(l) && l.length < 140) || "").trim();
    return { headline, city, years, seniority, titles, skills, skill_terms, languages, education, summary, highlights };
  }
  function fillForm(f) {
    FIELDS.forEach((k) => {
      const el = document.getElementById("rf_" + k); if (!el) return;
      const v = f[k];
      el.value = Array.isArray(v) ? v.join(k === "highlights" ? "\n" : ", ") : v ?? "";
    });
  }
  function readForm() {
    const f = {};
    FIELDS.forEach((k) => {
      const v = (document.getElementById("rf_" + k).value || "").trim();
      if (k === "highlights") f[k] = v.split("\n").map((x) => redact(x.trim())).filter(Boolean).slice(0, 5);
      else if (LISTS.includes(k)) f[k] = v.split(",").map((x) => redact(x.trim())).filter(Boolean);
      else if (k === "years") f[k] = v ? Math.max(0, parseInt(v, 10) || 0) : null;
      else f[k] = redact(v);
    });
    return f;
  }
  async function onFile(e) {
    const file = e.target.files[0]; if (!file) return;
    const st = $("#rcStatus"); st.textContent = "Reading the CV on this device…";
    try {
      const raw = await window.CV.readFile(file), f = extract(raw);
      if (raw.trim().length < 200 || (!f.titles.length && f.skills.length < 3)) { st.textContent = "That file doesn't look like a CV: no job titles or skills were found. If it's a scanned PDF, export a text version first."; return; }
      if (!S.myName()) { const nm = window.CV.guessName(raw); if (nm !== "this candidate") { S.setMyName(nm === nm.toUpperCase() ? nm.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : nm); $("#myName").value = S.myName(); } }
      fillForm(f);
      $("#rcForm").hidden = false;
      st.textContent = "Check and edit the fields below. Only these fields are saved; the file itself stays on your device.";
    } catch (err) { st.textContent = "Couldn't read that file: " + err.message; }
  }

  async function gh(path, opts = {}) {
    const token = localStorage.getItem(TOKEN_KEY);
    const r = await fetch(`https://api.github.com/repos/${repo()}${path}`, Object.assign({}, opts, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" } }));
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const hint = r.status === 401 ? "The token is wrong or expired." : r.status === 403 || r.status === 404 ? "The token can't write to this repository. Give it Contents: Read and write on " + repo() + "." : "";
      throw new Error(`${d.message || "GitHub error " + r.status}. ${hint}`);
    }
    return d;
  }
  async function save() {
    const st = $("#rcStatus");
    const f = readForm();
    if (!f.titles.length && !f.skills.length) { st.textContent = "Add at least some job titles or skills first."; return; }
    const tok = $("#rcToken").value.trim();
    if (tok) localStorage.setItem(TOKEN_KEY, tok);
    if (!localStorage.getItem(TOKEN_KEY)) { st.textContent = "Add a GitHub token first (step 3)."; return; }
    $("#rcSave").disabled = true; st.textContent = "Saving to GitHub…";
    try {
      const out = Object.assign({ saved_at: new Date().toISOString(), saved_by: "dashboard" }, f);
      const ref = await gh("/git/ref/heads/main");
      const base = await gh(`/git/commits/${ref.object.sha}`);
      const tree = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha,
        tree: [{ path: PATH, mode: "100644", type: "blob", content: JSON.stringify(out, null, 2) + "\n" }] }) });
      const commit = await gh("/git/commits", { method: "POST", body: JSON.stringify({ message: "Replace CV profile", tree: tree.sha, parents: [ref.object.sha] }) });
      await gh("/git/refs/heads/main", { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
      pendingFp = await fingerprint(f);
      st.innerHTML = `Saved. A refresh has started and the jobs will be re-scored against this profile in about 5 to 10 minutes.
        <a href="https://github.com/${esc(repo())}/actions" target="_blank" rel="noopener">Watch it ↗</a>`;
      $("#rcToken").value = "";
      render();
    } catch (err) { st.textContent = "Not saved: " + err.message; }
    $("#rcSave").disabled = false;
  }

  function open() {
    const p = $("#rootPanel");
    p.hidden = false;
    ["cvPanel", "settingsPanel", "appsPanel"].forEach((id) => { const x = document.getElementById(id); if (x) x.hidden = true; });
    render(); checkPending();
    p.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function initUi() {
    $("#rcFields").innerHTML = FIELDS.map((k) => {
      const big = ["summary", "highlights", "skills", "skill_terms"].includes(k);
      const hint = k === "highlights" ? " (one per line)" : LISTS.includes(k) ? " (comma separated)" : "";
      return `<label class="lbl-block ${big || k === "titles" || k === "headline" ? "wide" : ""}">${LABELS[k]}${hint}${big ? `<textarea id="rf_${k}" rows="${k === "skills" ? 2 : 3}"></textarea>` : `<input type="${k === "years" ? "number" : "text"}" id="rf_${k}">`}</label>`;
    }).join("");
    $("#myName").value = S.myName();
    $("#myName").addEventListener("change", (e) => { if (S.setMyName(e.target.value)) window.JT.toast(e.target.value.trim() ? "Name saved on this device" : "Name removed"); });
    $("#openRoot").addEventListener("click", () => ($("#rootPanel").hidden ? open() : ($("#rootPanel").hidden = true)));
    ["openCv", "openSettings", "openApps"].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener("click", () => ($("#rootPanel").hidden = true)); });
    $("#rootPanel").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) $("#rootPanel").hidden = true; });
    $("#rootDownload").addEventListener("click", () => {
      const i = (window.JT.data() || {}).root_cv || {}, out = {};
      META.concat(FIELDS).forEach((k) => { if (i[k] !== undefined) out[k] = i[k]; });
      window.JT.download("cv-profile.json", JSON.stringify(out, null, 2), "application/json");
    });
    $("#rootReplaceBtn").addEventListener("click", () => {
      const b = $("#rootReplace"); b.hidden = !b.hidden;
      $("#rcTokenState").textContent = localStorage.getItem(TOKEN_KEY) ? "A token is saved on this device. Leave the box empty to use it." : "";
      $("#rcEditLink").href = `https://github.com/${repo()}/edit/main/${PATH}`;
    });
    $("#rcEditCurrent").addEventListener("click", () => { const i = (window.JT.data() || {}).root_cv || {}; fillForm(i); $("#rcForm").hidden = false; });
    $("#rcFile").addEventListener("change", onFile);
    $("#rcSave").addEventListener("click", save);
    $("#rcForget").addEventListener("click", () => { localStorage.removeItem(TOKEN_KEY); $("#rcTokenState").textContent = "Token removed from this device."; });
    render();
  }

  window.ROOTCV = { initUi, open, render, extract };
})();
