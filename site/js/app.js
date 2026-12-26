(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const S = window.STORE, K = S.K, esc = S.esc, fold = S.fold;
  const FILTER_KEY = "jobtracker.filters.v3", VISIT_KEY = "jobtracker.lastVisit.v1";
  const SIZE_KEY = "jobtracker.pageSize.v1", SIZES = [20, 40, 80];
  let DATA = null, DESCS = null, page = 1, lastRows = [];
  // "Applied" is not a mark: it lives in My applications, so saving or hiding a job can never delete an application.
  let marks = S.read(K.marks), notes = S.read(K.notes), markDates = S.read(K.dates), savedJobs = S.read(K.saved);
  let pageSize = SIZES.includes(+S.load(SIZE_KEY, 20)) ? +S.load(SIZE_KEY, 20) : 20;
  let newSince = "";                                       // jobs first seen after this date are new to you

  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? esc(u) : "#"; }
  function m(v) { return v == null ? "" : (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: v >= 1e8 ? 0 : 1 }) + "M"; }
  function fmtDate(d) {
    if (!d) return "unknown";
    const t = new Date(d.length > 10 ? d : d + "T00:00:00");
    return isNaN(t) ? "unknown" : t.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function ageDays(d) { return d && DATA ? Math.round((new Date(DATA.today) - new Date(d)) / 864e5) : null; }
  function daysAgo(d) { const n = ageDays(d); return n == null ? "" : n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`; }
  /** toast("Hidden", { label: "Undo", action: fn }) shows a button and stays longer. */
  function toast(msg, o = {}) {
    const t = $("#toast");
    if (t._hold > Date.now() && !o.hold) return;            // a "not saved" warning isn't replaced by "Saved"
    t._hold = o.hold ? Date.now() + 4000 : 0;
    t.textContent = msg;
    if (o.action) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = o.label || "Undo";
      b.addEventListener("click", () => { t.classList.remove("show"); o.action(); }); t.append(b);
    }
    t.classList.toggle("has-action", !!o.action);
    t.classList.add("show"); clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("show"), o.ms || (o.action ? 8000 : 2200));
  }
  const MODE_LABEL = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
  const CTYPE = { product: "Product", enterprise: "In-house", outsourcing: "Outsourcing", bpo: "BPO", agency: "Agency", unknown: "Company type unknown" };
  const ci = (j) => j.company_info || { type: "unknown", type_label: "Company type unknown", industry: [] };
  const ATS_SOURCES = ["Greenhouse", "Lever", "Ashby", "Workable", "SmartRecruiters", "Recruitee"];
  const ATS_URL = /greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com|myworkdayjobs\.com|bamboohr\.com|jobs\.personio|teamtailor\.com|breezy\.hr|jazzhr|icims\.com|successfactors|taleo\.net/i;
  // Posted on the company's own hiring (careers) page, not only on a job board
  const isDirect = (j) => j.sources.some((s) => ATS_SOURCES.includes(s)) || (j.apply_links || []).some((l) => ATS_URL.test(l.url || ""));

  // Can someone living in Vietnam take this job? yes = the ad says so, check = it doesn't say, no = other countries only
  function vn(j) {
    const L = j.location_info || {};
    return L.vietnam || (L.region_restricted ? "no" : L.home_city ? "yes" : "check");
  }
  const isNew = (j) => !j.extra && j.status !== "closed" && (newSince ? (j.first_seen || "") > newSince : !!j.new_today);
  const applied = (key) => !!(window.APPS && window.APPS.has(key));

  // ------------------------------------------------------------------ filters
  const ALL_CTYPES = Object.keys(CTYPE), ALL_MODES = Object.keys(MODE_LABEL);
  const DEFAULTS = { q: "", modes: ALL_MODES, view: "active", sort: "score", layout: "cards", minScore: 40, minSalary: 25,
    showNoSalary: true, source: "", postedOn: "", posted: 0, ctypes: ALL_CTYPES, industry: "", region: "", newOnly: false, vnOnly: false, showRestricted: false,
    showClosed: false, hideFlagged: false };
  // Filters are remembered between visits, so anything unreadable falls back to the default.
  function cleanFilters(o) {
    const f = Object.assign({}, DEFAULTS);
    Object.keys(DEFAULTS).forEach((k) => {
      const v = (o || {})[k], d = DEFAULTS[k];
      if (Array.isArray(d)) { if (Array.isArray(v) && v.some((x) => d.includes(x))) f[k] = d.filter((x) => v.includes(x)); }
      else if (typeof v === typeof d) f[k] = v;
    });
    if (!["active", "saved", "applied", "hidden", "all"].includes(f.view)) f.view = "active";
    if (!["score", "score_asc", "posted", "salary", "ai", "company"].includes(f.sort)) f.sort = "score";
    if (f.layout !== "table") f.layout = "cards";
    return f;
  }
  let F = cleanFilters(S.load(FILTER_KEY, {}));

  function syncInputs() {
    $("#q").value = F.q;
    $$("input[name=mode]").forEach((el) => (el.checked = F.modes.includes(el.value)));
    $$("input[name=ctype]").forEach((el) => (el.checked = F.ctypes.includes(el.value)));
    $$("input[name=layout]").forEach((el) => (el.checked = el.value === F.layout));
    $("#view").value = F.view; $("#sort").value = F.sort; $("#minScore").value = F.minScore; $("#minSalary").value = F.minSalary;
    $("#showNoSalary").checked = F.showNoSalary; $("#source").value = F.source; $("#postedOn").value = F.postedOn || ""; $("#posted").value = String(F.posted);
    $("#industry").value = F.industry; $$("input[name=region]").forEach((el) => (el.checked = el.value === (F.region || ""))); $("#newOnly").checked = F.newOnly; $("#vnOnly").checked = F.vnOnly;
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
    F.newOnly = $("#newOnly").checked; F.vnOnly = $("#vnOnly").checked; F.showRestricted = $("#showRestricted").checked;
    F.showClosed = $("#showClosed").checked; F.hideFlagged = $("#hideFlagged").checked;
    $("#scoreVal").textContent = F.minScore; $("#salVal").textContent = F.minSalary + "M";
    S.save(FILTER_KEY, F);
    page = 1;
    render();
  }
  function applyFilters(over) {
    F = Object.assign({}, DEFAULTS, { layout: F.layout, sort: F.sort }, over);
    S.save(FILTER_KEY, F); syncInputs(); page = 1; render();
  }
  const QUICK = {
    top: { minScore: 70 }, new: { newOnly: true }, remote: { modes: ["remote"] }, hcm: { modes: ["hybrid", "onsite"] }, vnyes: { vnOnly: true },
    salary: { showNoSalary: false }, direct: { postedOn: "direct" }, saved: { view: "saved", minScore: 0 }, all: { minScore: 0 },
  };
  const sameFilters = (a, b) => Object.keys(DEFAULTS).every((k) => k === "layout" || k === "sort" || JSON.stringify(a[k]) === JSON.stringify(b[k]));
  const quickFilters = (q) => Object.assign({}, DEFAULTS, QUICK[q]);
  /** How many jobs a tile or button will show: the same rules as the list itself. */
  const countFor = (f) => jobsAll().filter((j) => matches(j, f)).length;

  function topSalary(j) { return j.salary ? (j.salary.max_vnd || j.salary.min_vnd) : null; }

  // Jobs you saved that are no longer in the daily list, or that you added by hand from a link
  function extraJobs() {
    const have = new Set(DATA.jobs.map((j) => j.key));
    return Object.values(savedJobs).filter((r) => marks[r.key] && !have.has(r.key)).map((r) => ({
      key: r.key, title: r.title, company: r.company, location: r.location, url: r.url, apply_links: [{ source: r.source || "link", url: r.url }], sources: [r.source || "Added by you"],
      extra: r.manual ? "manual" : "gone", status: "open", score: null, posted: null, first_seen: r.savedAt.slice(0, 10), salary: null, salary_text: r.salary, matched: [], missing: [], flags: [],
      location_info: { mode: r.mode || "", vietnam: "" },
    }));
  }
  const jobsAll = () => (OTHER ? DATA.jobs : DATA.jobs.concat(extraJobs()));
  const findJob = (key) => DATA.jobs.find((x) => x.key === key) || extraJobs().find((x) => x.key === key);

  function matches(j, f) {
    const mk = marks[j.key], done = applied(j.key), L = j.location_info || {};
    if (f.view === "active" && mk === "hidden") return false;
    if (["saved", "hidden"].includes(f.view) && mk !== f.view) return false;
    if (f.view === "applied" && !done) return false;
    if (j.extra && f.view === "active") return false;
    if (!f.showClosed && j.status === "closed" && !(["saved", "applied"].includes(f.view) && (mk === "saved" || done))) return false;
    if (L.mode && !f.modes.includes(L.mode)) return false;
    if (!f.ctypes.includes(ci(j).type || "unknown")) return false;
    if (f.industry && !(ci(j).industry || []).includes(f.industry)) return false;
    if (f.region && window.APPS && window.APPS.regionOf(j) !== f.region) return false;
    // Ho Chi Minh City jobs are few, so the default score limit doesn't hide them
    if (!j.extra && j.score < f.minScore && !(L.home_city && f.minScore === DEFAULTS.minScore)) return false;
    const top = topSalary(j);
    if (top == null ? !f.showNoSalary && !j.salary_text : top < f.minSalary * 1e6) return false;
    if (f.source && !j.sources.includes(f.source)) return false;
    if (f.postedOn === "direct" && !isDirect(j)) return false;
    if (f.postedOn === "board" && isDirect(j)) return false;
    if (f.posted) { const a = ageDays(j.posted || j.first_seen); if (a == null || a > f.posted) return false; }
    if (f.newOnly && !isNew(j)) return false;
    if (f.hideFlagged && (j.flags || []).some((x) => x.level !== "info")) return false;
    if (f.vnOnly && vn(j) !== "yes") return false;
    if (!f.showRestricted && vn(j) === "no" && f.view === "active") return false;
    const q = fold(f.q).trim();
    if (q) {
      const c = ci(j);
      const hay = fold([j.title, j.company, j.location, c.type_label, (c.industry || []).join(" "), c.hq, c.address,
        (j.matched || []).join(" "), (j.tags || []).join(" "), notes[j.key] || ""].join(" "));
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  }
  function visible() {
    return jobsAll().filter((j) => matches(j, F)).sort((a, b) => {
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
    if (!s) return j.salary_text ? `<span class="sal">${esc(j.salary_text)}</span>` : `<span class="nosal">Salary not listed</span>`;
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

  function vnBadge(j) {
    const L = j.location_info || {}, v = vn(j);
    if (OTHER) return L.region_restricted ? `<span class="badge restricted">${esc(L.region_restricted)}</span>` : L.home_city ? `<span class="badge vn-yes">In the chosen city</span>` : "";
    if (v === "no") return `<span class="badge restricted" title="${esc(L.vn_reason || "Applicants probably must live there")}">Not open to Vietnam${L.region_restricted ? ": " + esc(L.region_restricted) : ""}</span>`;
    if (v === "yes") return `<span class="badge vn-yes" title="${esc(L.vn_reason || "")}">${L.home_city ? "Ho Chi Minh City" : "✓ Open to Vietnam"}</span>`;
    return `<span class="badge vn-check" title="${esc(L.vn_reason || "The ad doesn't say whether people in Vietnam can apply")}">${L.apac_friendly ? "Open to Asia, check Vietnam" : "Vietnam not confirmed"}</span>`;
  }

  function badges(j) {
    const L = j.location_info || {}, out = [];
    if (isNew(j)) out.push(`<span class="badge new">${j.new_today ? "New today" : "New"}</span>`);
    if (j.extra) out.push(`<span class="badge">${j.extra === "manual" ? "Added by you" : "No longer in the daily list"}</span>`);
    if (isDirect(j)) out.push(`<span class="badge direct" title="Posted on the company's own hiring page">Company hiring page</span>`);
    if (j.status === "closed") out.push(`<span class="badge closed">Closed ${j.closed_on ? "· " + fmtDate(j.closed_on) : ""}</span>`);
    if (L.mode) out.push(`<span class="badge ${L.mode}">${MODE_LABEL[L.mode]}</span>`);
    if (!j.extra) out.push(vnBadge(j));
    const c = ci(j);
    if (!j.extra) out.push(`<span class="badge ct ct-${esc(c.type)}" title="${esc(c.type_label)}: ${esc(c.type_reason || "")}">${esc(CTYPE[c.type] || CTYPE.unknown)}</span>`);
    (c.industry || []).slice(0, 1).forEach((x) => out.push(`<span class="badge">${esc(x)}</span>`));
    (j.flags || []).filter((f) => f.level !== "info").forEach((f) => out.push(`<span class="badge flag ${esc(f.level)}" title="${esc(f.detail)}">⚑ ${esc(f.label)}</span>`));
    const mk = marks[j.key];
    if (applied(j.key)) out.push(`<span class="badge mark">✓ Applied · ${new Date(window.APPS.appliedAt(j.key)).toLocaleString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Ho_Chi_Minh" })}</span>`);
    if (mk) out.push(`<span class="badge mark">${{ saved: "★ Saved", hidden: "Not interested" }[mk]}${markDates[j.key] ? " · " + fmtDate(markDates[j.key]) : ""}</span>`);
    return out.join("");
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
  // Rough take-home pay in Vietnam under the 2026 rules (15.5M personal allowance, five tax bands, 10.5% insurance)
  function takeHome(gross) {
    const ins = Math.min(gross, 46.8e6) * 0.095 + Math.min(gross, 99e6) * 0.01;
    let left = Math.max(0, gross - ins - 15.5e6), tax = 0, from = 0;
    [[10e6, .05], [30e6, .1], [60e6, .2], [100e6, .3], [Infinity, .35]].forEach(([to, r]) => { tax += Math.max(0, Math.min(left, to) - from) * r; from = to; });
    return Math.round((gross - ins - tax) / 1e5) * 1e5;
  }
  function netNote(j) {
    const s = j.salary; if (!s || !(window.APPS && window.APPS.regionOf(j) === "vn")) return "";
    const v = [s.min_vnd, s.max_vnd].filter(Boolean).map((x) => m(takeHome(x)));
    return `<div class="muted">Job ads in Vietnam usually show gross pay. If this one does, you'd take home about ${v.join("–")} VND a month (no dependants, 2026 tax rules).</div>`;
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
    if (!s) return j.salary_text ? `<span class="sal">${esc(j.salary_text)}</span>` : `<span class="nosal">Salary not listed</span>`;
    const lo = s.min_vnd, hi = s.max_vnd;
    return `<span class="sal" title="Posted in the job ad${s.currency && s.currency !== "VND" ? `: ${esc(s.currency)} ${esc(s.min ?? "")}–${esc(s.max ?? "")} per ${esc(s.period)}` : ""}">${lo && hi ? `${m(lo)}–${m(hi)}` : hi ? `≤ ${m(hi)}` : `${m(lo)}+`} <span class="unit">VND/mo</span></span>`;
  }

  function markButtons(j) {
    const mk = marks[j.key], done = applied(j.key);
    return `<button type="button" class="btn ghost small ${mk === "saved" ? "on" : ""}" data-act="saved" aria-pressed="${mk === "saved"}">${mk === "saved" ? "★ Saved" : "☆ Save"}</button>
          <button type="button" class="btn ghost small ${done ? "on" : ""}" data-act="applied" title="${done ? "Open it in My applications" : "Add it to My applications"}">${done ? "✓ Applied" : "Applied"}</button>
          <button type="button" class="btn ghost small ${mk === "hidden" ? "on-red" : ""}" data-act="hidden" aria-pressed="${mk === "hidden"}">${mk === "hidden" ? "Undo hide" : "Hide"}</button>`;
  }

  function card(j) {
    const L = j.location_info || {};
    const b = j.breakdown || {};
    const c = ci(j);
    const links = j.apply_links || [{ source: j.sources[0], url: j.url }];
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
      !OTHER && L.vn_reason ? ["Can you apply from Vietnam?", `<b>${{ yes: "Yes", check: "Check first", no: "Probably not" }[vn(j)]}.</b> ${esc(L.vn_reason)}`] : null,
      j.extra ? ["Saved", fmtDate(j.first_seen)] : ["Posted", `${fmtDate(j.posted)} · first seen ${fmtDate(j.first_seen)}`],
      ["Source", j.sources.map(esc).join(", ") + (isDirect(j) ? " · company hiring page" : "")],
      (j.flags || []).length ? ["Red flags", `<span class="flag-list">${j.flags.map((f) => `<span class="flag-item ${esc(f.level)}"><b>⚑ ${esc(f.label)}</b> ${esc(f.detail)}</span>`).join("")}</span>`] : null,
      c.site ? ["Website", `<a href="${safeUrl(c.site)}" target="_blank" rel="noopener">${esc(c.site.replace(/^https?:\/\/(www\.)?/, ""))} ↗</a>`] : null,
    ].filter(Boolean).map(([k, v]) => `<div><span class="k">${k}</span><span class="v">${v}</span></div>`).join("");
    const all = allEstimates(j), ext = (e) => (e.url ? `<a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.source)} ↗</a>` : `<b>${esc(e.source)}</b>`);
    const figures = all.filter((e) => e.type === "estimate"), sites = all.filter((e) => e.type !== "estimate");
    const est = figures.map((e) => `<li><span class="tag estimate">estimate</span> ${esc(e.text)} · ${ext(e)}</li>`).join("")
      + (figures.length ? "" : `<li class="muted">No reliable figure for this kind of job yet.</li>`)
      + `<li class="muted">Look it up: ${sites.map((e) => `<span title="${esc(e.text)}">${ext(e)}</span>`).join(" · ")}</li>`;
    const salFull = j.salary ? `<div>${salaryHtml(j)}</div>${netNote(j)}` : "";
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
        <div class="c-side">${j.score == null ? "" : ring(j.score)}${salaryShort(j)}<span class="posted-ago">${j.extra ? "Saved " + fmtDate(j.first_seen) : j.posted ? "Posted " + daysAgo(j.posted) : "Post date not shown"}</span></div>
      </div>
      ${chips ? `<div class="c-chips">${chips}</div>` : ""}
      <div class="body">
        ${ai}
        <details class="more"><summary>${j.extra ? "Details" : "Company, score breakdown and salary estimates"}</summary>
          <div class="more-body">
            <div class="kv">${kv}</div>
            ${j.extra ? "" : `<div class="bars">${bars.map(([l, v, mx]) => `<div class="bar">${l} ${v ?? 0}/${mx}<i style="--p:${Math.round(100 * (v || 0) / mx)}%"></i></div>`).join("")}</div>`}
            ${b.penalty ? `<div class="breakdown">−${-b.penalty} points: ${esc(b.penalty_reason || "the job title points to a different kind of role")}.</div>` : ""}
            ${b.language ? `<div class="breakdown">−${-b.language} points: the job needs a language that isn't on the CV${b.language_name ? ` (${esc(b.language_name)})` : ""}.</div>` : ""}
            ${missing.length ? `<div class="chips"><span class="lbl">Mentioned in the ad, not in the CV</span>${missing.map((x) => `<span class="chip miss">${esc(x)}</span>`).join("")}</div>` : ""}
            <div>${salFull}<ul class="est-list">${est}</ul></div>
          </div>
        </details>
        <div class="note-wrap" ${note ? "" : "hidden"}><textarea class="note" placeholder="Your notes (saved in this browser)" rows="2">${esc(note)}</textarea></div>
        <div class="actions">
          ${links[0].url ? `<a class="btn primary" href="${safeUrl(links[0].url)}" target="_blank" rel="noopener">${j.extra ? "Open" : "Apply"} ↗</a>` : ""}
          ${links.slice(1).map((l) => `<a class="btn x" href="${safeUrl(l.url)}" target="_blank" rel="noopener">Also on ${esc(l.source)}</a>`).join("")}
          <button type="button" class="btn x" data-act="prep" title="What this company tests, reviews and interview reports">◎ Interview prep</button>
          <button type="button" class="btn x" data-act="tailor" title="Your CV reordered for this job, as a Word file">▤ Tailor CV</button>
          <button type="button" class="btn x" data-act="letter">✉ Cover letter</button>
          <button type="button" class="btn x" data-act="copy" title="Copy the full job description">⧉ Copy ad</button>
          <span class="spacer"></span>
          <span class="mark-btns">${markButtons(j)}</span>
          <button type="button" class="btn ghost small x" data-act="note">✎ Note</button>
          <button type="button" class="btn ghost small more-act" data-act="tools" aria-expanded="false">More ⋯</button>
        </div>
      </div>
    </article>`;
  }

  function table(rows) {
    const tr = rows.map((j) => {
      const s = j.salary; const top = topSalary(j);
      const sal = s ? `${s.min_vnd && s.max_vnd ? m(s.min_vnd) + "–" + m(s.max_vnd) : m(top)} <span class="tag posted">posted</span>` : j.salary_text ? esc(j.salary_text) : `<span class="nosal">Not listed</span>`;
      const url = (j.apply_links || [])[0]?.url || j.url;
      const mk = marks[j.key], c = ci(j), v = OTHER || j.extra ? "" : vn(j);
      return `<tr data-key="${esc(j.key)}"><td class="s ${scoreClass(j.score)}">${j.score ?? "–"}</td>
        <td><a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(j.title)}</a>${isNew(j) ? ' <span class="badge new">New</span>' : ""}${j.status === "closed" ? ' <span class="badge closed">Closed</span>' : ""}${applied(j.key) ? ' <span class="badge mark">✓ Applied</span>' : ""}${mk ? ` <span class="badge mark">${{ saved: "★ Saved", hidden: "Not interested" }[mk]}</span>` : ""}</td>
        <td>${esc(j.company)}<div class="muted">${esc(CTYPE[c.type] || "")}${c.industry && c.industry.length ? " · " + esc(c.industry.slice(0, 2).join(", ")) : ""}</div></td>
        <td>${MODE_LABEL[j.location_info.mode] || ""}${v ? `<div>${vnBadge(j)}</div>` : ""}</td>
        <td>${sal}</td><td>${fmtDate(j.posted)}</td><td>${j.ai ? esc(j.ai.fit) : ""}</td>
        <td><a class="btn primary small" href="${safeUrl(url)}" target="_blank" rel="noopener">Apply</a></td></tr>`;
    }).join("");
    return `<div class="table-scroll jt"><table><thead><tr><th><button class="link-btn th-sort" data-sortscore="1" title="Sort by match score">Match ${F.sort === "score_asc" ? "▲" : F.sort === "score" ? "▼" : "↕"}</button></th><th>Job</th><th>Company</th><th>Where</th><th>Salary (VND/mo)</th><th>Posted</th><th>AI</th><th></th></tr></thead><tbody>${tr}</tbody></table></div>`;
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
    let prev = 0, prevNear = 0;
    [...near].sort((a, b) => a - b).forEach((n) => {
      const far = Math.abs(n - page) === 2 && n !== 1 && n !== pages;
      const wide = n - prev > 1, phone = !far && n - prevNear > 1;
      if (wide || phone) parts.push(`<span class="gap${phone ? "" : " far"}${wide ? "" : " phone"}" aria-hidden="true">…</span>`);
      if (!far) prevNear = n;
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

  function chips() {
    const D = DEFAULTS, out = [], add = (keys, text) => out.push([].concat(keys).join(",") + "|" + text);
    const sel = (id) => { const o = $(id).selectedOptions[0]; return o ? o.textContent.replace(/ \(\d+\)$/, "") : ""; };
    if (F.q) add("q", `Search: ${F.q}`);
    if (F.view !== D.view) add("view", sel("#view"));
    if (F.modes.length !== ALL_MODES.length) add("modes", F.modes.length ? F.modes.map((x) => MODE_LABEL[x]).join(" or ") : "No work mode selected");
    if (F.region) add("region", F.region === "vn" ? "In Vietnam" : "Outside Vietnam");
    if (F.minScore !== D.minScore && F.minScore > 0) add("minScore", `Match ${F.minScore}+`);
    if (F.minSalary !== D.minSalary) add("minSalary", `Salary ${F.minSalary}M+`);
    if (!F.showNoSalary) add("showNoSalary", "Salary listed");
    if (F.posted) add("posted", sel("#posted"));
    if (F.postedOn) add("postedOn", F.postedOn === "direct" ? "Company hiring pages" : "Job boards");
    if (F.source) add("source", F.source);
    if (F.ctypes.length !== ALL_CTYPES.length) add("ctypes", F.ctypes.length === 1 ? CTYPE[F.ctypes[0]] : `${F.ctypes.length} of ${ALL_CTYPES.length} company types`);
    if (F.industry) add("industry", F.industry);
    if (F.newOnly) add("newOnly", "New");
    if (F.vnOnly) add("vnOnly", "Vietnam confirmed");
    if (F.showRestricted) add("showRestricted", "Including jobs not open to Vietnam");
    if (F.showClosed) add("showClosed", "Including closed jobs");
    if (F.hideFlagged) add("hideFlagged", "No red flags");
    const el = $("#activeFilters");
    el.hidden = !out.length;
    el.innerHTML = out.map((x) => { const i = x.indexOf("|"), t = esc(x.slice(i + 1)); return `<button type="button" data-clear="${x.slice(0, i)}" aria-label="Remove filter: ${t}">${t} <span aria-hidden="true">✕</span></button>`; }).join("")
      + (out.length > 1 ? `<button type="button" class="link-btn" data-clear="all">Clear all</button>` : "");
    $("#filtersToggle").textContent = out.length ? `☰ Filters (${out.length})` : "☰ Filters";
  }
  // Say what the filters leave out instead of silently showing fewer jobs than a tile promised
  function countLine(rows, from) {
    const bits = [];
    if (F.view === "active") {
      const more = (over) => countFor(Object.assign({}, F, over)) - rows.length;
      if (!F.showRestricted && !F.vnOnly) { const n = more({ showRestricted: true }); if (n > 0) bits.push(`${n} not open to Vietnam <button type="button" class="link-btn" data-show="restricted">Show</button>`); }
      if (F.minScore > 0) { const n = more({ minScore: 0 }); if (n > 0) bits.push(`${n} under match ${F.minScore} <button type="button" class="link-btn" data-show="low">Show</button>`); }
    }
    const main = rows.length ? `Showing ${from + 1}–${Math.min(from + pageSize, rows.length)} of ${rows.length} jobs` : "No matching jobs";
    $("#count").innerHTML = main + (bits.length ? `<span class="hidden-note"> · Hidden: ${bits.join(", ")}</span>` : "");
  }
  // Open tools (letter, tailored CV, prep) hold text you may have edited, so they're moved aside while the list is redrawn and put back after
  const TOOLS = ".letter, .tailor, .prep", tools = new Map();
  function stash(el) { const k = el.dataset.key, list = [...el.querySelectorAll(TOOLS)]; if (list.length) { tools.set(k, list); list.forEach((x) => x.remove()); } }
  function unstash() { $$("#list .card").forEach((el) => { const list = tools.get(el.dataset.key); if (list) { el.querySelector(".body").append(...list); tools.delete(el.dataset.key); } }); }
  function render() {
    if (!DATA) return;
    $$("#list .card").forEach(stash);
    const rows = visible();
    lastRows = rows;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    page = Math.min(Math.max(1, page), pages);           // stays valid after a job is hidden or a mark changes
    const from = (page - 1) * pageSize;
    countLine(rows, from); chips(); stats();
    if (!rows.length) {
      $("#list").innerHTML = DATA.failed && F.view === "active"
        ? `<div class="empty">Could not load the job list. Check your connection and reload. Your applications, saved jobs and notes still work.</div>`
        : F.view === "saved" ? `<div class="empty">No saved jobs yet. Press <b>☆ Save</b> on a job, or <button type="button" class="link-btn" data-addjob>add one from a link</button>.<br>Saved jobs on another phone or computer? Back up there, then <button type="button" class="link-btn" data-restore>restore the file here</button>.</div>`
        : `<div class="empty">No jobs match these filters.<br>Try lowering the match score, including "Salary not listed", or <button type="button" class="link-btn" id="emptyReset">reset all filters</button>.</div>`;
    } else {
      const slice = rows.slice(from, from + pageSize);
      $("#list").innerHTML = F.layout === "table" ? table(slice) : slice.map(card).join("");
      unstash();
    }
    pager(rows.length, pages);
    $$("#quick button").forEach((b) => { const on = sameFilters(F, quickFilters(b.dataset.quick)); b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); });
  }

  // Something you typed (letter, tailored CV, prep, note) is open inside the list: update only the cards around it.
  const busyCard = () => $$("#list .letter, #list .tailor, #list .prep").some((x) => !x.hidden) || !!(document.activeElement && document.activeElement.closest && document.activeElement.closest("#list textarea"));
  const focusCount = () => $("#count").focus({ preventScroll: true });       // so the keyboard doesn't fall back to the top of the page
  function refreshCard(key) {
    const y = window.scrollY, el = key && $(`#list [data-key="${CSS.escape(key)}"]`), j = findJob(key);
    if (!busyCard()) { const act = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act : ""; render(); window.scrollTo(0, y);
      const again = act && $(`#list [data-key="${CSS.escape(key || "")}"] [data-act="${act}"]`); if (again) again.focus({ preventScroll: true }); else if (act) focusCount(); return; }
    if (el && el.matches(".card")) {
      if (j && matches(j, F)) { el.querySelector(".badges").innerHTML = badges(j); el.querySelector(".mark-btns").innerHTML = markButtons(j); }
      else { stash(el); el.remove(); }
    } else if (key && !el && j && matches(j, F)) { render(); window.scrollTo(0, y); return; }      // Undo brings a hidden job back
    lastRows = visible(); countLine(lastRows, (page - 1) * pageSize); stats();
  }

  function stats() {
    const stat = (n, l, q, col) => `<button type="button" class="stat" data-quick="${q}" style="--c:${col}" title="Show these jobs"><b>${n}</b><span>${l}</span></button>`;
    const newLabel = newSince && DATA.today && ageDays(newSince) > 1 ? `New since ${fmtDate(newSince).replace(/ \d{4}$/, "")}` : "New today";
    $("#stats").innerHTML = [["Open jobs", "all", "var(--accent)"], [newLabel, "new", "var(--sky)"], ["Match 70+", "top", "var(--green)"], ["Ho Chi Minh City", "hcm", "var(--gold)"]]
      .map(([l, q, c]) => stat(countFor(quickFilters(q)), l, q, c)).join("") + stat(window.APPS ? window.APPS.count() : 0, "Applied", "applied", "var(--violet)");
    const nb = $('#quick [data-quick="new"]'); if (nb) nb.textContent = newLabel;
  }

  // ------------------------------------------------------------------ notices above the list
  function notices() {
    const out = [], b = S.backupState();
    if (DATA.generated_at) {
      const h = (Date.now() - new Date(DATA.generated_at)) / 36e5;
      if (h > 30) out.push(`<div class="notice warn"><span><b>This job list is ${h < 48 ? "from yesterday" : Math.floor(h / 24) + " days old"}.</b> The daily update may have failed, or you're offline.</span>
        <button type="button" class="btn small" data-notice="reload">Reload</button>${DATA.repo && DATA.repo !== "owner/repo" ? `<a class="btn small ghost" href="https://github.com/${esc(DATA.repo)}/actions" target="_blank" rel="noopener">See the update runs ↗</a>` : ""}</div>`);
      const bad = (DATA.sources || []).filter((x) => x.status === "error").length, on = (DATA.sources || []).filter((x) => !["blocked", "off"].includes(x.status)).length;
      if (on >= 4 && bad > on / 2) out.push(`<div class="notice warn"><span><b>${bad} of ${on} job sources failed in the last update,</b> so new jobs may be missing today.</span></div>`);
    }
    if (b.due) out.push(`<div class="notice"><span><b>${b.last ? `Your last backup was ${b.days} days ago.` : "You haven't made a backup yet."}</b> Your applications, notes and saved jobs are kept only in this browser. Clearing its data deletes them.</span>
      <button type="button" class="btn small primary" data-notice="backup">Back up now</button><button type="button" class="btn small ghost" data-notice="later">Later</button></div>`);
    $("#notices").innerHTML = out.join("");
  }

  function header() {
    if (DATA.failed) { $("#updated").textContent = "Job list not loaded"; return; }
    const g = new Date(DATA.generated_at.slice(0, 16) + ":00");
    const when = isNaN(g) ? DATA.generated_at.slice(0, 16).replace("T", " ") : `${g.getDate()} ${g.toLocaleString("en-GB", { month: "short" })}, ${DATA.generated_at.slice(11, 16)}`;
    $("#updated").innerHTML = `Updated ${esc(when)}<span class="sub-extra"> · refreshes every morning</span>`;
    $("#updated").title = `Updated ${DATA.generated_at.replace("T", " ").slice(0, 16)} (Vietnam time) · 1 USD = ${DATA.vnd_per_usd.toLocaleString()} VND`;

    const src = DATA.sources;
    const bad = src.filter((s) => !["ok", "off"].includes(s.status));
    $("#sourceSummary").textContent = `${src.length - bad.length} of ${src.length} working` + (bad.length ? ` · ${bad.filter((s) => s.status === "blocked").map((s) => s.name).join(", ")} block bots` : "");
    const label = { ok: "OK", blocked: "Blocked", error: "Error", empty: "No results", off: "Off" };
    $("#sourcesTable").innerHTML = `<thead><tr><th>Source</th><th>Type</th><th>Access method</th><th>Status</th><th>Found</th><th>Kept</th><th>Details</th></tr></thead><tbody>` +
      src.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${esc(s.access)}</td><td><span class="st ${s.status}">${label[s.status] || s.status}</span></td><td>${s.found.toLocaleString()}</td><td>${s.kept}</td><td class="muted">${esc(s.message)}</td></tr>`).join("") + `</tbody>`;
    const d = DATA.dropped || {}, ai = DATA.ai || {};
    const aiNote = ai.status === "off" ? "AI review is off (add a GEMINI_API_KEY secret to turn it on)." : ai.status === "error" ? `AI review problem: ${ai.message}` : `AI review: ${ai.reviewed || 0} new jobs reviewed today${ai.model ? " with " + ai.model : ""}.`;
    $("#droppedNote").textContent = `${DATA.total_found.toLocaleString()} postings collected today. Left out: ${(d.too_old || 0).toLocaleString()} posted more than a month ago, ${(d.not_relevant || 0).toLocaleString()} not related to your experience, ${(d.location || 0).toLocaleString()} on-site outside Ho Chi Minh City, ${d.low_salary || 0} paying under ${m(DATA.min_salary_vnd_month)} VND/month, ${d.low_score || 0} with a very low match score. ${aiNote}`;

    fillOptions();
  }

  function fillOptions() {
    const keep = { source: F.source, industry: F.industry };
    $("#source").innerHTML = `<option value="">All sources</option>`;
    $("#industry").innerHTML = `<option value="">All industries</option>`;
    [...new Set(DATA.jobs.flatMap((j) => j.sources))].sort()
      .forEach((s) => $("#source").insertAdjacentHTML("beforeend", `<option value="${esc(s)}">${esc(s)}</option>`));
    const inds = {};
    DATA.jobs.forEach((j) => (ci(j).industry || []).forEach((x) => (inds[x] = (inds[x] || 0) + 1)));
    Object.entries(inds).sort((a, b) => b[1] - a[1])
      .forEach(([x, n]) => $("#industry").insertAdjacentHTML("beforeend", `<option value="${esc(x)}">${esc(x)} (${n})</option>`));
    // a remembered source or industry that has no jobs today would hide everything without showing why
    ["source", "industry"].forEach((k) => { $("#" + k).value = keep[k]; if ($("#" + k).value !== keep[k]) { F[k] = ""; $("#" + k).value = ""; } });
  }

  // ------------------------------------------------------------------ other CV mode
  let MINE = null, OTHER = null, POOL = null;
  async function loadPool() {
    if (POOL) return POOL;
    try { const r = await fetch("data/pool.json", { cache: "no-cache" }); POOL = r.ok ? await r.json() : null; } catch { POOL = null; }
    return POOL;
  }
  async function description(key) {
    if (!DESCS) { try { const r = await fetch("data/descriptions.json", { cache: "no-cache" }); if (r.ok) DESCS = await r.json(); } catch {} }
    return (DESCS || {})[key] || "";
  }
  function useOther(jobs, other) {
    if (!MINE) MINE = DATA.jobs;
    // letters and prep made with one person's CV must never show up for the next person
    $$('#list [data-key^="p:"]').forEach((el) => el.querySelectorAll(TOOLS).forEach((x) => x.remove()));
    [...tools.keys()].forEach((k) => { if (k.startsWith("p:")) tools.delete(k); });
    OTHER = other;
    DATA.jobs = jobs;
    $("#cvBanner").hidden = false;
    $("#cvBannerText").innerHTML = `<b>Temporary view:</b> jobs matched to <b>${esc(other.name)}</b>'s CV (${jobs.length} jobs from the last 30 days). Cover letters use this CV until you go back. Your own CV profile and the daily research are not changed.`;
    fillOptions();
    applyFilters({});
  }
  function useMine() {
    if (MINE) DATA.jobs = MINE;
    MINE = null; OTHER = null;
    $("#cvBanner").hidden = true;
    fillOptions();
    applyFilters({});
  }
  window.JT = { data: () => DATA, otherCv: () => OTHER, pool: loadPool, useOther, useMine, toast, download, description, job: (k) => (DATA ? findJob(k) : null),
    refresh: (key) => { if (DATA) refreshCard(key); }, backup, chooseRestore: () => $("#restore").click(), saveManual, vn, fmtDate, reload: () => reloadStore(), showSaved: () => applyFilters(QUICK.saved) };

  // ------------------------------------------------------------------ actions
  async function copyDesc(key) {
    const j = findJob(key); if (!j) return;
    const desc = j.desc || (await description(key)) || "(Full description not stored for this job. Open the Apply link to read it.)";
    const text = `${j.title}\n${j.company} · ${j.location} · ${MODE_LABEL[j.location_info.mode] || ""}\n${(j.apply_links || [])[0]?.url || j.url}\n\n${desc}`;
    toast((await S.copy(text)) ? "Job description copied" : "Your browser blocked copying");
  }

  function putMark(key, mark, date) {
    marks = S.mutate(K.marks, (o) => { if (mark) o[key] = mark; else delete o[key]; });
    markDates = S.mutate(K.dates, (o) => { if (mark) o[key] = date || DATA.today; else delete o[key]; });
    if (mark === "saved") {
      const j = findJob(key);
      if (j && !j.extra) savedJobs = S.mutate(K.saved, (o) => { o[key] = snapshot(j); });
    }
    refreshCard(key);
  }
  // A saved job keeps its title and link even after it leaves the daily list
  const snapshot = (j) => ({ key: j.key, title: j.title, company: j.company || "", location: j.location || "", mode: (j.location_info || {}).mode || "", url: ((j.apply_links || [])[0] || {}).url || j.url || "",
    salary: "", source: (j.sources || [])[0] || "", savedAt: new Date().toISOString() });
  function keepSnapshots() {
    const byKey = new Map(DATA.jobs.map((j) => [j.key, j]));
    const lack = Object.keys(marks).filter((k) => marks[k] === "saved" && !savedJobs[k]);
    if (!lack.length || DATA.failed) return;
    savedJobs = S.mutate(K.saved, (o) => lack.forEach((k) => {
      const j = byKey.get(k), [company, title] = k.replace(/^p:/, "").split("|");
      o[k] = j ? snapshot(j) : { key: k, title: title || k, company: title ? company : "", savedAt: new Date().toISOString() };
    }));
  }
  /** "Save a job" form: a job found anywhere on the web. */
  function saveManual(r) {
    const key = "s:" + Date.now();
    savedJobs = S.mutate(K.saved, (o) => { o[key] = Object.assign({ key, manual: true, savedAt: new Date().toISOString() }, r); });
    marks = S.mutate(K.marks, (o) => { o[key] = "saved"; });
    markDates = S.mutate(K.dates, (o) => { o[key] = new Date().toISOString().slice(0, 10); });
    return key;
  }

  function setMark(key, act) {
    if (act === "applied") {
      if (!window.APPS) return;
      if (applied(key)) { window.APPS.open(key); return; }
      const job = findJob(key); if (!job) return;
      window.APPS.add(job); refreshCard(key);
      toast("Added to My applications", { label: "Undo", action: () => { window.APPS.remove(key); refreshCard(key); } });
      return;
    }
    const was = marks[key], date = markDates[key], on = was !== act;
    putMark(key, on ? act : null);
    if (on && act === "saved") toast("Saved");
    else toast(on ? "Hidden" : act === "saved" ? "Removed from Saved" : "Back in your list", { label: "Undo", action: () => putMark(key, was, date) });
  }

  function onClick(e) {
    if (e.target.closest("[data-sortscore]")) { $("#sort").value = F.sort === "score" ? "score_asc" : "score"; readInputs(); return; }
    const comp = e.target.closest("[data-company]");
    if (comp) { $("#q").value = comp.dataset.company; readInputs(); $(".results").scrollIntoView({ behavior: "smooth" }); return; }
    const ind = e.target.closest("[data-ind]");
    if (ind) { $("#industry").value = ind.dataset.ind; readInputs(); return; }
    if (e.target.id === "emptyReset") { applyFilters({}); return; }
    if (e.target.closest("[data-restore]")) { $("#restore").click(); return; }
    if (e.target.closest("[data-addjob]")) { window.ADDJOB.open(); return; }
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const host = btn.closest("[data-key]");
    const key = host.dataset.key;
    const act = btn.dataset.act;
    if (act === "copy") return copyDesc(key);
    if (act === "tailor") { const job = findJob(key); if (job && window.TAILOR) window.TAILOR.open(job, host); return; }
    if (act === "prep") { const job = findJob(key); if (job && window.PREP) window.PREP.open(job, host); return; }
    if (act === "letter") { const job = findJob(key); if (job && window.CV) window.CV.openLetter(job, host); return; }
    if (act === "note") { const w = host.querySelector(".note-wrap"); w.hidden = !w.hidden; if (!w.hidden) w.querySelector("textarea").focus(); return; }
    if (act === "tools") { const open = btn.closest(".actions").classList.toggle("open"); btn.setAttribute("aria-expanded", open); btn.textContent = open ? "Less" : "More ⋯"; return; }
    setMark(key, act);
  }

  function onNoteInput(e) {
    if (!e.target.classList.contains("note")) return;
    const key = e.target.closest("[data-key]").dataset.key;
    notes = S.mutate(K.notes, (o) => { if (e.target.value.trim()) o[key] = e.target.value; else delete o[key]; });
  }

  function exportCsv() {
    const head = ["Match", "AI fit", "Title", "Company", "Company type", "Industry", "HQ", "Work address", "Mode", "Location", "Region restriction",
      "Salary min VND/mo", "Salary max VND/mo", "Posted", "First seen", "Status", "Open to Vietnam", "My mark", "My note", "Apply link", "Sources"];
    const lines = [head.join(",")].concat(lastRows.map((j) => { const c = ci(j); return [j.score, j.ai ? j.ai.fit : "", j.title, j.company, c.type_label,
      (c.industry || []).join("; "), c.hq || "", c.address || "", MODE_LABEL[j.location_info.mode], j.location, j.location_info.region_restricted || "",
      j.salary ? j.salary.min_vnd || "" : "", j.salary ? j.salary.max_vnd || "" : "", j.posted || "", j.first_seen, j.status, { yes: "Yes", check: "Check", no: "No" }[vn(j)], [applied(j.key) ? "applied" : "", marks[j.key] || ""].filter(Boolean).join(", "),
      notes[j.key] || "", (j.apply_links || [])[0]?.url || j.url, j.sources.join("; ")].map(S.csvCell).join(","); }));
    download(`jobs-${DATA.today}.csv`, "\ufeff" + lines.join("\n"), "text/csv");
    toast(`Exported ${lastRows.length} jobs`);
  }
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function backup() {
    download(`job-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(S.backupData(), null, 1), "application/json");
    S.noteBackup(); notices(); if (window.APPS) window.APPS.render();
    toast("Backup downloaded. Keep it somewhere safe, such as your cloud drive.", { ms: 5000 });
  }
  function reloadStore() {
    marks = S.read(K.marks); notes = S.read(K.notes); markDates = S.read(K.dates); savedJobs = S.read(K.saved);
    if (window.APPS) window.APPS.reload();
    if (window.CONTACTS) window.CONTACTS.render();
    if (window.PROGRESS) window.PROGRESS.reload();
    if (busyCard()) $$("#list .card").forEach((c) => refreshCard(c.dataset.key)); else { const y = window.scrollY; render(); window.scrollTo(0, y); }
  }
  async function restore(e) {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = S.restore(await f.text());
      if (window.APPS && !DATA.failed) window.APPS.migrate(DATA.jobs);
      reloadStore(); notices();
      const n = Object.values(r.count).reduce((a, b) => a + b, 0), c = r.count;
      const parts = [[c.applications, "application"], [c.marks, "mark"], [c.notes, "note"], [c.contacts, "contact"]].filter(([x]) => x).map(([x, w]) => `${x} ${w}${x === 1 ? "" : "s"}`);
      toast((n ? `Restored ${parts.join(", ") || n + " items"}.` : "Everything in that backup is already here.") + (r.skipped ? ` ${r.skipped} damaged record${r.skipped === 1 ? " was" : "s were"} skipped.` : ""),
        n ? { label: "Undo", action: () => { r.undo(); reloadStore(); }, ms: 12000 } : { ms: 5000 });
    } catch (err) { toast(err.message, { ms: 5000 }); }
    e.target.value = "";
  }
  // Remember which day's list you last looked at, so "new" means new to you and not only new today
  function noteVisit() {
    if (DATA.failed || !DATA.today) return;
    const v = S.load(VISIT_KEY, null) || {}, ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
    if (ok(v.today) && v.today < DATA.today) { newSince = v.today; S.save(VISIT_KEY, { today: DATA.today, prev: v.today }); }
    else if (ok(v.today) && v.today === DATA.today) newSince = ok(v.prev) ? v.prev : "";
    else S.save(VISIT_KEY, { today: DATA.today, prev: "" });
  }

  async function init() {
    try {
      const r = await fetch("data/jobs.json", { cache: "no-cache" });
      if (!r.ok) throw new Error(r.status);
      DATA = Object.assign({ sources: [], today: new Date().toISOString().slice(0, 10), generated_at: "", vnd_per_usd: 0, total_found: 0, dropped: {} }, await r.json());
      if (!Array.isArray(DATA.jobs)) throw new Error("no jobs");
    } catch {
      // The rest of the app (applications, notes, CV tools, backup) still works without the job list.
      DATA = { failed: true, jobs: [], sources: [], today: new Date().toISOString().slice(0, 10), generated_at: "", vnd_per_usd: 0, dropped: {} };
    }
    noteVisit();
    header();
    if (window.ROOTCV) window.ROOTCV.initUi();
    if (window.PROGRESS) window.PROGRESS.initUi();
    if (window.APPS) { if (!DATA.failed) window.APPS.migrate(DATA.jobs); marks = S.read(K.marks); window.APPS.initUi(); window.APPS.loadReplies(); }
    if (window.CONTACTS) window.CONTACTS.initUi();
    keepSnapshots();
    syncInputs();
    $("#list").removeAttribute("aria-busy");
    notices(); render();
    if (DATA.sources.some((s) => s.status === "error")) $("#sourcesPanel").open = true;
    $("#filters").addEventListener("input", readInputs);
    $("#activeFilters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-clear]"); if (!b) return;
      if (b.dataset.clear === "all") { applyFilters({}); focusCount(); return; }
      const o = {}; b.dataset.clear.split(",").forEach((k) => (o[k] = DEFAULTS[k]));
      if (F.view === "saved" && o.view) o.minScore = DEFAULTS.minScore;
      applyFilters(Object.assign({}, F, o)); focusCount();
    });
    $("#count").addEventListener("click", (e) => { const b = e.target.closest("[data-show]"); if (b) { applyFilters(Object.assign({}, F, b.dataset.show === "low" ? { minScore: 0 } : { showRestricted: true })); focusCount(); } });
    $("#notices").addEventListener("click", (e) => {
      const b = e.target.closest("[data-notice]"); if (!b) return;
      if (b.dataset.notice === "reload") location.reload();
      if (b.dataset.notice === "backup") backup();
      if (b.dataset.notice === "later") { S.snoozeBackup(); notices(); }
    });
    S.onOther([K.marks, K.notes, K.dates, K.apps, K.saved, K.contacts, K.plan], reloadStore);
    $("#q").addEventListener("input", () => { clearTimeout(readInputs._t); readInputs._t = setTimeout(readInputs, 250); });
    $("#sort").addEventListener("change", readInputs);
    $$("input[name=layout]").forEach((el) => el.addEventListener("change", readInputs));
    $("#moreTools").addEventListener("click", (e) => { e.stopPropagation(); const p = $("#moreToolsPop"); p.hidden = !p.hidden; $("#moreTools").setAttribute("aria-expanded", !p.hidden); });
    document.addEventListener("click", (e) => { if (!e.target.closest(".menu")) { $("#moreToolsPop").hidden = true; $("#moreTools").setAttribute("aria-expanded", "false"); } });
    $("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(readInputs._t); readInputs(); $("#list").scrollIntoView({ behavior: "smooth", block: "start" }); });
    $("#filters").addEventListener("change", readInputs);
    $("#reset").addEventListener("click", () => applyFilters({}));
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
      pageSize = +e.target.value; S.save(SIZE_KEY, pageSize);
      goPage(Math.floor(first / pageSize) + 1, "#pageSize");
    });
    $("#quick").addEventListener("click", (e) => { const b = e.target.closest("[data-quick]"); if (b) applyFilters(b.classList.contains("active") ? {} : QUICK[b.dataset.quick]); });
    $("#stats").addEventListener("click", (e) => {
      const b = e.target.closest("[data-quick]"); if (!b) return;
      if (b.dataset.quick === "applied" && window.APPS) { window.APPS.open(); return; }
      applyFilters(QUICK[b.dataset.quick]);
      $(".results").scrollIntoView({ behavior: "smooth" });
    });
    $("#exportCsv").addEventListener("click", exportCsv);
    $("#backup").addEventListener("click", backup);
    $("#restore").addEventListener("change", restore);
    $("#restoreBtn").addEventListener("click", () => { $("#moreToolsPop").hidden = true; $("#restore").click(); });
    if (window.CV) { window.CV.initUi(); }
    if (window.ADDJOB) window.ADDJOB.initUi();
    $("#filtersToggle").addEventListener("click", () => { const open = $("#filters").classList.toggle("open"); $("#filtersToggle").setAttribute("aria-expanded", open); if (open) $("#filters").scrollIntoView({ behavior: "smooth" }); });
    document.addEventListener("keydown", (e) => {
      const el = document.activeElement || document.body;
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !/input|textarea|select/i.test(el.tagName) && !el.isContentEditable) { e.preventDefault(); $("#q").focus(); }
      if (e.key === "Escape" && document.activeElement === $("#q")) { $("#q").value = ""; readInputs(); $("#q").blur(); }
    });
  }
  init();
})();
