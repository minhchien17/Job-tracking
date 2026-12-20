/* Progress panel: weekly application summary and a skill-gap learning plan. */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PLAN_KEY = "jobtracker.learnplan.v1";
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  let plan = load(PLAN_KEY, {});

  // Free courses and certifications for skills that come up as gaps (checked December 2026).
  // MS-102 and MS-900 were retired in 2026, so they're not suggested.
  const LEARN = {
    "Microsoft certification": { why: "Many Microsoft-stack roles list a certification.", items: [
      ["Microsoft Learn: browse certifications and free training", "https://learn.microsoft.com/en-us/credentials/browse/"],
      ["Good fits for you: PL-900 (Power Platform), SC-300 (identity), MD-102 (endpoint), AZ-900 then AZ-104 (Azure)", "https://learn.microsoft.com/en-us/credentials/browse/"],
      ["Microsoft Applied Skills (free, hands-on credentials)", "https://learn.microsoft.com/en-us/credentials/applied-skills/"]] },
    "ITIL certification": { why: "Service desk and support lead roles often ask for ITIL 4 Foundation.", items: [
      ["ITIL 4 Foundation (PeopleCert)", "https://www.peoplecert.org/"]] },
    "ServiceNow": { why: "The most common ITSM tool in enterprise job posts.", items: [
      ["ServiceNow University (free courses, CSA path)", "https://learning.servicenow.com/"], ["Free developer instance to practise", "https://developer.servicenow.com/"]] },
    "Jira": { why: "Ticketing and escalation to engineering often runs in Jira.", items: [["Atlassian University (free courses)", "https://university.atlassian.com/"]] },
    "Zendesk": { why: "Very common in SaaS customer support teams.", items: [["Zendesk Training (free)", "https://training.zendesk.com/"]] },
    "Salesforce": { why: "Used by many SaaS support and customer success teams.", items: [["Trailhead (free, Admin trail)", "https://trailhead.salesforce.com/"]] },
    "AWS": { why: "Cloud basics come up in SaaS support and cloud roles.", items: [
      ["AWS Skill Builder (free courses)", "https://skillbuilder.aws/"], ["AWS Certified Cloud Practitioner", "https://aws.amazon.com/certification/certified-cloud-practitioner/"]] },
    "Google Cloud": { why: "Shows up in cloud and data support roles.", items: [["Google Cloud Skills Boost", "https://www.cloudskillsboost.google/"], ["Google Cloud certifications", "https://cloud.google.com/learn/certification"]] },
    "Google Workspace": { why: "Many IT support roles manage Workspace alongside Microsoft 365.", items: [["Google Workspace Admin Help (admin basics)", "https://support.google.com/a"], ["Google Cloud certifications (Workspace Administrator)", "https://cloud.google.com/learn/certification"]] },
    "Linux": { why: "Common for SaaS, cloud and infrastructure support.", items: [["Introduction to Linux (LFS101, free)", "https://training.linuxfoundation.org/training/introduction-to-linux/"]] },
    "macOS / Jamf": { why: "Mac fleet support is common at tech companies.", items: [["Apple IT training", "https://it-training.apple.com/"], ["Jamf training", "https://www.jamf.com/training/"]] },
    "Okta": { why: "Identity provider used by many SaaS companies.", items: [["Okta Learning", "https://www.okta.com/training/"]] },
    "Kubernetes / Docker": { why: "Needed for platform and DevOps-leaning support.", items: [["Docker: Get started", "https://docs.docker.com/get-started/"], ["Kubernetes tutorials", "https://kubernetes.io/docs/tutorials/"]] },
    "Networking": { why: "DNS, TCP/IP and VPN questions come up in most technical interviews.", items: [["Cisco Networking Academy (free intro courses)", "https://www.netacad.com/"], ["Professor Messer: CompTIA Network+ (free videos)", "https://www.professormesser.com/"]] },
    "Python": { why: "Scripting beyond PowerShell for automation and data.", items: [["The official Python tutorial", "https://docs.python.org/3/tutorial/"], ["Automate the Boring Stuff with Python (free online)", "https://automatetheboringstuff.com/"]] },
    "JavaScript": { why: "Helps with SPFx, browser debugging and APIs.", items: [["MDN Learn web development", "https://developer.mozilla.org/en-US/docs/Learn"]] },
    "Java": { why: "Asked in some enterprise application support roles.", items: [["dev.java Learn", "https://dev.java/learn/"]] },
    "Security (SIEM/SOC)": { why: "Security basics are expected more and more in admin roles.", items: [["Microsoft Learn: SC-900 Security fundamentals", "https://learn.microsoft.com/en-us/credentials/browse/"]] },
    "Terraform / IaC": { why: "Infrastructure as code for cloud roles.", items: [["HashiCorp Terraform tutorials", "https://developer.hashicorp.com/terraform/tutorials"]] },
  };

  function weekStart(d) { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - day); return x; }

  function weekly() {
    const apps = Object.values(window.APPS ? window.APPS.all() : {});
    const jobs = (window.JT.data() || {}).jobs || [];
    const byKey = Object.fromEntries(jobs.map((j) => [j.key, j]));
    const status = (a) => window.APPS.statusOf ? window.APPS.statusOf(a) : (a.status || "applied");
    const replied = (a) => !["applied", "withdrawn"].includes(status(a));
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
    });
    const weeks = [];
    for (let i = 7; i >= 0; i--) { const s = new Date(w0 - i * 7 * 864e5), e = new Date(+s + 7 * 864e5); weeks.push([s, apps.filter((a) => new Date(a.appliedAt) >= s && new Date(a.appliedAt) < e).length]); }
    const max = Math.max(1, ...weeks.map((w) => w[1]));
    const tile = (n, l, sub) => `<div class="as-item"><b>${n}</b><span>${l}</span>${sub ? `<span class="muted small">${sub}</span>` : ""}</div>`;
    const diff = thisW.length - lastW.length;
    return `<div class="apps-summary">
        ${tile(thisW.length, "Applied this week", `${diff >= 0 ? "+" : ""}${diff} vs last week`)}
        ${tile(lastW.length, "Last week", "")}
        ${tile(apps.length, "Applied in total", "")}
        ${tile(rate(apps) + "%", "Reply rate", `${apps.filter(replied).length} of ${apps.length} replied`)}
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

  function gaps() {
    const D = window.JT.data() || {};
    const top = (D.jobs || []).filter((j) => j.status === "open" && j.score >= 60);
    const cnt = {};
    const NOT_SKILLS = /night|on-call|shift|second language/i;
    top.forEach((j) => (j.missing || []).filter((m) => !NOT_SKILLS.test(m)).forEach((m) => (cnt[m] = (cnt[m] || 0) + 1)));
    const list = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 10);
    if (!list.length) return `<p class="muted">No common gaps in your top matches right now.</p>`;
    const max = list[0][1];
    return `<p class="muted small">Skills that your top ${top.length} matches (score 60+) ask for but your root CV doesn't mention, most common first. Tick a step when you've done it; it's saved on this device.</p>` +
      list.map(([skill, n], i) => {
        const L = LEARN[skill] || { why: "Comes up in your top matches.", items: [[`Search free courses for ${skill}`, "https://www.google.com/search?q=" + encodeURIComponent(skill + " free course")]] };
        const done = plan[skill] || {};
        return `<details class="topic gap" ${i < 2 ? "open" : ""}><summary><span class="t-name">${i + 1}. ${esc(skill)}</span>
          <span class="t-bar"><i style="width:${Math.max(8, Math.round((n / max) * 100))}%"></i></span><span class="t-meta">in ${n} of ${top.length} top jobs</span></summary>
          <div class="gap-body"><p class="muted small">${esc(L.why)}</p><ul class="prep-list">${L.items.map(([t, u], k) =>
            `<li><label><input type="checkbox" data-plan="${esc(skill)}" data-i="${k}" ${done[k] ? "checked" : ""}> <a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a></label></li>`).join("")}</ul></div></details>`;
      }).join("");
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
    $("#progressPanel").addEventListener("change", (e) => {
      const cb = e.target.closest("input[data-plan]"); if (!cb) return;
      const k = cb.dataset.plan; plan[k] = plan[k] || {};
      if (cb.checked) plan[k][cb.dataset.i] = true; else delete plan[k][cb.dataset.i];
      try { localStorage.setItem(PLAN_KEY, JSON.stringify(plan)); } catch {}
    });
  }
  window.PROGRESS = { initUi, open, render };
})();
