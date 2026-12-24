/* Shared browser storage: everything you save (marks, notes, applications, contacts) lives on this device.
   Every change re-reads the stored copy first, so two open tabs never overwrite each other. */
(() => {
  "use strict";
  const K = {
    marks: "jobtracker.marks.v1", notes: "jobtracker.notes.v1", dates: "jobtracker.markdates.v1", apps: "jobtracker.apps.v1",
    saved: "jobtracker.savedJobs.v1", contacts: "jobtracker.contacts.v1", prep: "jobtracker.prep.v1", plan: "jobtracker.learnplan.v1",
    name: "jobtracker.myName.v1", lastBackup: "jobtracker.lastBackup.v1", snooze: "jobtracker.backupSnooze.v1",
  };
  const STATUSES = ["applied", "received", "reply", "assessment", "interview", "rejected", "offer", "withdrawn"];
  const BAD_KEYS = ["__proto__", "constructor", "prototype"];
  const NOTE_MAX = 200000;                                 // only stops a broken file, no real note is this long
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const str = (v, max = 500) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, max) : "");
  const isoOr = (v, d) => { const t = typeof v === "string" ? new Date(v) : null; return t && !isNaN(t) ? t.toISOString() : d; };
  const link = (v) => (/^https?:\/\//i.test(str(v, 2000)) ? str(v, 2000) : "");

  // ------------------------------------------------------------------ read and write
    function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
  function save(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch {
      if (window.JT && window.JT.toast) window.JT.toast("Not saved: this browser's storage is full or blocked. Download a backup now.", { ms: 9000, hold: true });
      return false;
    }
  }
  /** Re-read the stored object, change it with fn, write it back. Returns the new object. */
  function mutate(k, fn) {
    const cur = clean[k] ? clean[k](load(k, {})) : (isObj(load(k, {})) ? load(k, {}) : {});
    const next = fn(cur) || cur;
    return save(k, next) ? next : read(k);                   // when it can't be saved, the page keeps showing what really is stored
  }
  const read = (k) => (clean[k] ? clean[k](load(k, {})) : load(k, {}));
  /** cb runs when another tab changes one of the keys. */
  function onOther(keys, cb) { window.addEventListener("storage", (e) => { if (e.key === null || keys.includes(e.key)) cb(e.key); }); }

  // ------------------------------------------------------------------ validation: a damaged record must never break the page
  function entries(o) { return isObj(o) ? Object.entries(o).filter(([k]) => k && !BAD_KEYS.includes(k)) : []; }
  function mapOf(o, fn) { const out = {}; entries(o).forEach(([k, v]) => { const r = fn(v, k); if (r !== null && r !== undefined && r !== "") out[k] = r; }); return out; }
  function cleanApp(r, key) {
    if (!isObj(r)) return null;
    const title = str(r.title, 300).trim(), company = str(r.company, 200).trim();
    if (!title && !company) return null;
    const at = isoOr(r.appliedAt, "");
    const out = {
      key, title: title || "Untitled job", company, location: str(r.location, 300), mode: ["remote", "hybrid", "onsite"].includes(r.mode) ? r.mode : "",
      region: r.region === "vn" ? "vn" : "intl", url: link(r.url), appliedAt: at || isoOr(r.updatedAt, "2000-01-01T00:00:00.000Z"),
      status: STATUSES.includes(r.status) ? r.status : "", note: str(r.note, NOTE_MAX), family: str(r.family, 100), ctype: str(r.ctype, 100), source: str(r.source, 100),
    };
    if (!at || r.dateUnknown) out.dateUnknown = true;
    if (isoOr(r.followedUp, "")) out.followedUp = isoOr(r.followedUp, "");
    if (isoOr(r.updatedAt, "")) out.updatedAt = isoOr(r.updatedAt, "");
    if (r.manual) out.manual = true;
    return out;
  }
  function cleanSaved(r, key) {
    if (!isObj(r)) return null;
    const title = str(r.title, 300).trim();
    if (!title) return null;
    return { key, title, company: str(r.company, 200), location: str(r.location, 300), mode: ["remote", "hybrid", "onsite"].includes(r.mode) ? r.mode : "",
      url: link(r.url), salary: str(r.salary, 120), source: str(r.source, 100), savedAt: isoOr(r.savedAt, new Date().toISOString()), manual: !!r.manual };
  }
  function cleanContact(r, id) {
    if (!isObj(r)) return null;
    const name = str(r.name, 120).trim();
    if (!name) return null;
    return { id, name, company: str(r.company, 200), role: str(r.role, 200), url: link(r.url), note: str(r.note, 2000), status: ["", "contacted", "replied", "referred"].includes(r.status) ? r.status : "",
      updatedAt: isoOr(r.updatedAt, new Date().toISOString()) };
  }
  const ticks = (o) => mapOf(o, (v) => (isObj(v) ? mapOf(v, (x) => (x ? true : null)) : null));
  const clean = {
    [K.marks]: (o) => mapOf(o, (v) => (["saved", "hidden", "applied"].includes(v) ? v : null)),
    [K.notes]: (o) => mapOf(o, (v) => str(v, NOTE_MAX)),
    [K.dates]: (o) => mapOf(o, (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v)) ? v : null)),
    [K.apps]: (o) => mapOf(o, cleanApp), [K.saved]: (o) => mapOf(o, cleanSaved), [K.contacts]: (o) => mapOf(o, cleanContact),
    [K.prep]: ticks, [K.plan]: ticks,
  };

  // ------------------------------------------------------------------ backup and restore
  const PARTS = [["marks", K.marks], ["notes", K.notes], ["markDates", K.dates], ["applications", K.apps], ["savedJobs", K.saved], ["contacts", K.contacts], ["prep", K.prep], ["learningPlan", K.plan]];
  /** Tokens, passphrases, AI keys and the CV itself are left out on purpose. */
  function backupData() {
    const d = { app: "job-tracker", version: 2, saved_at: new Date().toISOString() };
    PARTS.forEach(([n, k]) => (d[n] = read(k)));
    return d;
  }
  function noteBackup() { save(K.lastBackup, new Date().toISOString()); try { localStorage.removeItem(K.snooze); } catch {} }
  /** Merge a backup file into this device. What is already here wins unless the backup holds a newer copy. */
  function restore(text) {
    let d; try { d = JSON.parse(text); } catch { throw new Error("That file isn't a Job Tracker backup."); }
    if (!isObj(d) || !PARTS.some(([n]) => isObj(d[n]))) throw new Error("That file isn't a Job Tracker backup.");
    const before = {}; PARTS.forEach(([, k]) => (before[k] = localStorage.getItem(k)));
    const count = {}; let skipped = 0, failed = false;
    PARTS.forEach(([n, k]) => {
      if (!isObj(d[n])) return;
      const inc = clean[k](d[n]);
      skipped += Object.keys(d[n]).length - Object.keys(inc).length;
      const cur = read(k); let added = 0;
      entries(inc).forEach(([key, v]) => {
        if (k === K.prep || k === K.plan) { cur[key] = Object.assign({}, v, cur[key]); return; }
        const mine = cur[key];
        const newer = isObj(mine) && isObj(v) && v.updatedAt && (!mine.updatedAt || v.updatedAt > mine.updatedAt);
        if (mine === undefined || newer) { cur[key] = v; added++; }
      });
      if (!save(k, cur)) failed = true;
      count[n] = added;
    });
    const undo = () => Object.entries(before).forEach(([k, v]) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} });
    if (failed) { undo(); throw new Error("This browser's storage is full, so nothing was restored."); }
    return { count, skipped, undo };
  }
  function backupState() {
    const n = Object.keys(read(K.apps)).length + Object.keys(read(K.marks)).length + Object.keys(read(K.notes)).length + Object.keys(read(K.contacts)).length;
    const last = isoOr(load(K.lastBackup, ""), ""), snooze = isoOr(load(K.snooze, ""), "");
    const days = last ? Math.floor((Date.now() - new Date(last)) / 864e5) : null;
    const snoozed = snooze && Date.now() - new Date(snooze) < 7 * 864e5;
    return { items: n, last, days, due: n >= 3 && !snoozed && (days === null || days >= 14) };
  }

  // ------------------------------------------------------------------ small shared helpers
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  // A leading = + - @ would run as a formula in Excel, so it's written as text.
  function csvCell(v) { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {} ta.remove(); return ok;
  }
  const myName = () => { const o = load(K.name, ""); return typeof o === "string" ? o.trim() : ""; };

  window.STORE = { K, STATUSES, load, save, mutate, read, onOther, backupData, noteBackup, backupState, restore, esc, fold, csvCell, copy, link, myName,
    setMyName: (v) => save(K.name, String(v || "").trim().slice(0, 80)), snoozeBackup: () => save(K.snooze, new Date().toISOString()) };
})();
