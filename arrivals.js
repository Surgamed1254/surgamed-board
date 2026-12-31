// New stock for customers' requests (Dec 23, 2026): open customer requests (wants) whose Ref # matches a listing that came in
// recently (DotMed SurgaMed / ShortDated by the SKU upload date, Medstock by first seen). Shown on Today; badge on the menu.
window.ARRIVALS = (function () {
  const { sb, esc, toast } = CRM; const money = CRM.money || ((n) => "$" + Number(n || 0).toFixed(2));
  let SCOPE = "mine", DAYS = 14, DATA = [];
  const SRCS = [["SurgaMed", "SurgaMed"], ["ShortDated Surgical", "ShortDated"], ["Medstock", "Medstock"]];
  let HIDE = new Set(); try { HIDE = new Set(JSON.parse(localStorage.getItem("arr.hide") || "[]")); } catch (_e) { }
  // muted: customers whose Medstock items are handled by Medstock's own rep (team-wide, crm_source_mutes)
  let MUTED = new Map(), SHOWMUTED = false, MUTES_AT = 0;
  const ckey = (r) => String(r.customer_id || r.customer);
  const isMuted = (r) => MUTED.has(ckey(r) + "|" + r.account);
  let CH = (() => { try { return localStorage.getItem("arr.ch") || "all"; } catch (_e) { return "all"; } })();
  const chOk = (r) => CH === "all" || (CH === "email" ? r.channel === "email" : CH === "whatsapp" ? r.channel === "whatsapp" : true);
  const shown = (r) => chOk(r) && !HIDE.has(r.account) && (SHOWMUTED || !isMuted(r));
  async function loadMutes(force) {
    if (!force && Date.now() - MUTES_AT < 60000) return;
    const { data } = await sb.from("crm_source_mutes").select("customer_key,source,note,muted_by,muted_at");
    MUTED = new Map((data || []).map((m) => [m.customer_key + "|" + m.source, m])); MUTES_AT = Date.now();
  }
  let MODE = "both", COLL = new Set();
  try { DAYS = +(localStorage.getItem("arr.days") || 14); MODE = localStorage.getItem("arr.mode") || "both"; COLL = new Set(JSON.parse(localStorage.getItem("arr.coll") || "[]")); } catch (_e) { }
  const saveColl = () => { try { localStorage.setItem("arr.coll", JSON.stringify([...COLL].slice(-500))); } catch (_e) { } };
  const invLink = (r) => `inventory.html?q=${encodeURIComponent(r.ref || "")}&src=${encodeURIComponent(r.account)}`;
  const dmLink = (r) => r.account === "Medstock" ? "" : `https://www.dotmed.com/listing/${encodeURIComponent(r.listing_id)}`;

  async function load() {
    await loadMutes();
    const modes = MODE === "both" ? ["new", "stock"] : [MODE];
    const res = await Promise.all(modes.map((m) => sb.rpc("crm_new_arrivals", { p_days: m === "new" ? Math.min(DAYS, 60) : DAYS, p_scope: SCOPE, p_mode: m })));
    const bad = res.find((r) => r.error); if (bad) throw new Error(bad.error.message);
    const seenK = new Map();
    res.forEach((r, i) => (r.data || []).forEach((x) => { const k = x.want_id + "|" + x.listing_id, o = seenK.get(k); if (o) { o.why = "both"; return; } x.why = modes[i]; seenK.set(k, x); }));
    DATA = [...seenK.values()]; return DATA;
  }
  function css() {
    if (document.getElementById("arrCss")) return;
    const st = document.createElement("style"); st.id = "arrCss";
    st.textContent = `#arrivalsBox a.btn{text-decoration:none;display:inline-block}#arrivalsBox a.btn.acc{color:#fff}#arrivalsBox h2 a,#arrivalsBox b a{color:inherit}
      #arrivalsBox .pill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;background:#e2e8f0;color:#334155;vertical-align:middle}
      #arrivalsBox .pill.paid{background:#dcfce7;color:#15803d}#arrivalsBox .pill.gray{background:#f1f5f9;color:#475569}
      #arrivalsBox select{font-size:12px;padding:4px 6px;border-radius:8px;border:1px solid #cbd5e1}`;
    document.head.appendChild(st);
    if (!document.getElementById("arrDdCss")) { const d = document.createElement("style"); d.id = "arrDdCss"; d.textContent = `
      .arr-bar{margin-left:auto;display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;font-weight:400}
      .arr-bar select{width:auto}
      .dd{position:relative;display:inline-block}.dd>summary{list-style:none;cursor:pointer;user-select:none;white-space:nowrap}.dd>summary::-webkit-details-marker{display:none}
      .ddm{position:absolute;z-index:60;top:calc(100% + 4px);left:0;min-width:210px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 10px 24px #0f172a22;padding:6px;display:flex;flex-direction:column;gap:2px}
      .ddm.ddr{left:auto;right:0}
      .ddi{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;background:none;padding:8px 10px;border-radius:7px;font:inherit;font-size:13px;font-weight:600;color:inherit;cursor:pointer;text-decoration:none;white-space:nowrap;box-sizing:border-box}
      .ddi:hover{background:#f1f5f9}.ddi input{width:auto;margin:0}
      html[data-theme="dark"] .ddm{background:#111a2b;border-color:#33465f}html[data-theme="dark"] .ddi:hover{background:#1c2a40}
      .arr-it{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;margin-top:6px;padding:8px 10px;border-radius:8px}
      .arr-it.new{background:#f0fdf4}html[data-theme="dark"] .arr-it.new{background:#0f2e22}
      .arr-lot{font-size:12px;color:var(--mut,#64748b);margin-top:2px}.arr-lot b.ok{color:#15803d}.arr-lot b.no{color:#b91c1c}
      .arr-act{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
      .arr-cust{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .arr-cust .rt{margin-left:auto;display:flex;gap:6px;align-items:center}
      @media(max-width:700px){.arr-bar{margin-left:0}.arr-act .btn{padding:6px 9px}}`; document.head.appendChild(d); }
  }
  let ddWired = false;
  function wireDd() { if (ddWired) return; ddWired = true;
    document.addEventListener("click", (e) => { document.querySelectorAll("details.dd[open]").forEach((d) => { if (!d.contains(e.target) || (e.target.closest(".ddm") && !e.target.closest("label"))) d.open = false; }); });
    document.addEventListener("toggle", (e) => { const d = e.target; if (d.matches && d.matches("details.dd") && d.open) document.querySelectorAll("details.dd[open]").forEach((o) => { if (o !== d) o.open = false; }); }, true); }
  // Today redraws its page every 2 minutes; keep this panel (and its state) instead of rebuilding it, and refresh quietly
  let LIVE = null, QUIET = false;
  async function quietRefresh(box) {
    if (QUIET) return; QUIET = true;
    try { const sig = () => JSON.stringify(DATA.map((r) => [r.want_id, r.listing_id, r.seen, r.quantity, r.held]));
      const before = sig(); await load(); if (sig() !== before && !box.querySelector("details.dd[open]") && !document.getElementById("saOv") && !document.getElementById("muOv")) draw(box, false);
    } catch (_e) { /* keep what is on screen */ } finally { QUIET = false; }
  }
  function mount(sel) {
    const box0 = typeof sel === "string" ? document.querySelector(sel) : sel; if (!box0) return;
    if (LIVE && LIVE !== box0) { box0.replaceWith(LIVE); quietRefresh(LIVE); return; }
    const box = box0; LIVE = box; css(); wireDd();
    box.innerHTML = `<div class="box" style="border:2px solid #16a34a33"><h2 style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">🆕 New in stock for your customers' requests <small id="arrSum"></small>
      <span class="arr-bar">
        <select id="arrScope" title="Show only your customers' requests, or every rep's"><option value="mine">My customers</option><option value="all">Everyone's (all reps)</option></select>
        <select id="arrMode" title="Which matches to show"><option value="both">New arrivals + new requests</option><option value="new">Only stock that just came in</option><option value="stock">Everything in stock (by request date)</option></select>
        <select id="arrCh" title="Where the customer asked"><option value="all">All requests</option><option value="email">✉️ Email requests</option><option value="whatsapp">💬 WhatsApp requests</option></select>
        <select id="arrDays" title="Period"><option value="1">Today</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option><option value="60">Last 60 days</option><option value="3650">All time</option></select>
        <details class="dd" id="arrFilt"><summary class="btn">Inventories <span id="arrFiltN"></span> ▾</summary><div class="ddm">${SRCS.map(([v, l]) => `<label class="ddi"><input type="checkbox" data-src="${v}" ${HIDE.has(v) ? "" : "checked"}> ${l} <b data-srcn="${v}" class="mut"></b></label>`).join("")}</div></details>
        <button class="btn" id="arrClosed" title="All leads you marked Done or Not relevant — look at them again or reopen them">✓ Done list</button>
        <details class="dd"><summary class="btn" title="More">⋯</summary><div class="ddm ddr"><button class="ddi" id="arrColl">Collapse / expand all customers</button><button class="ddi" id="arrAll">Mark everything shown as seen</button><label class="ddi"><input type="checkbox" id="arrShowMuted"> Show muted Medstock items</label></div></details>
      </span></h2><div id="arrBody" class="mut">Loading…</div></div>`;
    const sc = box.querySelector("#arrScope"), dy = box.querySelector("#arrDays");
    const md = box.querySelector("#arrMode"); md.value = MODE;
    if (![...dy.options].some((o) => o.value === String(DAYS))) DAYS = 14;
    // owners (Meir, Steven) can also pick one rep
    (async () => { try { const { data: R } = await sb.from("reps").select("id,name,email,role").is("deleted_at", null).order("name");
      let myEmail = String(CRM.ME || ""); if (!myEmail) { try { const { data: ss } = await sb.auth.getSession(); myEmail = (ss && ss.session && ss.session.user.email) || ""; } catch (_e) { } }
      const me = (R || []).find((r) => String(r.email || "").toLowerCase() === myEmail.toLowerCase());
      if (!me || me.role !== "owner") return;
      sc.insertAdjacentHTML("beforeend", `<optgroup label="One rep">${(R || []).filter((r) => r.id !== me.id && !/main office/i.test(r.name)).map((r) => `<option value="rep:${r.id}">${esc(r.name)}</option>`).join("")}</optgroup>`);
      sc.value = SCOPE; } catch (_e) { } })();
    sc.value = SCOPE; dy.value = String(DAYS);
    const chs = box.querySelector("#arrCh"); chs.value = CH;
    chs.onchange = () => { CH = chs.value; try { localStorage.setItem("arr.ch", CH); } catch (_e) { } draw(box, false); badge(); };
    md.onchange = () => { MODE = md.value; try { localStorage.setItem("arr.mode", MODE); } catch (_e) { } draw(box, true); };
    box.querySelector("#arrColl").onclick = () => { const keys = [...box.querySelectorAll("[data-ck]")].map((e) => e.dataset.ck); const allColl = keys.length && keys.every((k) => COLL.has(k)); keys.forEach((k) => allColl ? COLL.delete(k) : COLL.add(k)); saveColl(); draw(box, false); };
    sc.onchange = () => { SCOPE = sc.value; draw(box, true); }; // not remembered: every visit starts on My customers
    box.querySelectorAll("[data-src]").forEach((c) => c.onchange = () => { if (c.checked) HIDE.delete(c.dataset.src); else HIDE.add(c.dataset.src); try { localStorage.setItem("arr.hide", JSON.stringify([...HIDE])); } catch (_e) { } draw(box, false); badge(); });
    dy.onchange = () => { DAYS = +dy.value; try { localStorage.setItem("arr.days", DAYS); } catch (_e) { } draw(box, true); };
    box.querySelector("#arrClosed").onclick = () => closedBox(box);
    box.querySelector("#arrShowMuted").onchange = (e) => { SHOWMUTED = e.target.checked; draw(box, false); };
    box.querySelector("#arrAll").onclick = async () => { const un = DATA.filter((r) => !r.seen && shown(r)); for (const r of un) await sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "seen" }); toast(un.length + " marked seen"); draw(box, true); badge(); };
    draw(box, true);
  }
  async function draw(box, reload) {
    const body = box.querySelector("#arrBody");
    if (reload) { body.innerHTML = '<div class="mut">Loading…</div>'; try { await load(); } catch (e) { body.innerHTML = `<div class="mut">${esc(e.message)}</div>`; return; } }
    const ROWSV = DATA.filter(shown), hid = DATA.filter(chOk).length - ROWSV.length, mutedN = SHOWMUTED ? 0 : DATA.filter((r) => !HIDE.has(r.account) && isMuted(r)).length;
    { const chs = box.querySelector("#arrCh"); if (chs) { const vis = (r) => !HIDE.has(r.account) && (SHOWMUTED || !isMuted(r));
      const cnt = { all: DATA.filter(vis).length, email: DATA.filter((r) => vis(r) && r.channel === "email").length, whatsapp: DATA.filter((r) => vis(r) && r.channel === "whatsapp").length };
      const lab = { all: "All requests", email: "✉️ Email requests", whatsapp: "💬 WhatsApp requests" };
      [...chs.options].forEach((o) => o.textContent = lab[o.value] + " (" + cnt[o.value] + ")"); } }
    box.querySelectorAll("[data-srcn]").forEach((el) => { const n = DATA.filter((r) => r.account === el.dataset.srcn).length; el.textContent = "(" + n + ")"; });
    const fn = box.querySelector("#arrFiltN"); if (fn) fn.textContent = HIDE.size ? "(" + (SRCS.length - HIDE.size) + " of " + SRCS.length + ")" : "";
    const fresh = ROWSV.filter((r) => !r.seen).length;
    box.querySelector("#arrSum").textContent = ROWSV.length || hid ? `${fresh} new · ${ROWSV.length} match${ROWSV.length === 1 ? "" : "es"}${hid - mutedN > 0 ? ` · ${hid - mutedN} hidden by the inventory filter` : ""}${mutedN ? ` · ${mutedN} Medstock muted` : ""}` : "";
    if (!ROWSV.length && hid) { body.innerHTML = `<div class="empty">All ${hid} match${hid === 1 ? " is" : "es are"} hidden — from inventories you've unticked${mutedN ? " or Medstock items muted for those customers (⋯ → Show muted Medstock items)" : ""}.</div>`; return; }
    if (!DATA.length) { body.innerHTML = `<div class="empty">Nothing for ${SCOPE === "all" ? "anyone's" : "your"} customers' requests in this period. When we have stock that matches a Ref # a customer asked about, it shows up here (items you marked Done stay off until new stock comes in).</div>`; return; }
    if (!ROWSV.length && CH !== "all") { body.innerHTML = `<div class="empty">No ${CH === "email" ? "email" : "WhatsApp"} requests match stock in this period. Try “All requests” or a longer period.</div>`; return; }
    const groups = new Map();
    for (const r of ROWSV) { const k = (r.customer_id || "x") + "|" + r.customer; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    const dm = (r) => r.account !== "Medstock" ? 1 : 0;
    for (const g of groups.values()) g.sort((a, b) => (dm(b) - dm(a)) || String(b.listed_on).localeCompare(String(a.listed_on)));
    const newest = (g) => g.reduce((m, r) => (String(r.listed_on) > m ? String(r.listed_on) : m), "");
    const sorted = [...groups.values()].sort((a, b) => (b.some((r) => !r.seen) - a.some((r) => !r.seen)) || (b.some(dm) - a.some(dm)) || newest(b).localeCompare(newest(a)));
    const nk = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    GROUPS = []; CUSTROWS = {};
    body.innerHTML = sorted.map((rows) => {
      const c = rows[0], ck = String(c.customer_id || c.customer), closed = COLL.has(ck), nNew = rows.filter((r) => !r.seen).length;
      CUSTROWS[ck] = rows;
      // one card per Ref # (all the lots / listings that match it, and every time they asked for it)
      const byRef = new Map(); for (const r of rows) { const k = nk(r.ref || r.want_ref) || r.listing_id; if (!byRef.has(k)) byRef.set(k, []); byRef.get(k).push(r); }
      const cards = [...byRef.values()];
      const refs = cards.slice(0, 4).map((g) => g[0].ref || g[0].want_ref).join(", ") + (cards.length > 4 ? "…" : "");
      return `<div style="border-top:1px solid var(--line,#e2e8f0);padding:10px 0">
        <div class="arr-cust"><button class="btn" data-ck="${esc(ck)}" title="${closed ? "Open" : "Minimize"} this customer" style="padding:2px 9px;min-width:30px">${closed ? "▸" : "▾"}</button><b style="font-size:15px">${c.customer_id ? `<a href="customers.html#c=${c.customer_id}">${esc(c.customer)}</a>` : esc(c.customer)}</b>
          ${c.contact && c.contact !== c.customer ? `<span class="mut">${esc(c.contact)}</span>` : ""}${SCOPE === "all" && c.rep ? `<span class="pill gray">${esc(c.rep)}</span>` : ""}
          <span class="mut" style="font-size:12px">${cards.length} item${cards.length === 1 ? "" : "s"}${nNew ? ` · <b style="color:#15803d">${nNew} new</b>` : ""}${closed ? " · " + esc(refs) : ""}</span>
          ${MUTED.has(ck + "|Medstock") ? `<span class="pill gray" title="${esc((MUTED.get(ck + "|Medstock").note || "") + " — muted by " + String(MUTED.get(ck + "|Medstock").muted_by || "").split("@")[0])}">🔕 Medstock muted</span>` : ""}
          <span class="rt"><button class="btn" data-xl="${esc(ck)}" title="Excel list of everything in stock that matches this customer's requests — download or email it">📥 Excel</button><button class="btn" data-doneall="${esc(ck)}" title="Clear all of this customer's items off the list (they come back only if new stock comes in)">✓ Done all</button>
            <details class="dd"><summary class="btn" title="More for this customer">⋯</summary><div class="ddm ddr">${MUTED.has(ck + "|Medstock") ? `<button class="ddi" data-unmute="${esc(ck)}">🔔 Show Medstock items again</button>` : `<button class="ddi" data-mute="${esc(ck)}" title="For customers Medstock's own rep looks after">🔕 Mute Medstock for this customer</button>`}<button class="ddi" data-gmvc="${esc(ck)}">➡️ Move all to another rep</button>${(CUSTROWS[ck] || [])[0] && ((CUSTROWS[ck] || [])[0].customer_id || (CUSTROWS[ck] || [])[0].customer_handle) ? `<button class="ddi" data-sa="${esc(ck)}" title="Moved to Medstock, spam, no longer with the company… takes them off everyone's list">📁 Set aside…</button>` : ""}</div></details></span></div>
        ${closed ? "" : cards.map((g) => {
          const h = g[0], gi = GROUPS.push(g) - 1, isNew = g.some((r) => !r.seen), lots = [...new Map(g.map((r) => [r.listing_id, r])).values()], asks = new Set(g.map((r) => r.want_id)).size;
          const chat = g.find((r) => r.conversation_id), mail = g.find((r) => r.channel === "email");
          const lotLine = (r) => { const free = Math.max(0, Number(r.quantity || 0) - Number(r.held || 0)); return `<div class="arr-lot">${esc(r.account)}${r.account !== "Medstock" ? " #" + esc(r.listing_id) : ""} · <b class="${free ? "ok" : "no"}">${free} available</b>${r.held ? ` (${r.held} on hold)` : ""}${r.uom ? " · " + esc(r.uom) : ""}${r.price != null ? " · $" + Number(r.price).toFixed(2) : ""}${r.exp_date && !/^2099/.test(r.exp_date) ? " · exp " + esc(r.exp_date) : ""} · came in ${esc(CRM.dshort(r.listed_on))}${r.why === "stock" ? " · in stock before they asked" : ""}</div>`; };
          const mutedCard = g.every((r) => isMuted(r));
          return `<div class="arr-it${isNew && !mutedCard ? " new" : ""}"${mutedCard ? ' style="opacity:.55" title="Medstock is muted for this customer"' : ""}>
            <div style="flex:1;min-width:240px">${isNew ? '<span class="pill paid" style="margin-right:4px">NEW</span>' : ""}<b>${esc(h.mfg || "")} ${esc(h.ref || h.want_ref || "")}</b> — ${esc(String(h.name || "").slice(0, 70))}
              <div class="mut" style="font-size:12px;margin-top:2px">Asked ${h.channel === "whatsapp" ? "on WhatsApp" : h.channel === "email" ? "by email" : ""} for “${esc(String(h.asked || "").slice(0, 70))}”${h.qty_wanted ? ` · wants ${h.qty_wanted}` : ""}${h.max_price ? ` · up to $${Number(h.max_price).toFixed(2)}` : ""}${h.in_date_only ? " · in-date only" : ""}${asks > 1 ? ` · asked ${asks} times` : ""}</div>
              ${lots.slice(0, 4).map(lotLine).join("")}${lots.length > 4 ? `<div class="arr-lot">+ ${lots.length - 4} more lot${lots.length - 4 === 1 ? "" : "s"} — see Inventory</div>` : ""}</div>
            <div class="arr-act">${chat ? `<a class="btn" style="background:#25d366;border-color:#25d366;color:#fff" href="chat.html?c=${encodeURIComponent(chat.conversation_id)}${chat.asked_on ? "&d=" + encodeURIComponent(chat.asked_on) : ""}${chat.want_ref ? "&q=" + encodeURIComponent(chat.want_ref) : ""}" title="Open the WhatsApp chat at the message where they asked">💬 WhatsApp</a>` : mail ? `<button class="btn" data-em="${mail.want_id}|${mail.listing_id}" style="background:#1d4ed8;border-color:#1d4ed8;color:#fff" title="Read the customer's email and reply from your mailbox">✉️ Email · Reply</button>` : `<a class="btn acc" href="${invLink(h)}">Open in Inventory</a>`}
              <button class="btn" data-gact="done" data-g="${gi}" style="background:#15803d;border-color:#15803d;color:#fff" title="Taken care of: clear it off the list. It comes back only if new stock of it comes in.">✓ Done</button>
              <details class="dd"><summary class="btn" title="More actions">More ▾</summary><div class="ddm ddr">
                ${chat || mail ? `<a class="ddi" href="${invLink(h)}">📦 Open in Inventory</a>` : ""}
                ${lots.filter((r) => dmLink(r)).slice(0, 3).map((r) => `<a class="ddi" target="_blank" rel="noopener" href="${dmLink(r)}">🔗 DotMed #${esc(r.listing_id)}</a>`).join("")}
                ${chat && mail ? `<button class="ddi" data-em="${mail.want_id}|${mail.listing_id}">✉️ Email · Reply</button>` : ""}
                ${isNew ? `<button class="ddi" data-gact="seen" data-g="${gi}">👁 Got it (keep on list)</button>` : `<button class="ddi" data-gact="clear" data-g="${gi}">🆕 Mark as new</button>`}
                <button class="ddi" data-gmv="${gi}">➡️ Move to another rep</button>
                <button class="ddi" data-gact="dismissed" data-g="${gi}">🚫 Not a match</button>
              </div></details></div></div>`;
        }).join("")}</div>`;
    }).join("");
    body.querySelectorAll("[data-em]").forEach((b) => b.onclick = (ev) => { ev.preventDefault(); const [w, l] = b.dataset.em.split("|"); const r = DATA.find((x) => String(x.want_id) === w && String(x.listing_id) === l); if (r) emailBox(r, box); });
    body.querySelectorAll("[data-gmv]").forEach((b) => b.onclick = () => { const g = GROUPS[+b.dataset.gmv]; if (g) moveBox(g[0], box); });
    body.querySelectorAll("[data-gact]").forEach((b) => b.onclick = async () => {
      const g = GROUPS[+b.dataset.g], st = b.dataset.gact; if (!g) return;
      await Promise.all(g.map((r) => sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: st })));
      if (st === "dismissed" || st === "done") DATA = DATA.filter((x) => !g.includes(x)); else g.forEach((r) => (r.seen = st === "seen" ? "seen" : null));
      draw(box, false); badge();
      if (st === "done") undoToast(g, box);
    });
    body.querySelectorAll("[data-ck]").forEach((b) => b.onclick = () => { const k = b.dataset.ck; COLL.has(k) ? COLL.delete(k) : COLL.add(k); saveColl(); draw(box, false); });
    body.querySelectorAll("[data-xl]").forEach((b) => b.onclick = () => customerExcel(b.dataset.xl, b));
    body.querySelectorAll("[data-sa]").forEach((b) => b.onclick = () => setAsideBox(b.dataset.sa, box));
    body.querySelectorAll("[data-mute]").forEach((b) => b.onclick = () => muteBox(b.dataset.mute, box));
    body.querySelectorAll("[data-unmute]").forEach((b) => b.onclick = async () => { const k = b.dataset.unmute, r0 = (CUSTROWS[k] || [])[0] || {};
      const { data, error } = await sb.rpc("crm_source_mute", { p_customer_key: k, p_on: false, p_source: "Medstock", p_customer_id: r0.customer_id || null });
      if (error || !data || !data.ok) return toast((error && error.message) || (data && data.error) || "Not changed");
      await loadMutes(true); toast("Medstock items show again for " + (r0.customer || "this customer")); draw(box, false); badge(); });
    body.querySelectorAll("[data-gmvc]").forEach((b) => b.onclick = () => { const r0 = (CUSTROWS[b.dataset.gmvc] || [])[0]; if (r0) moveBox(r0, box); });
    body.querySelectorAll("[data-doneall]").forEach((b) => b.onclick = async () => {
      const k = b.dataset.doneall, rs = DATA.filter((x) => shown(x) && String(x.customer_id || x.customer) === k);
      b.disabled = true; b.textContent = "Clearing…";
      await Promise.all(rs.map((r) => sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "done" })));
      DATA = DATA.filter((x) => !rs.includes(x)); draw(box, false); badge(); undoToast(rs, box);
    });
  }
  // ---------- 📁 set a customer aside (Medstock / Junk / custom folders) ----------
  async function setAsideBox(k, box) {
    const r0 = (CUSTROWS[k] || [])[0] || {}; if (!r0.customer_id && !r0.customer_handle) return toast("No customer or contact on this request.");
    document.getElementById("saOv")?.remove();
    const [{ data: fol }, { data: rea }] = await Promise.all([sb.from("crm_setaside_folders").select("folder,emoji,sort").order("sort"), sb.from("crm_setaside_reasons").select("id,folder,label,sort").eq("active", true).order("sort")]);
    const F = fol || [], RS = rea || [];
    const ov = document.createElement("div"); ov.id = "saOv";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:60px 10px";
    ov.innerHTML = `<div class="box" style="width:min(460px,100%);padding:16px 18px;margin:0"><h3 style="margin:0 0 6px">📁 Set aside ${esc(r0.customer || "this customer")}</h3>
      <div class="mut" style="font-size:13px">They come off <b>every rep's</b> “New in stock” list and go to the Set aside folder for Meir to hand over. You can bring them back any time from that folder.</div>
      <label style="display:block;font-size:12px;font-weight:700;margin:12px 0 4px">Folder</label>
      <select id="saF" style="width:100%">${F.map((f) => `<option value="${esc(f.folder)}">${esc(f.emoji + " " + f.folder)}</option>`).join("")}<option value="__new">➕ New folder…</option></select>
      <input id="saFN" placeholder="New folder name (e.g. Competitor)" style="width:100%;box-sizing:border-box;margin-top:6px;display:none">
      <label style="display:block;font-size:12px;font-weight:700;margin:10px 0 4px">Reason</label>
      <select id="saR" style="width:100%"></select>
      <input id="saRN" placeholder="New option (shows up for all reps)" style="width:100%;box-sizing:border-box;margin-top:6px;display:none">
      <label style="display:block;font-size:12px;font-weight:700;margin:10px 0 4px">Note (optional)</label><input id="saN" placeholder="e.g. Now buys from Medstock through Fireman" style="width:100%;box-sizing:border-box">
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="saX">Cancel</button><button class="btn acc" id="saGo">Set aside</button></div></div>`;
    document.body.appendChild(ov);
    const $ = (q) => ov.querySelector(q), fS = $("#saF"), rS = $("#saR");
    const paintR = () => { const isNewF = fS.value === "__new"; $("#saFN").style.display = isNewF ? "" : "none";
      const list = isNewF ? [] : RS.filter((r) => r.folder === fS.value);
      rS.innerHTML = list.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join("") + `<option value="__new">➕ Add a new option…</option>`;
      if (isNewF) rS.value = "__new"; $("#saRN").style.display = rS.value === "__new" ? "" : "none"; };
    fS.onchange = paintR; rS.onchange = () => { $("#saRN").style.display = rS.value === "__new" ? "" : "none"; }; paintR();
    ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    $("#saX").onclick = () => ov.remove();
    $("#saGo").onclick = async () => {
      let rid = rS.value;
      if (rid === "__new") {
        const folder = fS.value === "__new" ? $("#saFN").value.trim() : fS.value, label = $("#saRN").value.trim();
        if (!folder || !label) return toast("Type the " + (!folder ? "folder name" : "new option"));
        const { data, error } = await sb.rpc("crm_setaside_reason_add", { p_folder: folder, p_label: label });
        if (error || !data || !data.ok) return toast((error && error.message) || (data && data.error) || "Couldn't add that option");
        rid = data.id;
      }
      const { data, error } = await sb.rpc("crm_customer_setaside_set", { p_customer_id: r0.customer_id || null, p_reason_id: +rid, p_note: $("#saN").value || null, p_handle: r0.customer_id ? null : r0.customer_handle, p_name: r0.customer_id ? null : r0.customer });
      if (error || !data || !data.ok) return toast((error && error.message) || (data && data.error) || "Not set aside");
      ov.remove(); toast((r0.customer || "Customer") + " set aside — find them under Set aside"); draw(box, true); badge();
    };
  }
  // ---------- 🔕 mute Medstock for a customer (team-wide) ----------
  function muteBox(k, box) {
    const r0 = (CUSTROWS[k] || [])[0] || {}; document.getElementById("muOv")?.remove();
    const n = DATA.filter((r) => ckey(r) === k && r.account === "Medstock").length;
    const ov = document.createElement("div"); ov.id = "muOv";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:60px 10px";
    ov.innerHTML = `<div class="box" style="width:min(440px,100%);padding:16px 18px;margin:0"><h3 style="margin:0 0 6px">🔕 Mute Medstock for ${esc(r0.customer || "this customer")}?</h3>
      <div class="mut" style="font-size:13px">Their Medstock matches${n ? ` (${n} now)` : ""} stop showing on Today for <b>every rep</b> — for customers Medstock's own rep takes care of. SurgaMed and ShortDated items still show. You can undo it any time (⋯ on the customer, or ⋯ → Show muted Medstock items).</div>
      <label style="display:block;font-size:12px;font-weight:700;margin:10px 0 4px">Note (optional)</label><input id="muN" placeholder="e.g. Medstock's rep David handles them" style="width:100%;box-sizing:border-box">
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="muX">Cancel</button><button class="btn acc" id="muGo">Mute Medstock</button></div></div>`;
    document.body.appendChild(ov);
    ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    ov.querySelector("#muX").onclick = () => ov.remove();
    ov.querySelector("#muGo").onclick = async () => {
      const { data, error } = await sb.rpc("crm_source_mute", { p_customer_key: k, p_on: true, p_source: "Medstock", p_customer_id: r0.customer_id || null, p_customer_name: r0.customer || null, p_note: ov.querySelector("#muN").value || null });
      if (error || !data || !data.ok) return toast((error && error.message) || (data && data.error) || "Not muted");
      ov.remove(); await loadMutes(true); toast("Medstock muted for " + (r0.customer || "this customer")); draw(box, false); badge();
    };
    setTimeout(() => ov.querySelector("#muN").focus(), 50);
  }
  // ---------- 📥 Excel for one customer: everything in stock that matches any of their requests ----------
  let GROUPS = [], CUSTROWS = {};
  function loadExport() { return window.EXPORT ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement("script"); s.src = "export.js?v=20261228a"; s.onload = res; s.onerror = () => rej(new Error("Could not load the Excel tool")); document.head.appendChild(s); }); }
  async function customerExcel(ck, btn) {
    const seenRows = CUSTROWS[ck] || []; if (!seenRows.length) return;
    const c = seenRows[0]; const old = btn.textContent; btn.disabled = true; btn.textContent = "Getting items…";
    try {
      // all their open requests, any age, matched to everything in stock right now
      const { data } = await sb.rpc("crm_new_arrivals", { p_days: 3650, p_scope: SCOPE, p_mode: "stock" });
      const mine = (data || []).filter((r) => String(r.customer_id || r.customer) === ck && shown(r));
      const uniq = new Map(); for (const r of [...seenRows, ...mine]) if (!uniq.has(r.listing_id)) uniq.set(r.listing_id, r);
      const rows = [...uniq.values()].map((r) => ({ account: r.account, id: r.listing_id, name: r.name, mfg: r.mfg, model: r.ref, exp_date: r.exp_date, quantity: Math.max(0, Number(r.quantity || 0) - Number(r.held || 0)), price: r.price, uom: r.uom, url: dmLink(r) })).filter((r) => r.quantity > 0);
      if (!rows.length) { toast("Nothing free in stock for this customer right now."); return; }
      await loadExport();
      EXPORT.open({ label: c.customer, email: c.customer_email || "", contact: c.contact || c.customer, rows });
    } catch (e) { toast(e.message || "Could not build the list"); }
    finally { btn.disabled = false; btn.textContent = old; }
  }
  // ---------- move a customer request to another rep (owner of the request changes; the new rep is told on WhatsApp) ----------
  let REPS = null;
  async function moveBox(r, box) {
    document.getElementById("mvOv")?.remove();
    if (!REPS) { const { data } = await sb.rpc("crm_active_reps"); REPS = data || []; }
    const others = [...new Map(DATA.filter((x) => x.want_id !== r.want_id && (x.customer_id ? x.customer_id === r.customer_id : x.customer === r.customer)).map((x) => [x.want_id, x])).values()];
    const ov = document.createElement("div"); ov.id = "mvOv";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:60px 10px;overflow:auto";
    ov.innerHTML = `<div style="background:#fff;border-radius:12px;width:min(460px,100%);padding:16px 18px;box-shadow:0 10px 30px #0004">
      <h3 style="margin:0 0 4px">Move to another rep</h3>
      <div class="mut" style="font-size:13px;margin-bottom:10px">${esc(r.customer)} asked for <b>${esc(String(r.asked || r.want_ref || "").slice(0, 60))}</b>${r.rep ? " · now with " + esc(r.rep) : ""}</div>
      <label style="display:block;font-size:13px;font-weight:700">Give it to<select id="mvRep" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:14px"><option value="">Pick a rep…</option>${REPS.filter((x) => x.name !== r.rep).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select></label>
      ${others.length ? `<label style="display:flex;gap:6px;align-items:center;margin-top:10px;font-size:13px"><input type="checkbox" id="mvAll" checked style="width:auto;margin:0"> Also move ${others.length} other request${others.length === 1 ? "" : "s"} from this customer (${esc(others.slice(0, 3).map((x) => x.want_ref || x.asked).join(", "))}${others.length > 3 ? "…" : ""})</label>` : ""}
      <label style="display:block;font-size:13px;font-weight:700;margin-top:10px">Note for them (optional)<textarea id="mvNote" rows="2" style="width:100%;box-sizing:border-box;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font:14px Arial,sans-serif" placeholder="e.g. She's your customer from the Miami show"></textarea></label>
      <div class="mut" style="font-size:12px;margin-top:6px">They get a WhatsApp message and it shows up as NEW on their Today page.</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><span id="mvMsg" class="mut" style="margin-right:auto;font-size:13px"></span><button class="btn" id="mvX">Cancel</button><button class="btn acc" id="mvGo">Move</button></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.onclick = (e) => { if (e.target === ov) close(); };
    ov.querySelector("#mvX").onclick = close;
    ov.querySelector("#mvGo").onclick = async () => {
      const to = +ov.querySelector("#mvRep").value, msg = ov.querySelector("#mvMsg");
      if (!to) { msg.textContent = "Pick a rep."; return; }
      const ids = [r.want_id, ...((ov.querySelector("#mvAll") || {}).checked ? others.map((x) => x.want_id) : [])];
      const btn = ov.querySelector("#mvGo"); btn.disabled = true; btn.textContent = "Moving…";
      const { data, error } = await sb.rpc("crm_want_transfer", { p_want_ids: ids, p_to_rep: to, p_note: ov.querySelector("#mvNote").value });
      if (error || !data || !data.ok) { msg.textContent = (error && error.message) || (data && data.skipped && data.skipped.join("; ")) || (data && data.error) || "Not moved"; btn.disabled = false; btn.textContent = "Move"; return; }
      const moved = new Set(ids.map(String)), toName = data.to;
      if (SCOPE === "all") DATA.forEach((x) => { if (moved.has(String(x.want_id))) x.rep = toName; }); else DATA = DATA.filter((x) => !moved.has(String(x.want_id)));
      close(); toast(`Moved ${data.moved} request${data.moved === 1 ? "" : "s"} to ${toName}` + (data.skipped && data.skipped.length ? ` · ${data.skipped.length} not moved: ${data.skipped.join("; ")}` : ""));
      draw(box, false); badge();
    };
  }
  // ---------- the customer's email, with a reply box (sends from the rep's own Microsoft 365 mailbox via board-actions) ----------
  const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/board-actions";
  let MYNAME = null;
  async function myName() {
    if (MYNAME !== null) return MYNAME;
    try { const { data: s } = await sb.auth.getSession(); const em = s && s.session ? s.session.user.email : "";
      const { data } = await sb.from("reps").select("name").ilike("email", em).limit(1); MYNAME = (data && data[0] && data[0].name) || ""; } catch (_e) { MYNAME = ""; }
    return MYNAME;
  }
  function draft(r, name) {
    const first = String(r.contact || "").trim().split(/\s+/)[0];
    const free = Math.max(0, Number(r.quantity || 0) - Number(r.held || 0));
    const exp = r.exp_date && !/^2099/.test(r.exp_date) ? `, exp ${r.exp_date}` : "";
    return `Hi${first && /[A-Za-z]/.test(first) ? " " + first : ""},\n\nGood news, the ${[r.mfg, r.ref].filter(Boolean).join(" ")} you asked about just came in. We have ${free}${r.uom ? " " + r.uom : ""} available${exp}.\n\nWould you like me to put it on hold for you?\n\nThanks,\n${name || ""}`.trim();
  }
  async function emailBox(r, box) {
    document.getElementById("emOv")?.remove();
    const ov = document.createElement("div"); ov.id = "emOv";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;justify-content:flex-end";
    ov.innerHTML = `<div style="background:#fff;width:min(760px,100%);height:100%;overflow:auto;padding:16px 18px;box-shadow:-8px 0 24px #0003;box-sizing:border-box">
      <div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1"><div class="mut" style="font-size:12px">Email from ${esc(r.customer)}</div><h2 id="emSubj" style="margin:2px 0 0;font-size:18px">Loading…</h2></div>
      <button class="btn" id="emX">Close</button></div><div id="emBody" style="margin-top:10px"></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.onclick = (e) => { if (e.target === ov) close(); };
    ov.querySelector("#emX").onclick = close;
    const out = ov.querySelector("#emBody");
    const [{ data: t, error }, name] = await Promise.all([sb.rpc("crm_want_email", { p_want_id: r.want_id }), myName()]);
    if (error || !t) { ov.querySelector("#emSubj").textContent = "Email not found"; out.innerHTML = `<div class="mut">${esc(error ? error.message : "This request's email isn't in the board (or it belongs to another rep's locked customer).")}</div>`; return; }
    ov.querySelector("#emSubj").textContent = t.subject || "(no subject)";
    const msgs = t.messages || []; const asked = msgs.find((m) => m.asked) || msgs[msgs.length - 1];
    const when = (d) => d ? new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    out.innerHTML = msgs.map((m, i) => `<div style="border:1px solid ${m.asked ? "#2563eb" : "#e2e8f0"};border-radius:10px;margin-bottom:8px;overflow:hidden">
        <div data-tg="${i}" style="cursor:pointer;padding:8px 10px;background:${m.dir === "inbound" ? "#eff6ff" : "#f8fafc"};display:flex;gap:8px;flex-wrap:wrap;align-items:baseline">
          <b>${esc(m.from_name || m.from_email || "")}</b><span class="mut" style="font-size:12px">${esc(m.from_email || "")} → ${esc((m.to_emails || []).join(", "))}${(m.cc_emails || []).length ? " · cc " + esc(m.cc_emails.join(", ")) : ""}</span>
          <span class="mut" style="margin-left:auto;font-size:12px">${m.asked ? '<span class="pill paid">the request</span> ' : ""}${esc(when(m.at))}</span></div>
        <div data-bd="${i}" style="${m === asked ? "" : "display:none"}"></div></div>`).join("") + `
      <div style="border:2px solid #1d4ed8;border-radius:10px;padding:10px;margin-top:12px;position:sticky;bottom:0;background:#fff">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>Reply to ${esc(t.customer_email || "")}</b>
          ${(asked && (asked.cc_emails || []).length) ? '<label style="font-size:13px;display:inline-flex;gap:4px;align-items:center;width:auto"><input type="checkbox" id="emAll" style="width:auto;margin:0"> Reply all</label>' : ""}
          <span class="mut" style="font-size:12px;margin-left:auto">${t.mine ? "Sends from your mailbox, in this same Outlook conversation" : "Sends from your own mailbox as a “Re:” email (this email is in " + esc(t.mailbox || "another mailbox") + ")"}</span></div>
        <textarea id="emTxt" rows="8" style="width:100%;box-sizing:border-box;margin-top:6px;font:14px Arial,sans-serif;padding:8px;border-radius:8px;border:1px solid #cbd5e1">${esc(draft(r, name))}</textarea>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px"><span class="mut" id="emMsg" style="margin-right:auto;font-size:13px"></span><button class="btn" id="emCancel">Cancel</button><button class="btn acc" id="emSend" style="background:#1d4ed8;border-color:#1d4ed8;color:#fff">Send reply</button></div></div>`;
    const show = (i) => { const m = msgs[i], el = out.querySelector(`[data-bd="${i}"]`); if (el.dataset.done) return; el.dataset.done = 1;
      const fr = document.createElement("iframe"); fr.setAttribute("sandbox", "allow-same-origin allow-popups allow-popups-to-escape-sandbox");
      fr.style.cssText = "width:100%;border:0;min-height:120px;display:block";
      const html = /html/i.test(m.ctype || "") ? String(m.body || "") : `<pre style="white-space:pre-wrap;font:14px Arial,sans-serif">${esc(m.body || "")}</pre>`;
      fr.srcdoc = `<base target="_blank"><style>body{font:14px Arial,sans-serif;margin:10px;word-break:break-word}img{max-width:100%;height:auto}</style>` + html;
      fr.onload = () => { try { fr.style.height = Math.min(4000, fr.contentDocument.documentElement.scrollHeight + 10) + "px"; } catch (_e) { fr.style.height = "500px"; } };
      el.appendChild(fr); };
    out.querySelectorAll("[data-tg]").forEach((h) => h.onclick = () => { const i = +h.dataset.tg, el = out.querySelector(`[data-bd="${i}"]`); el.style.display = el.style.display === "none" ? "" : "none"; show(i); });
    if (asked) show(msgs.indexOf(asked));
    ov.querySelector("#emCancel").onclick = close;
    ov.querySelector("#emSend").onclick = async () => {
      const btn = ov.querySelector("#emSend"), msg = ov.querySelector("#emMsg"), text = ov.querySelector("#emTxt").value.trim();
      if (!text) { msg.textContent = "Write a reply first."; return; }
      btn.disabled = true; btn.textContent = "Sending…"; msg.textContent = "";
      try {
        const { data: s } = await sb.auth.getSession();
        const res = await fetch(FN, { method: "POST", headers: { "content-type": "application/json", Authorization: "Bearer " + (s && s.session ? s.session.access_token : "") },
          body: JSON.stringify({ op: "email_reply", email_id: (asked || {}).id || t.email_id, text, reply_all: !!(ov.querySelector("#emAll") || {}).checked }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.ok) throw new Error(j.error || "HTTP " + res.status);
        await sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "seen" });
        r.seen = "seen"; close(); toast("Reply sent from " + j.from); draw(box, false); badge();
      } catch (e) { msg.textContent = "Not sent: " + e.message; btn.disabled = false; btn.textContent = "Send reply"; }
    };
  }
  // "Done" can be undone for a few seconds

  // ✓ Closed: matches marked Done / Not relevant, with Reopen (puts them back on the list if the stock is still there)
  async function closedBox(box) {
    document.getElementById("arrClosedOv")?.remove();
    const ov = document.createElement("div"); ov.id = "arrClosedOv";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:40px 10px;overflow:auto";
    const scopeOpts = [...(box.querySelector("#arrScope")?.options || [])].map((o) => `<option value="${esc(o.value)}">${esc(o.textContent)}</option>`).join("");
    ov.innerHTML = `<div class="box" style="width:min(760px,100%);padding:16px 18px;margin:0">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h3 style="margin:0;flex:1">✓ Closed — taken care of</h3>
        <select id="clScope">${scopeOpts}</select>
        <select id="clDays"><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="3650">All time</option></select>
        <input id="clQ" type="search" placeholder="Customer or Ref #" style="width:170px"><button class="btn" id="clX">Close</button></div>
      <div class="mut" style="font-size:13px;margin:6px 0 10px">Reopen puts the match back on “New in stock” (if the item is still in stock).</div>
      <div id="clBody" class="mut">Loading…</div></div>`;
    document.body.appendChild(ov);
    const $ = (id) => ov.querySelector("#" + id);
    $("clScope").value = SCOPE; $("clX").onclick = () => ov.remove(); ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    let ROWS = [];
    const paint = () => {
      const q = $("clQ").value.trim().toLowerCase().replace(/[^a-z0-9@. ]/g, "");
      const rs = ROWS.filter((r) => !q || [r.customer, r.customer_email, r.ref, r.asked, r.name].join(" ").toLowerCase().replace(/[^a-z0-9@. ]/g, "").includes(q));
      if (!rs.length) { $("clBody").innerHTML = `<div class="empty">${ROWS.length ? "Nothing matches that search." : "Nothing closed in this period."}</div>`; return; }
      const groups = {}; rs.forEach((r) => { const k = r.customer_id || r.customer; (groups[k] = groups[k] || []).push(r); });
      $("clBody").innerHTML = Object.values(groups).map((g) => `<div style="border:1px solid var(--line,#dde3ea);border-radius:10px;padding:8px 10px;margin-bottom:8px">
        <div style="font-weight:700">${esc(g[0].customer)} <span class="mut" style="font-weight:400">${esc(g[0].customer_email || "")}</span>${g.length > 1 ? ` <button class="btn" data-reall="${esc(g.map((r) => ROWS.indexOf(r)).join(","))}" style="float:right">↺ Reopen all ${g.length}</button>` : ""}</div>
        ${g.map((r) => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px dashed var(--line,#dde3ea);padding-top:6px;margin-top:6px">
          <div style="flex:1;min-width:220px"><div>${esc([r.mfg, r.ref].filter(Boolean).join(" "))} — ${esc(r.name || "")}</div>
          <div class="mut" style="font-size:12px">${r.state === "done" ? "✓ Done" : "✕ Not relevant"} ${esc(CRM.dshort ? CRM.dshort(r.at) : String(r.at).slice(0, 10))}${SCOPE !== "mine" || r.marked_by_name ? " by " + esc(r.marked_by_name || r.marked_by) : ""} · asked: ${esc(r.asked || "")}${r.channel ? " (" + esc(r.channel) + ")" : ""} · ${esc(r.account || "")}
          ${r.in_stock ? ` · <b style="color:#15803d">${esc(r.quantity)} in stock</b>${r.price != null ? " @ " + money(r.price) : ""}` : ' · <span style="color:#991b1b">no longer in stock</span>'}${r.want_status && r.want_status !== "open" ? " · request " + esc(r.want_status) : ""}</div></div>
          <button class="btn" data-re="${ROWS.indexOf(r)}">↺ Reopen</button></div>`).join("")}</div>`).join("");
      const reopen = async (list) => {
        const res = await Promise.all(list.map((r) => sb.rpc("crm_arrival_reopen", { p_want_id: r.want_id, p_listing_id: String(r.listing_id), p_rep_email: r.marked_by })));
        const bad = res.filter((x) => x.error || !(x.data && x.data.ok)).length;
        ROWS = ROWS.filter((r) => !list.includes(r)); paint();
        toast(bad ? bad + " couldn't be reopened" : list.length === 1 ? "Reopened — it's back on the list" + (list[0].in_stock ? "" : " once it's in stock") : list.length + " reopened");
        draw(box, true); badge();
      };
      $("clBody").querySelectorAll("[data-re]").forEach((b) => b.onclick = () => { b.disabled = true; reopen([ROWS[+b.dataset.re]]); });
      $("clBody").querySelectorAll("[data-reall]").forEach((b) => b.onclick = () => { b.disabled = true; reopen(b.dataset.reall.split(",").map((i) => ROWS[+i])); });
    };
    const load = async () => {
      $("clBody").innerHTML = "Loading…";
      const { data, error } = await sb.rpc("crm_arrivals_closed", { p_days: +$("clDays").value, p_scope: $("clScope").value });
      if (error) { $("clBody").innerHTML = `<div class="empty">Couldn't load: ${esc(error.message)}</div>`; return; }
      ROWS = data || []; paint();
    };
    $("clScope").onchange = load; $("clDays").onchange = load; $("clQ").oninput = paint;
    load();
  }
  function undoToast(rs, box) {
    document.getElementById("arrUndo")?.remove();
    const t = document.createElement("div"); t.id = "arrUndo";
    t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 14px;border-radius:10px;z-index:9999;display:flex;gap:12px;align-items:center;font-size:14px;box-shadow:0 6px 20px #0005";
    t.innerHTML = `<span>✓ ${rs.length} item${rs.length === 1 ? "" : "s"} cleared — back only if new stock comes in</span><button style="background:#fff;color:#0f172a;border:0;border-radius:8px;padding:5px 10px;font-weight:700;cursor:pointer">Undo</button><button data-seeall style="background:transparent;color:#fff;border:1px solid #fff8;border-radius:8px;padding:5px 10px;font-weight:700;cursor:pointer">See all done</button>`;
    document.body.appendChild(t);
    const tm = setTimeout(() => t.remove(), 8000);
    t.querySelector("[data-seeall]").onclick = () => { clearTimeout(tm); t.remove(); closedBox(box); };
    t.querySelector("button").onclick = async () => { clearTimeout(tm); t.remove(); await Promise.all(rs.map((r) => sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "clear" }))); draw(box, true); badge(); };
  }
  // menu badge: unseen matches for my customers, on every page's Today link
  async function badge() {
    try {
      const { data } = await sb.rpc("crm_new_arrivals", { p_days: 14, p_scope: "mine" });
      await loadMutes();
      const n = (data || []).filter((r) => !r.seen && shown(r)).length;
      document.querySelectorAll('a[href="today.html"],a[href$="/today.html"]').forEach((a) => {
        let s = a.querySelector(".arrbadge"); if (!n) { if (s) s.remove(); return; }
        if (!s) { s = document.createElement("span"); s.className = "arrbadge"; s.style.cssText = "background:#16a34a;color:#fff;border-radius:10px;padding:0 6px;margin-left:5px;font-size:11px;font-weight:800"; a.appendChild(s); }
        s.textContent = n; s.title = n + " new item" + (n === 1 ? "" : "s") + " in stock that your customers asked about";
      });
    } catch (_e) { }
  }
  (async function startBadge(tries) {
    let signedIn = !!CRM.ME;
    if (!signedIn) { try { const { data } = await sb.auth.getSession(); signedIn = !!(data && data.session && /@surgamed\.com$/i.test(data.session.user.email || "")); } catch (_e) { } }
    if (!signedIn) return (tries || 0) < 120 && setTimeout(() => startBadge((tries || 0) + 1), 1000);
    setTimeout(badge, 1500); setInterval(() => { if (document.visibilityState === "visible") badge(); }, 5 * 60 * 1000);
  })();
  return { mount, badge };
})();
