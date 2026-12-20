/* Root CV: the CV the daily research uses. View it, and replace it (saved to the GitHub repository, which starts a refresh). */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const TOKEN_KEY = "jobtracker.ghToken.v1";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let rootText = null, pendingFp = null, draft = null;

  // same rules as scraper/cv_profile.py
  function redact(t) {
    return t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email removed]")
      .replace(/(?:https?:\/\/)?(?:www\.)?(?:linkedin|facebook|github|zalo)\.[\w./-]+/gi, "[link removed]")
      .replace(/(?<!\d)(?:\+?\d[\d .()-]{7,}\d)(?!\d)/g, (m) => (/^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(m.trim()) ? m : "[phone removed]"));
  }
  async function fingerprint(text) {
    const norm = text.replace(/\s+/g, " ").trim().toLowerCase();
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(norm));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
  }
  const repo = () => ((window.JT.data() || {}).repo !== "owner/repo" && (window.JT.data() || {}).repo) || (() => {
    const owner = location.hostname.split(".")[0], name = location.pathname.split("/").filter(Boolean)[0];
    return owner && name ? `${owner}/${name}` : "";
  })();
  const when = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) : "unknown");
  const chips = (arr, cls = "") => (arr || []).map((x) => `<span class="chip ${cls}">${esc(x)}</span>`).join(" ");

  async function loadText() {
    if (rootText != null) return rootText;
    try { rootText = await (await fetch("data/root-cv.txt", { cache: "no-cache" })).text(); } catch { rootText = ""; }
    return rootText;
  }
  // Is there a newer root CV in the repository than the one today's data was built from?
  async function checkPending() {
    const r = repo(), info = (window.JT.data() || {}).root_cv;
    if (!r || !info) return;
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${r}/main/cv/root-cv.txt?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) { pendingFp = null; return; }
      const txt = await res.text();
      const fp = await fingerprint(txt);
      pendingFp = fp !== info.fingerprint ? fp : null;
    } catch { pendingFp = null; }
    render();
  }

  function render() {
    const D = window.JT.data(); if (!D) return;
    const i = D.root_cv || {};
    const btn = $("#openRoot"); if (btn) btn.title = `Daily research uses: ${i.file_name || "root CV"}`;
    if ($("#rootPanel").hidden) return;
    const mode = { baseline: "Using the hand-tuned matching profile written for this CV.", derived: "The matching profile was adapted automatically from this CV.",
      missing: "No root CV file found; using the settings file only." }[i.mode] || "";
    $("#rootInfo").innerHTML = `
      <div class="root-card">
        <div class="root-file"><span class="file-ico">CV</span><div><b>${esc(i.file_name || "root-cv.txt")}</b>
          <div class="muted small">Saved ${esc(when(i.uploaded_at))}${i.uploaded_by ? " · " + esc(i.uploaded_by) : ""} · fingerprint <code>${esc(i.fingerprint || "")}</code></div>
          <div class="muted small">Used by today's research (data built ${esc(D.generated_at.replace("T", " ").slice(0, 16))}, Vietnam time). ${esc(mode)}</div></div></div>
        ${pendingFp ? `<div class="root-pending">A newer root CV is saved in the repository (fingerprint <code>${esc(pendingFp)}</code>). The jobs switch to it when the refresh finishes, usually within 5 to 10 minutes.
          <a href="https://github.com/${esc(repo())}/actions" target="_blank" rel="noopener">See the refresh ↗</a></div>` : ""}
        <div class="kv root-kv">
          <div><span class="k">Name</span><span>${esc(i.name || "")}</span></div>
          <div><span class="k">Experience</span><span>${i.years ? i.years + "+ years" : "not stated"}</span></div>
          <div class="wide"><span class="k">Job titles read from the CV</span><span>${chips(i.titles) || "none found"}</span></div>
          <div class="wide"><span class="k">Skills read from the CV</span><span>${chips(i.skills) || "none found"}</span></div>
          ${i.mode === "derived" ? `<div class="wide"><span class="k">Adapted</span><span class="muted small">${i.kept_skills} matching skills kept at full weight${i.added_skills && i.added_skills.length ? `; added: ${esc(i.added_skills.join(", "))}` : ""}${i.reduced_skills && i.reduced_skills.length ? `; counted less (not on the CV): ${esc(i.reduced_skills.join(", "))}` : ""}</span></div>` : ""}
        </div>
      </div>`;
  }

  async function toggleText() {
    const box = $("#rootText");
    if (!box.hidden) { box.hidden = true; return; }
    box.textContent = (await loadText()) || "(The root CV text isn't in today's data yet.)";
    box.hidden = false;
  }

  // ------------------------------------------------------------------ replace
  async function onFile(e) {
    const f = e.target.files[0]; if (!f) return;
    const st = $("#rcStatus"); st.textContent = "Reading the file…";
    try {
      const text = await window.CV.readFile(f);
      $("#rcText").value = redact(text).replace(/\n{3,}/g, "\n\n").trim();
      draft = { file_name: f.name };
      preview(); st.textContent = "Check the text below (contact details are already removed), then save it.";
    } catch (err) { st.textContent = "Couldn't read that file: " + err.message; }
  }
  function preview() {
    const t = $("#rcText").value;
    if (!t.trim()) { $("#rcPreview").innerHTML = ""; return; }
    const skills = window.CV.SKILLS.filter((s) => s.rx.test(t)).map((s) => s.label);
    $("#rcPreview").innerHTML = `<div class="muted small">Read from this text: <b>${esc(window.CV.guessName(t))}</b> · ${window.CV.guessYears(t) ? window.CV.guessYears(t) + "+ years · " : ""}
      titles: ${esc(window.CV.guessTitles(t).join(", ") || "none found")}</div><div class="chips-row">${chips(skills.slice(0, 30))}</div>`;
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
    const text = redact($("#rcText").value).trim();
    if (text.length < 200) { st.textContent = "The CV text looks too short. Upload the file or paste the full CV first."; return; }
    const tok = $("#rcToken").value.trim();
    if (tok) localStorage.setItem(TOKEN_KEY, tok);
    if (!localStorage.getItem(TOKEN_KEY)) { st.textContent = "Add a GitHub token first (see the steps above the box)."; return; }
    $("#rcSave").disabled = true; st.textContent = "Saving to GitHub…";
    try {
      const meta = { file_name: (draft && draft.file_name) || "Pasted text", uploaded_at: new Date().toISOString(), uploaded_by: "dashboard",
        note: "This is the CV the daily research uses. Replace it with the 'Replace root CV' button on the dashboard. Contact details are removed before it is saved here because this repository is public." };
      const ref = await gh("/git/ref/heads/main");
      const base = await gh(`/git/commits/${ref.object.sha}`);
      const tree = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree: [
        { path: "cv/root-cv.txt", mode: "100644", type: "blob", content: text + "\n" },
        { path: "cv/root-cv.json", mode: "100644", type: "blob", content: JSON.stringify(meta, null, 2) + "\n" }] }) });
      const commit = await gh("/git/commits", { method: "POST", body: JSON.stringify({ message: `Replace root CV (${meta.file_name})`, tree: tree.sha, parents: [ref.object.sha] }) });
      await gh("/git/refs/heads/main", { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
      pendingFp = await fingerprint(text);
      st.innerHTML = `Saved. A refresh has started and the jobs will be re-scored against this CV in about 5 to 10 minutes.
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
    $("#openRoot").addEventListener("click", () => ($("#rootPanel").hidden ? open() : ($("#rootPanel").hidden = true)));
    ["openCv", "openSettings", "openApps"].forEach((id) => { const b = document.getElementById(id); if (b) b.addEventListener("click", () => ($("#rootPanel").hidden = true)); });
    $("#rootPanel").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) $("#rootPanel").hidden = true; });
    $("#rootView").addEventListener("click", toggleText);
    $("#rootDownload").addEventListener("click", async () => window.JT.download("root-cv.txt", await loadText(), "text/plain"));
    $("#rootReplaceBtn").addEventListener("click", () => {
      const b = $("#rootReplace"); b.hidden = !b.hidden;
      $("#rcTokenState").textContent = localStorage.getItem(TOKEN_KEY) ? "A token is saved on this device. Leave the box empty to use it." : "";
      $("#rcUploadLink").href = `https://github.com/${repo()}/tree/main/cv`;
    });
    $("#rcFile").addEventListener("change", onFile);
    $("#rcText").addEventListener("input", () => { clearTimeout(initUi._t); initUi._t = setTimeout(preview, 300); });
    $("#rcSave").addEventListener("click", save);
    $("#rcForget").addEventListener("click", () => { localStorage.removeItem(TOKEN_KEY); $("#rcTokenState").textContent = "Token removed from this device."; });
    render();
  }

  window.ROOTCV = { initUi, open, render };
})();
