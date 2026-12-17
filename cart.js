/* SurgaMed board — Inventory cart -> PayPal invoice (Dec 17, 2026). Uses the cart-invoice function (crm/cart-invoice.ts).
   The cart is kept in this browser only until the invoice is created. */
window.CART = (function () {
  const { sb, esc, money, uomFmt, toast } = CRM;
  const KEY = "smcart.v1";
  const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/cart-invoice";
  const APIKEY = "sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  let items = [], form = { email: "", name: "", shipping: "", discount: "", note: "", ship: {} }, last = null, busy = false;
  try { const s = JSON.parse(localStorage.getItem(KEY) || "{}"); items = s.items || []; form = { ...form, ...(s.form || {}) }; } catch (_e) { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ items, form })); } catch (_e) { } badge(); };

  // floating cart button
  const css = document.createElement("style");
  css.textContent = `#cartBtn{position:fixed;right:18px;bottom:18px;z-index:40;background:var(--acc);color:#fff;border:0;border-radius:999px;padding:13px 20px;font-weight:700;font-size:15px;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer;display:none}
  .cl{border-bottom:1px solid var(--line);padding:10px 0}.cl .t{font-weight:700;font-size:13px}.cl .g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:8px;align-items:end;margin-top:6px}
  .cl input,.cl select{padding:6px 8px;font-size:14px}.tot{font-size:20px;font-weight:800;text-align:right;margin:12px 0}
  .res{border-radius:10px;padding:12px;margin:10px 0;font-size:13px}.res.good{background:#e7f6ee}.res.bad{background:#fde8e8}.res.warn{background:#fff4e5}
  .sug{border:1px solid var(--line);border-radius:8px;max-height:180px;overflow:auto;margin-top:4px}.sug div{padding:7px 9px;cursor:pointer;font-size:13px}.sug div:hover{background:#f1f6fb}
  .linkbox{display:flex;gap:6px;margin-top:6px}.linkbox input{flex:1}`;
  document.head.appendChild(css);
  const btn = document.createElement("button"); btn.id = "cartBtn"; document.body.appendChild(btn);
  btn.onclick = () => open();
  function badge() { const n = items.length; btn.style.display = n || last ? "" : "none"; btn.textContent = "🛒 Cart · " + n + (n ? " · " + money(total()) : ""); }
  const sub = () => items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  const total = () => Math.max(0, sub() + (Number(form.shipping) || 0) - (Number(form.discount) || 0));

  function add(r) {
    if (!["SurgaMed", "ShortDated Surgical"].includes(r.account)) return toast("Only SurgaMed and ShortDated stock can be invoiced here.");
    const ex = items.find(i => i.listing_id === String(r.id));
    if (ex) { if (ex.qty < ex.avail) ex.qty++; toast("Already in cart — quantity " + ex.qty); }
    else { items.push({ listing_id: String(r.id), account: r.account, name: r.name || "", mfg: r.mfg || "", ref: r.ref || "", exp: r.exp || "", uom: r.uom || "", uomPick: "", uomCount: "", avail: Number(r.qty) || 1, qty: 1, price: r.price != null ? Number(r.price) : "" }); toast("Added to cart"); }
    last = null; save();
  }

  function open() {
    const ov = document.createElement("div"); ov.className = "ov"; ov.id = "cartOv";
    ov.innerHTML = `<div class="drw" id="cartDrw"></div>`; document.body.appendChild(ov);
    ov.onclick = e => { if (e.target === ov) ov.remove(); };
    draw();
  }
  function lineUom(i) { return i.uom || (i.uomPick ? i.uomPick + (i.uomPick !== "EA" && Number(i.uomCount) > 0 ? "/" + Number(i.uomCount) : "") : ""); }
  function draw() {
    const d = document.getElementById("cartDrw"); if (!d) return;
    if (last && !items.length) return result(d);
    d.innerHTML = `<div class="row" style="align-items:center"><h2 style="flex:1">Cart → PayPal invoice</h2><button class="btn" id="cx">Close</button></div>
    ${last ? resultBox() : ""}
    ${items.length ? items.map((i, k) => `<div class="cl"><div class="t">${esc([i.mfg, i.ref].filter(Boolean).join(" "))} — ${esc(i.name)}</div>
      <div class="mut">${esc(i.account)} · listing #${esc(i.listing_id)}${i.exp ? " · exp " + esc(i.exp) : ""} · ${i.avail} in stock</div>
      ${i.uom ? `<div class="mut">Unit: <b>${esc(i.uom)}</b></div>` : `<div class="row" style="margin-top:6px"><div><label class="late" style="margin:0">Unit of measure (missing on listing)</label><select data-k="${k}" data-f="uomPick"><option value="">Pick…</option>${["EA", "BX", "CS", "PK"].map(u => `<option ${i.uomPick === u ? "selected" : ""}>${u}</option>`).join("")}</select></div>${i.uomPick && i.uomPick !== "EA" ? `<div><label style="margin:0">How many per ${esc(i.uomPick)}</label><input type="number" min="1" data-k="${k}" data-f="uomCount" value="${esc(i.uomCount)}"></div>` : ""}</div>`}
      <div class="g"><div><label style="margin:0">Qty (${esc(lineUom(i) || "unit")})</label><input type="number" min="1" max="${i.avail}" data-k="${k}" data-f="qty" value="${esc(i.qty)}"></div>
      <div><label style="margin:0">Price each ($)</label><input type="number" min="0" step="0.01" data-k="${k}" data-f="price" value="${esc(i.price)}"></div>
      <div><label style="margin:0">Line total</label><div style="padding:7px 0"><b>${money((Number(i.qty) || 0) * (Number(i.price) || 0))}</b></div></div>
      <button class="btn" data-rm="${k}" title="Remove">✕</button></div></div>`).join("") : '<div class="empty">The cart is empty. Use “Add to cart” on SurgaMed or ShortDated items.</div>'}
    ${items.length ? `<h3>Customer</h3>
      <input id="cs" placeholder="Search your customers by name, company or email" autocomplete="off"><div id="sug"></div>
      <div class="row"><div><label>Customer email (required)</label><input id="ce" type="email" value="${esc(form.email)}"></div><div><label>Customer name</label><input id="cn" value="${esc(form.name)}"></div></div>
      <details style="margin-top:10px"${form.ship.address_line_1 ? " open" : ""}><summary class="mut" style="cursor:pointer">Ship-to address (optional)</summary>
        <div class="row"><div><label>Name</label><input data-s="name" value="${esc(form.ship.name || "")}"></div><div><label>Company</label><input data-s="company" value="${esc(form.ship.company || "")}"></div></div>
        <label>Address</label><input data-s="address_line_1" value="${esc(form.ship.address_line_1 || "")}"><label>Address line 2</label><input data-s="address_line_2" value="${esc(form.ship.address_line_2 || "")}">
        <div class="row"><div><label>City</label><input data-s="city" value="${esc(form.ship.city || "")}"></div><div><label>State</label><input data-s="state" value="${esc(form.ship.state || "")}"></div></div>
        <div class="row"><div><label>ZIP / postal</label><input data-s="postal_code" value="${esc(form.ship.postal_code || "")}"></div><div><label>Country (2 letters)</label><input data-s="country_code" maxlength="2" value="${esc(form.ship.country_code || "US")}"></div></div></details>
      <div class="row"><div><label>Shipping ($)</label><input id="fs" type="number" min="0" step="0.01" value="${esc(form.shipping)}"></div><div><label>Discount ($)</label><input id="fd" type="number" min="0" step="0.01" value="${esc(form.discount)}"></div></div>
      <label>Note on invoice</label><input id="fn" value="${esc(form.note)}" placeholder="e.g. Ships via FedEx Ground">
      <div class="tot">Total ${money(total())}</div>
      <div id="confirm"></div>
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap"><button class="btn" id="clr">Empty cart</button><button class="btn pri" id="mkDraft">Create PayPal draft</button><button class="btn acc" id="mkSend">Create &amp; send to customer</button></div>
      <p class="mut">A draft can be reviewed in PayPal before sending. When the invoice is sent, the stock comes off DotMed automatically and you get the PayPal link on WhatsApp.</p>` : ""}`;
    const $ = s => d.querySelector(s);
    $("#cx").onclick = () => document.getElementById("cartOv")?.remove();
    d.querySelectorAll("[data-f]").forEach(el => el.onchange = () => { const i = items[+el.dataset.k], f = el.dataset.f; i[f] = f === "qty" ? Math.max(1, Math.min(i.avail, Math.floor(Number(el.value) || 1))) : f === "price" ? (el.value === "" ? "" : Number(el.value)) : el.value; save(); draw(); });
    d.querySelectorAll("[data-rm]").forEach(el => el.onclick = () => { items.splice(+el.dataset.rm, 1); save(); draw(); });
    if (!items.length) return;
    const keep = () => { form.email = $("#ce").value.trim(); form.name = $("#cn").value.trim(); form.shipping = $("#fs").value; form.discount = $("#fd").value; form.note = $("#fn").value; d.querySelectorAll("[data-s]").forEach(el => form.ship[el.dataset.s] = el.value.trim()); save(); };
    d.querySelectorAll("#ce,#cn,#fn,[data-s]").forEach(el => el.onchange = keep);
    ["#fs", "#fd"].forEach(s => $(s).onchange = () => { keep(); draw(); });
    $("#clr").onclick = () => { items = []; last = null; save(); draw(); };
    let tm; $("#cs").oninput = e => { clearTimeout(tm); tm = setTimeout(() => findCust(e.target.value, d), 300); };
    $("#mkDraft").onclick = () => { keep(); go(false); };
    $("#mkSend").onclick = () => { keep(); const err = check(); if (err) return toast(err);
      $("#confirm").innerHTML = `<div class="res warn">Send invoice for <b>${money(total())}</b> to <b>${esc(form.email)}</b> now? PayPal emails it to the customer right away and the stock comes off DotMed.<div class="row" style="margin-top:8px"><button class="btn acc" id="yes">Yes, send it</button><button class="btn" id="no">Cancel</button></div></div>`;
      $("#yes").onclick = () => go(true); $("#no").onclick = () => $("#confirm").innerHTML = ""; };
  }
  async function findCust(q, d) {
    const box = d.querySelector("#sug"); q = q.trim().replace(/[,%()*"]/g, " "); if (q.length < 2) { box.innerHTML = ""; return; }
    const { data } = await sb.from("customers").select("id,name,company,email").is("deleted_at", null).not("email", "is", null).or(["name", "company", "email"].map(c => `${c}.ilike.%${q}%`).join(",")).limit(8);
    box.className = (data || []).length ? "sug" : ""; box.innerHTML = (data || []).map((c, i) => `<div data-i="${i}"><b>${esc(c.name || c.email)}</b> <span class="mut">${esc(c.company || "")} · ${esc(c.email)}</span></div>`).join("");
    box.querySelectorAll("[data-i]").forEach(el => el.onclick = () => { const c = data[+el.dataset.i]; form.email = c.email; form.name = c.name || ""; save(); draw(); });
  }
  function check() {
    if (!items.length) return "The cart is empty.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) return "Enter the customer's email.";
    for (const i of items) { if (!lineUom(i)) return "Pick a unit of measure for " + (i.ref || i.name) + "."; if (i.uomPick && i.uomPick !== "EA" && !(Number(i.uomCount) > 0)) return "Enter how many per " + i.uomPick + " for " + (i.ref || i.name) + "."; if (!(Number(i.price) >= 0) || i.price === "") return "Enter a price for " + (i.ref || i.name) + "."; }
    return "";
  }
  async function call(body) {
    const { data: { session } } = await sb.auth.getSession(); if (!session) throw new Error("Your sign-in expired — reload the page.");
    const r = await fetch(FN, { method: "POST", headers: { "content-type": "application/json", apikey: APIKEY, Authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({ ok: false, error: "No answer from the server (HTTP " + r.status + ")" }));
  }
  async function go(send) {
    const err = check(); if (err) return toast(err); if (busy) return; busy = true;
    const d = document.getElementById("cartDrw"); d.querySelectorAll("button").forEach(b => b.disabled = true);
    toast(send ? "Creating and sending…" : "Creating PayPal draft…");
    const ship = form.ship.address_line_1 ? form.ship : null;
    try {
      const res = await call({ op: "create", send, customer_email: form.email, customer_name: form.name, shipping: Number(form.shipping) || 0, discount: Number(form.discount) || 0, note: form.note || undefined, ship_to: ship,
        items: items.map(i => ({ listing_id: i.listing_id, qty: i.qty, unit_price: Number(i.price), uom: i.uom ? undefined : lineUom(i) })) });
      last = { ...res, email: form.email, total: total() };
      if (res.ok || res.invoice_id) { items = []; form = { email: "", name: "", shipping: "", discount: "", note: "", ship: {} }; }
    } catch (e) { last = { ok: false, error: String(e.message || e) }; }
    busy = false; save(); draw();
  }
  function resultBox() {
    const r = last; if (!r) return "";
    if (r.problems) return `<div class="res bad"><b>Not created — fix these first:</b>${r.problems.map(p => `<div>• ${esc(p)}</div>`).join("")}</div>`;
    if (r.conflicts) return `<div class="res bad"><b>Draft #${esc(r.invoice_number)} was created but NOT sent — stock conflict:</b>${r.conflicts.map(c => `<div>• Listing #${esc(c.listing_id)} (${esc(c.model || "")}) needs ${esc(c.need)}, only ${esc(c.available)} left${c.by ? " — taken by " + esc(c.by) : ""}</div>`).join("")}<div class="row" style="margin-top:8px"><button class="btn" data-del="${esc(r.invoice_id)}">Delete this draft</button></div></div>`;
    if (!r.ok && !r.invoice_id) return `<div class="res bad"><b>Not created:</b> ${esc(r.error || "unknown error")}</div>`;
    if (r.status === "DRAFT") return `<div class="res good"><b>Draft #${esc(r.invoice_number)} created in PayPal</b> (${money(r.total)} to ${esc(r.email)}). Nothing was sent and no stock changed yet.${(r.warnings || []).map(w => `<div class="late">⚠️ ${esc(w)}</div>`).join("")}
      <div class="row" style="margin-top:8px"><button class="btn acc" data-send="${esc(r.invoice_id)}">Send it now</button><button class="btn" data-del="${esc(r.invoice_id)}">Delete draft</button></div></div>`;
    return `<div class="res good"><b>Invoice #${esc(r.invoice_number)} SENT</b> to ${esc(r.email)} — ${money(r.total)}.
      ${r.payer_link ? `<div class="linkbox"><input readonly value="${esc(r.payer_link)}"><button class="btn" data-copy="${esc(r.payer_link)}">Copy link</button></div>` : ""}
      ${(r.stock || []).length ? `<div style="margin-top:6px"><b>Stock:</b>${r.stock.map(s => `<div>• ${esc(s)}</div>`).join("")}</div>` : ""}${(r.warnings || []).map(w => `<div class="late">⚠️ ${esc(w)}</div>`).join("")}</div>`;
  }
  function result(d) {
    d.innerHTML = `<div class="row" style="align-items:center"><h2 style="flex:1">Cart → PayPal invoice</h2><button class="btn" id="cx">Close</button></div>${resultBox()}<div class="row"><button class="btn" id="dismiss">Start a new cart</button></div>`;
    d.querySelector("#cx").onclick = () => document.getElementById("cartOv")?.remove();
    d.querySelector("#dismiss").onclick = () => { last = null; save(); draw(); };
    wire(d);
  }
  function wire(d) {
    d.querySelectorAll("[data-copy]").forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast("Link copied"); } catch (_e) { toast("Select the link and copy it"); } });
    d.querySelectorAll("[data-send]").forEach(b => b.onclick = async () => { b.disabled = true; toast("Sending…"); const r = await call({ op: "send", invoice_id: b.dataset.send }); last = { ...last, ...r, status: r.ok ? "SENT" : "DRAFT" }; save(); draw(); });
    d.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => { b.disabled = true; const r = await call({ op: "cancel", invoice_id: b.dataset.del }); toast(r.ok ? "Draft deleted" : (r.error || "Could not delete")); if (r.ok) { last = null; save(); draw(); } });
  }
  const _draw = draw; draw = function () { _draw(); const d = document.getElementById("cartDrw"); if (d) wire(d); };
  badge();
  return { add, open };
})();
