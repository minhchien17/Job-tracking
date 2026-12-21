(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const MARKS_KEY = "jobtracker.marks.v1";
  const NOTES_KEY = "jobtracker.notes.v1";
  const DATES_KEY = "jobtracker.markdates.v1";
  const FILTER_KEY = "jobtracker.filters.v3";
  const SIZE_KEY = "jobtracker.pageSize.v1", SIZES = [20, 40, 80];
  let DATA = null, DESCS = null, page = 1, lastRows = [], pageSize = 20;
  let marks = load(MARKS_KEY, {}), notes = load(NOTES_KEY, {}), markDates = load(DATES_KEY, {});

  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
  pageSize = SIZES.includes(+load(SIZE_KEY, 20)) ? +load(SIZE_KEY, 20) : 20;
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? esc(u) : "#"; }
  function m(v) { return v == null ? "" : (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: v >= 1e8 ? 0 : 1 }) + "M"; }
  function fmtDate(d) {
    if (!d) return "unknown";
    return new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function ageDays(d) { return d && DATA ? Math.round((new Date(DATA.today) - new Date(d)) / 864e5) : null; }
  function daysAgo(d) { const n = ageDays(d); return n == null ? "" : n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`; }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 1900); }
  const MODE_LABEL = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
  const CTYPE = { product: "Product", enterprise: "In-house", outsourcing: "Outsourcing", bpo: "BPO", agency: "Agency", unknown: "Type unclear" };
  const ci = (j) => j.company_info || { type: "unknown", type_label: "Type unclear", industry: [] };
  const ATS_SOURCES = ["Greenhouse", "Lever", "Ashby", "Workable", "SmartRecruiters", "Recruitee"];
  const ATS_URL = /greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com|myworkdayjobs\.com|bamboohr\.com|jobs\.personio|teamtailor\.com|breezy\.hr|jazzhr|icims\.com|successfactors|taleo\.net/i;
  // Posted on the company's own hiring (careers) page, not only on a job board
  const isDirect = (j) => j.sources.some((s) => ATS_SOURCES.includes(s)) || (j.apply_links || []).some((l) => ATS_URL.test(l.url || ""));

  // ------------------------------------------------------------------ filters
  const ALL_CTYPES = Object.keys(CTYPE);
  const DEFAULTS = { q: "", modes: ["remote", "hybrid", "onsite"], view: "active", sort: "score", layout: "cards", minScore: 40, minSalary: 25,
    showNoSalary: true, source: "", postedOn: "", posted: 0, ctypes: ALL_CTYPES, industry: "", region: "", newOnly: false, apacOnly: false, showRestricted: false,
    showClosed: false, hideFlagged: false };
  let F = Object.assign({}, DEFAULTS, load(FILTER_KEY, {}));

  function syncInputs() {
    $("#q").value = F.q;
    $$("input[name=mode]").forEach((el) => (el.checked = F.modes.includes(el.value)));
    $$("input[name=ctype]").forEach((el) => (el.checked = F.ctypes.includes(el.value)));
    $$("input[name=layout]").forEach((el) => (el.checked = el.value === F.layout));
    $("#view").value = F.view; $("#sort").value = F.sort; $("#minScore").value = F.minScore; $("#minSalary").value = F.minSalary;
    $("#showNoSalary").checked = F.showNoSalary; $("#source").value = F.source; $("#postedOn").value = F.postedOn || ""; $("#posted").value = String(F.posted);
    $("#industry").value = F.industry; $$("input[name=region]").forEach((el) => (el.checked = el.value === (F.region || ""))); $("#newOnly").checked = F.newOnly; $("#apacOnly").checked = F.apacOnly;
    $("#showRestricted").checked = F.showRestricted; $("#showClosed").checked = F.showClosed; $("#hideFlagged").checked = !!F.hideFlagged;
    $("#scoreVal").textContent = F.minScore; $("#salVal").textContent = F.minSalary + "M";
  }
  function readInputs() {
    F.q = $("#q").value.trim();
    F.modes = $$("input[name=mode]:checked").map((e) => e.value);
    F.ctypes = $$("input[name=ctype]:checked").map((e) => e.value);
    F.layout = ($("input[name=layout]:checked") || {}).value || "cards";
    F.view = $("#view").value; F.sort = $("#sort").value; F.minScore = +$("#minScore").value; F.minSalary = +$("#minSalary").value;
    F.showNoSalary = $("#showNoSalary").checked; F.source = $("#source").value; F.postedOn = $("#postedOn").value; F.posted = +$("#posted").value; F.industry = $("#industry").value; F.region = ($("input[name=region]:checked") || {}).value || "";
    F.newOnly = $("#newOnly").checked; F.apacOnly = $("#apacOnly").checked; F.showRestricted = $("#showRestricted").checked;
    F.showClosed = $("#showClosed").checked; F.hideFlagged = $("#hideFlagged").checked;
    $("#scoreVal").textContent = F.minScore; $("#salVal").textContent = F.minSalary + "M";
    save(FILTER_KEY, F);
    page = 1;
    render();
  }
  function applyFilters(over, activeQuick) {
    F = Object.assign({}, DEFAULTS, { layout: F.layout }, over);
    save(FILTER_KEY, F); syncInputs(); page = 1; render();
    $$("#quick button").forEach((b) => b.classList.toggle("active", b.dataset.quick === activeQuick));
  }
  const QUICK = {
    top: { minScore: 70 }, new: { newOnly: true }, remote: { modes: ["remote"] }, hcm: { modes: ["onsite", "hybrid"] },
    salary: { showNoSalary: false }, direct: { postedOn: "direct" }, saved: { view: "saved", minScore: 0 }, applied: { view: "applied", minScore: 0 }, all: { minScore: 0 },
  };

  function topSalary(j) { return j.salary ? (j.salary.max_vnd || j.salary.min_vnd) : null; }

  function visible() {
    const q = F.q.toLowerCase();
    return DATA.jobs.filter((j) => {
      const mk = marks[j.key];
      if (F.view === "active" && mk === "hidden") return false;
      if (["saved", "applied", "hidden"].includes(F.view) && mk !== F.view) return false;
      if (!F.showClosed && j.status === "closed" && !(mk === "saved" || mk === "applied")) return false;
      if (!F.modes.includes(j.location_info.mode)) return false;
      if (!F.ctypes.includes(ci(j).type || "unknown")) return false;
      if (F.industry && !(ci(j).industry || []).includes(F.industry)) return false;
      if (F.region && window.APPS && window.APPS.regionOf(j) !== F.region) return false;
      if (j.score < F.minScore) return false;
      const top = topSalary(j);
      if (top == null ? !F.showNoSalary : top < F.minSalary * 1e6) return false;
      if (F.source && !j.sources.includes(F.source)) return false;
      if (F.postedOn === "direct" && !isDirect(j)) return false;
      if (F.postedOn === "board" && isDirect(j)) return false;
      if (F.posted) { const a = ageDays(j.posted || j.first_seen); if (a == null || a > F.posted) return false; }
      if (F.newOnly && !j.new_today) return false;
      if (F.hideFlagged && (j.flags || []).some((f) => f.level !== "info")) return false;
      if (F.apacOnly && !(j.location_info.apac_friendly || j.location_info.home_city)) return false;
      if (!F.showRestricted && j.location_info.region_restricted && F.view === "active") return false;
      if (q) {
        const c = ci(j);
        const hay = [j.title, j.company, j.location, c.type_label, (c.industry || []).join(" "), c.hq, c.address,
          (j.matched || []).join(" "), (j.tags || []).join(" "), notes[j.key] || ""].join(" ").toLowerCase();
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    }).sort((a, b) => {
      if (F.sort === "score_asc") return a.score - b.score || (b.posted || "").localeCompare(a.posted || "");
      if (F.sort === "posted") return (b.posted || b.first_seen || "").localeCompare(a.posted || a.first_seen || "") || b.score - a.score;
      if (F.sort === "salary") return (topSalary(b) || 0) - (topSalary(a) || 0) || b.score - a.score;
      if (F.sort === "ai") return ((b.ai || {}).fit ?? -1) - ((a.ai || {}).fit ?? -1) || b.score - a.score;
      if (F.sort === "company") return (a.company || "").localeCompare(b.company || "") || b.score - a.score;
      return (a.status === "closed") - (b.status === "closed") || b.score - a.score || (b.posted || "").localeCompare(a.posted || "");
    });
  }

  // ------------------------------------------------------------------ rendering
  function scoreClass(s) { return s >= 70 ? "hi" : s >= 50 ? "mid" : "lo"; }

  function salaryHtml(j) {
    const s = j.salary;
    if (!s) return `<span class="nosal">Salary not listed</span>`;
    const lo = s.min_vnd, hi = s.max_vnd;
    const vnd = lo && hi ? `${m(lo)}–${m(hi)}` : hi ? `up to ${m(hi)}` : `from ${m(lo)}`;
    let orig = "";
    if (s.currency && s.currency !== "VND") {
      const n = (v) => v == null ? "" : Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
      const per = { hour: "hour", day: "day", week: "week", biweek: "2 weeks", month: "month", year: "year" }[s.period] || s.period;
      orig = ` <span class="muted">(${esc(s.currency)} ${n(s.min)}${s.min && s.max ? "–" : ""}${n(s.max)} per ${esc(per)})</span>`;
    }
    return `<span class="tag posted">posted</span> <b>${vnd} VND/month</b>${orig}`;
  }

  function badges(j) {
    const L = j.location_info, out = [];
    if (j.new_today) out.push(`<span class="badge new">New today</span>`);
    if (isDirect(j)) out.push(`<span class="badge direct" title="Posted on the company's own hiring page">Company hiring page</span>`);
    if (j.status === "closed") out.push(`<span class="badge closed">Closed ${j.closed_on ? "· " + fmtDate(j.closed_on) : ""}</span>`);
    out.push(`<span class="badge ${L.mode}">${MODE_LABEL[L.mode]}</span>`);
    if (L.home_city) out.push(`<span class="badge apac">Ho Chi Minh City</span>`);
    else if (L.apac_friendly && !L.region_restricted) out.push(`<span class="badge apac">APAC-friendly</span>`);
    if (L.region_restricted) out.push(`<span class="badge restricted" title="Applicants probably must live here">${esc(L.region_restricted)}</span>`);
    const c = ci(j);
    out.push(`<span class="badge ct ct-${esc(c.type)}" title="${esc(c.type_label)}: ${esc(c.type_reason || "")}">${esc(CTYPE[c.type] || "Type unclear")}</span>`);
    (c.industry || []).slice(0, 1).forEach((x) => out.push(`<span class="badge">${esc(x)}</span>`));
    (j.flags || []).filter((f) => f.level !== "info").forEach((f) => out.push(`<span class="badge flag ${esc(f.level)}" title="${esc(f.detail)}">⚑ ${esc(f.label)}</span>`));
    const mk = marks[j.key];
    if (mk) out.push(`<span class="badge mark">${{ saved: "★ Saved", applied: "✓ Applied", hidden: "Not interested" }[mk]}${mk === "applied" && window.APPS && window.APPS.appliedAt(j.key) ? " · " + new Date(window.APPS.appliedAt(j.key)).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) : markDates[j.key] ? " · " + fmtDate(markDates[j.key]) : ""}</span>`);
    return out.join("");
  }

  function companyHtml(j) {
    const c = ci(j);
    const rows = [];
    rows.push(`<span><span class="k">Type</span> <b class="ct-text ct-${esc(c.type)}">${esc(c.type_label)}</b>${c.type_reason ? ` <span class="muted">(${esc(c.type_reason)})</span>` : ""}</span>`);
    if (c.industry && c.industry.length) rows.push(`<span><span class="k">Industry</span> ${c.industry.map((x) => `<button class="chip ind" data-ind="${esc(x)}">${esc(x)}</button>`).join(" ")}</span>`);
    if (c.hq) rows.push(`<span><span class="k">HQ</span> ${esc(c.hq)}</span>`);
    const addr = c.address || (j.location_info.mode !== "remote" ? j.location : "");
    if (addr) rows.push(`<span><span class="k">Work address</span> ${esc(addr)} <a href="https://www.google.com/maps/search/${encodeURIComponent(addr)}" target="_blank" rel="noopener">map ↗</a></span>`);
    if (c.site) rows.push(`<span><a href="${safeUrl(c.site)}" target="_blank" rel="noopener">Company website ↗</a></span>`);
    if ((j.flags || []).length) rows.push(`<span class="flag-list"><span class="k">Red flags</span> ${j.flags.map((f) => `<span class="flag-item ${esc(f.level)}"><b>⚑ ${esc(f.label)}</b> ${esc(f.detail)}</span>`).join("")}</span>`);
    if (j.company_open_roles > 1) rows.push(`<span><button class="link-btn" data-company="${esc(j.company)}">${j.company_open_roles} matching roles at this company →</button></span>`);
    return `<div class="company">${rows.join("")}</div>`;
  }

  // salary sites: built here instead of being repeated in the data for every job
  function allEstimates(j) {
    const q = encodeURIComponent(j.company || ""), slug = (j.company || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const vn = (j.sources || []).some((s) => ["ITviec", "TopDev", "VietnamWorks", "TopCV"].includes(s)) || (j.location_info || {}).home_city;
    const links = [{ type: "link", source: "Glassdoor", url: `https://www.glassdoor.com/Search/results.htm?keyword=${q}`, text: "Company salaries and reviews" },
      { type: "link", source: "Levels.fyi", url: `https://www.levels.fyi/companies/${slug}/salaries`, text: "Company pay data (tech companies)" }];
    if (vn) links.push({ type: "link", source: "ITviec", url: `https://itviec.com/companies?query=${q}`, text: "Company page and reviews" });
    ((DATA && DATA.salary_reports) || []).forEach((r) => links.push({ type: "link", source: r.source, url: r.url, text: "Vietnam IT salary report" }));
    return (j.estimates || []).concat(links);
  }
  function estimatesHtml(j) {
    const items = allEstimates(j).map((e) => {
      const link = e.url ? `<a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.source)} ↗</a>` : `<b>${esc(e.source)}</b>`;
      if (e.type === "estimate") return `<li><span class="tag estimate">estimate</span> ${esc(e.text)} · ${link}</li>`;
      return `<li><span class="tag estimate">estimate</span> ${link} ${esc(e.text)}</li>`;
    });
    const nums = allEstimates(j).filter((e) => e.type === "estimate").length;
    return `<details class="est"><summary>Salary estimates · ${nums} figure${nums === 1 ? "" : "s"} + ${items.length - nums} salary sites</summary><ul>${items.join("")}</ul></details>`;
  }

  function hue(name) { let h = 0; for (const c of name || "?") h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
  function initials(name) { const w = (name || "?").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/); return ((w[0] || "?")[0] + (w[1] ? w[1][0] : "")).toUpperCase(); }
  function ring(score) {
    const r = 22, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, score)) / 100);
    return `<div class="ring ${scoreClass(score)}" title="Match score: how well this job fits the CV"><svg width="52" height="52" viewBox="0 0 52 52">
      <circle class="track" cx="26" cy="26" r="${r}" fill="none" stroke-width="4"/>
      <circle cx="26" cy="26" r="${r}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg><b>${score}</b></div>`;
  }
  function salaryShort(j) {
    const s = j.salary;
    if (!s) return `<span class="nosal">Salary not listed</span>`;
    const lo = s.min_vnd, hi = s.max_vnd;
    return `<span class="sal" title="Posted in the job ad${s.currency && s.currency !== "VND" ? `: ${esc(s.currency)} ${esc(s.min ?? "")}–${esc(s.max ?? "")} per ${esc(s.period)}` : ""}">${lo && hi ? `${m(lo)}–${m(hi)}` : hi ? `≤ ${m(hi)}` : `${m(lo)}+`} <span class="unit">VND/mo</span></span>`;
  }

  function card(j) {
    const b = j.breakdown || {};
    const c = ci(j);
    const links = j.apply_links || [{ source: j.sources[0], url: j.url }];
    const mk = marks[j.key];
    const note = notes[j.key] || "";
    const matched = j.matched || [], missing = j.missing || [];
    const chips = matched.slice(0, 6).map((x) => `<span class="chip">${esc(x)}</span>`).join("")
      + (matched.length > 6 ? `<span class="chip more">+${matched.length - 6} skills</span>` : "")
      + missing.slice(0, 3).map((x) => `<span class="chip miss" title="Mentioned in the ad, not in the CV">${esc(x)}</span>`).join("");
    const bars = b.kind === "cv"
      ? [["Skills", b.skills, 60], ["Job title", b.role, 25], ["Location", b.location, 15]]
      : [["Skills", b.skills, 60], ["Role", b.role, 25], ["Level", b.level, 8], ["Location", b.location, 7]];
    const addr = c.address || (j.location_info.mode !== "remote" ? j.location : "");
    const kv = [
      ["Company type", `<span class="ct-${esc(c.type)}">${esc(c.type_label)}</span>${c.type_reason ? ` <span class="muted">· ${esc(c.type_reason)}</span>` : ""}`],
      c.industry && c.industry.length ? ["Industry", c.industry.map((x) => `<button class="chip ind" data-ind="${esc(x)}">${esc(x)}</button>`).join(" ")] : null,
      c.hq ? ["Headquarters", esc(c.hq)] : null,
      addr ? ["Work address", `${esc(addr)} · <a href="https://www.google.com/maps/search/${encodeURIComponent(addr)}" target="_blank" rel="noopener">Map ↗</a>`] : null,
      ["Location", esc(j.location || "—")],
      ["Posted", `${fmtDate(j.posted)} · first seen ${fmtDate(j.first_seen)}`],
      ["Source", j.sources.map(esc).join(", ") + (isDirect(j) ? " · company hiring page" : "")],
      (j.flags || []).length ? ["Red flags", `<span class="flag-list">${j.flags.map((f) => `<span class="flag-item ${esc(f.level)}"><b>⚑ ${esc(f.label)}</b> ${esc(f.detail)}</span>`).join("")}</span>`] : null,
      c.site ? ["Website", `<a href="${safeUrl(c.site)}" target="_blank" rel="noopener">${esc(c.site.replace(/^https?:\/\/(www\.)?/, ""))} ↗</a>`] : null,
    ].filter(Boolean).map(([k, v]) => `<div><span class="k">${k}</span><span class="v">${v}</span></div>`).join("");
    const est = allEstimates(j).map((e) => {
      const link = e.url ? `<a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.source)} ↗</a>` : `<b>${esc(e.source)}</b>`;
      return `<li><span class="tag estimate">estimate</span> ${e.type === "estimate" ? `${esc(e.text)} · ${link}` : `${link} <span class="muted">${esc(e.text)}</span>`}</li>`;
    }).join("");
    const salFull = j.salary ? `<div><span class="tag posted">posted</span> ${salaryHtml(j).replace(/<span class="tag posted">posted<\/span>\s*/, "")}</div>` : "";
    const ai = j.ai ? `<div class="ai"><span class="ai-score">AI fit ${esc(j.ai.fit)}</span>${esc(j.ai.verdict)}${j.ai.gaps && !/^none/i.test(j.ai.gaps) ? `<div class="muted">Gaps: ${esc(j.ai.gaps)}</div>` : ""}</div>` : "";
    return `<article class="card ${j.status === "closed" ? "closed" : ""}" data-key="${esc(j.key)}">
      <div class="c-main">
        <div class="avatar" style="--h:${hue(j.company)}" aria-hidden="true">${esc(initials(j.company))}</div>
        <div>
          <h2 class="title"><a href="${safeUrl(links[0].url)}" target="_blank" rel="noopener">${esc(j.title)}</a></h2>
          <div class="co"><button class="link-btn co-name" data-company="${esc(j.company)}" title="All jobs at this company">${esc(j.company || "Company not shown")}</button>
            <span class="loc" title="${esc(j.location)}"><span class="sep">· </span>${esc(j.location || "")}</span></div>
          <div class="badges">${badges(j)}</div>
        </div>
        <div class="c-side">${ring(j.score)}${salaryShort(j)}<span class="posted-ago">${j.posted ? "Posted " + daysAgo(j.posted) : "Post date not shown"}</span></div>
      </div>
      ${chips ? `<div class="c-chips">${chips}</div>` : ""}
      <div class="body">
        ${ai}
        <details class="more"><summary>Company, score breakdown and salary estimates</summary>
          <div class="more-body">
            <div class="kv">${kv}</div>
            <div class="bars">${bars.map(([l, v, mx]) => `<div class="bar">${l} ${v ?? 0}/${mx}<i style="--p:${Math.round(100 * (v || 0) / mx)}%"></i></div>`).join("")}</div>
            ${b.language ? `<div class="breakdown">−${-b.language} points: the role asks for a language that isn't on the CV.</div>` : ""}
            ${missing.length ? `<div class="chips"><span class="lbl">Mentioned in the ad, not in the CV</span>${missing.map((x) => `<span class="chip miss">${esc(x)}</span>`).join("")}</div>` : ""}
            <div>${salFull}<ul class="est-list">${est}</ul></div>
          </div>
        </details>
        <div class="note-wrap" ${note ? "" : "hidden"}><textarea class="note" placeholder="Your notes (saved in this browser)" rows="2">${esc(note)}</textarea></div>
        <div class="actions">
          <a class="btn primary" href="${safeUrl(links[0].url)}" target="_blank" rel="noopener">Apply ↗</a>
          ${links.slice(1).map((l) => `<a class="btn" href="${safeUrl(l.url)}" target="_blank" rel="noopener">Also on ${esc(l.source)}</a>`).join("")}
          <button class="btn" data-act="prep" title="What this company tests, reviews and interview reports">◎ Interview prep</button>
          <button class="btn" data-act="tailor" title="Your CV rewritten for this job, as a Word file">▤ Tailor CV</button>
          <button class="btn" data-act="letter">✉ Cover letter</button>
          <button class="btn" data-act="copy" title="Copy the full job description">⧉ Copy description</button>
          <span class="spacer"></span>
          <button class="btn ghost small ${mk === "saved" ? "on" : ""}" data-act="saved">${mk === "saved" ? "★ Saved" : "☆ Save"}</button>
          <button class="btn ghost small ${mk === "applied" ? "on" : ""}" data-act="applied">${mk === "applied" ? "✓ Applied" : "Applied"}</button>
          <button class="btn ghost small ${mk === "hidden" ? "on-red" : ""}" data-act="hidden">${mk === "hidden" ? "Undo hide" : "Hide"}</button>
          <button class="btn ghost small" data-act="note">✎ Note</button>
        </div>
      </div>
    </article>`;
  }

  function table(rows) {
    const tr = rows.map((j) => {
      const s = j.salary; const top = topSalary(j);
      const sal = s ? `${s.min_vnd && s.max_vnd ? m(s.min_vnd) + "–" + m(s.max_vnd) : m(top)} <span class="tag posted">posted</span>` : `<span class="nosal">Not listed</span>`;
      const url = (j.apply_links || [])[0]?.url || j.url;
      const mk = marks[j.key]; const c = ci(j);
      return `<tr data-key="${esc(j.key)}"><td class="s ${scoreClass(j.score)}">${j.score}</td>
        <td><a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(j.title)}</a>${j.new_today ? ' <span class="badge new">New</span>' : ""}${j.status === "closed" ? ' <span class="badge closed">Closed</span>' : ""}${mk ? ` <span class="badge mark">${{ saved: "★", applied: "✓ Applied", hidden: "✕" }[mk]}</span>` : ""}</td>
        <td>${esc(j.company)}<div class="muted">${esc(CTYPE[c.type] || "")}${c.industry && c.industry.length ? " · " + esc(c.industry.slice(0, 2).join(", ")) : ""}</div></td>
        <td>${MODE_LABEL[j.location_info.mode]}${j.location_info.region_restricted ? '<div><span class="badge restricted">' + esc(j.location_info.region_restricted) + "</span></div>" : ""}</td>
        <td>${sal}</td><td>${fmtDate(j.posted)}</td><td>${j.ai ? esc(j.ai.fit) : ""}</td>
        <td><a class="btn primary small" href="${safeUrl(url)}" target="_blank" rel="noopener">Apply</a></td></tr>`;
    }).join("");
    return `<div class="table-scroll jt"><table><thead><tr><th><button class="link-btn th-sort" data-sortscore="1" title="Sort by match score">Match ${F.sort === "score_asc" ? "▲" : F.sort === "score" ? "▼" : "↕"}</button></th><th>Job</th><th>Company</th><th>Mode</th><th>Salary (VND/mo)</th><th>Posted</th><th>AI</th><th></th></tr></thead><tbody>${tr}</tbody></table></div>`;
  }

  // Numbered pages: Prev 1 … 4 5 [6] 7 8 … 12 Next. Pages two away from the current one hide on phones.
  function pager(total, pages) {
    const el = $("#pager");
    el.hidden = total <= SIZES[0];
    if (el.hidden) return;
    const btn = (n, label, extra = "") => `<button type="button" data-page="${n}" ${extra}>${label}</button>`;
    const parts = [btn(page - 1, "‹ Prev", `aria-label="Previous page"${page === 1 ? " disabled" : ""}`)];
    const near = new Set([1, pages]);
    for (let i = page - 2; i <= page + 2; i++) if (i >= 1 && i <= pages) near.add(i);
    let prev = 0;
    [...near].sort((a, b) => a - b).forEach((n) => {
      const far = Math.abs(n - page) === 2 && n !== 1 && n !== pages;
      if (n - prev > 1) parts.push(`<span class="gap${far ? " far" : ""}" aria-hidden="true">…</span>`);
      parts.push(btn(n, n, `class="pg-num${far ? " far" : ""}" aria-label="Page ${n}"${n === page ? ' aria-current="page"' : ""}`));
      prev = n;
    });
    parts.push(btn(page + 1, "Next ›", `aria-label="Next page"${page === pages ? " disabled" : ""}`));
    parts.push(`<div class="pg-info">Page ${page} of ${pages}<label>Jobs per page <select id="pageSize">${SIZES.map((n) => `<option${n === pageSize ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>`);
    el.innerHTML = parts.join("");
  }
  function goPage(n, focusSel) {
    page = n; render();
    // The pager is redrawn, so put keyboard focus back on the matching control instead of losing it.
    const f = [].concat(focusSel || []).map((sel) => $(sel)).find(Boolean); if (f) f.focus({ preventScroll: true });
    const top = $("#count").getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  function render() {
    const rows = visible();
    lastRows = rows;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.min(Math.max(1, page), pages);           // stays valid after a job is hidden or a mark changes
    const from = (page - 1) * pageSize;
    $("#count").textContent = rows.length
      ? `Showing ${from + 1}–${Math.min(from + pageSize, rows.length)} of ${rows.length} matching jobs (${DATA.jobs.length} tracked)`
      : `No matching jobs (${DATA.jobs.length} tracked)`;
    if (!rows.length) {
      $("#list").innerHTML = `<div class="empty">No jobs match these filters.<br>Try lowering the match score, including "Salary not listed", or <button class="link-btn" id="emptyReset">reset all filters</button>.</div>`;
    } else {
      const slice = rows.slice(from, from + pageSize);
      $("#list").innerHTML = F.layout === "table" ? table(slice) : slice.map(card).join("");
    }
    pager(rows.length, pages);
    refreshAppliedStat();
  }

  function refreshAppliedStat() {
    const b = $('#stats [data-quick="applied"] b');
    if (b) b.textContent = window.APPS ? window.APPS.count() : Object.values(marks).filter((v) => v === "applied").length;
  }

  function header() {
    const open = DATA.jobs.filter((j) => j.status === "open");
    const newT = open.filter((j) => j.new_today).length;
    const g = new Date(DATA.generated_at.slice(0, 16) + ":00");
    const when = isNaN(g) ? DATA.generated_at.slice(0, 16).replace("T", " ") : `${g.getDate()} ${g.toLocaleString("en-GB", { month: "short" })}, ${DATA.generated_at.slice(11, 16)}`;
    $("#updated").innerHTML = `Updated ${esc(when)}<span class="sub-extra"> · refreshes daily 7 AM</span>`;
    $("#updated").title = `Updated ${DATA.generated_at.replace("T", " ").slice(0, 16)} (Vietnam time) · refreshes daily at 7:00 AM · 1 USD = ${DATA.vnd_per_usd.toLocaleString()} VND`;
    const stat = (n, l, q, col) => `<button class="stat" data-quick="${q}" style="--c:${col}" title="Show these jobs"><b>${n}</b><span>${l}</span></button>`;
    $("#stats").innerHTML = stat(open.length, "Open jobs", "all", "var(--accent)") + stat(newT, "New today", "new", "var(--sky)") +
      stat(open.filter((j) => j.score >= 70).length, "Match 70+", "top", "var(--green)") +
      stat(open.filter((j) => j.location_info.mode === "remote" && !j.location_info.region_restricted).length, "Remote, open to you", "remote", "var(--teal)") +
      stat(0, "Applied", "applied", "var(--violet)");

    const S = DATA.sources;
    const bad = S.filter((s) => s.status !== "ok");
    $("#sourceSummary").textContent = `${S.length - bad.length} of ${S.length} working` + (bad.length ? ` · ${bad.filter((s) => s.status === "blocked").map((s) => s.name).join(", ")} block bots` : "");
    const label = { ok: "OK", blocked: "Blocked", error: "Error", empty: "No results" };
    $("#sourcesTable").innerHTML = `<thead><tr><th>Source</th><th>Type</th><th>Access method</th><th>Status</th><th>Found</th><th>Kept</th><th>Details</th></tr></thead><tbody>` +
      S.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${esc(s.access)}</td><td><span class="st ${s.status}">${label[s.status] || s.status}</span></td><td>${s.found.toLocaleString()}</td><td>${s.kept}</td><td class="muted">${esc(s.message)}</td></tr>`).join("") + `</tbody>`;
    const d = DATA.dropped || {}, ai = DATA.ai || {};
    const aiNote = ai.status === "off" ? "AI review is off (add a GEMINI_API_KEY secret to turn it on)." : ai.status === "error" ? `AI review problem: ${ai.message}` : `AI review: ${ai.reviewed || 0} new jobs reviewed today${ai.model ? " with " + ai.model : ""}.`;
    $("#droppedNote").textContent = `${DATA.total_found.toLocaleString()} postings collected today. Left out: ${(d.too_old || 0).toLocaleString()} posted more than a month ago, ${(d.not_relevant || 0).toLocaleString()} not related to your experience, ${(d.location || 0).toLocaleString()} on-site outside Ho Chi Minh City, ${d.low_salary || 0} paying under ${m(DATA.min_salary_vnd_month)} VND/month, ${d.low_score || 0} with a very low match score. ${aiNote}`;

    fillOptions();
  }

  function fillOptions() {
    $("#source").innerHTML = `<option value="">All sources</option>`;
    $("#industry").innerHTML = `<option value="">All industries</option>`;
    [...new Set(DATA.jobs.flatMap((j) => j.sources))].sort()
      .forEach((s) => $("#source").insertAdjacentHTML("beforeend", `<option value="${esc(s)}">${esc(s)}</option>`));
    const inds = {};
    DATA.jobs.forEach((j) => (ci(j).industry || []).forEach((x) => (inds[x] = (inds[x] || 0) + 1)));
    Object.entries(inds).sort((a, b) => b[1] - a[1])
      .forEach(([x, n]) => $("#industry").insertAdjacentHTML("beforeend", `<option value="${esc(x)}">${esc(x)} (${n})</option>`));
  }

  // ------------------------------------------------------------------ other CV mode
  let MINE = null, OTHER = null, POOL = null;
  async function loadPool() {
    if (POOL) return POOL;
    try { POOL = await (await fetch("data/pool.json", { cache: "no-cache" })).json(); } catch { POOL = null; }
    return POOL;
  }
  async function description(key) {
    if (!DESCS) { try { DESCS = await (await fetch("data/descriptions.json", { cache: "no-cache" })).json(); } catch { DESCS = {}; } }
    return DESCS[key] || "";
  }
  function useOther(jobs, other) {
    if (!MINE) MINE = DATA.jobs;
    OTHER = other;
    DATA.jobs = jobs;
    $("#cvBanner").hidden = false;
    $("#cvBannerText").innerHTML = `<b>Temporary view:</b> jobs matched to <b>${esc(other.name)}</b>'s CV (${jobs.length} jobs from the last 30 days). Cover letters use this CV until you go back. Your root CV and the daily research are not changed.`;
    fillOptions();
    applyFilters({ minScore: 40 }, null);
  }
  function useMine() {
    if (MINE) DATA.jobs = MINE;
    MINE = null; OTHER = null;
    $("#cvBanner").hidden = true;
    fillOptions();
    applyFilters({}, null);
  }
  function unmarkApplied(key) {
    if (marks[key] === "applied") { delete marks[key]; delete markDates[key]; save(MARKS_KEY, marks); save(DATES_KEY, markDates); render(); }
  }
  window.JT = { unmarkApplied, data: () => DATA, otherCv: () => OTHER, pool: loadPool, useOther, useMine, toast, download, description };

  // ------------------------------------------------------------------ actions
  async function copyDesc(key) {
    const j = DATA.jobs.find((x) => x.key === key);
    if (j.desc) DESCS = DESCS || {};
    if (!DESCS) { try { DESCS = await (await fetch("data/descriptions.json", { cache: "no-cache" })).json(); } catch { DESCS = {}; } }
    const desc = j.desc || DESCS[key] || "(Full description not stored for this job. Open the Apply link to read it.)";
    const text = `${j.title}\n${j.company} · ${j.location} · ${MODE_LABEL[j.location_info.mode]}\n${(j.apply_links || [])[0]?.url || j.url}\n\n${desc}`;
    try { await navigator.clipboard.writeText(text); }
    catch { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    toast("Job description copied");
  }

  function setMark(key, act) {
    const was = marks[key];
    if (marks[key] === act) { delete marks[key]; delete markDates[key]; }
    else { marks[key] = act; markDates[key] = DATA.today; }
    if (window.APPS) {
      if (marks[key] === "applied") { const job = DATA.jobs.find((x) => x.key === key); if (job) window.APPS.add(job); }
      else if (was === "applied") window.APPS.remove(key);
    }
    save(MARKS_KEY, marks); save(DATES_KEY, markDates);
    toast(marks[key] ? { saved: "Saved", applied: "Marked as applied", hidden: "Hidden (see the Not interested view)" }[act] : "Mark removed");
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  function onClick(e) {
    if (e.target.closest("[data-sortscore]")) { $("#sort").value = F.sort === "score" ? "score_asc" : "score"; readInputs(); return; }
    const comp = e.target.closest("[data-company]");
    if (comp) { $("#q").value = comp.dataset.company; readInputs(); window.scrollTo({ top: $(".results").offsetTop - 80, behavior: "smooth" }); return; }
    const ind = e.target.closest("[data-ind]");
    if (ind) { $("#industry").value = ind.dataset.ind; readInputs(); return; }
    if (e.target.id === "emptyReset") { applyFilters({}, null); return; }
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const host = btn.closest("[data-key]");
    const key = host.dataset.key;
    const act = btn.dataset.act;
    if (act === "copy") return copyDesc(key);
    if (act === "tailor") { const job = DATA.jobs.find((x) => x.key === key); if (job && window.TAILOR) window.TAILOR.open(job, host); return; }
    if (act === "prep") { const job = DATA.jobs.find((x) => x.key === key); if (job && window.PREP) window.PREP.open(job, host); return; }
    if (act === "letter") { const job = DATA.jobs.find((x) => x.key === key); if (job && window.CV) window.CV.openLetter(job, host); return; }
    if (act === "note") { const w = host.querySelector(".note-wrap"); w.hidden = !w.hidden; if (!w.hidden) w.querySelector("textarea").focus(); return; }
    setMark(key, act);
  }

  function onNoteInput(e) {
    if (!e.target.classList.contains("note")) return;
    const key = e.target.closest("[data-key]").dataset.key;
    if (e.target.value.trim()) notes[key] = e.target.value; else delete notes[key];
    save(NOTES_KEY, notes);
  }

  function csvCell(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
  function exportCsv() {
    const head = ["Match", "AI fit", "Title", "Company", "Company type", "Industry", "HQ", "Work address", "Mode", "Location", "Region restriction",
      "Salary min VND/mo", "Salary max VND/mo", "Posted", "First seen", "Status", "My mark", "My note", "Apply link", "Sources"];
    const lines = [head.join(",")].concat(lastRows.map((j) => { const c = ci(j); return [j.score, j.ai ? j.ai.fit : "", j.title, j.company, c.type_label,
      (c.industry || []).join("; "), c.hq || "", c.address || "", MODE_LABEL[j.location_info.mode], j.location, j.location_info.region_restricted || "",
      j.salary ? j.salary.min_vnd || "" : "", j.salary ? j.salary.max_vnd || "" : "", j.posted || "", j.first_seen, j.status, marks[j.key] || "",
      notes[j.key] || "", (j.apply_links || [])[0]?.url || j.url, j.sources.join("; ")].map(csvCell).join(","); }));
    download(`jobs-${DATA.today}.csv`, "\ufeff" + lines.join("\n"), "text/csv");
    toast(`Exported ${lastRows.length} jobs`);
  }
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function backup() { download(`job-tracker-marks-${DATA.today}.json`, JSON.stringify({ marks, notes, markDates, applications: window.APPS ? window.APPS.all() : {} }, null, 1), "application/json"); toast("Backup downloaded"); }
  function restore(e) {
    const f = e.target.files[0]; if (!f) return;
    f.text().then((t) => {
      const d = JSON.parse(t);
      marks = Object.assign(marks, d.marks || {}); notes = Object.assign(notes, d.notes || {}); markDates = Object.assign(markDates, d.markDates || {});
      save(MARKS_KEY, marks); save(NOTES_KEY, notes); save(DATES_KEY, markDates);
      if (window.APPS) window.APPS.replace(d.applications);
      render(); toast("Marks and applications restored");
    }).catch(() => toast("That file is not a valid backup"));
    e.target.value = "";
  }

  async function init() {
    try {
      DATA = await (await fetch("data/jobs.json", { cache: "no-cache" })).json();
    } catch (e) {
      $("#updated").textContent = "Could not load the job data. The first daily run may not have finished yet.";
      $("#list").innerHTML = `<div class="empty">Could not load the job data. Check your connection, or wait for the first daily run to finish.</div>`;
      $("#list").removeAttribute("aria-busy");
      return;
    }
    header();
    if (window.ROOTCV) window.ROOTCV.initUi();
    if (window.PROGRESS) window.PROGRESS.initUi();
    if (window.APPS) { window.APPS.migrate(marks, markDates, DATA.jobs); window.APPS.initUi(); window.APPS.loadReplies(); }
    if (!Array.isArray(F.ctypes) || !F.ctypes.length) F.ctypes = ALL_CTYPES;
    syncInputs();
    $("#list").removeAttribute("aria-busy");
    render();
    if (DATA.sources.some((s) => s.status === "error")) $("#sourcesPanel").open = true;
    $("#filters").addEventListener("input", readInputs);
    $("#q").addEventListener("input", () => { clearTimeout(readInputs._t); readInputs._t = setTimeout(readInputs, 250); });
    $("#sort").addEventListener("change", readInputs);
    $$("input[name=layout]").forEach((el) => el.addEventListener("change", readInputs));
    $("#moreTools").addEventListener("click", (e) => { e.stopPropagation(); const p = $("#moreToolsPop"); p.hidden = !p.hidden; $("#moreTools").setAttribute("aria-expanded", !p.hidden); });
    document.addEventListener("click", (e) => { if (!e.target.closest(".menu")) $("#moreToolsPop").hidden = true; });
    $("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(readInputs._t); readInputs(); $("#list").scrollIntoView({ behavior: "smooth", block: "start" }); });
    $("#filters").addEventListener("change", readInputs);
    $("#reset").addEventListener("click", () => applyFilters({}, null));
    $("#list").addEventListener("click", onClick);
    $("#list").addEventListener("input", onNoteInput);
    $("#pager").addEventListener("click", (e) => {
      const b = e.target.closest("[data-page]"); if (!b || b.disabled) return;
      const label = b.getAttribute("aria-label");
      const keep = label === "Next page" || label === "Previous page" ? `#pager [aria-label="${label}"]:not(:disabled)` : "";
      goPage(+b.dataset.page, [keep, '#pager [aria-current="page"]'].filter(Boolean));
    });
    $("#pager").addEventListener("change", (e) => {
      if (e.target.id !== "pageSize") return;
      const first = (page - 1) * pageSize;                  // keep the first visible job on screen
      pageSize = +e.target.value; save(SIZE_KEY, pageSize);
      goPage(Math.floor(first / pageSize) + 1, "#pageSize");
    });
    $("#quick").addEventListener("click", (e) => { const b = e.target.closest("[data-quick]"); if (b) applyFilters(QUICK[b.dataset.quick], b.dataset.quick); });
    $("#stats").addEventListener("click", (e) => {
      const b = e.target.closest("[data-quick]"); if (!b) return;
      if (b.dataset.quick === "applied" && window.APPS) { window.APPS.open(); return; }
      applyFilters(QUICK[b.dataset.quick], b.dataset.quick);
    });
    $("#exportCsv").addEventListener("click", exportCsv);
    $("#backup").addEventListener("click", backup);
    $("#restore").addEventListener("change", restore);
    if (window.CV) { window.CV.initUi(); window.CV.restore(); }
    $("#filtersToggle").addEventListener("click", () => { const open = $("#filters").classList.toggle("open"); $("#filtersToggle").setAttribute("aria-expanded", open); if (open) $("#filters").scrollIntoView({ behavior: "smooth" }); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); $("#q").focus(); }
      if (e.key === "Escape" && document.activeElement === $("#q")) { $("#q").value = ""; readInputs(); $("#q").blur(); }
    });
  }
  init();
})();
