/* Dec 31: a customer's changes on their shared cart link (qty, add, remove, accepted price) are written into this cart on the server, with the holds;
   items they added show "added by customer". This page picks them up on its next sync (~15s).
   SurgaMed board — Inventory carts -> PayPal invoices (Dec 17, 2026). One cart per customer. Server side: the cart-invoice function (crm/cart-invoice.ts).
   Dec 23: carts are saved on the server (table crm_carts, one row per cart, the signed-in rep's own) so the computer, phone and installed app
   show the same carts; holds were already server-side (inventory_holds). Each change goes up within ~1s; other devices pick it up within ~15s
   or as soon as the page/app is opened or brought back to the front. Last change wins if two devices edit the same cart at once. */
window.CART = (function () {
  const { sb, esc, money, toast } = CRM;
  const KEY = "smcarts.v2";
  const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/cart-invoice";
  const APIKEY = "sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  const blankForm = () => ({ email: "", name: "", shipping: "", discount: "", note: "", ship: {}, bill: {}, shipSame: true });
  const newCart = () => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), items: [], form: blankForm(), last: null });
  let S = { carts: [], active: null }, busy = false;
  try {
    S = JSON.parse(localStorage.getItem(KEY) || "null") || S;
    const old = JSON.parse(localStorage.getItem("smcart.v1") || "null"); // carry over a v1 single cart
    if (old && (old.items || []).length && !S.carts.length) { S.carts.push({ ...newCart(), items: old.items, form: { ...blankForm(), ...(old.form || {}) } }); localStorage.removeItem("smcart.v1"); }
  } catch (_e) { }
  const C = () => S.carts.find(c => c.id === S.active) || null;
  const label = (c, n) => c.form.name || c.form.email || "New cart " + (n + 1);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_e) { } badge(); schedulePush(); };
  // ---------- server sync (crm_carts) ----------
  const me = () => String(CRM.ME || "").toLowerCase();
  let SYNC = {}, pushT = null, pulling = false, pushing = false, ready = false;
  const SKEY = () => "smcarts.sync." + me();
  const saveSync = () => { try { localStorage.setItem(SKEY(), JSON.stringify(SYNC)); } catch (_e) { } };
  function schedulePush() { if (!ready) return; clearTimeout(pushT); pushT = setTimeout(push, 700); }
  async function push() {
    if (!ready || !me()) return; if (pushing) return schedulePush(); pushing = true;
    try {
      const rows = [], sentJ = {};
      for (const c of S.carts) { const j = JSON.stringify(c); if (!SYNC[c.id] || SYNC[c.id].j !== j) { rows.push({ id: c.id, data: c, deleted: false }); sentJ[c.id] = j; } }
      for (const id of Object.keys(SYNC)) if (!SYNC[id].del && !S.carts.some(c => c.id === id)) { rows.push({ id, data: {}, deleted: true }); sentJ[id] = null; }
      if (!rows.length) return;
      const { data, error } = await sb.from("crm_carts").upsert(rows).select("id,updated_at,deleted,cleared_by");
      if (error) { console.warn("cart sync", error.message); setTimeout(schedulePush, 5000); return; }
      let gone = 0;
      for (const d of data || []) {
        SYNC[d.id] = { j: d.deleted ? null : sentJ[d.id], at: d.updated_at, del: !!d.deleted };
        if (d.deleted && d.cleared_by && S.carts.some(c => c.id === d.id)) { S.carts = S.carts.filter(c => c.id !== d.id); gone++; } // cleared by Meir
      }
      saveSync();
      if (gone) { if (!C()) S.active = S.carts.length ? S.carts[0].id : null; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_e) { } badge(); if (document.getElementById("cartOv")) draw(); toast(gone === 1 ? "A cart was cleared by Meir — its holds were released" : gone + " carts were cleared by Meir"); }
    } finally { pushing = false; }
  }
  async function pull() {
    if (!ready || !me() || pulling || busy) return; pulling = true;
    try {
      const since = new Date(Date.now() - 45 * 864e5).toISOString();
      const { data, error } = await sb.from("crm_carts").select("id,data,deleted,updated_at,cleared_by").gte("updated_at", since).order("updated_at");
      if (error) return;
      let changed = false;
      for (const r of data || []) {
        const sy = SYNC[r.id]; if (sy && sy.at >= r.updated_at) continue;
        const loc = S.carts.find(c => c.id === r.id);
        if (!(r.deleted && r.cleared_by) && loc && sy && sy.j !== null && JSON.stringify(loc) !== sy.j) continue; // edited here and not sent yet: this device's change goes up next (a cart Meir cleared is removed regardless)
        if (r.deleted) { if (loc) { S.carts = S.carts.filter(c => c !== loc); changed = true; if (r.cleared_by) toast("A cart was cleared by Meir — its holds were released"); } SYNC[r.id] = { j: null, at: r.updated_at, del: true }; continue; }
        const j = JSON.stringify(r.data);
        if (!loc) { S.carts.push(r.data); changed = true; }
        else if (JSON.stringify(loc) !== j) { S.carts[S.carts.indexOf(loc)] = r.data; changed = true; }
        SYNC[r.id] = { j, at: r.updated_at, del: false };
      }
      saveSync();
      if (changed) {
        if (!C() && S.carts.length) S.active = S.carts[0].id;
        try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_e) { }
        badge(); if (document.getElementById("cartOv")) draw(); changed && window.dispatchEvent(new Event("holds-changed"));
      }
    } finally { pulling = false; }
    push(); // carts made here that the server doesn't have yet
  }
  (function startSync() {
    if (!me()) return setTimeout(startSync, 400); // wait for sign-in
    if (S.owner && S.owner !== me()) { S = { carts: [], active: null }; } // shared computer, different person signed in: their carts come from the server
    S.owner = me();
    try { SYNC = JSON.parse(localStorage.getItem(SKEY()) || "{}") || {}; } catch (_e) { SYNC = {}; }
    ready = true; pull();
    setInterval(() => { if (document.visibilityState === "visible") pull(); }, 15000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pull(); });
    window.addEventListener("focus", pull);
    window.addEventListener("online", pull);
    window.addEventListener("storage", e => { if (e.key === KEY) { try { S = JSON.parse(e.newValue || "null") || S; } catch (_e) { } badge(); if (document.getElementById("cartOv")) draw(); } }); // other tabs on this device
  })();
  const sub = c => c.items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  // discount: dollars, or a percent of the item subtotal (form.discType "%") — the invoice gets the dollar amount
  const disc = c => { const v = Math.max(0, Number(c.form.discount) || 0); return c.form.discType === "%" ? Math.round(sub(c) * Math.min(v, 100)) / 100 : v; };
  const total = c => Math.max(0, sub(c) + (Number(c.form.shipping) || 0) - disc(c));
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
  @media(max-width:700px){#cartBtn{right:12px;bottom:calc(12px + env(safe-area-inset-bottom));padding:11px 16px;font-size:14px;max-width:55vw}}.pick .qbtns .btn{display:inline-block;width:auto;margin:0}.pick{position:fixed;inset:0;background:rgba(16,32,48,.35);z-index:60;display:flex;align-items:center;justify-content:center}.pick>div{background:#fff;border-radius:12px;padding:16px;width:min(360px,92vw)}.pick button{display:block;width:100%;text-align:left;margin:6px 0}`;
  document.head.appendChild(css);
  const btn = document.createElement("button"); btn.id = "cartBtn"; document.body.appendChild(btn);
  btn.onclick = () => open();
  function badge() {
    const n = S.carts.length, c = C();
    btn.textContent = !n ? "🛒 Carts" : "🛒 " + (n > 1 ? n + " carts · " : "") + (c ? label(c, S.carts.indexOf(c)) + " · " + c.items.length + " item" + (c.items.length === 1 ? "" : "s") : "");
  }

  // ask how many to add (always, even when only 1 is in stock) and at what price each; resolves to {n, price} or null (cancelled)
  function askQty(cart, r) {
    return new Promise(res => {
      const ex = cart && cart.items.find(i => i.listing_id === String(r.id));
      const stock = Number(r.qty) || 0, othersHold = Math.max(0, (Number(r.held) || 0) - (ex ? ex.qty : 0));
      const max = Math.max(0, stock - othersHold - (ex ? ex.qty : 0));
      const p = document.createElement("div"); p.className = "pick";
      p.innerHTML = `<div style="min-width:280px"><b>How many ${esc(r.ref || r.name || "of this item")}?</b>
        <div class="mut" style="margin:4px 0 6px">${esc(r.name || "")}${r.uom ? " · " + esc(r.uom) : ""}</div>
        <div style="font-size:18px;font-weight:800;margin:2px 0 2px;color:${max > 0 ? "#15803d" : "#b91c1c"}">${max} available${ex && max > 0 ? " to add" : ""}</div>
        <div class="mut" style="font-size:12px;margin-bottom:8px">${stock} in stock${othersHold ? ` · ${othersHold} on hold for others` : ""}${ex ? ` · ${ex.qty} already in this cart` : ""}</div>
        ${max > 0 ? `<div style="display:flex;gap:8px"><label style="flex:1;font-size:12px;font-weight:700">Quantity<input id="cqN" type="number" min="1" max="${max}" step="1" inputmode="numeric" placeholder="1 to ${max}" style="width:100%;box-sizing:border-box;font-size:16px;padding:8px;margin-top:3px"></label>
        <label style="flex:1;font-size:12px;font-weight:700">Price each ($)<input id="cqP" type="number" min="0" step="0.01" inputmode="decimal" value="${ex && ex.price !== "" && ex.price != null ? esc(String(ex.price)) : r.price != null && r.price !== "" ? esc(String(Number(r.price))) : ""}" placeholder="0.00" style="width:100%;box-sizing:border-box;font-size:16px;padding:8px;margin-top:3px"></label></div>
        <div class="mut" style="font-size:12px;margin-top:3px">${r.price != null && r.price !== "" ? "DotMed price " + money(Number(r.price)) + (r.uom ? " per " + esc(r.uom) : "") : "No DotMed price on this listing"}${ex ? " · changing the price updates the line already in the cart" : ""}</div>
        <div id="cqE" class="mut" style="color:#b91c1c;min-height:18px;font-size:12px"></div>
        <div class="qbtns" style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="btn" data-q="cancel">Cancel</button><button class="btn" data-q="all" title="Add every available unit of this listing">Add all ${max}</button><button class="btn pri" data-q="ok">Add to cart</button></div>`
        : `<div style="margin:6px 0 10px">None left to add${ex ? " — all of it is already in this cart" : othersHold ? " — the rest is on hold for others" : ""}.</div><div style="text-align:right"><button class="btn" data-q="cancel">OK</button></div>`}</div>`;
      document.body.appendChild(p);
      const inp = p.querySelector("#cqN"); if (inp) setTimeout(() => inp.focus(), 30);
      const done = v => { p.remove(); res(v); };
      const pin = p.querySelector("#cqP");
      const price = () => { const v = pin ? pin.value.trim() : ""; if (v === "") return { ok: true, v: "" }; const x = Number(v); return Number.isFinite(x) && x >= 0 ? { ok: true, v: Math.round(x * 100) / 100 } : { ok: false }; };
      const ok = (all) => { const pr = price(); if (!pr.ok) return (p.querySelector("#cqE").textContent = "Enter a valid price (or leave it empty)."); if (all) return done({ n: max, price: pr.v });
        const n = Number(inp.value); if (!inp.value || !Number.isInteger(n) || n < 1) return (p.querySelector("#cqE").textContent = "Enter how many to add."); if (n > max) return (p.querySelector("#cqE").textContent = "Only " + max + " available to add."); done({ n, price: pr.v }); };
      p.onclick = e => { const b = e.target.closest("[data-q]"); if (b) return b.dataset.q === "ok" ? ok() : b.dataset.q === "all" ? ok(true) : done(null); if (e.target === p) done(null); };
      [inp, pin].forEach(el => el && (el.onkeydown = e => { if (e.key === "Enter") ok(); if (e.key === "Escape") done(null); }));
    });
  }
  async function addTo(cart, r, n, quiet) {
    const ex = cart.items.find(i => i.listing_id === String(r.id));
    let px; // price each chosen in the popup ("" = no price yet); undefined when added without the popup
    if (n == null) { const a = await askQty(cart, r); if (a == null) return { ok: false, msg: "cancelled" }; n = a.n; px = a.price; }
    const say = quiet ? () => { } : toast;
    const probe = ex || { listing_id: String(r.id), ref: r.ref, name: r.name };
    const want = ex ? Math.min(ex.qty + n, ex.avail) : Math.min(n, Number(r.qty) || n);
    if (!S.carts.includes(cart)) S.carts.push(cart);
    const h = await hold(cart, probe, want);
    if (!h.ok) { if (!cart.items.length && !cart.form.email && !cart.form.name && !cart.last) S.carts = S.carts.filter(x => x !== cart); save(); say(h.msg); return { ok: false, msg: h.msg }; }
    changed();
    if (ex) { ex.qty = want; if (px !== undefined && px !== "") ex.price = px; say("On hold in " + label(cart, S.carts.indexOf(cart)) + " — quantity " + ex.qty); }
    else { cart.items.push({ listing_id: String(r.id), account: r.account, name: r.name || "", mfg: r.mfg || "", ref: r.ref || "", exp: r.exp || "", uom: r.uom || "", uomPick: "", uomCount: "", avail: Number(r.qty) || 1, qty: want, price: px !== undefined && px !== "" ? px : r.price != null ? Number(r.price) : "" }); say("Added " + want + " and put on hold for " + label(cart, S.carts.indexOf(cart))); }
    cart.last = null; S.active = cart.id; save(); if (!quiet) { draw(); priceCtx(cart).then(() => paintPh(cart)); }
    return { ok: true, qty: want };
  }
  // add many lines at once (customer order sheet): target {cartId} or {name, email} for a new cart; list [{r, n}]
  async function importItems(target, list) {
    let cart = target && target.cartId ? S.carts.find(c => c.id === target.cartId) : null;
    if (!cart) { cart = newCart(); cart.form.name = (target && target.name) || ""; cart.form.email = (target && target.email) || ""; S.carts.push(cart); }
    const out = [];
    for (const x of list) out.push({ ...x, res: await addTo(cart, x.r, x.n, true) });
    if (!cart.items.length && !cart.form.name && !cart.form.email) S.carts = S.carts.filter(c => c !== cart);
    else S.active = cart.id;
    save(); changed(); open();
    return { cartId: cart.id, out };
  }
  const listCarts = () => S.carts.map((c, i) => ({ id: c.id, label: label(c, i), items: c.items.length, email: c.form.email, name: c.form.name }));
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
  // ---------- override for Meir: every rep's carts, clear any of them (holds freed; the cart disappears from that rep's devices) ----------
  const ADMINS = ["mweinreb@surgamed.com", "sgluck@surgamed.com"];
  async function adminCarts() {
    if (!ADMINS.includes(me())) return;
    const old = document.getElementById("admCarts"); if (old) old.remove();
    const p = document.createElement("div"); p.id = "admCarts"; p.className = "ov"; p.style.zIndex = 90;
    p.innerHTML = `<div class="drw" style="max-width:760px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">All reps' carts</h3><button class="btn" data-ax>Close</button></div>
      <p class="mut" style="margin:6px 0 10px">Clearing a cart frees all its holds right away, so the items show as available again, and takes the cart off that rep's computer, phone and app. They can't put those holds back from a copy that's still open; they'd start a new cart.</p><div id="admL"><div class="mut">Loading…</div></div></div>`;
    document.body.appendChild(p);
    p.onclick = e => { if (e.target === p || e.target.closest("[data-ax]")) p.remove(); };
    const load = async () => {
      const { data, error } = await sb.rpc("crm_admin_carts");
      const L = p.querySelector("#admL");
      if (error || !data) { L.innerHTML = `<div class="mut">${esc(error ? error.message : "Not allowed.")}</div>`; return; }
      if (!data.length) { L.innerHTML = '<div class="empty">No open carts or holds.</div>'; return; }
      const reps = [...new Set(data.map(c => c.rep_email))];
      L.innerHTML = reps.map(re => { const cs = data.filter(c => c.rep_email === re); return `<div style="border:1px solid var(--line,#e2e8f0);border-radius:10px;padding:8px 10px;margin-bottom:10px">
        <div class="row" style="justify-content:space-between"><b>${esc(cs[0].rep)}</b>${cs.length > 1 ? `<button class="btn" style="color:#b91c1c" data-clrall="${esc(re)}">Clear all ${cs.length} carts</button>` : ""}</div>
        ${cs.map(c => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line,#e2e8f0);padding-top:6px;margin-top:6px"><div><b>${esc(c.customer || "(no customer yet)")}</b><div class="mut" style="font-size:12px">${c.items} item${c.items === 1 ? "" : "s"} in cart · ${c.held_units} unit${c.held_units == 1 ? "" : "s"} on hold${c.at ? " · last change " + esc(new Date(c.at).toLocaleString()) : ""}${c.synced ? "" : " · cart only on that rep's device"}</div></div>
          <button class="btn" style="color:#b91c1c" data-clr="${esc(c.id)}" data-rep="${esc(re)}" data-label="${esc(c.customer || "this cart")}">Clear</button></div>`).join("")}</div>`; }).join("");
      L.querySelectorAll("[data-clr]").forEach(b => b.onclick = async () => {
        if (!confirm(`Clear ${b.dataset.label} for this rep? Its holds are freed and the cart is removed from their devices.`)) return;
        b.disabled = true; const { data: r } = await sb.rpc("crm_admin_clear_cart", { p_cart_id: b.dataset.clr, p_rep_email: b.dataset.rep });
        toast(r && r.ok ? `Cleared — ${r.holds_released} hold${r.holds_released === 1 ? "" : "s"} freed` : (r && r.error) || "Could not clear"); window.dispatchEvent(new Event("holds-changed")); load();
      });
      L.querySelectorAll("[data-clrall]").forEach(b => b.onclick = async () => {
        const cs = data.filter(c => c.rep_email === b.dataset.clrall);
        if (!confirm(`Clear all ${cs.length} of ${cs[0].rep}'s carts? Every hold in them is freed.`)) return;
        b.disabled = true; let n = 0; for (const c of cs) { const { data: r } = await sb.rpc("crm_admin_clear_cart", { p_cart_id: c.id, p_rep_email: c.rep_email }); if (r && r.ok) n += r.holds_released; }
        toast(`Cleared ${cs.length} carts — ${n} holds freed`); window.dispatchEvent(new Event("holds-changed")); load();
      });
    };
    load();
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
    const tabs = `<div class="tabs">${S.carts.map((x, n) => `<button class="tab${x.id === S.active ? " on" : ""}" data-tab="${x.id}">${esc(label(x, n))} · ${x.items.length}</button>`).join("")}<button class="tab" data-tab="new">+ New cart</button>${ADMINS.includes(me()) ? `<button class="tab" data-tab="admin" style="border-color:#b91c1c;color:#b91c1c" title="See and clear any rep's cart">All reps' carts</button>` : ""}</div>`;
    let body = "";
    if (!c) body = `<div class="empty">No carts yet. Use “Add to cart” on SurgaMed or ShortDated items, or start a cart for a customer with “+ New cart”.</div>`;
    else {
      body = (c.last ? resultBox(c) : "") + (c.items.length ? c.items.map((i, k) => `<div class="cl"><div class="t">${esc([i.mfg, i.ref].filter(Boolean).join(" "))} — ${esc(i.name)}${i.fromCustomer ? ' <span style="font-size:11px;font-weight:700;background:#e2efff;color:#1f4e78;border-radius:5px;padding:1px 6px">added by customer</span>' : ""}</div>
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
        ${c.items.length ? `<h3 style="margin-bottom:4px">Invoice address <span class="mut" style="font-weight:400;font-size:12px">(bill-to on the PayPal invoice — check or edit it)</span></h3>
          <div class="row" style="align-items:center;margin:0 0 4px"><button class="btn" id="billFill" type="button" title="Fill with the address from this customer's most recent order">↻ Use last order's address</button><span class="mut" id="billFrom" style="font-size:12px">${esc(f.billFrom || "")}</span><button class="btn" id="billSave" type="button" style="margin-left:auto" title="Save this billing / ship-to address on the customer so it fills in next time">💾 Save to customer</button><button class="btn" id="billClear" type="button">Clear</button></div>
          ${addrFields("b", f.bill)}
          <label style="display:flex;gap:6px;align-items:center;margin-top:8px;font-weight:600"><input type="checkbox" id="shipSame" ${f.shipSame !== false ? "checked" : ""} style="width:auto;margin:0"> Ship to the same address</label>
          ${f.shipSame === false ? `<h3 style="margin:8px 0 4px">Ship-to address</h3>${addrFields("s", f.ship)}` : ""}
        <div class="row"><div><label>Shipping ($)</label><input id="fs" type="number" min="0" step="0.01" value="${esc(f.shipping)}"></div><div><label>Discount</label><div style="display:flex;gap:4px"><select id="fdt" title="Dollars or percent of the items" style="width:62px;flex:none"><option value="$"${f.discType === "%" ? "" : " selected"}>$</option><option value="%"${f.discType === "%" ? " selected" : ""}>%</option></select><input id="fd" type="number" min="0" ${f.discType === "%" ? 'max="100" step="0.5"' : 'step="0.01"'} value="${esc(f.discount)}" placeholder="${f.discType === "%" ? "e.g. 10" : "0.00"}" style="flex:1"></div>${f.discType === "%" && Number(f.discount) > 0 ? `<div class="mut" style="font-size:12px;margin-top:2px">${esc(String(Math.min(Number(f.discount), 100)))}% of ${money(sub(c))} = <b>−${money(disc(c))}</b></div>` : ""}</div></div>
        <label>Note on invoice</label><input id="fn" value="${esc(f.note)}" placeholder="e.g. Ships via FedEx Ground">
        <div class="tot">Total ${money(total(c))}</div>
        <div id="confirm"></div>
        <div class="row" style="justify-content:flex-end;flex-wrap:wrap"><button class="btn" id="mkShare" title="Send the customer a link: they see this cart, browse our stock, add items and offer a price per item">🔗 Share with customer</button><button class="btn pri" id="mkDraft">Create PayPal draft</button><button class="btn acc" id="mkSend">Create &amp; send to customer</button></div>
        <p class="mut">A draft can be reviewed in PayPal before sending. When the invoice is sent, the stock comes off DotMed automatically and you get the PayPal link on WhatsApp.</p>` : ""}` : "";
      body += `<div class="row" style="margin-top:10px"><button class="btn" id="delCart" style="color:var(--red)">${c.last && !c.items.length ? "Close this cart" : "Delete this cart"}</button></div>`;
    }
    d.innerHTML = `<div class="row" style="align-items:center"><h2 style="flex:1">Carts → PayPal invoices</h2><button class="btn" id="cx">Close</button></div>${tabs}${body}`;
    wire(d, c);
  }

  function addrFields(k, a) {
    a = a || {};
    const inp = (f, ph, extra) => `<input data-${k}="${f}" value="${esc(a[f] || (f === "country_code" ? "US" : ""))}" placeholder="${ph}"${extra || ""}>`;
    return `<div class="row"><div><label>Name</label>${inp("name", "Contact name")}</div><div><label>Company</label>${inp("company", "Company / facility")}</div></div>
      <label>Address</label>${inp("address_line_1", "Street address")}<label>Address line 2</label>${inp("address_line_2", "Suite, floor, attn…")}
      <div class="row"><div><label>City</label>${inp("city", "")}</div><div><label>State</label>${inp("state", "e.g. NJ")}</div></div>
      <div class="row"><div><label>ZIP / postal</label>${inp("postal_code", "")}</div><div><label>Country (2 letters)</label>${inp("country_code", "US", ' maxlength="2" style="text-transform:uppercase"')}</div></div>`;
  }
  // most recent address on file for this customer (ShipStation / DotMed / PayPal sales)
  async function fillAddr(c, force) {
    const f = c.form; f.bill = f.bill || {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email || "")) { if (force) toast("Enter the customer's email first."); return; }
    if (!force && f.bill.address_line_1) return;
    const { data: dft } = await sb.rpc("crm_customer_invoice_defaults", { p_email: f.email });
    const pick = (a) => ({ name: a.name || f.name || "", company: a.company || "", address_line_1: a.address_line_1 || "", address_line_2: a.address_line_2 || "", city: a.city || "", state: a.state || "", postal_code: a.postal_code || "", country_code: a.country_code || "US" });
    f.custId = dft && dft.customer_id || null;
    const pr = dft && dft.profile, last = dft && dft.last_address;
    if (pr && pr.bill && pr.bill.address_line_1) {
      f.bill = pick(pr.bill); f.shipSame = pr.ship_same !== false; if (!f.shipSame && pr.ship && pr.ship.address_line_1) f.ship = pick(pr.ship);
      const how = [pr.carrier && (pr.carrier + (pr.service ? " " + pr.service : "")), pr.who_pays === "customer" && ("on their account" + (pr.ship_account ? " #" + pr.ship_account : "")), pr.pay_method && ("pays by " + pr.pay_method)].filter(Boolean).join(" · ");
      if (!f.note && (pr.carrier || pr.ship_account)) f.note = "Ships " + [pr.carrier, pr.service].filter(Boolean).join(" ") + (pr.who_pays === "customer" && pr.ship_account ? " on account #" + pr.ship_account : "");
      f.billFrom = "Filled from this customer's saved details" + (how ? " (" + how + ")" : "") + ".";
    } else if (last && last.address_line_1) {
      f.bill = pick(last); f.billFrom = "Filled from the last order" + (last.date ? " (" + CRM.dshort(last.date) + ")" : "") + " — check it before sending.";
    } else { f.billFrom = "No address on file for this customer — type it in."; }
    save(); draw();
  }
  function wire(d, c) {
    const $ = s => d.querySelector(s);
    $("#cx").onclick = () => document.getElementById("cartOv")?.remove();
    d.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { if (b.dataset.tab === "admin") return adminCarts(); if (b.dataset.tab === "new") { const n = newCart(); S.carts.push(n); S.active = n.id; } else S.active = b.dataset.tab; save(); draw(); if (C()) { const cc = C(); priceCtx(cc).then(() => paintPh(cc)); } });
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
    const keep = () => { const f = c.form; f.email = $("#ce").value.trim(); f.name = $("#cn").value.trim(); if ($("#fs")) { f.shipping = $("#fs").value; f.discount = $("#fd").value; if ($("#fdt")) f.discType = $("#fdt").value; f.note = $("#fn").value; f.bill = f.bill || {}; f.ship = f.ship || {}; d.querySelectorAll("[data-b]").forEach(el => f.bill[el.dataset.b] = el.dataset.b === "country_code" ? el.value.trim().toUpperCase() : el.value.trim()); d.querySelectorAll("[data-s]").forEach(el => f.ship[el.dataset.s] = el.dataset.s === "country_code" ? el.value.trim().toUpperCase() : el.value.trim()); if ($("#shipSame")) f.shipSame = $("#shipSame").checked; } save(); };
    if ($("#shipSame")) $("#shipSame").onchange = () => { keep(); if (!c.form.shipSame && !c.form.ship.address_line_1) c.form.ship = { ...c.form.bill }; save(); draw(); };
    if ($("#billFill")) $("#billFill").onclick = () => { keep(); fillAddr(c, true); };
    if ($("#billClear")) $("#billClear").onclick = () => { keep(); c.form.bill = {}; c.form.billFrom = ""; save(); draw(); };
    if ($("#billSave")) $("#billSave").onclick = async () => { keep(); const f = c.form;
      if (!f.bill || !f.bill.address_line_1) return toast("Enter the address first.");
      if (!f.custId) { const { data: dft } = await sb.rpc("crm_customer_invoice_defaults", { p_email: f.email }); f.custId = dft && dft.customer_id || null; }
      if (!f.custId) return toast("This email isn't a customer on the board yet — the address goes on the invoice, but can't be saved.");
      const { data, error } = await sb.rpc("crm_customer_profile_save", { p_customer_id: f.custId, p: { bill: f.bill, ship: f.shipSame !== false ? {} : f.ship, ship_same: f.shipSame !== false } });
      toast(data && data.ok ? "Saved on the customer — it fills in next time" : ((error && error.message) || (data && data.error) || "Not saved")); };
    d.querySelectorAll("#ce,#cn,#fn,[data-s],[data-b]").forEach(el => el.onchange = () => { keep(); if (el.id === "cn") setTimeout(draw, 0); const t = d.querySelector(".tab.on"); if (t) t.textContent = label(c, S.carts.indexOf(c)) + " · " + c.items.length; if (el.id === "ce" || el.id === "cn") { sb.rpc("crm_hold_cart", { p_cart_id: c.id, p_customer: c.form.name || c.form.email || null }).then(changed); priceCtx(c).then(() => paintPh(c)); } if (el.id === "ce") fillAddr(c, false); });
    if ($("#fs")) ["#fs", "#fd", "#fdt"].forEach(s => $(s) && ($(s).onchange = () => { keep(); draw(); }));
    let tm; $("#cs").oninput = e => { clearTimeout(tm); tm = setTimeout(() => findCust(e.target.value, d, c), 300); };
    if (!$("#mkDraft")) return;
    $("#mkDraft").onclick = () => { keep(); go(c, false); };
    $("#mkShare").onclick = async () => { keep(); if (!window.SHARECART) await new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "sharecart.js?v=20261231a"; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
      SHARECART.fromCart({ board_cart_id: c.id, name: c.form.name || "", email: c.form.email || "", customer_id: c.form.custId || null, items: c.items.map(i => ({ listing_id: String(i.listing_id), qty: Number(i.qty) || 1, price: i.price === "" || i.price == null ? null : Number(i.price), account: i.account, name: i.name })) }); };
    $("#mkSend").onclick = () => { keep(); const err = check(c); if (err) return toast(err);
      $("#confirm").innerHTML = `<div class="res warn">Send invoice for <b>${money(total(c))}</b> to <b>${esc(c.form.email)}</b> now?${c.form.bill && c.form.bill.address_line_1 ? `<div class="mut" style="margin-top:4px">Bill to: ${esc([c.form.bill.company, c.form.bill.name, c.form.bill.address_line_1, c.form.bill.address_line_2, [c.form.bill.city, c.form.bill.state, c.form.bill.postal_code].filter(Boolean).join(" "), c.form.bill.country_code].filter(Boolean).join(", "))}</div>` : '<div class="mut" style="margin-top:4px">No invoice address entered.</div>'} PayPal emails it to the customer right away and the stock comes off DotMed.<div class="row" style="margin-top:8px"><button class="btn acc" id="yes">Yes, send it</button><button class="btn" id="no">Cancel</button></div></div>`;
      $("#yes").onclick = () => go(c, true); $("#no").onclick = () => $("#confirm").innerHTML = ""; };
  }
  async function findCust(q, d, c) {
    const box = d.querySelector("#sug"); q = q.trim().replace(/[,%()*"]/g, " "); if (q.length < 2) { box.innerHTML = ""; box.className = ""; return; }
    const { data } = await sb.from("customers").select("id,name,company,email").is("deleted_at", null).not("email", "is", null).or(["name", "company", "email"].map(x => `${x}.ilike.%${q}%`).join(",")).limit(8);
    box.className = (data || []).length ? "sug" : ""; box.innerHTML = (data || []).map((x, i) => `<div data-i="${i}"><b>${esc(x.name || x.email)}</b> <span class="mut">${esc(x.company || "")} · ${esc(x.email)}</span></div>`).join("");
    box.querySelectorAll("[data-i]").forEach(el => el.onclick = () => { const x = data[+el.dataset.i]; c.form.email = x.email; c.form.name = x.name || x.company || ""; c.form.bill = {}; c.form.billFrom = ""; c.form.custId = x.id; save(); draw(); fillAddr(c, false); priceCtx(c).then(() => paintPh(c)); sb.rpc("crm_hold_cart", { p_cart_id: c.id, p_customer: c.form.name || c.form.email }).then(changed); });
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
    const f = c.form, bill = f.bill && f.bill.address_line_1 ? f.bill : null, ship = f.shipSame !== false ? bill : (f.ship && f.ship.address_line_1 ? f.ship : null), tot = total(c);
    try {
      const res = await call({ op: "create", send, cart_id: c.id, customer_email: f.email, customer_name: f.name, shipping: Number(f.shipping) || 0, discount: disc(c), note: f.note || undefined, bill_to: bill, ship_to: ship,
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
  return { add, open, importItems, listCarts };
})();
