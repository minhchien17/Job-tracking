/* Job Tracker: installable app, automatic updates, theme, mobile tab bar. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const root = document.documentElement;
  const toast = (m) => (window.JT && window.JT.toast ? window.JT.toast(m) : null);
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  /* ---------- theme: auto / light / dark ---------- */
  const THEME_KEY = "jobtracker.theme";
  const ORDER = ["auto", "light", "dark"];
  const LABEL = { auto: "Auto", light: "Light", dark: "Dark" };
  const mq = matchMedia("(prefers-color-scheme: light)");
  function applyTheme(pref) {
    const t = pref === "auto" ? (mq.matches ? "light" : "dark") : pref;
    root.dataset.theme = t; root.dataset.themePref = pref;
    const m = document.getElementById("themeColor"); if (m) m.content = t === "light" ? "#ffffff" : "#0a0d13";
    const s = $("#sheetTheme"); if (s) s.textContent = LABEL[pref];
    $$(".theme-btn").forEach((b) => (b.title = `Theme: ${LABEL[pref]} (click to change)`));
  }
  function pref() { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch { return "auto"; } }
  function cycleTheme() {
    const next = ORDER[(ORDER.indexOf(pref()) + 1) % ORDER.length];
    try { localStorage.setItem(THEME_KEY, next); } catch {}
    applyTheme(next); toast(`Theme: ${LABEL[next]}`);
  }
  mq.addEventListener("change", () => { if (pref() === "auto") applyTheme("auto"); });

  /* ---------- install ---------- */
  let deferred = null;
  function showInstall(on) { $$(".install-btn").forEach((b) => (b.hidden = !on)); }
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; showInstall(true); });
  window.addEventListener("appinstalled", () => { deferred = null; showInstall(false); toast("Installed. Open Job Tracker from your apps."); });
  function banner(html, actions) {
    const old = $(".banner"); if (old) old.remove();
    const d = document.createElement("div"); d.className = "banner"; d.setAttribute("role", "status");
    d.innerHTML = `<div>${html}</div>${actions || ""}<button type="button" class="x" aria-label="Close">×</button>`;
    d.querySelector(".x").onclick = () => d.remove();
    document.body.appendChild(d); return d;
  }
  async function install() {
    if (deferred) {
      deferred.prompt();
      const { outcome } = await deferred.userChoice; deferred = null;
      if (outcome === "accepted") showInstall(false);
      return;
    }
    if (standalone()) { toast("Already running as an app"); return; }
    if (isIos) {
      banner(`To install on iPhone or iPad: tap <b>Share</b> <svg class="ios-share" viewBox="0 0 24 24" width="16" height="16"><path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg> in Safari, then <b>Add to Home Screen</b>.`);
    } else {
      banner(`To install: open the browser menu (⋮) and choose <b>Install Job Tracker</b> or <b>Add to Home screen</b>. In Edge: <b>Apps › Install this site as an app</b>.`);
    }
  }
  // Safari never fires beforeinstallprompt, so show the button with instructions there.
  if (!standalone() && isIos) showInstall(true);

  /* ---------- service worker: offline + self update ---------- */
  const loadedAt = Date.now();
  let reg = null;
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloading) return;          // first install: nothing to refresh
      const busy = document.activeElement && /input|textarea|select/i.test(document.activeElement.tagName);
      if (Date.now() - loadedAt < 8000 && !busy) { reloading = true; sessionStorage.setItem("jt.updated", "1"); location.reload(); return; }
      const b = banner("A new version of Job Tracker is ready.", `<button type="button" class="btn primary small">Refresh</button>`);
      b.querySelector(".btn").onclick = () => { reloading = true; sessionStorage.setItem("jt.updated", "1"); location.reload(); };
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).then((r) => { reg = r; }).catch(() => {});
    });
    // Look for a new daily build when the app comes back to the screen, at most once an hour.
    let lastCheck = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && reg && Date.now() - lastCheck > 3600e3) { lastCheck = Date.now(); reg.update().catch(() => {}); }
    });
  }
  async function checkUpdates() {
    if (!reg) { location.reload(); return; }
    toast("Checking for updates…");
    try { await reg.update(); } catch {}
    setTimeout(() => { if (!reg.installing && !reg.waiting) location.reload(); }, 1200);
  }

  /* ---------- mobile tab bar ---------- */
  const PANELS = { apps: ["appsPanel", "openApps"], progress: ["progressPanel", "openProgress"], root: ["rootPanel", "openRoot"], cv: ["cvPanel", "openCv"], settings: ["settingsPanel", "openSettings"], addjob: ["addJobPanel", "openAddJob"] };
  function closeAll(except) { Object.keys(PANELS).forEach((k) => { if (k !== except) { const p = document.getElementById(PANELS[k][0]); if (p) p.hidden = true; } }); }
  function closeSheet() { const s = $("#moreSheet"); if (!s.classList.contains("open")) return false; s.classList.remove("open"); const b = $('.tabbar [data-tab="more"]'); if (b && s.contains(document.activeElement)) b.focus(); trackHistory(); return true; }
  const openPanel = () => Object.keys(PANELS).find((k) => { const p = document.getElementById(PANELS[k][0]); return p && !p.hidden; });
  /* Back closes an open panel before it leaves the app; Escape does the same on a keyboard. */
  let trackT = 0, ownBack = false;
  const sheetOpen = () => $("#moreSheet").classList.contains("open");
  function trackHistory() { clearTimeout(trackT); trackT = setTimeout(syncHistory, 0); }     // once, after every change of this click is done
  function syncHistory() {
    if (ownBack) return;
    const open = !!openPanel() || sheetOpen(), marked = !!(history.state && history.state.jtPanel);
    if (open && !marked) history.pushState({ jtPanel: true }, "");
    else if (!open && marked) { ownBack = true; history.back(); }
  }
  window.addEventListener("popstate", () => {
    if (ownBack) { ownBack = false; trackHistory(); return; }        // our own clean-up, not the Back button
    if (history.state && history.state.jtPanel) { if (!openPanel() && !sheetOpen()) trackHistory(); return; }
    if (closeSheet()) trackHistory(); else if (openPanel()) closeAll();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || closeSheet()) return;
    const pop = $("#moreToolsPop");
    if (pop && !pop.hidden) { pop.hidden = true; $("#moreTools").setAttribute("aria-expanded", "false"); $("#moreTools").focus(); return; }
    const el = document.activeElement;
    if (el && /input|textarea|select/i.test(el.tagName)) { if (!el.closest("#list")) el.blur(); return; }   // first Escape leaves the box, the next one closes
    const k = openPanel(); if (k) { closeAll(); const b = document.getElementById(PANELS[k][1]); if (b) b.focus(); }
  });
  function openTab(t) {
    closeSheet();
    if (t === "jobs") { closeAll(); window.scrollTo({ top: 0, behavior: "smooth" }); syncTabs(); return; }
    if (t === "more") { $("#moreSheet").classList.add("open"); trackHistory(); const f = $("#moreSheet button"); if (f) f.focus(); return; }
    const [pid, bid] = PANELS[t];
    closeAll(t);
    const p = document.getElementById(pid);
    if (p && p.hidden) document.getElementById(bid).click();
    setTimeout(() => { const el = document.getElementById(pid); if (el && !el.hidden) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
  }
  function syncTabs() {
    let on = "jobs";
    ["apps", "progress", "root"].forEach((k) => { const p = document.getElementById(PANELS[k][0]); if (p && !p.hidden) on = k; });
    ["cv", "settings", "addjob"].forEach((k) => { const p = document.getElementById(PANELS[k][0]); if (p && !p.hidden) on = "more"; });
    $$(".tabbar [data-tab]").forEach((b) => { b.classList.toggle("on", b.dataset.tab === on); if (b.dataset.tab === on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    trackHistory();
  }

  /* ---------- start ---------- */
  function start() {
    trackHistory();                                                  // a reload with a panel open leaves its history entry behind
    applyTheme(pref());
    const font = document.getElementById("fontCss"); if (font) font.media = "all";      // the font never delays the page
    $$(".theme-btn").forEach((b) => b.addEventListener("click", cycleTheme));
    $$(".install-btn").forEach((b) => b.addEventListener("click", install));
    $$(".tabbar [data-tab]").forEach((b) => b.addEventListener("click", () => openTab(b.dataset.tab)));
    $("#moreSheet").addEventListener("click", (e) => {
      const b = e.target.closest("[data-more]");
      if (!b) { if (e.target === $("#moreSheet")) closeSheet(); return; }
      const a = b.dataset.more;
      if (a === "theme") { cycleTheme(); return; }
      closeSheet();
      if (a === "backup") window.JT.backup();
      else if (a === "restore") window.JT.chooseRestore();
      else if (a === "install") install();
      else if (a === "refresh") checkUpdates();
      else openTab(a);
    });
    const obs = new MutationObserver((recs) => {             // one panel at a time, however it was opened
      const shown = recs.map((x) => x.target).filter((p) => !p.hidden).pop();
      if (shown) closeAll(Object.keys(PANELS).find((k) => PANELS[k][0] === shown.id));
      syncTabs();
    });
    Object.values(PANELS).forEach(([pid]) => { const p = document.getElementById(pid); if (p) obs.observe(p, { attributes: true, attributeFilter: ["hidden"] }); });
    const ac = $("#appsCount"), tc = $("#tbAppsCount");
    if (ac && tc) new MutationObserver(() => (tc.textContent = ac.textContent)).observe(ac, { childList: true, characterData: true, subtree: true });

    const top = $("#toTop");
    let ticking = false;
    window.addEventListener("scroll", () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => { top.classList.toggle("show", window.scrollY > 900); ticking = false; });
    }, { passive: true });
    top.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

    if (sessionStorage.getItem("jt.updated")) { sessionStorage.removeItem("jt.updated"); setTimeout(() => toast("Updated to the latest version"), 600); }
  }
  // Shortcuts from the installed app icon (?open=apps, ?open=progress, ?open=top) once the data is in.
  function handleOpen() {
    const want = new URLSearchParams(location.search).get("open"); if (!want) return;
    let tries = 0;
    const t = setInterval(() => {
      const ready = window.JT && window.JT.data && window.JT.data();
      if (ready || ++tries > 50) {
        clearInterval(t); if (!ready) return;
        if (want === "top") { const q = document.querySelector('#quick [data-quick="top"]'); if (q) q.click(); }
        else if (PANELS[want]) openTab(want);
        history.replaceState(null, "", location.pathname);
      }
    }, 100);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { start(); handleOpen(); });
  else { start(); handleOpen(); }
  window.PWA = { install, cycleTheme, checkUpdates };
})();
