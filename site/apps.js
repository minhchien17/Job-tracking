/* My applications: what you applied to and when, with replies found in your Gmail (subjects only). */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const APPS_KEY = "jobtracker.apps.v1";
  const PASS_KEY = "jobtracker.trackerKey.v1";
  const UI_KEY = "jobtracker.appsUi.v1";
  const STATUS = {
    applied: { label: "Applied", rank: 0 }, received: { label: "Application received", rank: 1 }, reply: { label: "Reply received", rank: 2 },
    assessment: { label: "Assessment / test", rank: 3 }, interview: { label: "Interview", rank: 4 }, rejected: { label: "Not selected", rank: 5 },
    offer: { label: "Offer", rank: 6 }, withdrawn: { label: "Withdrawn", rank: 7 },
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "");
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  let apps = load(APPS_KEY, {});
  let ui = Object.assign({ region: "", status: "", q: "" }, load(UI_KEY, {}));
  let replies = null, repliesInfo = null, encBox = null, unlockError = "";

  // ------------------------------------------------------------------ Vietnam / outside Vietnam
  const VN_RX = /viet ?nam|việt nam|\bvn\b|h[oồ] ch[ií] minh|hcmc?\b|s[aà]i g[oò]n|h[aà] n[oộ]i|hanoi|đ[aà] n[aẵ]ng|da nang|b[iì]nh d[uư][oơ]ng|đ[oồ]ng nai|c[aầ]n th[oơ]|h[aả]i ph[oò]ng|thủ đức|thu duc/i;
  const VN_SOURCES = ["VietnamWorks", "TopDev", "ITviec", "TopCV"];
  function regionOf(j) {
    if (!j) return "intl";
    const L = j.location_info || {};
    if (L.home_city || (j.sources || []).some((s) => VN_SOURCES.includes(s))) return "vn";
    const loc = j.location || "";
    if (VN_RX.test((j.company_info || {}).address || "")) return "vn";
    // remote jobs open to many countries count as "outside Vietnam"; only Vietnam-based ones count as "in Vietnam"
    return VN_RX.test(loc) && (L.mode !== "remote" || loc.split(/[,;/|]/).filter((x) => x.trim()).length <= 2) ? "vn" : "intl";
  }
  const REGION_LABEL = { vn: "In Vietnam", intl: "Outside Vietnam" };

  // ------------------------------------------------------------------ store
  function persist() { save(APPS_KEY, apps); }
  function add(j) {
    if (apps[j.key]) return;
    apps[j.key] = {
      key: j.key, title: j.title, company: j.company, location: j.location || "", mode: (j.location_info || {}).mode || "",
      region: regionOf(j), url: ((j.apply_links || [])[0] || {}).url || j.url || "", appliedAt: new Date().toISOString(), status: "", note: "",
      family: j.family || "", ctype: (j.company_info || {}).type_label || "",
    };
    persist(); render();
  }
  function remove(key) { if (apps[key]) { delete apps[key]; persist(); render(); } }
  function count() { return Object.keys(apps).length; }
  function has(key) { return !!apps[key]; }
  function appliedAt(key) { return apps[key] ? apps[key].appliedAt : null; }

  // Older versions only stored "applied" marks with a date: bring them over once.
  function migrate(marks, markDates, jobs) {
    let changed = false;
    Object.entries(marks || {}).forEach(([key, v]) => {
      if (v !== "applied" || apps[key]) return;
      const j = jobs.find((x) => x.key === key) || { key, title: key.split("|")[1] || key, company: key.split("|")[0] || "" };
      apps[key] = { key, title: j.title, company: j.company, location: j.location || "", mode: (j.location_info || {}).mode || "", region: regionOf(j),
        url: ((j.apply_links || [])[0] || {}).url || j.url || "", appliedAt: (markDates[key] || new Date().toISOString().slice(0, 10)) + "T09:00:00+07:00", status: "", note: "" };
      changed = true;
    });
    if (changed) persist();
  }

  // ------------------------------------------------------------------ Gmail replies (encrypted file)
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function decrypt(box, pass) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(box.salt), iterations: box.iterations },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(box.iv) }, key, b64(box.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  async function loadReplies() {
    try { encBox = await (await fetch("data/replies.enc.json", { cache: "no-cache" })).json(); } catch { encBox = null; }
    const pass = localStorage.getItem(PASS_KEY);
    if (encBox && encBox.v === 1 && pass) await unlock(pass, true);
    render();
  }
  async function unlock(pass, silent) {
    try {
      const d = await decrypt(encBox, pass);
      replies = d.replies || []; repliesInfo = d; unlockError = "";
      localStorage.setItem(PASS_KEY, pass);
      if (!silent && window.JT) window.JT.toast(`Gmail replies unlocked: ${replies.length} recruiting emails`);
    } catch {
      replies = null; unlockError = "That passphrase doesn't match the TRACKER_KEY secret.";
      if (silent) localStorage.removeItem(PASS_KEY);
    }
    render();
  }

  const STOP = new Set(["inc", "llc", "ltd", "limited", "co", "corp", "corporation", "company", "group", "the", "jsc", "plc", "gmbh", "sa", "ag", "bv", "pte",
    "technologies", "technology", "tech", "solutions", "software", "services", "global", "international", "holdings", "vietnam", "viet", "nam",
    "cong", "ty", "tnhh", "phan", "mtv", "chi", "nhanh", "labs", "systems", "digital", "asia", "pacific", "and"]);
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  function companyTokens(name) {
    const words = fold(name).replace(/\(.*?\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
    return { compact: words.join(""), first: words.find((w) => w.length >= 4) || (words.join("").length >= 4 ? words.join("") : "") };
  }
  function matchReplies(app) {
    if (!replies) return [];
    const { compact, first } = companyTokens(app.company);
    if (!compact || compact.length < 3) return [];
    const since = new Date(app.appliedAt).getTime() - 2 * 864e5;
    return replies.filter((r) => {
      if (new Date(r.date).getTime() < since) return false;
      const subj = fold(r.subject), from = fold(r.from_name), dom = fold(r.from_domain);
      const flat = (subj + " " + from).replace(/[^a-z0-9]+/g, "");
      if (flat.includes(compact) || dom.replace(/[^a-z0-9]/g, "").includes(compact)) return true;
      return first && first.length >= 4 && new RegExp(`\\b${first}\\b`).test(subj + " " + from + " " + dom.split(".")[0]);
    });
  }
  function autoStatus(found) {
    let best = "applied";
    found.forEach((r) => { if ((STATUS[r.status] || STATUS.reply).rank > STATUS[best].rank) best = STATUS[r.status] ? r.status : "reply"; });
    return best;
  }

  // ------------------------------------------------------------------ follow-ups (drafts only, nothing is sent)
  function statusOf(a) { return a.status || autoStatus(matchReplies(a)); }
  function followUpLevel(a) {
    const st = statusOf(a);
    if (!["applied", "received"].includes(st)) return 0;
    const found = matchReplies(a);
    const since = found.length ? found[0].date : a.appliedAt;
    const days = Math.floor((Date.now() - new Date(since).getTime()) / 864e5);
    if (a.followedUp && Date.now() - new Date(a.followedUp).getTime() < 7 * 864e5) return 0;
    return days >= 14 ? 2 : days >= 7 ? 1 : 0;
  }
  function followUps() { return Object.values(apps).filter((a) => followUpLevel(a) > 0); }
  function draftFor(a) {
    const name = ((window.JT.data() || {}).candidate || {}).name || "";
    const lvl = followUpLevel(a) || 1;
    const days = Math.floor((Date.now() - new Date(a.appliedAt).getTime()) / 864e5);
    const vi = a.region === "vn" && /[ăâđêôơưáàảãạéèẻẽẹíìỉĩịóòỏõọúùủũụýỳỷỹỵ]/i.test(a.title + a.company);
    if (vi) return {
      subject: `Theo dõi hồ sơ ứng tuyển vị trí ${a.title}`,
      body: `Kính gửi Bộ phận Tuyển dụng ${a.company},\n\nTôi đã ứng tuyển vị trí ${a.title} cách đây ${days} ngày và rất mong được biết thêm về tiến trình tuyển dụng. ` +
        `Tôi vẫn rất quan tâm đến cơ hội này và sẵn sàng cung cấp thêm thông tin hoặc tham gia phỏng vấn vào thời gian phù hợp với Quý công ty.\n\nTrân trọng,\n${name}` };
    return {
      subject: lvl === 2 ? `Checking in again: ${a.title} application` : `Following up on my application: ${a.title}`,
      body: `Dear ${a.company} Hiring Team,\n\n` + (lvl === 2
        ? `I'm writing once more about my application for the ${a.title} role, submitted ${days} days ago. I remain very interested and would be glad to share anything that helps your review, such as examples of my SharePoint and Microsoft 365 work.\n\n` +
          `If the position has been filled or the timeline has changed, I'd appreciate a short note so I can plan accordingly.\n\n`
        : `I applied for the ${a.title} role ${days} days ago and wanted to follow up. I'm still very interested in the position and in what your team is building.\n\n` +
          `Could you share where the process stands, or whether there's anything else I can provide? I'm happy to make time for a call whenever it suits you.\n\n`) +
        `Thank you for your time.\n\nBest regards,\n${name}` };
  }

  // ------------------------------------------------------------------ rendering
  function fmtWhen(iso) {
    const d = new Date(iso);
    return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
  }
  function ago(iso) {
    const n = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
    return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
  }
  function rows() {
    const q = fold(ui.q);
    return Object.values(apps).map((a) => {
      const found = matchReplies(a);
      return Object.assign({}, a, { found, effective: a.status || autoStatus(found) });
    }).filter((a) => (!ui.region || a.region === ui.region) && (!ui.status || a.effective === ui.status) &&
      (!q || fold([a.title, a.company, a.location, a.note].join(" ")).includes(q)))
      .sort((x, y) => y.appliedAt.localeCompare(x.appliedAt));
  }

  function gmailBar() {
    const st = (window.JT && window.JT.data() && window.JT.data().gmail) || { status: "off" };
    if (!encBox || encBox.v !== 1) {
      const msg = st.status === "error" ? esc(st.message) : "Gmail reply tracking is off. See section 6 of the setup guide (README) to turn it on.";
      return `<div class="gm-bar off"><span class="gm-dot"></span><span>${msg}</span></div>`;
    }
    if (!replies) {
      return `<form class="gm-bar lock" id="gmUnlock"><span class="gm-dot"></span><span>Gmail replies are ready but locked. Enter your <b>TRACKER_KEY</b> passphrase once on this device:</span>
        <input type="password" id="gmPass" placeholder="Passphrase" autocomplete="current-password"><button class="btn small primary" type="submit">Unlock</button>
        ${unlockError ? `<span class="gm-err">${esc(unlockError)}</span>` : ""}</form>`;
    }
    const matched = new Set(); Object.values(apps).forEach((a) => matchReplies(a).forEach((r) => matched.add(r)));
    return `<div class="gm-bar ok"><span class="gm-dot"></span><span>Gmail checked ${esc(fmtWhen(repliesInfo.updated))} (Vietnam time): ${replies.length} recruiting emails in the last 90 days, ${matched.size} matched to your applications.</span>
      <button type="button" class="link-btn" id="gmForget">Lock again</button></div>`;
  }

  function render() {
    const panel = $("#appsPanel");
    if (!panel) return;
    const b = $('#stats [data-quick="applied"] b'); if (b) b.textContent = count();
    const navCount = $("#appsCount"); if (navCount) navCount.textContent = count() || "";
    if (panel.hidden) return;
    const all = Object.values(apps).map((a) => Object.assign({}, a, { effective: a.status || autoStatus(matchReplies(a)) }));
    const by = (f) => all.filter(f).length;
    $("#appsSummary").innerHTML = [
      ["Total", all.length, ""], ["In Vietnam", by((a) => a.region === "vn"), ""], ["Outside Vietnam", by((a) => a.region === "intl"), ""],
      ["Replies", by((a) => a.effective !== "applied" && a.effective !== "withdrawn"), "var(--sky)"],
      ["Interviews", by((a) => a.effective === "interview" || a.effective === "assessment"), "var(--green)"], ["Offers", by((a) => a.effective === "offer"), "var(--amber)"], ["Follow-ups due", followUps().length, "#fb923c"],
    ].map(([l, n, c]) => `<div class="as-item" ${c ? `style="--c:${c}"` : ""}><b>${n}</b><span>${l}</span></div>`).join("");
    $("#gmailBar").innerHTML = gmailBar();

    const list = rows();
    if (!all.length) {
      $("#appsList").innerHTML = `<div class="empty-apps"><b>No applications yet.</b><br>Press <b>Applied</b> on any job card and it shows up here with the date and time,
        or use <b>+ Add application</b> for jobs you applied to elsewhere.</div>`;
    } else if (!list.length) {
      $("#appsList").innerHTML = `<div class="empty-apps">No applications match these filters.</div>`;
    } else {
      $("#appsList").innerHTML = `<div class="table-scroll"><table class="apps-table"><thead><tr><th>Applied</th><th>Job</th><th>Where</th><th>Status</th><th>Latest email from the company</th><th></th></tr></thead><tbody>` +
        list.map((a) => {
          const last = a.found[0];
          const opts = `<option value="">Auto${a.status ? "" : ": " + STATUS[a.effective].label}</option>` +
            Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${a.status === k ? "selected" : ""}>${v.label}</option>`).join("");
          const url = safeUrl(a.url);
          return `<tr data-app="${esc(a.key)}">
            <td class="nowrap"><b>${esc(fmtWhen(a.appliedAt))}</b><div class="muted small">${ago(a.appliedAt)}</div></td>
            <td>${url ? `<a href="${url}" target="_blank" rel="noopener">${esc(a.title)}</a>` : esc(a.title)}<div class="muted small">${esc(a.company)}</div></td>
            <td><span class="badge ${a.region === "vn" ? "apac" : "remote"}">${REGION_LABEL[a.region]}</span><div class="muted small">${esc([({ remote: "Remote", hybrid: "Hybrid", onsite: "On-site" })[a.mode], a.location].filter(Boolean).join(" · ").slice(0, 70))}</div></td>
            <td><span class="st-pill s-${a.effective}">${STATUS[a.effective].label}</span>${followUpLevel(a) ? `<span class="fu-pill">${followUpLevel(a) === 2 ? "14+ days: follow up again" : "7+ days: follow up"}</span>` : ""}<select class="st-select" data-field="status" aria-label="Status">${opts}</select></td>
            <td>${last ? `<div class="mail-subj" title="${esc(last.subject)}">${esc(last.subject)}</div><div class="muted small">${esc(fmtWhen(last.date))} · ${esc(last.from_name || last.from_domain)}${a.found.length > 1 ? ` · ${a.found.length} emails` : ""}</div>`
              : `<span class="muted small">${replies ? "No reply yet" : encBox && encBox.v === 1 ? "Unlock Gmail replies to see" : "Gmail tracking off"}</span>`}</td>
            <td class="nowrap">${followUpLevel(a) || ui.draftOpen === a.key ? `<button type="button" class="btn small" data-app-act="draft" title="Draft a follow-up email">✉ Follow-up</button>` : ""}<button type="button" class="btn ghost small" data-app-act="note" title="Note">✎</button><button type="button" class="btn ghost small" data-app-act="remove" title="Remove">✕</button></td>
          </tr>${ui.draftOpen === a.key ? (() => { const d = draftFor(a); return `<tr class="note-row" data-app="${esc(a.key)}"><td colspan="6"><div class="fu-draft">
              <div class="muted small">Draft only: nothing is sent. Copy it into your email, or open it in Gmail and send it yourself. Reply to the company's last email if you have one.</div>
              <input class="fu-subj" value="${esc(d.subject)}"><textarea class="fu-body" rows="9">${esc(d.body)}</textarea>
              <div class="frow"><button type="button" class="btn small" data-app-act="fu-copy">Copy</button>
              <button type="button" class="btn small" data-app-act="fu-gmail">Open in Gmail (as a draft)</button>
              <button type="button" class="btn ghost small" data-app-act="fu-done">I sent it</button></div></div></td></tr>`; })() : ""}${a.note || ui.noteOpen === a.key ? `<tr class="note-row" data-app="${esc(a.key)}"><td colspan="6"><textarea class="app-note" rows="2" placeholder="Contact person, salary discussed, next step…">${esc(a.note)}</textarea></td></tr>` : ""}`;
        }).join("") + `</tbody></table></div>`;
    }
    // recruiting emails that didn't match any application
    const box = $("#unmatched");
    if (replies) {
      const used = new Set(); Object.values(apps).forEach((a) => matchReplies(a).forEach((r) => used.add(r)));
      const rest = replies.filter((r) => !used.has(r)).slice(0, 40);
      box.hidden = !rest.length;
      box.innerHTML = `<summary>Other recruiting emails not matched to an application (${rest.length})</summary><ul class="mail-list">` +
        rest.map((r) => `<li><span class="st-pill s-${STATUS[r.status] ? r.status : "reply"}">${(STATUS[r.status] || STATUS.reply).label}</span> <b>${esc(r.subject)}</b> <span class="muted small">· ${esc(r.from_name || r.from_domain)} · ${esc(fmtWhen(r.date))}</span></li>`).join("") + `</ul>`;
    } else box.hidden = true;
    document.querySelectorAll("#appsRegion button").forEach((x) => x.classList.toggle("on", x.dataset.region === ui.region));
  }

  function exportCsv() {
    const cell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ["Applied at (Vietnam time)", "Job title", "Company", "Region", "Mode", "Location", "Status", "Latest email subject", "Latest email date", "Link", "Note"];
    const lines = [head.join(",")].concat(rows().map((a) => [fmtWhen(a.appliedAt), a.title, a.company, REGION_LABEL[a.region], a.mode, a.location,
      STATUS[a.effective].label, a.found[0] ? a.found[0].subject : "", a.found[0] ? fmtWhen(a.found[0].date) : "", a.url, a.note].map(cell).join(",")));
    window.JT.download(`applications-${new Date().toISOString().slice(0, 10)}.csv`, "\ufeff" + lines.join("\n"), "text/csv");
  }

  function open() {
    const p = $("#appsPanel");
    p.hidden = false;
    ["cvPanel", "settingsPanel"].forEach((id) => { const x = document.getElementById(id); if (x) x.hidden = true; });
    render();
    p.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function initUi() {
    ["openCv", "openSettings"].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener("click", () => { $("#appsPanel").hidden = true; }); });
    $("#openApps").addEventListener("click", () => { if ($("#appsPanel").hidden) open(); else $("#appsPanel").hidden = true; });
    $("#appsPanel").addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) { $("#appsPanel").hidden = true; return; }
      const rb = e.target.closest("#appsRegion button");
      if (rb) { ui.region = rb.dataset.region; save(UI_KEY, ui); render(); return; }
      if (e.target.id === "gmForget") { localStorage.removeItem(PASS_KEY); replies = null; render(); return; }
      if (e.target.id === "appsAdd") { const f = $("#appsForm"); f.hidden = !f.hidden; if (!f.hidden) { setNow(); $("#afTitle").focus(); } return; }
      if (e.target.id === "appsCsv") { exportCsv(); return; }
      const act = e.target.closest("[data-app-act]");
      if (act) {
        const key = act.closest("[data-app]").dataset.app;
        if (act.dataset.appAct === "remove") {
          remove(key);
          if (window.JT && window.JT.unmarkApplied) window.JT.unmarkApplied(key);
          window.JT && window.JT.toast("Removed from applications");
        } else if (act.dataset.appAct === "draft") { ui.draftOpen = ui.draftOpen === key ? null : key; render(); }
        else if (act.dataset.appAct.startsWith("fu-")) {
          const row = act.closest("tr"), subj = row.querySelector(".fu-subj").value, body = row.querySelector(".fu-body").value;
          if (act.dataset.appAct === "fu-copy") { navigator.clipboard.writeText(`Subject: ${subj}\n\n${body}`).then(() => window.JT.toast("Follow-up copied")); }
          if (act.dataset.appAct === "fu-gmail") window.open(`https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`, "_blank", "noopener");
          if (act.dataset.appAct === "fu-done") { apps[key].followedUp = new Date().toISOString(); apps[key].note = ((apps[key].note || "") + `\nFollowed up ${new Date().toLocaleDateString("en-GB")}`).trim(); ui.draftOpen = null; persist(); render(); window.JT.toast("Noted. Reminder paused for 7 days"); }
        }
        else { ui.noteOpen = ui.noteOpen === key ? null : key; render(); }
      }
    });
    $("#appsPanel").addEventListener("change", (e) => {
      if (e.target.dataset.field === "status") { const k = e.target.closest("[data-app]").dataset.app; apps[k].status = e.target.value; persist(); render(); }
      if (e.target.id === "appsStatus") { ui.status = e.target.value; save(UI_KEY, ui); render(); }
    });
    $("#appsPanel").addEventListener("input", (e) => {
      if (e.target.id === "appsQ") { ui.q = e.target.value; clearTimeout(initUi._t); initUi._t = setTimeout(render, 200); }
      if (e.target.classList.contains("app-note")) { const k = e.target.closest("[data-app]").dataset.app; apps[k].note = e.target.value; persist(); }
    });
    $("#appsPanel").addEventListener("submit", (e) => {
      e.preventDefault();
      if (e.target.id === "gmUnlock") { const v = $("#gmPass").value; if (v) unlock(v, false); return; }
      if (e.target.id === "appsForm") {
        const title = $("#afTitle").value.trim(), company = $("#afCompany").value.trim();
        if (!title || !company) return;
        const when = $("#afWhen").value ? new Date($("#afWhen").value) : new Date();
        const key = "m:" + Date.now();
        apps[key] = { key, title, company, location: $("#afLocation").value.trim(), mode: $("#afMode").value, region: $("#afRegion").value,
          url: $("#afUrl").value.trim(), appliedAt: when.toISOString(), status: "", note: "", manual: true };
        persist(); e.target.reset(); e.target.hidden = true; render();
        window.JT && window.JT.toast("Application added");
      }
    });
    $("#appsStatus").innerHTML = `<option value="">All statuses</option>` + Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
    $("#appsStatus").value = ui.status; $("#appsQ").value = ui.q;
  }
  function setNow() {
    const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    $("#afWhen").value = d.toISOString().slice(0, 16);
  }

  window.APPS = { add, remove, has, count, appliedAt, regionOf, migrate, render, open, initUi, loadReplies, all: () => apps, statusOf, followUps,
    replace(obj) { apps = Object.assign(apps, obj || {}); persist(); render(); } };
})();
