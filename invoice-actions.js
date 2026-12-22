/* SurgaMed board — invoice actions on the Invoices page (Dec 22, 2026).
   Mark paid (check / QuickBooks / cash / Zelle / wire / bank / card / other) -> board-actions mark_paid (PayPal payment record; pp-invoice-watch
   creates the ShipStation order; linked stock comes off DotMed). Change / cancel / send drafts -> the Assistant (its edit_draft keeps stock links right). */
window.INVACT = (function () {
  const { sb, esc, money, toast } = CRM;
  const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/board-actions";
  const APIKEY = "sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  async function call(body) {
    const { data: { session } } = await sb.auth.getSession(); if (!session) return { ok: false, error: "Your sign-in expired — reload the page." };
    const r = await fetch(FN, { method: "POST", headers: { "content-type": "application/json", apikey: APIKEY, Authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({ ok: false, error: "No answer from the server (HTTP " + r.status + ")" }));
  }
  const today = () => CRM.today();
  function drawer(title) {
    const ov = document.createElement("div"); ov.className = "ov";
    ov.innerHTML = `<div class="drw"><div class="row" style="align-items:center"><h2 style="flex:1">${esc(title)}</h2><button class="btn" data-x>Close</button></div><div data-body><p class="mut">Loading…</p></div></div>`;
    document.body.appendChild(ov); ov.querySelector("[data-x]").onclick = () => ov.remove(); ov.onclick = e => { if (e.target === ov) ov.remove(); };
    return { ov, body: ov.querySelector("[data-body]") };
  }
  async function markPaid(num, id, amount) {
    const { ov, body } = drawer("Mark invoice #" + num + " paid");
    body.innerHTML = `<p class="mut">For payments received outside PayPal. PayPal records the payment, the ShipStation order is created automatically within 5 minutes, the sale is documented, and any stock still linked to the invoice comes off DotMed.</p>
      <label>How did they pay?</label><select id="mpM"><option value="">Pick…</option><option value="check">Check</option><option value="quickbooks">QuickBooks</option><option value="cash">Cash</option><option value="zelle">Zelle</option><option value="wire">Wire transfer</option><option value="bank">Bank transfer / ACH</option><option value="card">Card (outside PayPal)</option><option value="other">Other</option></select>
      <div class="row"><div><label>Amount ($)</label><input id="mpA" type="number" step="0.01" min="0" value="${amount != null ? Number(amount).toFixed(2) : ""}"></div><div><label>Date received</label><input id="mpD" type="date" value="${today()}"></div></div>
      <label>Note (check #, reference…)</label><input id="mpN" placeholder="e.g. Check #1042">
      <div id="mpC" style="margin-top:12px"></div>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn acc" id="mpGo">Mark paid</button></div><div id="mpR"></div>`;
    const $ = s => ov.querySelector(s);
    $("#mpGo").onclick = () => {
      const m = $("#mpM").value; if (!m) return toast("Pick how they paid");
      $("#mpC").innerHTML = `<div style="background:#fff4e5;border-radius:10px;padding:12px">Record a <b>${esc($("#mpM").selectedOptions[0].text)}</b> payment of <b>${money($("#mpA").value || amount)}</b> on #${esc(num)}? This can't be undone from the board.<div class="row" style="margin-top:8px"><button class="btn acc" id="mpY">Yes, mark paid</button><button class="btn" id="mpN2">Cancel</button></div></div>`;
      $("#mpN2").onclick = () => $("#mpC").innerHTML = "";
      $("#mpY").onclick = async () => {
        $("#mpC").innerHTML = ""; $("#mpGo").disabled = true; $("#mpR").innerHTML = '<p class="mut">Recording the payment in PayPal…</p>';
        const d = await call({ op: "mark_paid", invoice_id: id || undefined, invoice_number: id ? undefined : num, method: m, amount: $("#mpA").value, payment_date: $("#mpD").value, note: $("#mpN").value });
        $("#mpGo").disabled = false;
        $("#mpR").innerHTML = d.ok ? `<div style="background:#e7f6ee;border-radius:10px;padding:12px;margin-top:10px"><b>#${esc(d.number)} ${d.full ? "is now paid" : "partly paid — " + money(d.still_due) + " still due"}.</b><div>${esc(d.shipstation)}</div>${(d.stock || []).map(s => `<div>• ${esc(s)}</div>`).join("")}</div>`
          : `<div style="background:#fde8e8;border-radius:10px;padding:12px;margin-top:10px"><b>Not recorded:</b> ${esc(d.error || "unknown error")}</div>`;
        if (d.ok) window.dispatchEvent(new Event("crm-refresh"));
      };
    };
  }
  async function change(num, id) {
    const { ov, body } = drawer("Change invoice #" + num);
    const d = await call({ op: "invoice", invoice_id: id || undefined, invoice_number: id ? undefined : num });
    if (!d.ok) { body.innerHTML = `<p class="late">${esc(d.error || "Could not open the invoice")}</p>`; return; }
    const v = d.invoice;
    if (!["DRAFT", "SENT", "UNPAID", "PARTIALLY_PAID", "SCHEDULED"].includes(v.status)) { body.innerHTML = `<p>Invoice #${esc(v.number)} is <b>${esc(v.status)}</b> and can't be changed. ${/PAID/.test(v.status) ? "For extra items or shipping, ask the Assistant to make a new invoice for the difference." : ""}</p>`; return; }
    const items = v.items.map(x => ({ ...x }));
    const draw = () => {
      const tot = items.reduce((s, x) => s + (Number(x.qty) || 0) * (Number(x.unit_price) || 0), 0) + (Number(v.shipping) || 0) - (Number(v.discount) || 0);
      body.innerHTML = `<p class="mut">${esc(v.name || "")} ${esc(v.email || "")} · ${esc(v.status)}${v.status !== "DRAFT" ? " — already sent: saving updates it and PayPal sends the customer the new version" : ""}</p>
        ${items.map((x, k) => `<div class="cl" style="border-bottom:1px solid var(--line);padding:8px 0"><label style="margin:0">Line ${k + 1}</label><input data-k="${k}" data-f="name" value="${esc(x.name)}">
          <div class="row"><div><label>Qty</label><input type="number" min="0" data-k="${k}" data-f="qty" value="${esc(x.qty)}"></div><div><label>Price each ($)</label><input type="number" step="0.01" min="0" data-k="${k}" data-f="unit_price" value="${esc(x.unit_price)}"></div><div style="flex:0"><label>&nbsp;</label><button class="btn" data-rm="${k}" title="Remove line">✕</button></div></div></div>`).join("")}
        <button class="btn" id="ivAdd" style="margin-top:8px">+ Add a line</button>
        <div class="row"><div><label>Shipping ($)</label><input id="ivS" type="number" step="0.01" min="0" value="${esc(v.shipping)}"></div><div><label>Discount ($)</label><input id="ivD" type="number" step="0.01" min="0" value="${esc(v.discount)}"></div></div>
        <label>Note on invoice</label><input id="ivN" value="${esc(v.note)}">
        <label>Anything else to change (optional)</label><input id="ivX" placeholder="e.g. change the customer email to …">
        <div class="tot" style="font-size:20px;font-weight:800;text-align:right;margin:12px 0">New total ${money(tot)}</div>
        <div class="row" style="justify-content:flex-end"><button class="btn acc" id="ivGo">Save changes</button></div>
        <p class="mut">The Assistant makes the change in PayPal (same as asking it on WhatsApp) and keeps the DotMed stock links right. Its answer appears in the Assistant panel.</p>`;
      body.querySelectorAll("[data-f]").forEach(el => el.onchange = () => { const x = items[+el.dataset.k]; x[el.dataset.f] = el.dataset.f === "name" ? el.value : Number(el.value); draw(); });
      body.querySelectorAll("[data-rm]").forEach(el => el.onclick = () => { items.splice(+el.dataset.rm, 1); draw(); });
      body.querySelector("#ivAdd").onclick = () => { items.push({ name: "", qty: 1, unit_price: 0 }); draw(); };
      ["#ivS", "#ivD"].forEach(s => body.querySelector(s).onchange = () => { v[s === "#ivS" ? "shipping" : "discount"] = Number(body.querySelector(s).value) || 0; draw(); });
      body.querySelector("#ivN").onchange = e => v.note = e.target.value;
      body.querySelector("#ivGo").onclick = () => {
        const lines = items.filter(x => String(x.name).trim() && Number(x.qty) > 0);
        if (!lines.length) return toast("The invoice needs at least one line");
        const extra = body.querySelector("#ivX").value.trim();
        const msg = `Edit invoice #${v.number} (PayPal id ${v.id}) so it has exactly these lines:\n` + lines.map((x, k) => `${k + 1}. ${x.name} | qty ${x.qty} | $${Number(x.unit_price).toFixed(2)} each`).join("\n") +
          `\nShipping $${Number(v.shipping || 0).toFixed(2)}, discount $${Number(v.discount || 0).toFixed(2)}.` + (v.note ? `\nNote on invoice: ${v.note}` : "") + (extra ? `\nAlso: ${extra}` : "") +
          `\nKeep the same customer${v.status !== "DRAFT" ? " and update the sent invoice so the customer gets the new version" : ""}. Keep the DotMed listing links on the lines that have them.`;
        ov.remove(); ASSIST.open(msg, true);
      };
    };
    draw();
  }
  const cancel = (num, status) => ASSIST.open(status === "DRAFT" ? `Delete draft invoice #${num}.` : `Cancel invoice #${num} — it was not paid. Put any linked stock back if it was taken off.`, false);
  const send = num => ASSIST.open(`Send draft invoice #${num} to the customer now.`, false);
  async function drafts() { return await call({ op: "drafts" }); }
  return { markPaid, change, cancel, send, drafts };
})();
