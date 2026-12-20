(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const MARKS_KEY = "jobtracker.marks.v1";
  const FILTER_KEY = "jobtracker.filters.v1";
  let DATA = null, DESCS = null;
  let marks = load(MARKS_KEY, {});

  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? esc(u) : "#"; }
  function m(v) { return v == null ? "" : (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: v >= 1e8 ? 0 : 1 }) + "M"; }
  function fmtDate(d) {
    if (!d) return "unknown";
    const dt = new Date(d + "T00:00:00");
    return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function daysAgo(d) {
    if (!d || !DATA) return "";
    const n = Math.round((new Date(DATA.today) - new Date(d)) / 864e5);
    return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
  }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 1800); }

  // ------------------------------------------------------------------ filters
  const DEFAULTS = { q: "", modes: ["remote", "hybrid", "onsite"], view: "active", sort: "score", layout: "cards", minScore: 40, minSalary: 25,
    showNoSalary: true, source: "", newOnly: false, apacOnly: false, showRestricted: false, showClosed: false };
  let F = Object.assign({}, DEFAULTS, load(FILTER_KEY, {}));

  function syncInputs() {
    $("#q").value = F.q;
    document.querySelectorAll("input[name=mode]").forEach((el) => (el.checked = F.modes.includes(el.value)));
    document.querySelectorAll("input[name=layout]").forEach((el) => (el.checked = el.value === F.layout));
    $("#view").value = F.view; $("#sort").value = F.sort; $("#minScore").value = F.minScore; $("#minSalary").value = F.minSalary;
    $("#showNoSalary").checked = F.showNoSalary; $("#source").value = F.source; $("#newOnly").checked = F.newOnly;
    $("#apacOnly").checked = F.apacOnly; $("#showRestricted").checked = F.showRestricted; $("#showClosed").checked = F.showClosed;
    $("#scoreVal").textContent = F.minScore; $("#salVal").textContent = F.minSalary + "M";
  }
  function readInputs() {
    F.q = $("#q").value.trim();
    F.modes = [...document.querySelectorAll("input[name=mode]:checked")].map((e) => e.value);
    F.layout = (document.querySelector("input[name=layout]:checked") || {}).value || "cards";
    F.view = $("#view").value; F.sort = $("#sort").value; F.minScore = +$("#minScore").value; F.minSalary = +$("#minSalary").value;
    F.showNoSalary = $("#showNoSalary").checked; F.source = $("#source").value; F.newOnly = $("#newOnly").checked;
    F.apacOnly = $("#apacOnly").checked; F.showRestricted = $("#showRestricted").checked; F.showClosed = $("#showClosed").checked;
    $("#scoreVal").textContent = F.minScore; $("#salVal").textContent = F.minSalary + "M";
    save(FILTER_KEY, F);
    render();
  }

  function topSalary(j) { return j.salary ? (j.salary.max_vnd || j.salary.min_vnd) : null; }

  function visible() {
    const q = F.q.toLowerCase();
    return DATA.jobs.filter((j) => {
      const mk = marks[j.key];
      if (F.view === "active" && mk === "hidden") return false;
      if (["saved", "applied", "hidden"].includes(F.view) && mk !== F.view) return false;
      if (!F.showClosed && j.status === "closed" && !(mk === "saved" || mk === "applied")) return false;
      if (!F.modes.includes(j.location_info.mode)) return false;
      if (j.score < F.minScore) return false;
      const top = topSalary(j);
      if (top == null ? !F.showNoSalary : top < F.minSalary * 1e6) return false;
      if (F.source && !j.sources.includes(F.source)) return false;
      if (F.newOnly && !j.new_today) return false;
      if (F.apacOnly && !(j.location_info.apac_friendly || j.location_info.home_city)) return false;
      if (!F.showRestricted && j.location_info.region_restricted) return false;
      if (q) {
        const hay = [j.title, j.company, j.location, (j.matched || []).join(" "), (j.tags || []).join(" ")].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      if (F.sort === "posted") return (b.posted || b.first_seen || "").localeCompare(a.posted || a.first_seen || "") || b.score - a.score;
      if (F.sort === "salary") return (topSalary(b) || 0) - (topSalary(a) || 0) || b.score - a.score;
      if (F.sort === "ai") return ((b.ai || {}).fit ?? -1) - ((a.ai || {}).fit ?? -1) || b.score - a.score;
      return (a.status === "closed") - (b.status === "closed") || b.score - a.score || (b.posted || "").localeCompare(a.posted || "");
    });
  }

  // ------------------------------------------------------------------ rendering
  function scoreClass(s) { return s >= 70 ? "hi" : s >= 50 ? "mid" : "lo"; }
  const MODE_LABEL = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };

  function salaryHtml(j) {
    const s = j.salary;
    if (!s) return `<span class="nosal">Salary not listed</span>`;
    const lo = s.min_vnd, hi = s.max_vnd;
    const vnd = lo && hi ? `${m(lo)}–${m(hi)}` : hi ? `up to ${m(hi)}` : `from ${m(lo)}`;
    let orig = "";
    if (s.currency && s.currency !== "VND") {
      const n = (v) => v == null ? "" : Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
      const per = { hour: "hour", day: "day", week: "week", biweek: "2 weeks", month: "month", year: "year" }[s.period] || s.period;
      orig = ` <span class="breakdown">(${esc(s.currency)} ${n(s.min)}${s.min && s.max ? "–" : ""}${n(s.max)} per ${esc(per)})</span>`;
    }
    return `<span class="tag posted">posted</span> <b>${vnd} VND/month</b>${orig}`;
  }

  function badges(j) {
    const L = j.location_info, out = [];
    if (j.new_today) out.push(`<span class="badge new">New today</span>`);
    if (j.status === "closed") out.push(`<span class="badge closed">Closed ${j.closed_on ? "· " + fmtDate(j.closed_on) : ""}</span>`);
    out.push(`<span class="badge ${L.mode}">${MODE_LABEL[L.mode]}</span>`);
    if (L.home_city) out.push(`<span class="badge apac">Ho Chi Minh City</span>`);
    else if (L.apac_friendly && !L.region_restricted) out.push(`<span class="badge apac">APAC-friendly</span>`);
    if (L.region_restricted) out.push(`<span class="badge restricted">${esc(L.region_restricted)}</span>`);
    const mk = marks[j.key];
    if (mk) out.push(`<span class="badge mark">${{ saved: "★ Saved", applied: "✓ Applied", hidden: "Not interested" }[mk]}</span>`);
    return out.join("");
  }

  function estimatesHtml(j) {
    const items = (j.estimates || []).map((e) => {
      const link = e.url ? `<a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(e.source)}</a>` : esc(e.source);
      if (e.type === "estimate") return `<li><span class="tag estimate">estimate</span> ${esc(e.text)} · ${link}</li>`;
      return `<li><span class="tag estimate">estimate</span> ${link}: ${esc(e.text)}</li>`;
    });
    return `<details class="est"><summary>Salary estimates (${items.length} sources)</summary><ul>${items.join("")}</ul></details>`;
  }

  function card(j) {
    const b = j.breakdown || {};
    const links = j.apply_links || [{ source: j.sources[0], url: j.url }];
    const apply = links.map((l, i) => `<a class="btn ${i === 0 ? "primary" : ""}" href="${safeUrl(l.url)}" target="_blank" rel="noopener">${i === 0 ? "Apply" : "Also on " + esc(l.source)}</a>`).join("");
    const mk = marks[j.key];
    const ai = j.ai ? `<div class="ai"><b>AI fit ${esc(j.ai.fit)}</b> · ${esc(j.ai.verdict)}${j.ai.gaps && !/^none/i.test(j.ai.gaps) ? ` <span class="breakdown">Gaps: ${esc(j.ai.gaps)}</span>` : ""}</div>` : "";
    const matched = (j.matched || []).map((x) => `<span class="chip">${esc(x)}</span>`).join("");
    const missing = (j.missing || []).map((x) => `<span class="chip miss">${esc(x)}</span>`).join("");
    return `<article class="card ${j.status === "closed" ? "closed" : ""}" data-key="${esc(j.key)}">
      <div class="score-wrap"><div class="score ${scoreClass(j.score)}" title="Match score">${j.score}</div><div class="score-cap">match</div></div>
      <div>
        <h2 class="title"><a href="${safeUrl(links[0].url)}" target="_blank" rel="noopener">${esc(j.title)}</a></h2>
        <div class="co">${esc(j.company || "Company not shown")} · ${esc(j.location || "")}</div>
        <div class="badges">${badges(j)}</div>
      </div>
      <div class="body">
        <div class="meta"><span>Posted: <b>${fmtDate(j.posted)}</b>${j.posted ? " (" + daysAgo(j.posted) + ")" : ""}</span>
          <span>First seen: ${fmtDate(j.first_seen)}</span><span>Source: ${j.sources.map(esc).join(", ")}</span><span>${esc(j.family)}</span></div>
        <div class="salary">${salaryHtml(j)}</div>
        ${matched ? `<div class="chips"><span class="lbl">Matches your CV:</span>${matched}</div>` : ""}
        ${missing ? `<div class="chips"><span class="lbl">You may be missing:</span>${missing}</div>` : ""}
        <div class="breakdown">Score: skills ${b.skills ?? "?"}/60 · role ${b.role ?? "?"}/25 · level ${b.level ?? "?"}/8 · location ${b.location ?? "?"}/7</div>
        ${ai}
        ${estimatesHtml(j)}
        <div class="actions">${apply}
          <button class="btn" data-act="copy">Copy job description</button>
          <button class="btn ${mk === "saved" ? "on" : ""}" data-act="saved">${mk === "saved" ? "★ Saved" : "☆ Save"}</button>
          <button class="btn ${mk === "applied" ? "on" : ""}" data-act="applied">${mk === "applied" ? "✓ Applied" : "Mark applied"}</button>
          <button class="btn ${mk === "hidden" ? "on-red" : ""}" data-act="hidden">${mk === "hidden" ? "Undo not interested" : "Not interested"}</button>
        </div>
      </div>
    </article>`;
  }

  function table(rows) {
    const tr = rows.map((j) => {
      const s = j.salary; const top = topSalary(j);
      const sal = s ? `${s.min_vnd && s.max_vnd ? m(s.min_vnd) + "–" + m(s.max_vnd) : m(top)} <span class="tag posted">posted</span>` : `<span class="nosal">Salary not listed</span>`;
      const url = (j.apply_links || [])[0]?.url || j.url;
      const mk = marks[j.key];
      return `<tr data-key="${esc(j.key)}"><td class="s" style="color:var(--${j.score >= 70 ? "green" : j.score >= 50 ? "amber" : "muted"})">${j.score}</td>
        <td><a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(j.title)}</a>${j.new_today ? ' <span class="badge new">New today</span>' : ""}${j.status === "closed" ? ' <span class="badge closed">Closed</span>' : ""}${mk ? ` <span class="badge mark">${{ saved: "★", applied: "✓ Applied", hidden: "✕" }[mk]}</span>` : ""}</td>
        <td>${esc(j.company)}</td><td>${MODE_LABEL[j.location_info.mode]}${j.location_info.region_restricted ? ' <span class="badge restricted">' + esc(j.location_info.region_restricted) + "</span>" : ""}</td>
        <td>${sal}</td><td>${fmtDate(j.posted)}</td><td>${j.ai ? esc(j.ai.fit) : ""}</td>
        <td><a class="btn primary" href="${safeUrl(url)}" target="_blank" rel="noopener">Apply</a></td></tr>`;
    }).join("");
    return `<div class="table-scroll jt"><table><thead><tr><th>Match</th><th>Job</th><th>Company</th><th>Mode</th><th>Salary (VND/month)</th><th>Posted</th><th>AI fit</th><th></th></tr></thead><tbody>${tr}</tbody></table></div>`;
  }

  function render() {
    const rows = visible();
    $("#count").textContent = `Showing ${rows.length} of ${DATA.jobs.length} jobs`;
    if (!rows.length) { $("#list").innerHTML = `<div class="empty">No jobs match these filters. Try lowering the match score or including "Salary not listed".</div>`; return; }
    $("#list").innerHTML = F.layout === "table" ? table(rows) : rows.map(card).join("");
  }

  function header() {
    const open = DATA.jobs.filter((j) => j.status === "open");
    const newT = open.filter((j) => j.new_today).length;
    $("#updated").textContent = `Updated ${DATA.generated_at.replace("T", " ")} (Vietnam time) · 1 USD = ${DATA.vnd_per_usd.toLocaleString()} VND · rates: ${DATA.rates_source.split(",")[0]}`;
    const stat = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
    $("#stats").innerHTML = stat(open.length, "open jobs") + stat(newT, "new today") +
      stat(open.filter((j) => j.score >= 70).length, "score 70+") + stat(open.filter((j) => j.location_info.mode === "remote" && !j.location_info.region_restricted).length, "remote, open to you");

    const S = DATA.sources;
    const bad = S.filter((s) => s.status !== "ok");
    $("#sourceSummary").textContent = `${S.length - bad.length} of ${S.length} sources OK` + (bad.length ? ` · problems: ${bad.map((s) => s.name + " (" + s.status + ")").join(", ")}` : "");
    if (bad.some((s) => s.status === "blocked")) $("#sourcesPanel").open = true;
    const label = { ok: "OK", blocked: "Blocked", error: "Error", empty: "No results" };
    $("#sourcesTable").innerHTML = `<thead><tr><th>Source</th><th>Type</th><th>Access method</th><th>Status</th><th>Found</th><th>Kept</th><th>Details</th></tr></thead><tbody>` +
      S.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${esc(s.access)}</td><td><span class="st ${s.status}">${label[s.status] || s.status}</span></td><td>${s.found}</td><td>${s.kept}</td><td>${esc(s.message)}</td></tr>`).join("") + `</tbody>`;
    const d = DATA.dropped || {};
    const ai = DATA.ai || {};
    const aiNote = ai.status === "off" ? "AI review is off (add a GEMINI_API_KEY secret to turn it on)." : ai.status === "error" ? `AI review error: ${ai.message}` : `AI review: ${ai.reviewed || 0} new jobs reviewed today${ai.model ? " with " + ai.model : ""}.`;
    $("#droppedNote").textContent = `${DATA.total_found} postings collected today. Left out: ${d.not_relevant || 0} not related to your experience, ${d.location || 0} on-site outside Ho Chi Minh City, ${d.low_salary || 0} paying under ${m(DATA.min_salary_vnd_month)} VND/month, ${d.low_score || 0} with a very low match score. ${aiNote}`;

    const sel = $("#source");
    [...new Set(DATA.jobs.flatMap((j) => j.sources))].sort().forEach((s) => { const o = document.createElement("option"); o.value = s; o.textContent = s; sel.appendChild(o); });
  }

  async function copyDesc(key) {
    const j = DATA.jobs.find((x) => x.key === key);
    if (!DESCS) { try { DESCS = await (await fetch("data/descriptions.json", { cache: "no-cache" })).json(); } catch { DESCS = {}; } }
    const desc = DESCS[key] || "(Full description not stored for this job. Open the Apply link to read it.)";
    const text = `${j.title}\n${j.company} · ${j.location} · ${MODE_LABEL[j.location_info.mode]}\n${(j.apply_links || [])[0]?.url || j.url}\n\n${desc}`;
    try { await navigator.clipboard.writeText(text); }
    catch { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    toast("Job description copied");
  }

  function onClick(e) {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const key = btn.closest("[data-key]").dataset.key;
    const act = btn.dataset.act;
    if (act === "copy") return copyDesc(key);
    marks[key] = marks[key] === act ? undefined : act;
    if (!marks[key]) delete marks[key];
    save(MARKS_KEY, marks);
    toast(marks[key] ? { saved: "Saved", applied: "Marked as applied", hidden: "Hidden (see the Not interested view)" }[act] : "Mark removed");
    render();
  }

  async function init() {
    try {
      DATA = await (await fetch("data/jobs.json", { cache: "no-cache" })).json();
    } catch (e) {
      $("#updated").textContent = "Could not load data/jobs.json. The first daily run may not have finished yet.";
      return;
    }
    header();
    syncInputs();
    render();
    document.querySelector(".filters").addEventListener("input", readInputs);
    document.querySelector(".filters").addEventListener("change", readInputs);
    $("#reset").addEventListener("click", () => { F = Object.assign({}, DEFAULTS); save(FILTER_KEY, F); syncInputs(); render(); });
    $("#list").addEventListener("click", onClick);
  }
  init();
})();
