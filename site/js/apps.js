/* My applications: what you applied to and when, with replies found in your Gmail (subjects only). */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const S = window.STORE, APPS_KEY = S.K.apps;
  const PASS_KEY = "jobtracker.trackerKey.v1";
  const UI_KEY = "jobtracker.appsUi.v1";
  const STATUS = {
    applied: { label: "Applied", rank: 0 }, received: { label: "Application received", rank: 1 }, reply: { label: "Reply received", rank: 2 },
    assessment: { label: "Assessment / test", rank: 3 }, interview: { label: "Interview", rank: 4 }, rejected: { label: "Not selected", rank: 5 },
    offer: { label: "Offer", rank: 6 }, withdrawn: { label: "Withdrawn", rank: 7 },
  };
  const REPLIED = ["reply", "assessment", "interview", "rejected", "offer"];   // an automatic "we got your application" isn't a reply
  const { esc, fold, load, save } = S;
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "");
  const toast = (m, o) => window.JT && window.JT.toast(m, o);

  let apps = S.read(APPS_KEY);
  let ui = Object.assign({ region: "", status: "", q: "" }, load(UI_KEY, {}));
  let noteOpen = null, draftOpen = null, confirmDelete = null, editing = null, renderLater = false;
  const drafts = {};                                         // follow-up text you've edited but not sent yet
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
  function change(fn) { apps = S.mutate(APPS_KEY, fn); }
  function patch(key, p) { change((o) => { if (o[key]) Object.assign(o[key], p, { updatedAt: new Date().toISOString() }); }); }
  function add(j) {
    if (apps[j.key]) return;
    const now = new Date().toISOString();
    change((o) => { o[j.key] = {
      key: j.key, title: j.title, company: j.company, location: j.location || "", mode: (j.location_info || {}).mode || "",
      region: regionOf(j), url: ((j.apply_links || [])[0] || {}).url || j.url || "", appliedAt: now, updatedAt: now, status: "", note: "",
      family: j.family || "", ctype: (j.company_info || {}).type_label || "", source: (j.sources || [])[0] || "",
    }; });
    render();
  }
  function remove(key) { if (apps[key]) { change((o) => { delete o[key]; }); render(); } }
  function removeWithUndo(key) {
    const old = apps[key]; if (!old) return;
    confirmDelete = null; remove(key);
    if (window.JT) window.JT.refresh(key);
    toast("Application deleted", { label: "Undo", action: () => { change((o) => { o[key] = old; }); render(); if (window.JT) window.JT.refresh(key); } });
  }
  function count() { return Object.keys(apps).length; }
  function has(key) { return !!apps[key]; }
  function appliedAt(key) { return apps[key] ? apps[key].appliedAt : null; }

  // Older versions stored "applied" as a mark on the job. Move those into applications once and drop the mark,
  // so nothing you do to a mark can touch an application.
  function migrate(jobs) {
    const marks = S.read(S.K.marks), dates = S.read(S.K.dates), old = Object.keys(marks).filter((k) => marks[k] === "applied");
    if (!old.length) return;
    change((o) => old.forEach((key) => {
      if (o[key]) return;
      const j = (jobs || []).find((x) => x.key === key) || { key, title: key.split("|")[1] || key, company: key.split("|")[0] || "" };
      const known = !!dates[key], at = new Date((dates[key] || new Date().toISOString().slice(0, 10)) + "T09:00:00+07:00").toISOString();
      o[key] = { key, title: j.title, company: j.company, location: j.location || "", mode: (j.location_info || {}).mode || "", region: regionOf(j),
        url: ((j.apply_links || [])[0] || {}).url || j.url || "", appliedAt: at, status: "", note: "", source: (j.sources || [])[0] || "" };
      if (!known) o[key].dateUnknown = true;
    }));
    if (old.every((k) => S.read(APPS_KEY)[k])) S.mutate(S.K.marks, (o) => old.forEach((k) => { delete o[k]; }));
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
    try { const r = await fetch("data/replies.enc.json", { cache: "no-cache" }); encBox = r.ok ? await r.json() : null; } catch { encBox = null; }
    let pass = ""; try { pass = localStorage.getItem(PASS_KEY); } catch {}
    if (encBox && encBox.v === 1 && pass) await unlock(pass, true);
    render();
  }
  async function unlock(pass, silent) {
    try {
      const d = await decrypt(encBox, pass);
      replies = d.replies || []; repliesInfo = d; unlockError = "";
      localStorage.setItem(PASS_KEY, pass);
      if (!silent) toast(`Gmail replies unlocked: ${replies.length} recruiting emails`);
    } catch {
      replies = null; unlockError = "That passphrase doesn't match the TRACKER_KEY secret.";
      if (silent) localStorage.removeItem(PASS_KEY);
    }
    render(!silent);
  }

  const STOP = new Set(["inc", "llc", "ltd", "limited", "co", "corp", "corporation", "company", "group", "the", "jsc", "plc", "gmbh", "sa", "ag", "bv", "pte",
    "technologies", "technology", "solutions", "services", "holdings", "vietnam", "viet", "nam",
    "cong", "ty", "tnhh", "phan", "mtv", "chi", "nhanh", "and"]);
  const wordsOf = (t) => fold(t).split(/[^a-z0-9]+/).filter(Boolean);
  const companyWords = (name) => { const all = wordsOf(String(name || "").replace(/\(.*?\)/g, " ")), w = all.filter((x) => !STOP.has(x)); return w.length ? w : all; };
  /** Does this email come from, or name, exactly this company? A shared first word ("First ...", "Global ...") is not enough. */
  function emailMatches(r, company) {
    const w = companyWords(company), phrase = w.join(" "), flat = w.join("");
    if (flat.length < 2) return false;
    const has = (text) => ` ${companyWords(text).join(" ")} `.includes(` ${phrase} `);
    if (flat.length >= 3 && String(r.from_domain || "").toLowerCase().split(".").slice(0, -1).some((l) => l.replace(/[^a-z0-9]/g, "") === flat)) return true;
    if (has(r.from_name)) return true;
    if (w.length > 1) return has(r.subject);
    // One-word names can be ordinary words ("Remote", "Relay"), so the subject must use it as a name: "at Remote", "Remote: ..."
    const subj = ` ${fold(r.subject).replace(/\s+/g, " ")} `, n = w[0];
    return new RegExp(`(?:\\b(?:at|with|to|from|by|join|tai|vao|cua)|[|:–-]) ${n}(?= *(?:$|[.,!?|:;)–-]|\\b(?:for|inc|vietnam|viet|team|careers?)\\b))`).test(subj) || new RegExp(`^ ${n}(?: (?:careers?|recruit\\w*|team|talent))? ?[|:–-]`).test(subj);
  }
  function matchReplies(app) {
    if (!replies) return [];
    const since = new Date(app.appliedAt).getTime() - 2 * 864e5;
    return replies.filter((r) => new Date(r.date).getTime() >= since && emailMatches(r, app.company));
  }
  function autoStatus(found) {
    let best = "applied";
    found.forEach((r) => { if ((STATUS[r.status] || STATUS.reply).rank > STATUS[best].rank) best = STATUS[r.status] ? r.status : "reply"; });
    return best;
  }

  // ------------------------------------------------------------------ follow-ups (drafts only, nothing is sent)
  function statusOf(a) { return a.status || autoStatus(matchReplies(a)); }
  function followUpLevel(a) {
    if (a.dateUnknown) return 0;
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
    const name = S.myName() || "[Your name]";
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
        ? `I'm writing once more about my application for the ${a.title} role, submitted ${days} days ago. I remain very interested and would be glad to share anything that helps your review, such as examples of similar work.\n\n` +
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
    const q = fold(ui.q).trim();
    return Object.values(apps).map((a) => {
      const found = matchReplies(a);
      return Object.assign({}, a, { found, effective: a.status || autoStatus(found) });
    }).filter((a) => (!ui.region || a.region === ui.region) && (!ui.status || a.effective === ui.status) &&
      (!q || q.split(/\s+/).every((w) => fold([a.title, a.company, a.location, a.note].join(" ")).includes(w))))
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

  function render(force) {
    const panel = $("#appsPanel");
    if (!panel) return;
    const el = document.activeElement;
    if (el && el.closest && el.closest("#appsList, #gmailBar") && /input|textarea/i.test(el.tagName) && !force) { renderLater = true; return; }   // never redraw under someone who is typing
    renderLater = false;
    const b = $('#stats [data-quick="applied"] b'); if (b) b.textContent = count();
    const navCount = $("#appsCount"); if (navCount && navCount.textContent !== String(count() || "")) navCount.textContent = count() || "";
    if (panel.hidden) return;
    const all = Object.values(apps).map((a) => Object.assign({}, a, { effective: a.status || autoStatus(matchReplies(a)) }));
    const by = (f) => all.filter(f).length;
    $("#appsSummary").innerHTML = [
      ["Total", all.length, ""], ["In Vietnam", by((a) => a.region === "vn"), ""], ["Outside Vietnam", by((a) => a.region === "intl"), ""],
      ["Replies", by((a) => REPLIED.includes(a.effective)), "var(--sky)"],
      ["Interviews", by((a) => a.effective === "interview" || a.effective === "assessment"), "var(--green)"], ["Offers", by((a) => a.effective === "offer"), "var(--amber)"], ["Follow-ups due", followUps().length, "var(--orange)"],
    ].map(([l, n, c]) => `<div class="as-item" ${c ? `style="--c:${c}"` : ""}><b>${n}</b><span>${l}</span></div>`).join("");
    $("#gmailBar").innerHTML = gmailBar();
    const bs = S.backupState();
    $("#backupLine").innerHTML = `${bs.last ? `Last backup: ${bs.days ? bs.days + (bs.days === 1 ? " day ago" : " days ago") : "today"}.` : "No backup yet."} This list is kept only in this browser.
      <button type="button" class="link-btn" data-bk="save">Back up</button> · <button type="button" class="link-btn" data-bk="restore">Restore from a file</button>`;

    const list = rows();
    if (!all.length) {
      $("#appsList").innerHTML = `<div class="empty-apps"><b>No applications yet.</b><br>Press <b>Applied</b> on any job card and it shows up here with the date and time,
        or use <b>+ Add application</b> for jobs you applied to elsewhere.<br>
        Applications on another phone or computer? Back up there, then <button type="button" class="link-btn" data-bk="restore">restore the file here</button>.</div>`;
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
            <td class="nowrap">${a.dateUnknown ? `<b>Date unknown</b><div class="muted small">Press ✎ Edit to set it</div>` : `<b>${esc(fmtWhen(a.appliedAt))}</b><div class="muted small">${ago(a.appliedAt)}</div>`}</td>
            <td>${url ? `<a href="${url}" target="_blank" rel="noopener">${esc(a.title)}</a>` : esc(a.title)}<div class="muted small">${esc(a.company)}</div></td>
            <td><span class="badge ${a.region === "vn" ? "apac" : "remote"}">${REGION_LABEL[a.region]}</span><div class="muted small">${esc([({ remote: "Remote", hybrid: "Hybrid", onsite: "On-site" })[a.mode], a.location].filter(Boolean).join(" · ").slice(0, 70))}</div></td>
            <td><span class="st-pill s-${a.effective}">${STATUS[a.effective].label}</span>${followUpLevel(a) ? `<span class="fu-pill">${followUpLevel(a) === 2 ? "14+ days: follow up again" : "7+ days: follow up"}</span>` : ""}<select class="st-select" data-field="status" aria-label="Status">${opts}</select></td>
            <td>${last ? `<div class="mail-subj" title="${esc(last.subject)}">${esc(last.subject)}</div><div class="muted small">${esc(fmtWhen(last.date))} · ${esc(last.from_name || last.from_domain)}${a.found.length > 1 ? ` · ${a.found.length} emails` : ""}</div>`
              : `<span class="muted small">${replies ? "No reply yet" : encBox && encBox.v === 1 ? "Unlock Gmail replies to see" : "Gmail tracking off"}</span>`}</td>
            <td class="app-acts">${followUpLevel(a) || draftOpen === a.key ? `<button type="button" class="btn small" data-app-act="draft" title="Draft a follow-up email">✉ Follow-up</button>` : ""}${confirmDelete === a.key ? `<span class="confirm" role="alertdialog" aria-label="Delete this application?">Delete? <button type="button" class="btn small on-red" data-app-act="remove-yes">Delete</button><button type="button" class="btn small" data-app-act="remove-no">Keep</button></span>`
              : `<button type="button" class="btn ghost small" data-app-act="note" title="Add a note" aria-label="Note for ${esc(a.title)}">Note</button><button type="button" class="btn ghost small" data-app-act="edit" aria-label="Edit ${esc(a.title)}">✎ Edit</button><button type="button" class="btn ghost small" data-app-act="remove" title="Delete" aria-label="Delete ${esc(a.title)}">✕</button>`}</td>
          </tr>${draftOpen === a.key ? (() => { const d = drafts[a.key] || draftFor(a); return `<tr class="note-row" data-app="${esc(a.key)}"><td colspan="6"><div class="fu-draft">
              <div class="muted small">Draft only: nothing is sent. Copy it into your email, or open it in Gmail and send it yourself. Reply to the company's last email if you have one.</div>
              <input class="fu-subj" value="${esc(d.subject)}"><textarea class="fu-body" rows="9">${esc(d.body)}</textarea>
              <div class="frow"><button type="button" class="btn small" data-app-act="fu-copy">Copy</button>
              <button type="button" class="btn small" data-app-act="fu-gmail">Open in Gmail (as a draft)</button>
              <button type="button" class="btn ghost small" data-app-act="fu-done">I sent it</button></div></div></td></tr>`; })() : ""}${a.note || noteOpen === a.key ? `<tr class="note-row" data-app="${esc(a.key)}"><td colspan="6"><textarea class="app-note" rows="2" placeholder="Contact person, salary discussed, next step…">${esc(a.note)}</textarea></td></tr>` : ""}`;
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
    const head = ["Applied at (Vietnam time)", "Job title", "Company", "Region", "Mode", "Location", "Found on", "Status", "Latest email subject", "Latest email date", "Link", "Note"];
    const lines = [head.join(",")].concat(rows().map((a) => [a.dateUnknown ? "" : fmtWhen(a.appliedAt), a.title, a.company, REGION_LABEL[a.region], a.mode, a.location, a.source,
      STATUS[a.effective].label, a.found[0] ? a.found[0].subject : "", a.found[0] ? fmtWhen(a.found[0].date) : "", a.url, a.note].map(S.csvCell).join(",")));
    window.JT.download(`applications-${new Date().toISOString().slice(0, 10)}.csv`, "\ufeff" + lines.join("\n"), "text/csv");
  }

  function open(key) {
    const p = $("#appsPanel");
    p.hidden = false;
    ["cvPanel", "settingsPanel", "rootPanel", "progressPanel", "addJobPanel"].forEach((id) => { const x = document.getElementById(id); if (x) x.hidden = true; });
    if (key && apps[key]) { ui.region = ui.status = ui.q = ""; $("#appsStatus").value = ""; $("#appsQ").value = ""; }
    render(true);
    const row = key && $(`#appsList [data-app="${CSS.escape(key)}"]`);
    if (row) { row.classList.add("flash"); setTimeout(() => row.classList.remove("flash"), 2500); }
    (row || p).scrollIntoView({ behavior: "smooth", block: row ? "center" : "start" });
  }
  function reload() { apps = S.read(APPS_KEY); render(); }

  // ------------------------------------------------------------------ add or edit by hand
  const localIso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
  function openForm(key, preset) {
    const f = $("#appsForm"), a = key ? apps[key] : Object.assign({ appliedAt: new Date().toISOString(), region: "vn", mode: "onsite" }, preset);
    editing = key || null; f.hidden = false;
    [["afTitle", a.title], ["afCompany", a.company], ["afUrl", a.url], ["afLocation", a.location], ["afRegion", a.region], ["afMode", a.mode || "onsite"]].forEach(([id, v]) => ($("#" + id).value = v || ""));
    $("#afWhen").max = localIso(Date.now()); $("#afWhen").value = a.dateUnknown ? "" : localIso(a.appliedAt);
    $("#afHead").textContent = key ? "Edit application" : "Add application"; $("#afErr").textContent = "";
    f.scrollIntoView({ behavior: "smooth", block: "nearest" }); $("#afTitle").focus({ preventScroll: true });
  }
  function closeForm() { const f = $("#appsForm"); f.reset(); f.hidden = true; editing = null; }
  function submitForm() {
    const v = (id) => $("#" + id).value.trim(), title = v("afTitle"), company = v("afCompany"), err = (t) => { $("#afErr").textContent = t; };
    if (!title || !company) return err("Add a job title and a company.");
    if (v("afUrl") && !S.link(v("afUrl"))) return err("The link must start with http:// or https://");
    const when = v("afWhen") ? new Date(v("afWhen")) : new Date();
    if (isNaN(when)) return err("That date isn't valid.");
    if (when > Date.now() + 3e5) return err("The applied date is in the future.");
    const rec = { title, company, location: v("afLocation"), mode: v("afMode"), region: v("afRegion"), url: v("afUrl"), appliedAt: when.toISOString(), updatedAt: new Date().toISOString() };
    const key = editing || "m:" + Date.now();
    change((o) => {
      if (editing && o[key]) { Object.assign(o[key], rec); delete o[key].dateUnknown; }
      else { let host = ""; try { host = new URL(rec.url).hostname.replace(/^www\./, ""); } catch {} o[key] = Object.assign({ key, status: "", note: "", manual: true, source: host }, rec); }
    });
    toast(editing ? "Application updated" : "Application added");
    closeForm(); render(true);
    if (window.JT) window.JT.refresh(key);
  }

  function initUi() {
    ["openCv", "openSettings"].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener("click", () => { $("#appsPanel").hidden = true; }); });
    $("#openApps").addEventListener("click", () => { if ($("#appsPanel").hidden) open(); else $("#appsPanel").hidden = true; });
    $("#appsPanel").addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) { $("#appsPanel").hidden = true; return; }
      const rb = e.target.closest("#appsRegion button");
      if (rb) { ui.region = rb.dataset.region; save(UI_KEY, ui); render(); return; }
      if (e.target.id === "gmForget") { localStorage.removeItem(PASS_KEY); replies = null; render(); return; }
      const bk = e.target.closest("[data-bk]");
      if (bk) { if (bk.dataset.bk === "save") window.JT.backup(); else window.JT.chooseRestore(); return; }
      if (e.target.id === "afCancel") { closeForm(); return; }
      if (e.target.id === "appsAdd") { if ($("#appsForm").hidden || editing) openForm(); else closeForm(); return; }
      if (e.target.id === "appsCsv") { exportCsv(); return; }
      const act = e.target.closest("[data-app-act]");
      if (act) {
        const key = act.closest("[data-app]").dataset.app;
        const what = act.dataset.appAct;
        if (what === "remove") { confirmDelete = key; render(true); const y = $(`#appsList [data-app="${CSS.escape(key)}"] [data-app-act="remove-no"]`); if (y) y.focus(); }
        else if (what === "remove-no") { confirmDelete = null; render(true); }
        else if (what === "remove-yes") removeWithUndo(key);
        else if (what === "edit") openForm(key);
        else if (what === "draft") { draftOpen = draftOpen === key ? null : key; render(true); }
        else if (act.dataset.appAct.startsWith("fu-")) {
          const row = act.closest("tr"), subj = row.querySelector(".fu-subj").value, body = row.querySelector(".fu-body").value;
          if (act.dataset.appAct === "fu-copy") { S.copy(`Subject: ${subj}\n\n${body}`).then((ok) => toast(ok ? "Follow-up copied" : "Your browser blocked copying")); }
          if (act.dataset.appAct === "fu-gmail") window.open(`https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`, "_blank", "noopener");
if (act.dataset.appAct === "fu-done") {
            patch(key, { followedUp: new Date().toISOString(), note: ((apps[key].note || "") + `\nFollowed up ${new Date().toLocaleDateString("en-GB")}`).trim() });
            draftOpen = null; delete drafts[key]; render(true); toast("Noted. Reminder paused for 7 days");
          }
        }
        else { noteOpen = noteOpen === key ? null : key; render(true); const t = noteOpen && $(`#appsList .note-row[data-app="${CSS.escape(key)}"] .app-note`); if (t) t.focus(); }
      }
    });
    $("#appsPanel").addEventListener("change", (e) => {
      if (e.target.dataset.field === "status") { const k = e.target.closest("[data-app]").dataset.app; patch(k, { status: e.target.value }); render(); }
      if (e.target.id === "appsStatus") { ui.status = e.target.value; save(UI_KEY, ui); render(); }
    });
    $("#appsPanel").addEventListener("input", (e) => {
      if (e.target.id === "appsQ") { ui.q = e.target.value; clearTimeout(initUi._t); initUi._t = setTimeout(render, 200); }
      if (e.target.classList.contains("app-note")) { const k = e.target.closest("[data-app]").dataset.app; patch(k, { note: e.target.value }); noteOpen = noteOpen || k; }
      if (e.target.closest(".fu-draft")) { const row = e.target.closest("[data-app]"); drafts[row.dataset.app] = { subject: row.querySelector(".fu-subj").value, body: row.querySelector(".fu-body").value }; }
    });
    $("#appsPanel").addEventListener("focusout", () => setTimeout(() => { if (renderLater) render(); }, 0));
    $("#appsPanel").addEventListener("submit", (e) => {
      e.preventDefault();
      if (e.target.id === "gmUnlock") { const v = $("#gmPass").value; if (v) unlock(v, false); return; }
      if (e.target.id === "appsForm") submitForm();
    });
    $("#appsStatus").innerHTML = `<option value="">All statuses</option>` + Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
    if (ui.status && !STATUS[ui.status]) ui.status = "";
    $("#appsStatus").value = ui.status; $("#appsQ").value = ui.q;
  }
  window.APPS = { add, remove, has, count, appliedAt, regionOf, migrate, render, open, openForm, initUi, loadReplies, reload, all: () => apps, statusOf, followUps, emailMatches, isReply: (st) => REPLIED.includes(st) };
})();
