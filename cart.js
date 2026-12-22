/* SurgaMed board — Inventory carts -> PayPal invoices (Dec 17, 2026). One cart per customer; carts are kept in this
   browser until each invoice is created. Server side: the cart-invoice function (crm/cart-invoice.ts). */
window.CART = (function () {
  const { sb, esc, money, toast } = CRM;
  const KEY = "smcarts.v2";
  const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/cart-invoice";
  const APIKEY = "sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  const blankForm = () => ({ email: "", name: "", shipping: "", discount: "", note: "", ship: {} });
  const newCart = () => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), items: [], form: blankForm(), last: null });
  let S = { carts: [], active: null }, busy = false;
  try {
    S = JSON.parse(localStorage.getItem(KEY) || "null") || S;
    const old = JSON.parse(localStorage.getItem("smcart.v1") || "null"); // carry over a v1 single cart
    if (old && (old.items || []).length && !S.carts.length) { S.carts.push({ ...newCart(), items: old.items, form: { ...blankForm(), ...(old.form || {}) } }); localStorage.removeItem("smcart.v1"); }
  } catch (_e) { }
  const C = () => S.carts.find(c => c.id === S.active) || null;
  const label = (c, n) => c.form.name || c.form.email || "New cart " + (n + 1);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_e) { } badge(); };
  const sub = c => c.items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  const total = c => Math.max(0, sub(c) + (Number(c.form.shipping) || 0) - (Number(c.form.discount) || 0));
  // holds: every cart line holds its quantity in inventory under this rep's name (inventory_holds)
  const changed = () => window.dispatchEvent(new Event("holds-changed"));
  async function hold(c, i, qty) {
    const { data, error } = await sb.rpc("crm_hold_set", { p_listing_id: i.listing_id, p_qty: qty, p_cart_id: c.id, p_customer: c.form.name || c.form.email || null });
    if (error) return { ok: false, msg: "Could not place the hold: " + error.message };
    if (data && data.ok) return { ok: true };
    const by = (data?.held_by || []).map(h => h.qty + " held by " + h.rep + (h.customer ? " for " + h.customer : "")).join("; ");
    return { ok: false, msg: data?.error === "no longer in stock" ? (i.ref || i.name) + " is no longer in stock." : "Only " + (data?.available ?? 0) + " of " + (i.ref || i.name) + " free" + (by ? " — " + by : "") + "." };
  }
  // what this customer paid before, and what the item last sold for to anyone
  async function priceCtx(c) {
    for (const i of c.items) {
      const key = (c.form.email || "").toLowerCase();
      if (i.phFor === key && i.ph !== undefined) continue;
      const { data } = await sb.rpc("crm_price_history", { p_ref: i.ref || "", p_mfg: i.mfg || "", p_listing_id: i.listing_id, p_customer_email: key || null, p_limit: 1 });
      i.ph = data ? { s: data.stats || null, c: data.customer || null } : null; i.phFor = key;
    }
    save();
  }
  function paintPh(c) {
    const d = document.getElementById("cartDrw"); if (!d || !c || C() !== c) return;
    c.items.forEach((i, k) => { const el = d.querySelector(`[data-ph="${k}"]`); if (!el) return;
      const h = i.ph; let t = "";
      if (h && h.c) t += `<b>${esc(c.form.name || "This customer")} paid ${money(h.c.last_price)}</b> on ${esc(CRM.dshort(h.c.last_date))}${h.c.n > 1 ? " (" + h.c.n + " times, avg " + money(h.c.avg) + ")" : ""}`;
      else if (h && c.form.email) t += "First time for this customer";
      if (h && h.s) t += (t ? " · " : "") + `Last sold ${money(h.s.last_price)} on ${esc(CRM.dshort(h.s.last_date))} · avg ${money(h.s.avg)} over ${h.s.n}`;
      el.innerHTML = t; el.style.display = t ? "" : "none"; });
  }
  async function renewAll() {
    let diff = false;
    for (const c of S.carts) for (const i of c.items) { const r = await hold(c, i, i.qty); const e = r.ok ? "" : r.msg; if (e !== (i.holdErr || "")) diff = true; i.holdErr = e; }
    save(); changed(); return diff;
  }

  const css = document.createElement("style");
  css.textContent = `#cartBtn{position:fixed;right:18px;bottom:18px;z-index:40;background:var(--acc);color:#fff;border:0;border-radius:999px;padding:13px 20px;font-weight:700;font-size:15px;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer;max-width:calc(100vw - 36px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 4px}.tab{border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer}.tab.on{background:var(--b);color:#fff;border-color:var(--b)}
  .cl{border-bottom:1px solid var(--line);padding:10px 0}.cl .t{font-weight:700;font-size:13px}.cl .g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:8px;align-items:end;margin-top:6px}
  .cl input,.cl select{padding:6px 8px;font-size:14px}.tot{font-size:20px;font-weight:800;text-align:right;margin:12px 0}
  .res{border-radius:10px;padding:12px;margin:10px 0;font-size:13px}.res.good{background:#e7f6ee}.res.bad{background:#fde8e8}.res.warn{background:#fff4e5}
  .sug{border:1px solid var(--line);border-radius:8px;max-height:180px;overflow:auto;margin-top:4px}.sug div{padding:7px 9px;cursor:pointer;font-size:13px}.sug div:hover{background:#f1f6fb}
  .linkbox{display:flex;gap:6px;margin-top:6px}.linkbox input{flex:1}
  .phx{font-size:12px;color:#1d4ed8;background:#eef4ff;border-radius:6px;padding:4px 8px;margin:4px 0}
  @media(max-width:700px){#cartBtn{right:12px;bottom:calc(12px + env(safe-area-inset-bottom));padding:11px 16px;font-size:14px;max-width:55vw}}.pick{position:fixed;inset:0;background:rgba(16,32,48,.35);z-index:60;display:flex;align-items:center;justify-content:center}.pick>div{background:#fff;border-radius:12px;padding:16px;width:min(360px,92vw)}.pick button{display:block;width:100%;text-align:left;margin:6px 0}`;
  document.head.appendChild(css);
  const btn = document.createElement("button"); btn.id = "cartBtn"; document.body.appendChild(btn);
  btn.onclick = () => open();
  function badge() {
    const n = S.carts.length, c = C();
    btn.textContent = !n ? "🛒 Carts" : "🛒 " + (n > 1 ? n + " carts · " : "") + (c ? label(c, S.carts.indexOf(c)) + " · " + c.items.length + " item" + (c.items.length === 1 ? "" : "s") : "");
  }

  async function addTo(cart, r) {
    const ex = cart.items.find(i => i.listing_id === String(r.id));
    const probe = ex || { listing_id: String(r.id), ref: r.ref, name: r.name };
    const want = ex ? Math.min(ex.qty + 1, ex.avail) : 1;
    if (!S.carts.includes(cart)) S.carts.push(cart);
    const h = await hold(cart, probe, want);
    if (!h.ok) { if (!cart.items.length && !cart.form.email && !cart.last) S.carts = S.carts.filter(x => x !== cart); save(); return toast(h.msg); }
    changed();
    if (ex) { ex.qty = want; toast("On hold in " + label(cart, S.carts.indexOf(cart)) + " — quantity " + ex.qty); }
    else { cart.items.push({ listing_id: String(r.id), account: r.account, name: r.name || "", mfg: r.mfg || "", ref: r.ref || "", exp: r.exp || "", uom: r.uom || "", uomPick: "", uomCount: "", avail: Number(r.qty) || 1, qty: 1, price: r.price != null ? Number(r.price) : "" }); toast("Added and put on hold for " + label(cart, S.carts.indexOf(cart))); }
    cart.last = null; S.active = cart.id; save(); draw(); priceCtx(cart).then(() => paintPh(cart));
  }
  function add(r) {
    if (!["SurgaMed", "ShortDated Surgical"].includes(r.account)) return toast("Only SurgaMed and ShortDated stock can be invoiced here.");
    const open = S.carts.filter(c => !c.last || c.items.length);
    if (open.length <= 1) { let c = open[0]; if (!c) c = newCart(); return addTo(c, r); }
    // several customers' carts open: ask which one
    const p = document.createElement("div"); p.className = "pick";
    p.innerHTML = `<div><b>Add ${esc(r.ref || r.name)} to which cart?</b>${open.map(c => `<button class="btn${c.id === S.active ? " pri" : ""}" data-c="${c.id}">${esc(label(c, S.carts.indexOf(c)))} <span class="mut">· ${c.items.length} items</span></button>`).join("")}<button class="btn" data-c="new">+ New cart (another customer)</button><button class="btn" data-c="">Cancel</button></div>`;
    document.body.appendChild(p);
    p.onclick = e => { const b = e.target.closest("[data-c]"); if (!b && e.target !== p) return; p.remove(); if (!b || !b.dataset.c) return; let c = b.dataset.c === "new" ? null : S.carts.find(x => x.id === b.dataset.c); if (!c) c = newCart(); addTo(c, r); };
  }

  function open() {
    if (document.getElementById("cartOv")) return draw();
    if (!C() && S.carts.length) S.active = S.carts[0].id;
    const ov = document.createElement("div"); ov.className = "ov"; ov.id = "cartOv";
    ov.innerHTML = `<div class="drw" id="cartDrw"></div>`; document.body.appendChild(ov);
    ov.onclick = e => { if (e.target === ov) ov.remove(); };
    draw(); renewAll().then(diff => { if (diff) draw(); }); if (C()) { const cc = C(); priceCtx(cc).then(() => paintPh(cc)); }
  }
  const lineUom = i => i.uom || (i.uomPick ? i.uomPick + (i.uomPick !== "EA" && Number(i.uomCount) > 0 ? "/" + Number(i.uomCount) : "") : "");

  function draw() {
    const d = document.getElementById("cartDrw"); if (!d) return;
    // keep whatever field the rep is typing in when the cart redraws
    const ae = document.activeElement, keepId = ae && d.contains(ae) && ae.id ? ae.id : null, keepVal = keepId ? ae.value : null, keepSel = keepId && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;
    _draw(d); paintPh(C());
    if (keepId) { const n = d.querySelector("#" + keepId); if (n) { n.value = keepVal; n.focus(); if (keepSel) try { n.setSelectionRange(keepSel[0], keepSel[1]); } catch (_e) { } } }
  }
  function _draw(d) {
    const c = C();
    const tabs = `<div class="tabs">${S.carts.map((x, n) => `<button class="tab${x.id === S.active ? " on" : ""}" data-tab="${x.id}">${esc(label(x, n))} · ${x.items.length}</button>`).join("")}<button class="tab" data-tab="new">+ New cart</button></div>`;
    let body = "";
    if (!c) body = `<div class="empty">No carts yet. Use “Add to cart” on SurgaMed or ShortDated items, or start a cart for a customer with “+ New cart”.</div>`;
    else {
      body = (c.last ? resultBox(c) : "") + (c.items.length ? c.items.map((i, k) => `<div class="cl"><div class="t">${esc([i.mfg, i.ref].filter(Boolean).join(" "))} — ${esc(i.name)}</div>
        ${i.holdErr ? `<div class="late">⚠️ ${esc(i.holdErr)}</div>` : `<div class="ok" style="font-size:12px">On hold for this customer</div>`}<div class="phx" data-ph="${k}" style="display:none"></div><div class="mut">${esc(i.account)} · listing #${esc(i.listing_id)}${i.exp && !/^2099/.test(i.exp) ? " · exp " + esc(i.exp) : ""} · ${i.avail} in stock</div>
        ${i.uom ? `<div class="mut">Unit: <b>${esc(i.uom)}</b></div>` : `<div class="row" style="margin-top:6px"><div><label class="late" style="margin:0">Unit of measure (missing on listing)</label><select data-k="${k}" data-f="uomPick"><option value="">Pick…</option>${["EA", "BX", "CS", "PK"].map(u => `<option ${i.uomPick === u ? "selected" : ""}>${u}</option>`).join("")}</select></div>${i.uomPick && i.uomPick !== "EA" ? `<div><label style="margin:0">How many per ${esc(i.uomPick)}</label><input type="number" min="1" data-k="${k}" data-f="uomCount" value="${esc(i.uomCount)}"></div>` : ""}</div>`}
        <div class="g"><div><label style="margin:0">Qty (${esc(lineUom(i) || "unit")})</label><input type="number" min="1" max="${i.avail}" data-k="${k}" data-f="qty" value="${esc(i.qty)}"></div>
        <div><label style="margin:0">Price each ($)</label><input type="number" min="0" step="0.01" data-k="${k}" data-f="price" value="${esc(i.price)}"></div>
        <div><label style="margin:0">Line total</label><div style="padding:7px 0"><b>${money((Number(i.qty) || 0) * (Number(i.price) || 0))}</b></div></div>
        <button class="btn" data-rm="${k}" title="Remove">✕</button></div></div>`).join("") : (c.last ? "" : '<div class="empty">This cart is empty. Use “Add to cart” on SurgaMed or ShortDated items.</div>'));
      const f = c.form;
      body += c.items.length || !c.last ? `<h3>Customer</h3>
        <input id="cs" placeholder="Search your customers by name, company or email" autocomplete="off"><div id="sug"></div>
        <div class="row"><div><label>Customer email (required)</label><input id="ce" type="email" value="${esc(f.email)}"></div><div><label>Customer name</label><input id="cn" value="${esc(f.name)}"></div></div>
        ${c.items.length ? `<details style="margin-top:10px"${f.ship.address_line_1 ? " open" : ""}><summary class="mut" style="cursor:pointer">Ship-to address (optional)</summary>
          <div class="row"><div><label>Name</label><input data-s="name" value="${esc(f.ship.name || "")}"></div><div><label>Company</label><input data-s="company" value="${esc(f.ship.company || "")}"></div></div>
          <label>Address</label><input data-s="address_line_1" value="${esc(f.ship.address_line_1 || "")}"><label>Address line 2</label><input data-s="address_line_2" value="${esc(f.ship.address_line_2 || "")}">
          <div class="row"><div><label>City</label><input data-s="city" value="${esc(f.ship.city || "")}"></div><div><label>State</label><input data-s="state" value="${esc(f.ship.state || "")}"></div></div>
          <div class="row"><div><label>ZIP / postal</label><input data-s="postal_code" value="${esc(f.ship.postal_code || "")}"></div><div><label>Country (2 letters)</label><input data-s="country_code" maxlength="2" value="${esc(f.ship.country_code || "US")}"></div></div></details>
        <div class="row"><div><label>Shipping ($)</label><input id="fs" type="number" min="0" step="0.01" value="${esc(f.shipping)}"></div><div><label>Discount ($)</label><input id="fd" type="number" min="0" step="0.01" value="${esc(f.discount)}"></div></div>
        <label>Note on invoice</label><input id="fn" value="${esc(f.note)}" placeholder="e.g. Ships via FedEx Ground">
        <div class="tot">Total ${money(total(c))}</div>
        <div id="confirm"></div>
        <div class="row" style="justify-content:flex-end;flex-wrap:wrap"><button class="btn pri" id="mkDraft">Create PayPal draft</button><button class="btn acc" id="mkSend">Create &amp; send to customer</button></div>
        <p class="mut">A draft can be reviewed in PayPal before sending. When the invoice is sent, the stock comes off DotMed automatically and you get the PayPal link on WhatsApp.</p>` : ""}` : "";
      body += `<div class="row" style="margin-top:10px"><button class="btn" id="delCart" style="color:var(--red)">${c.last && !c.items.length ? "Close this cart" : "Delete this cart"}</button></div>`;
    }
    d.innerHTML = `<div class="row" style="align-items:center"><h2 style="flex:1">Carts → PayPal invoices</h2><button class="btn" id="cx">Close</button></div>${tabs}${body}`;
    wire(d, c);
  }

  function wire(d, c) {
    const $ = s => d.querySelector(s);
    $("#cx").onclick = () => document.getElementById("cartOv")?.remove();
    d.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { if (b.dataset.tab === "new") { const n = newCart(); S.carts.push(n); S.active = n.id; } else S.active = b.dataset.tab; save(); draw(); if (C()) { const cc = C(); priceCtx(cc).then(() => paintPh(cc)); } });
    d.querySelectorAll("[data-copy]").forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast("Link copied"); } catch (_e) { toast("Select the link and copy it"); } });
    if (!c) return;
    $("#delCart").onclick = async () => { const draft = c.last && c.last.status === "DRAFT" && c.last.invoice_id; if (!draft) await sb.rpc("crm_hold_cart", { p_cart_id: c.id, p_release: true }); S.carts = S.carts.filter(x => x.id !== c.id); S.active = S.carts[0]?.id || null; save(); changed(); draw(); if (draft) toast("The draft invoice keeps its items on hold until it is sent or deleted (or 3 days)."); };
    d.querySelectorAll("[data-send]").forEach(b => b.onclick = async () => { b.disabled = true; toast("Sending…"); const r = await call({ op: "send", invoice_id: b.dataset.send, cart_id: c.id }); changed(); c.last = { ...c.last, ...r, status: r.ok ? "SENT" : "DRAFT" }; save(); draw(); });
    d.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => { b.disabled = true; const r = await call({ op: "cancel", invoice_id: b.dataset.del, cart_id: c.id }); changed(); toast(r.ok ? "Draft deleted" : (r.error || "Could not delete")); if (r.ok) { c.last = null; save(); draw(); } });
    d.querySelectorAll("[data-f]").forEach(el => el.onchange = async () => { const i = c.items[+el.dataset.k], f = el.dataset.f;
      if (f === "qty") { const q = Math.max(1, Math.min(i.avail, Math.floor(Number(el.value) || 1))); const h = await hold(c, i, q); if (!h.ok) { toast(h.msg); el.value = i.qty; return; } i.qty = q; i.holdErr = ""; changed(); }
      else i[f] = f === "price" ? (el.value === "" ? "" : Number(el.value)) : el.value; save(); draw(); });
    d.querySelectorAll("[data-rm]").forEach(el => el.onclick = async () => { const i = c.items[+el.dataset.rm]; await hold(c, i, 0); c.items.splice(+el.dataset.rm, 1); save(); changed(); draw(); });
    if (!$("#ce")) return;
    const keep = () => { const f = c.form; f.email = $("#ce").value.trim(); f.name = $("#cn").value.trim(); if ($("#fs")) { f.shipping = $("#fs").value; f.discount = $("#fd").value; f.note = $("#fn").value; d.querySelectorAll("[data-s]").forEach(el => f.ship[el.dataset.s] = el.value.trim()); } save(); };
    d.querySelectorAll("#ce,#cn,#fn,[data-s]").forEach(el => el.onchange = () => { keep(); if (el.id === "cn") setTimeout(draw, 0); const t = d.querySelector(".tab.on"); if (t) t.textContent = label(c, S.carts.indexOf(c)) + " · " + c.items.length; if (el.id === "ce" || el.id === "cn") { sb.rpc("crm_hold_cart", { p_cart_id: c.id, p_customer: c.form.name || c.form.email || null }).then(changed); priceCtx(c).then(() => paintPh(c)); } });
    if ($("#fs")) ["#fs", "#fd"].forEach(s => $(s).onchange = () => { keep(); draw(); });
    let tm; $("#cs").oninput = e => { clearTimeout(tm); tm = setTimeout(() => findCust(e.target.value, d, c), 300); };
    if (!$("#mkDraft")) return;
    $("#mkDraft").onclick = () => { keep(); go(c, false); };
    $("#mkSend").onclick = () => { keep(); const err = check(c); if (err) return toast(err);
      $("#confirm").innerHTML = `<div class="res warn">Send invoice for <b>${money(total(c))}</b> to <b>${esc(c.form.email)}</b> now? PayPal emails it to the customer right away and the stock comes off DotMed.<div class="row" style="margin-top:8px"><button class="btn acc" id="yes">Yes, send it</button><button class="btn" id="no">Cancel</button></div></div>`;
      $("#yes").onclick = () => go(c, true); $("#no").onclick = () => $("#confirm").innerHTML = ""; };
  }
  async function findCust(q, d, c) {
    const box = d.querySelector("#sug"); q = q.trim().replace(/[,%()*"]/g, " "); if (q.length < 2) { box.innerHTML = ""; box.className = ""; return; }
    const { data } = await sb.from("customers").select("id,name,company,email").is("deleted_at", null).not("email", "is", null).or(["name", "company", "email"].map(x => `${x}.ilike.%${q}%`).join(",")).limit(8);
    box.className = (data || []).length ? "sug" : ""; box.innerHTML = (data || []).map((x, i) => `<div data-i="${i}"><b>${esc(x.name || x.email)}</b> <span class="mut">${esc(x.company || "")} · ${esc(x.email)}</span></div>`).join("");
    box.querySelectorAll("[data-i]").forEach(el => el.onclick = () => { const x = data[+el.dataset.i]; c.form.email = x.email; c.form.name = x.name || x.company || ""; save(); draw(); priceCtx(c).then(() => paintPh(c)); sb.rpc("crm_hold_cart", { p_cart_id: c.id, p_customer: c.form.name || c.form.email }).then(changed); });
  }
  function check(c) {
    if (!c.items.length) return "The cart is empty.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.form.email)) return "Enter the customer's email.";
    for (const i of c.items) { if (!lineUom(i)) return "Pick a unit of measure for " + (i.ref || i.name) + "."; if (i.uomPick && i.uomPick !== "EA" && !(Number(i.uomCount) > 0)) return "Enter how many per " + i.uomPick + " for " + (i.ref || i.name) + "."; if (i.price === "" || !(Number(i.price) >= 0)) return "Enter a price for " + (i.ref || i.name) + "."; }
    return "";
  }
  async function call(body) {
    const { data: { session } } = await sb.auth.getSession(); if (!session) return { ok: false, error: "Your sign-in expired — reload the page." };
    const r = await fetch(FN, { method: "POST", headers: { "content-type": "application/json", apikey: APIKEY, Authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({ ok: false, error: "No answer from the server (HTTP " + r.status + ")" }));
  }
  async function go(c, send) {
    const err = check(c); if (err) return toast(err); if (busy) return; busy = true;
    document.querySelectorAll("#cartDrw button").forEach(b => b.disabled = true);
    toast(send ? "Creating and sending…" : "Creating PayPal draft…");
    const f = c.form, ship = f.ship.address_line_1 ? f.ship : null, tot = total(c);
    try {
      const res = await call({ op: "create", send, cart_id: c.id, customer_email: f.email, customer_name: f.name, shipping: Number(f.shipping) || 0, discount: Number(f.discount) || 0, note: f.note || undefined, ship_to: ship,
        items: c.items.map(i => ({ listing_id: i.listing_id, qty: i.qty, unit_price: Number(i.price), uom: i.uom ? undefined : lineUom(i) })) });
      c.last = { ...res, email: f.email, total: tot };
      if (res.invoice_id) c.items = [];
      changed();
    } catch (e) { c.last = { ok: false, error: String(e.message || e) }; }
    busy = false; save(); draw();
  }
  function resultBox(c) {
    const r = c.last;
    if (r.problems) return `<div class="res bad"><b>Not created — fix these first:</b>${r.problems.map(p => `<div>• ${esc(p)}</div>`).join("")}</div>`;
    if (r.conflicts) return `<div class="res bad"><b>Draft #${esc(r.invoice_number)} was created but NOT sent — stock conflict:</b>${r.conflicts.map(x => `<div>• Listing #${esc(x.listing_id)} (${esc(x.model || "")}) needs ${esc(x.need)}, only ${esc(x.available)} left${x.by ? " — taken by " + esc(x.by) : ""}</div>`).join("")}<div class="row" style="margin-top:8px"><button class="btn" data-del="${esc(r.invoice_id)}">Delete this draft</button></div></div>`;
    if (!r.ok && !r.invoice_id) return `<div class="res bad"><b>Not created:</b> ${esc(r.error || "unknown error")}</div>`;
    if (r.status === "DRAFT") return `<div class="res good"><b>Draft #${esc(r.invoice_number)} created in PayPal</b> (${money(r.total)} to ${esc(r.email)}). Nothing was sent and no stock changed yet.${(r.warnings || []).map(w => `<div class="late">⚠️ ${esc(w)}</div>`).join("")}
      <div class="row" style="margin-top:8px"><button class="btn acc" data-send="${esc(r.invoice_id)}">Send it now</button><button class="btn" data-del="${esc(r.invoice_id)}">Delete draft</button></div></div>`;
    return `<div class="res good"><b>Invoice #${esc(r.invoice_number)} SENT</b> to ${esc(r.email)} — ${money(r.total)}.
      ${r.payer_link ? `<div class="linkbox"><input readonly value="${esc(r.payer_link)}"><button class="btn" data-copy="${esc(r.payer_link)}">Copy link</button></div>` : ""}
      ${(r.stock || []).length ? `<div style="margin-top:6px"><b>Stock:</b>${r.stock.map(s => `<div>• ${esc(s)}</div>`).join("")}</div>` : ""}${(r.warnings || []).map(w => `<div class="late">⚠️ ${esc(w)}</div>`).join("")}</div>`;
  }
  badge();
  return { add, open };
})();
