/* SurgaMed board — saved customer details (Dec 28, 2026): billing address, default ship-to, shipping defaults, how they pay.
   CUSTDET.mount(el, customer) draws the cards in a customer's panel. The cart uses the same details to fill invoices. */
window.CUSTDET = (function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toast = (m) => (window.CRM && CRM.toast ? CRM.toast(m) : alert(m));
  const css = `.cd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-top:6px}
  .cd-card{border:1px solid var(--line,#e2e8f0);border-radius:10px;padding:9px 11px;font-size:13px;background:var(--card,#fff)}
  .cd-card .t{font-size:11px;font-weight:800;color:var(--mut,#64748b);text-transform:uppercase;letter-spacing:.04em;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}
  .cd-card .t button{border:0;background:none;color:#1d4ed8;font-weight:700;cursor:pointer;font-size:12px;padding:0}
  html[data-theme="dark"] .cd-card .t button{color:#7cb6ff}
  .cd-empty{color:var(--mut,#64748b);font-style:italic}
  .cd-form .row{display:flex;gap:8px}.cd-form .row>div{flex:1}`;
  if (!document.getElementById("cdCss")) { const st = document.createElement("style"); st.id = "cdCss"; st.textContent = css; document.head.appendChild(st); }
  const addrLines = (a) => a && a.address_line_1 ? [a.company, a.name, a.address_line_1, a.address_line_2, [a.city, a.state, a.postal_code].filter(Boolean).join(" "), a.country_code && a.country_code !== "US" ? a.country_code : ""].filter(Boolean) : null;
  const addrHtml = (a) => { const l = addrLines(a); return l ? l.map(esc).join("<br>") : '<span class="cd-empty">Not set</span>'; };
  const F = (k, a, f, label, ph, extra) => `<div><label>${label}</label><input data-${k}="${f}" value="${esc((a || {})[f] || (f === "country_code" ? "US" : ""))}" placeholder="${ph || ""}"${extra || ""}></div>`;
  const addrForm = (k, a) => `<div class="row">${F(k, a, "name", "Name", "Contact name")}${F(k, a, "company", "Company", "Company / facility")}</div>
    <div class="row">${F(k, a, "address_line_1", "Address", "Street address")}</div><div class="row">${F(k, a, "address_line_2", "Address line 2", "Suite, attn…")}</div>
    <div class="row">${F(k, a, "city", "City")}${F(k, a, "state", "State")}</div><div class="row">${F(k, a, "postal_code", "ZIP / postal")}${F(k, a, "country_code", "Country (2 letters)", "US", ' maxlength="2" style="text-transform:uppercase"')}</div>`;
  const PAY = ["", "PayPal invoice", "Credit card", "Zelle", "Check", "Wire / ACH", "Net 30", "Cash"];
  const CARRIERS = ["", "UPS", "FedEx", "USPS", "DHL", "Customer pickup", "Freight"];

  async function mount(el, c) {
    el.innerHTML = '<span class="mut">Loading…</span>';
    const { data: p, error } = await CRM.sb.rpc("crm_customer_profile_get", { p_customer_id: c.id });
    if (error || !p) { el.innerHTML = `<span class="mut">${esc(error ? error.message : "Not available")}</span>`; return; }
    const show = () => {
      const ship = p.ship_same !== false ? p.bill : p.ship;
      el.innerHTML = `<div class="cd-grid">
        <div class="cd-card"><div class="t">Billing address <button data-ed>Edit</button></div>${addrHtml(p.bill)}</div>
        <div class="cd-card"><div class="t">Ship to · default <button data-ed>Edit</button></div>${p.ship_same !== false && addrLines(p.bill) ? '<span class="mut">Same as billing</span><br>' : ""}${addrHtml(ship)}</div>
        <div class="cd-card"><div class="t">Shipping <button data-ed>Edit</button></div>${p.carrier || p.ship_account || p.who_pays ? `${esc([p.carrier, p.service].filter(Boolean).join(" "))}${p.who_pays ? `<br>${p.who_pays === "customer" ? "Their account pays" : "Our account pays"}` : ""}${p.ship_account ? `<br>Account # <b>${esc(p.ship_account)}</b>` : ""}` : '<span class="cd-empty">Not set — new orders ask</span>'}</div>
        <div class="cd-card"><div class="t">How they pay <button data-ed>Edit</button></div>${p.pay_method ? `<b>${esc(p.pay_method)}</b>${p.pay_terms ? " · " + esc(p.pay_terms) : ""}${p.pay_notes ? `<br><span class="mut">${esc(p.pay_notes)}</span>` : ""}` : '<span class="cd-empty">Not set — new orders ask</span>'}</div></div>
        ${!addrLines(p.bill) && p.last_address && p.last_address.address_line_1 ? `<div class="mut" style="margin-top:6px">Last order shipped to ${esc(addrLines(p.last_address).join(", "))} <button class="btn" data-use style="margin-left:6px">Save as their address</button></div>` : ""}
        ${p.updated_at && !p.empty ? `<div class="mut" style="margin-top:4px;font-size:11px">Saved ${esc(CRM.dshort(p.updated_at))} by ${esc(String(p.updated_by || "").split("@")[0])}</div>` : ""}`;
      el.querySelectorAll("[data-ed]").forEach((b) => b.onclick = edit);
      const u = el.querySelector("[data-use]"); if (u) u.onclick = async () => { await save({ bill: { ...p.last_address }, ship_same: true }); };
    };
    const edit = () => {
      const bill = p.bill && p.bill.address_line_1 ? p.bill : (p.last_address || {});
      el.innerHTML = `<div class="cd-form">
        <h3 style="margin:6px 0">Billing address</h3>${addrForm("b", bill)}
        <label style="display:flex;gap:6px;align-items:center;margin-top:8px;font-weight:700"><input type="checkbox" id="cdSame" ${p.ship_same !== false ? "checked" : ""} style="width:auto;margin:0"> Ship to the same address</label>
        <div id="cdShip" style="${p.ship_same !== false ? "display:none" : ""}"><h3 style="margin:6px 0">Ship to · default</h3>${addrForm("s", p.ship && p.ship.address_line_1 ? p.ship : bill)}</div>
        <h3 style="margin:10px 0 6px">Shipping</h3>
        <div class="row"><div><label>Carrier</label><select id="cdCar">${CARRIERS.map((x) => `<option ${p.carrier === x ? "selected" : ""}>${x}</option>`).join("")}</select></div><div><label>Service</label><input id="cdSvc" value="${esc(p.service || "")}" placeholder="e.g. Ground, 2-Day"></div></div>
        <div class="row"><div><label>Who pays shipping</label><select id="cdWho"><option value="">Not set</option><option value="us" ${p.who_pays === "us" ? "selected" : ""}>Our account</option><option value="customer" ${p.who_pays === "customer" ? "selected" : ""}>Their account</option></select></div><div><label>Their shipping account #</label><input id="cdAcc" value="${esc(p.ship_account || "")}"></div></div>
        <h3 style="margin:10px 0 6px">How they pay</h3>
        <div class="row"><div><label>Method</label><select id="cdPay">${PAY.map((x) => `<option ${p.pay_method === x ? "selected" : ""}>${x}</option>`).join("")}</select></div><div><label>Terms</label><input id="cdTerms" value="${esc(p.pay_terms || "")}" placeholder="e.g. Pay before shipping"></div></div>
        <label>Payment notes</label><input id="cdPN" value="${esc(p.pay_notes || "")}" placeholder="e.g. Send invoice to ap@clinic.com">
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn" id="cdX">Cancel</button><button class="btn pri" id="cdSv">Save details</button></div></div>`;
      const $ = (s) => el.querySelector(s);
      $("#cdSame").onchange = () => { $("#cdShip").style.display = $("#cdSame").checked ? "none" : ""; };
      $("#cdX").onclick = show;
      $("#cdSv").onclick = async () => {
        const rd = (k) => { const o = {}; el.querySelectorAll(`[data-${k}]`).forEach((i) => o[i.dataset[k]] = i.dataset[k] === "country_code" ? i.value.trim().toUpperCase() : i.value.trim()); return o; };
        const same = $("#cdSame").checked;
        await save({ bill: rd("b"), ship: same ? {} : rd("s"), ship_same: same, carrier: $("#cdCar").value, service: $("#cdSvc").value.trim(), who_pays: $("#cdWho").value, ship_account: $("#cdAcc").value.trim(), pay_method: $("#cdPay").value, pay_terms: $("#cdTerms").value.trim(), pay_notes: $("#cdPN").value.trim() });
      };
    };
    const save = async (patch) => {
      const { data, error } = await CRM.sb.rpc("crm_customer_profile_save", { p_customer_id: c.id, p: patch });
      if (error || !data || !data.ok) return toast((error && error.message) || (data && data.error) || "Not saved");
      toast("Customer details saved");
      const { data: fresh } = await CRM.sb.rpc("crm_customer_profile_get", { p_customer_id: c.id }); if (fresh) Object.assign(p, { empty: false }, fresh); show();
    };
    show();
  }
  return { mount, addrLines };
})();
