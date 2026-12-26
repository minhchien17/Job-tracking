/* People who can help: recruiters, future teammates and referrers, linked to a company. Kept only on this device. */
(() => {
  "use strict";
  const S = window.STORE, { esc, fold } = S, KEY = S.K.contacts;
  const $ = (s) => document.querySelector(s);
  const STATUS = { "": "Not contacted yet", contacted: "Contacted", replied: "Replied", referred: "Referred me" };
  let editing = null, confirmDelete = null;
  const all = () => Object.values(S.read(KEY)).sort((a, b) => fold(a.company).localeCompare(fold(b.company)) || a.name.localeCompare(b.name));
  const sameCompany = (a, b) => !!fold(a).trim() && fold(a).trim() === fold(b).trim();
  const forCompany = (name) => all().filter((c) => sameCompany(c.company, name));

  function row(c, actions) {
    const name = c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)} ↗</a>` : `<b>${esc(c.name)}</b>`;
    return `<li data-contact="${esc(c.id)}"><div>${name}<span class="muted small"> ${esc([c.role, c.company].filter(Boolean).join(" · "))}</span>${c.note ? `<div class="muted small">${esc(c.note)}</div>` : ""}</div>
      <span class="ct-actions"><select class="st-select" data-ct-status aria-label="Status of ${esc(c.name)}">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${c.status === k ? "selected" : ""}>${v}</option>`).join("")}</select>
      ${!actions ? "" : confirmDelete === c.id ? `<span class="confirm">Delete? <button type="button" class="btn small on-red" data-ct="yes">Delete</button><button type="button" class="btn small" data-ct="no">Keep</button></span>`
        : `<button type="button" class="btn ghost small" data-ct="edit" aria-label="Edit ${esc(c.name)}">✎ Edit</button><button type="button" class="btn ghost small" data-ct="del" aria-label="Delete ${esc(c.name)}">✕</button>`}</span></li>`;
  }
  function render() {
    const box = $("#contactsList"); if (!box) return;
    const list = all();
    $("#contactsCount").textContent = list.length ? ` (${list.length})` : "";
    box.innerHTML = list.length ? `<ul class="contact-list">${list.map((c) => row(c, true)).join("")}</ul>`
      : `<p class="muted small">No people yet. Add a recruiter or a future teammate, and they show up in Interview prep for every job at their company.</p>`;
    const names = [...new Set(Object.values(window.APPS ? window.APPS.all() : {}).map((a) => a.company).filter(Boolean))].sort();
    $("#companyNames").innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join("");
  }
  /** Shown inside Interview prep, next to the referral messages. */
  function html(company) {
    const list = forCompany(company);
    return `<div class="prep-contacts" data-company-contacts="${esc(company)}">${list.length ? `<ul class="contact-list">${list.map((c) => row(c)).join("")}</ul>` : `<p class="muted small">You haven't saved anyone at this company.</p>`}
      <button type="button" class="link-btn" data-add-contact="${esc(company)}">+ Add a person at ${esc(company)}</button></div>`;
  }
  function openForm(id, company) {
    const f = $("#contactForm"), c = id ? S.read(KEY)[id] : { company: company || "" }; if (!c) return;
    editing = id || null;
    $("#appsPanel").hidden && window.APPS.open();
    $("#contactsBox").open = true; f.hidden = false; $("#ctErr").textContent = "";
    [["ctName", c.name], ["ctCompany", c.company], ["ctRole", c.role], ["ctUrl", c.url], ["ctNote", c.note]].forEach(([k, v]) => ($("#" + k).value = v || ""));
    setTimeout(() => { f.scrollIntoView({ behavior: "smooth", block: "center" }); $("#ctName").focus({ preventScroll: true }); }, 60);
  }
  function closeForm() { const f = $("#contactForm"); f.reset(); f.hidden = true; editing = null; }
  function setStatus(id, status) { S.mutate(KEY, (o) => { if (o[id]) { o[id].status = status; o[id].updatedAt = new Date().toISOString(); } }); }
  function refreshPrep() { document.querySelectorAll("[data-company-contacts]").forEach((el) => { el.outerHTML = html(el.dataset.companyContacts); }); }

  function initUi() {
    render();
    $("#contactAdd").addEventListener("click", () => ($("#contactForm").hidden || editing ? openForm() : closeForm()));
    $("#ctCancel").addEventListener("click", closeForm);
    $("#contactForm").addEventListener("submit", (e) => {
      e.preventDefault(); e.stopPropagation();
      const v = (id) => $("#" + id).value.trim();
      if (!v("ctName")) { $("#ctErr").textContent = "Add a name."; return; }
      if (v("ctUrl") && !S.link(v("ctUrl"))) { $("#ctErr").textContent = "The link must start with http:// or https://"; return; }
      const id = editing || "c:" + Date.now();
      S.mutate(KEY, (o) => { o[id] = Object.assign({ status: "" }, o[id], { id, name: v("ctName"), company: v("ctCompany"), role: v("ctRole"), url: v("ctUrl"), note: v("ctNote"), updatedAt: new Date().toISOString() }); });
      window.JT.toast(editing ? "Contact updated" : "Contact saved on this device"); closeForm(); render(); refreshPrep();
    });
    $("#contactsList").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ct]"); if (!b) return;
      const id = b.closest("[data-contact]").dataset.contact, a = b.dataset.ct;
      if (a === "edit") { openForm(id); return; }
      if (a === "yes") {
        const old = S.read(KEY)[id]; S.mutate(KEY, (o) => { delete o[id]; }); refreshPrep();
        window.JT.toast("Contact deleted", { label: "Undo", action: () => { S.mutate(KEY, (o) => { o[id] = old; }); render(); refreshPrep(); } });
      }
      confirmDelete = a === "del" ? id : null; render();
    });
    document.addEventListener("change", (e) => { const s = e.target.closest("[data-ct-status]"); if (s) { setStatus(s.closest("[data-contact]").dataset.contact, s.value); render(); } });
    document.addEventListener("click", (e) => { const b = e.target.closest("[data-add-contact]"); if (b) openForm(null, b.dataset.addContact); });
  }
  window.CONTACTS = { initUi, render, html, forCompany };
})();
