/* Progress panel: weekly application summary and a skill-gap learning plan. */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PLAN_KEY = "jobtracker.learnplan.v1";
  const S = window.STORE;
  let plan = S.read(PLAN_KEY);

  function weekStart(d) { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - day); return x; }

  function weekly() {
    const every = Object.values(window.APPS ? window.APPS.all() : {}), apps = every.filter((a) => !a.dateUnknown);
    const jobs = (window.JT.data() || {}).jobs || [];
    const byKey = Object.fromEntries(jobs.map((j) => [j.key, j]));
    const status = (a) => window.APPS.statusOf ? window.APPS.statusOf(a) : (a.status || "applied");
    const replied = (a) => window.APPS.isReply(status(a));
    const now = new Date(), w0 = weekStart(now), w1 = new Date(w0 - 7 * 864e5);
    const thisW = apps.filter((a) => new Date(a.appliedAt) >= w0), lastW = apps.filter((a) => new Date(a.appliedAt) >= w1 && new Date(a.appliedAt) < w0);
    const rate = (arr) => (arr.length ? Math.round((100 * arr.filter(replied).length) / arr.length) : 0);
    // which kinds of jobs get replies
    const groups = {};
    const add = (dim, k, a) => { if (!k) return; const g = (groups[dim] = groups[dim] || {}); g[k] = g[k] || { n: 0, r: 0 }; g[k].n++; if (replied(a)) g[k].r++; };
    apps.forEach((a) => {
      const j = byKey[a.key] || {};
      add("Region", a.region === "vn" ? "In Vietnam" : "Outside Vietnam", a);
      add("Work mode", ({ remote: "Remote", hybrid: "Hybrid", onsite: "On-site" })[a.mode], a);
      add("Company type", (j.company_info || {}).type_label || a.ctype, a);
      add("Role type", j.family || a.family, a);
      add("Where you found it", (j.sources || [])[0] || a.source || (a.manual ? "Added by hand" : ""), a);
    });
    const weeks = [];
    for (let i = 7; i >= 0; i--) { const s = new Date(w0 - i * 7 * 864e5), e = new Date(+s + 7 * 864e5); weeks.push([s, apps.filter((a) => new Date(a.appliedAt) >= s && new Date(a.appliedAt) < e).length]); }
    const max = Math.max(1, ...weeks.map((w) => w[1]));
    const tile = (n, l, sub) => `<div class="as-item"><b>${n}</b><span>${l}</span>${sub ? `<span class="muted small">${sub}</span>` : ""}</div>`;
    const diff = thisW.length - lastW.length;
    return `<div class="apps-summary">
        ${tile(thisW.length, "Applied this week", `${diff >= 0 ? "+" : ""}${diff} vs last week`)}
        ${tile(lastW.length, "Last week", "")}
        ${tile(every.length, "Applied in total", apps.length < every.length ? `${every.length - apps.length} without a date` : "")}
        ${tile(apps.length ? rate(apps) + "%" : "–", "Reply rate", `${apps.filter(replied).length} of ${apps.length} replied`)}
        ${tile(apps.filter((a) => ["interview", "assessment"].includes(status(a))).length, "Interviews / tests", "")}
        ${tile(window.APPS && window.APPS.followUps ? window.APPS.followUps().length : 0, "Need a follow-up", "")}
      </div>
      <div class="pg-grid">
        <div><h4>Applications per week</h4><div class="wk-chart">${weeks.map(([s, n]) => `<div class="wk"><span class="wk-bar" style="height:${Math.round((n / max) * 100)}%" title="${n} applied"></span><b>${n}</b><span>${s.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></div>`).join("")}</div></div>
        <div><h4>What gets replies</h4>${Object.keys(groups).length ? Object.entries(groups).map(([dim, g]) => `<div class="rr"><span class="k">${esc(dim)}</span>${Object.entries(g).sort((a, b) => b[1].n - a[1].n).map(([k, v]) =>
          `<div class="rr-row"><span>${esc(k)}</span><span class="rr-bar"><i style="width:${Math.round((100 * v.r) / v.n)}%"></i></span><span class="muted small">${v.r}/${v.n} replied</span></div>`).join("")}</div>`).join("")
          : `<p class="muted">Mark jobs as Applied and this fills in.</p>`}</div>
      </div>`;
  }

  const HPW_KEY = "jobtracker.learnHours.v1";
  function pathModules() {
    const D = window.JT.data() || {}, L = window.LEARNING || { ai: [], skills: {} };
    const top = (D.jobs || []).filter((j) => j.status === "open" && j.score >= 60);
    const NOT_SKILLS = /night|on-call|shift|second language/i;
    const cnt = {};
    top.forEach((j) => (j.missing || []).filter((m) => !NOT_SKILLS.test(m)).forEach((m) => (cnt[m] = (cnt[m] || 0) + 1)));
    const gaps = Object.entries(cnt).filter(([k]) => L.skills[k]).sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([k, n]) => Object.assign({ id: "skill-" + k, name: k, track: "skill", count: n, of: top.length }, L.skills[k]));
    const ai = L.ai.map((m) => Object.assign({ track: "ai" }, m));
    // quick AI wins first, then the Copilot certification (builds on SharePoint/M365), then gap skills with the other AI modules in between
    const order = [ai[0], ai[1], ai[2], gaps[0], gaps[1], ai[3], gaps[2], gaps[3], ai[4], gaps[4], gaps[5]].filter(Boolean);
    return { order, top: top.length };
  }
  function modItems(m) { return m.steps.length + 1; } // steps + project
  function modDone(m) { const d = plan[m.id] || {}; return Object.keys(d).length; }

  function gaps() {
    const { order, top } = pathModules();
    if (!order.length) return `<p class="muted">Learning modules couldn't load.</p>`;
    const hpw = Math.max(1, +(localStorage.getItem(HPW_KEY) || 6));
    let week = 1, used = 0, totalH = 0, doneH = 0;
    const cards = order.map((m, idx) => {
      const startW = week + Math.floor(used / hpw);
      used += m.hours; totalH += m.hours;
      const endW = week + Math.floor((used - 0.01) / hpw);
      const d = plan[m.id] || {}, done = modDone(m), all = modItems(m);
      doneH += (m.hours * done) / all;
      const finished = done >= all;
      return `<details class="topic lp lp-${m.track} ${finished ? "finished" : ""}" ${!finished && idx < 2 ? "open" : ""}>
        <summary><span class="lp-week">Week ${startW}${endW > startW ? "–" + endW : ""}</span>
          <span class="t-name">${esc(m.name)} ${m.track === "ai" ? '<span class="lp-tag">AI</span>' : ""}</span>
          <span class="t-meta">~${m.hours} h${m.count ? ` · in ${m.count} of ${m.of} top jobs` : ""} · ${done}/${all} done</span></summary>
        <div class="gap-body"><p class="muted small">${esc(m.why)}</p>
          <ul class="prep-list">${m.steps.map((st, i) => `<li><label><input type="checkbox" data-plan="${esc(m.id)}" data-i="${i}" ${d[i] ? "checked" : ""}> ${esc(st)}</label></li>`).join("")}
            <li class="lp-project"><label><input type="checkbox" data-plan="${esc(m.id)}" data-i="p" ${d.p ? "checked" : ""}> <b>Project:</b> ${esc(m.project)}</label></li></ul>
          <div class="lp-res">${m.resources.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a>`).join("")}</div></div></details>`;
    });
    const weeks = Math.ceil(totalH / hpw), pct = Math.round((100 * doneH) / totalH);
    const finish = new Date(Date.now() + weeks * 7 * 864e5).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    return `<div class="lp-head">
        <div><b>${order.length} modules · about ${totalH} hours</b><div class="muted small">Your top skill gaps (from ${top} jobs scoring 60+) plus an AI usage track, in priority order. At
          <input type="number" id="lpHours" aria-label="Hours you can study each week" min="1" max="40" value="${hpw}"> hours a week that's about ${weeks} weeks (around ${finish}).</div></div>
        <div class="lp-prog"><span class="t-bar"><i style="width:${pct}%"></i></span><span class="muted small">${pct}% done</span>
          <button type="button" class="btn small ghost" id="lpDownload">Download plan</button></div>
      </div>${cards.join("")}`;
  }
  function planText() {
    const { order } = pathModules();
    return "My learning path\n\n" + order.map((m, i) => `${i + 1}. ${m.name} (~${m.hours} h)\n   Why: ${m.why}\n` + m.steps.map((s) => `   [ ] ${s}`).join("\n") +
      `\n   [ ] Project: ${m.project}\n` + m.resources.map(([t, u]) => `   - ${t}: ${u}`).join("\n")).join("\n\n");
  }

  function render() {
    if ($("#progressPanel").hidden) return;
    $("#pgWeekly").innerHTML = weekly();
    $("#pgGaps").innerHTML = gaps();
  }
  function open() {
    const p = $("#progressPanel"); p.hidden = false;
    ["cvPanel", "settingsPanel", "appsPanel", "rootPanel"].forEach((id) => { const x = document.getElementById(id); if (x) x.hidden = true; });
    render(); p.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function initUi() {
    $("#openProgress").addEventListener("click", () => ($("#progressPanel").hidden ? open() : ($("#progressPanel").hidden = true)));
    ["openCv", "openSettings", "openApps", "openRoot"].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener("click", () => ($("#progressPanel").hidden = true)); });
    $("#progressPanel").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) $("#progressPanel").hidden = true; });
    $("#progressPanel").addEventListener("click", (e) => { if (e.target.id === "lpDownload") window.JT.download("learning-path.txt", planText(), "text/plain"); });
    $("#progressPanel").addEventListener("change", (e) => {
      if (e.target.id === "lpHours") { localStorage.setItem(HPW_KEY, Math.max(1, +e.target.value || 6)); render(); return; }
      const cb = e.target.closest("input[data-plan]"); if (!cb) return;
      const k = cb.dataset.plan; plan = S.mutate(PLAN_KEY, (o) => { o[k] = o[k] || {}; if (cb.checked) o[k][cb.dataset.i] = true; else delete o[k][cb.dataset.i]; });
      const y = window.scrollY, openIds = [...document.querySelectorAll("#pgGaps details[open]")].map((x) => x.querySelector("input[data-plan]").dataset.plan);
      render();
      document.querySelectorAll("#pgGaps details").forEach((x) => { const i = x.querySelector("input[data-plan]"); if (i && openIds.includes(i.dataset.plan)) x.open = true; });
      window.scrollTo(0, y);
    });
  }
  window.PROGRESS = { initUi, open, render, reload: () => { plan = S.read(PLAN_KEY); render(); } };
})();
