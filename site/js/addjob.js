/* Save a job from any website: by form, by a bookmark button in your browser, or by Share on an Android phone. */
(() => {
  "use strict";
  const S = window.STORE, $ = (s) => document.querySelector(s);
  const TRACK = /^(utm_\w+|gclid|fbclid|mc_\w+|ref_?source|ta_source|trk\w*|refid|trackingid|igshid|src)$/i;
  const SITES = { "vietnamworks.com": "VietnamWorks", "topcv.vn": "TopCV", "itviec.com": "ITviec", "topdev.vn": "TopDev", "linkedin.com": "LinkedIn", "careerviet.vn": "CareerViet", "glints.com": "Glints", "indeed.com": "Indeed" };

  function cleanUrl(u) {
    try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return ""; [...x.searchParams.keys()].forEach((k) => { if (TRACK.test(k)) x.searchParams.delete(k); }); return x.href; } catch { return ""; }
  }
  function siteName(u) {
    try { const h = new URL(u).hostname.replace(/^(www|m|vn)\./, ""); return SITES[Object.keys(SITES).find((k) => h === k || h.endsWith("." + k))] || h; } catch { return ""; }
  }
  /** Page titles look like "Job at Company | Site" or "Job - Company - Site". Only a guess: the form lets you fix it. */
  function guess(pageTitle, url) {
    let t = String(pageTitle || "").replace(/\s+/g, " ").trim().slice(0, 300).replace(/^\(\d+\)\s*/, "");
    const site = S.fold(siteName(url)).split(".")[0];
    let parts = t.split(/\s+[|·–—-]\s+/).filter((p) => p && !(site && S.fold(p).replace(/\s/g, "").includes(site.replace(/\s/g, ""))));
    if (!parts.length) parts = [t];
    const at = parts[0].match(/^(.{3,}?)\s+(?:at|tại|@)\s+(.{2,})$/i), hiring = parts[0].match(/^(.{2,}?)\s+hiring\s+(.{3,}?)(?:\s+in\s+.+)?$/i);
    if (hiring) return { title: hiring[2], company: hiring[1] };
    if (at) return { title: at[1], company: at[2] };
    return { title: parts[0] || "", company: parts[1] || "" };
  }

  function open(pre) {
    const p = $("#addJobPanel"), v = pre || {};
    ["cvPanel", "settingsPanel", "appsPanel", "rootPanel", "progressPanel"].forEach((id) => { $("#" + id).hidden = true; });
    p.hidden = false; $("#ajErr").textContent = "";
    [["ajUrl", v.url], ["ajTitle", v.title], ["ajCompany", v.company], ["ajLocation", ""], ["ajSalary", ""], ["ajNote", ""]].forEach(([k, x]) => ($("#" + k).value = x || ""));
    p.scrollIntoView({ behavior: "smooth", block: "start" });
    $(v.url ? "#ajTitle" : "#ajUrl").focus({ preventScroll: true });
  }
  function submit(applied) {
    const v = (id) => $("#" + id).value.trim(), url = cleanUrl(v("ajUrl"));
    if (v("ajUrl") && !url) { $("#ajErr").textContent = "The link must start with http:// or https://"; return; }
    if (!v("ajTitle")) { $("#ajErr").textContent = "Add a job title."; $("#ajTitle").focus(); return; }
    if (applied && !v("ajCompany")) { $("#ajErr").textContent = "Add the company, so replies can be matched to it."; $("#ajCompany").focus(); return; }
    const same = url && Object.values(S.read(S.K.saved)).find((r) => r.url === url && S.read(S.K.marks)[r.key] === "saved");
    if (same && !applied) { $("#ajErr").textContent = `You already saved this link as "${same.title}".`; return; }
    const key = same ? same.key : window.JT.saveManual({ title: v("ajTitle"), company: v("ajCompany"), location: v("ajLocation"), mode: $("#ajMode").value, url, salary: v("ajSalary"), source: siteName(url) });
    if (!S.read(S.K.saved)[key]) return;                                       // storage is full: keep what you typed on screen
    if (v("ajNote")) S.mutate(S.K.notes, (o) => { o[key] = v("ajNote"); });
    window.JT.reload();
    $("#addJobPanel").hidden = true;
    if (applied) { if (window.JT.otherCv()) window.JT.useMine(); window.APPS.add(window.JT.job(key)); window.JT.refresh(key); window.APPS.open(key); window.JT.toast("Saved and added to My applications"); }
    else { window.JT.showSaved(); window.JT.toast("Job saved"); $(".results").scrollIntoView({ behavior: "smooth" }); }
  }
  // The bookmark sends only the page's address and title, and only to this app.
  const bookmarklet = () => `javascript:(()=>{window.open(${JSON.stringify(location.origin + location.pathname)}+"?add="+encodeURIComponent(location.href)+"&title="+encodeURIComponent(document.title),"_blank")})()`;

  /** Opened by the bookmark (?add=…&title=…) or by Share on Android (?title=…&text=…&add=…) */
  function fromAddress() {
    const q = new URLSearchParams(location.search);
    if (!q.has("add") && !q.has("text")) return;
    const text = q.get("text") || "", inText = ((text.match(/https?:\/\/\S+/) || [])[0] || "").replace(/[).,;:!?\]>"']+$/, "");
    const url = cleanUrl(q.get("add") || inText);
    const g = guess(q.get("title") || text.replace(inText, ""), url);
    history.replaceState(null, "", location.pathname);
    open({ url, title: g.title, company: g.company });
  }
  function initUi() {
    $("#openAddJob").addEventListener("click", () => ($("#addJobPanel").hidden ? open() : ($("#addJobPanel").hidden = true)));
    $("#addJobPanel").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) $("#addJobPanel").hidden = true; });
    $("#addJobForm").addEventListener("submit", (e) => { e.preventDefault(); submit(false); });
    $("#ajApplied").addEventListener("click", () => submit(true));
    const b = $("#bookmarklet"); b.href = bookmarklet();
    b.addEventListener("click", (e) => { e.preventDefault(); window.JT.toast("Drag this button to your bookmarks bar. It doesn't do anything here.", { ms: 5000 }); });
    fromAddress();
  }
  window.ADDJOB = { initUi, open: () => open(), guess, cleanUrl, siteName };
})();
