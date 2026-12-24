// New stock for customers' requests (Dec 23, 2026): open customer requests (wants) whose Ref # matches a listing that came in
// recently (DotMed SurgaMed / ShortDated by the SKU upload date, Medstock by first seen). Shown on Today; badge on the menu.
window.ARRIVALS = (function () {
  const { sb, esc, toast } = CRM;
  let SCOPE = "mine", DAYS = 14, DATA = [];
  const SRCS = [["SurgaMed", "SurgaMed"], ["ShortDated Surgical", "ShortDated"], ["Medstock", "Medstock"]];
  let HIDE = new Set(); try { HIDE = new Set(JSON.parse(localStorage.getItem("arr.hide") || "[]")); } catch (_e) { }
  const shown = (r) => !HIDE.has(r.account);
  let MODE = "both", COLL = new Set();
  try { SCOPE = localStorage.getItem("arr.scope") || "mine"; DAYS = +(localStorage.getItem("arr.days") || 14); MODE = localStorage.getItem("arr.mode") || "both"; COLL = new Set(JSON.parse(localStorage.getItem("arr.coll") || "[]")); } catch (_e) { }
  const saveColl = () => { try { localStorage.setItem("arr.coll", JSON.stringify([...COLL].slice(-500))); } catch (_e) { } };
  const invLink = (r) => `inventory.html?q=${encodeURIComponent(r.ref || "")}&src=${encodeURIComponent(r.account)}`;
  const dmLink = (r) => r.account === "Medstock" ? "" : `https://www.dotmed.com/listing/${encodeURIComponent(r.listing_id)}`;

  async function load() {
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
  }
  function mount(sel) {
    const box = typeof sel === "string" ? document.querySelector(sel) : sel; if (!box) return; css();
    box.innerHTML = `<div class="box" style="border:2px solid #16a34a33"><h2 style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">🆕 New in stock for your customers' requests <small id="arrSum"></small>
      <span style="margin-left:auto;display:flex;gap:6px;align-items:center;font-size:12px;font-weight:400">
        <select id="arrScope" style="display:none"><option value="mine">My customers</option><option value="all">Everyone's</option></select>
        <span id="arrSrc" style="display:inline-flex;gap:4px;align-items:center" title="Which inventories to show matches from">${SRCS.map(([v, l]) => `<label style="display:inline-flex;gap:3px;align-items:center;padding:3px 8px;border:1px solid #cbd5e1;border-radius:999px;cursor:pointer;width:auto;white-space:nowrap"><input type="checkbox" data-src="${v}" ${HIDE.has(v) ? "" : "checked"} style="width:auto;margin:0"> ${l} <b data-srcn="${v}" style="font-weight:700"></b></label>`).join("")}</span>
        <select id="arrMode" title="Which matches to show"><option value="both">New arrivals + new requests</option><option value="new">Only stock that just came in</option><option value="stock">Everything in stock (by request date)</option></select>
        <select id="arrDays"><option value="1">Today</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option><option value="60">Last 60 days</option><option value="3650">All time</option></select>
        <button class="btn" id="arrColl" title="Minimize or open every customer">Collapse all</button>
        <button class="btn" id="arrAll" title="Mark everything shown as seen (they stay on the list)">Mark all seen</button></span></h2><div id="arrBody" class="mut">Loading…</div></div>`;
    const sc = box.querySelector("#arrScope"), dy = box.querySelector("#arrDays");
    const md = box.querySelector("#arrMode"); md.value = MODE;
    if (![...dy.options].some((o) => o.value === String(DAYS))) DAYS = 14;
    sc.value = SCOPE; dy.value = String(DAYS);
    md.onchange = () => { MODE = md.value; try { localStorage.setItem("arr.mode", MODE); } catch (_e) { } draw(box, true); };
    box.querySelector("#arrColl").onclick = () => { const keys = [...box.querySelectorAll("[data-ck]")].map((e) => e.dataset.ck); const allColl = keys.length && keys.every((k) => COLL.has(k)); keys.forEach((k) => allColl ? COLL.delete(k) : COLL.add(k)); saveColl(); draw(box, false); };
    sb.rpc("crm_can_see_all").then(({ data }) => { if (data) sc.style.display = ""; else if (SCOPE === "all") { SCOPE = "mine"; sc.value = "mine"; draw(box, true); } });
    sc.onchange = () => { SCOPE = sc.value; try { localStorage.setItem("arr.scope", SCOPE); } catch (_e) { } draw(box, true); };
    box.querySelectorAll("[data-src]").forEach((c) => c.onchange = () => { if (c.checked) HIDE.delete(c.dataset.src); else HIDE.add(c.dataset.src); try { localStorage.setItem("arr.hide", JSON.stringify([...HIDE])); } catch (_e) { } draw(box, false); badge(); });
    dy.onchange = () => { DAYS = +dy.value; try { localStorage.setItem("arr.days", DAYS); } catch (_e) { } draw(box, true); };
    box.querySelector("#arrAll").onclick = async () => { const un = DATA.filter((r) => !r.seen && shown(r)); for (const r of un) await sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "seen" }); toast(un.length + " marked seen"); draw(box, true); badge(); };
    draw(box, true);
  }
  async function draw(box, reload) {
    const body = box.querySelector("#arrBody");
    if (reload) { body.innerHTML = '<div class="mut">Loading…</div>'; try { await load(); } catch (e) { body.innerHTML = `<div class="mut">${esc(e.message)}</div>`; return; } }
    const ROWSV = DATA.filter(shown), hid = DATA.length - ROWSV.length;
    box.querySelectorAll("[data-srcn]").forEach((el) => { const n = DATA.filter((r) => r.account === el.dataset.srcn).length; el.textContent = n ? "(" + n + ")" : "(0)"; });
    const fresh = ROWSV.filter((r) => !r.seen).length;
    box.querySelector("#arrSum").textContent = ROWSV.length || hid ? `${fresh} new · ${ROWSV.length} match${ROWSV.length === 1 ? "" : "es"}${hid ? ` · ${hid} hidden by the inventory filter` : ""}` : "";
    if (!ROWSV.length && hid) { body.innerHTML = `<div class="empty">All ${hid} match${hid === 1 ? " is" : "es are"} from inventories you've unticked above.</div>`; return; }
    if (!DATA.length) { body.innerHTML = `<div class="empty">Nothing for ${SCOPE === "all" ? "anyone's" : "your"} customers' requests in this period. When we have stock that matches a Ref # a customer asked about, it shows up here (items you marked Done stay off until new stock comes in).</div>`; return; }
    const groups = new Map();
    for (const r of ROWSV) { const k = (r.customer_id || "x") + "|" + r.customer; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    const dm = (r) => r.account !== "Medstock" ? 1 : 0;
    for (const g of groups.values()) g.sort((a, b) => (dm(b) - dm(a)) || String(b.listed_on).localeCompare(String(a.listed_on)));
    const newest = (g) => g.reduce((m, r) => (String(r.listed_on) > m ? String(r.listed_on) : m), "");
    const sorted = [...groups.values()].sort((a, b) => (b.some((r) => !r.seen) - a.some((r) => !r.seen)) || (b.some(dm) - a.some(dm)) || newest(b).localeCompare(newest(a)));
    body.innerHTML = sorted.map((rows) => {
      const c = rows[0], ck = String(c.customer_id || c.customer), closed = COLL.has(ck), nNew = rows.filter((r) => !r.seen).length;
      const refs = [...new Set(rows.map((r) => r.ref || r.want_ref))].slice(0, 4).join(", ") + (new Set(rows.map((r) => r.ref || r.want_ref)).size > 4 ? "…" : "");
      return `<div style="border-top:1px solid var(--line,#e2e8f0);padding:10px 0">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn" data-ck="${esc(ck)}" title="${closed ? "Open" : "Minimize"} this customer" style="padding:2px 9px;min-width:30px">${closed ? "▸" : "▾"}</button><b style="font-size:15px">${c.customer_id ? `<a href="customers.html#c=${c.customer_id}">${esc(c.customer)}</a>` : esc(c.customer)}</b>
          ${c.contact && c.contact !== c.customer ? `<span class="mut">${esc(c.contact)}</span>` : ""}${SCOPE === "all" && c.rep ? `<span class="pill gray">${esc(c.rep)}</span>` : ""}
          <span class="mut" style="font-size:12px">${rows.length} item${rows.length === 1 ? "" : "s"}${nNew ? ` · <b style="color:#15803d">${nNew} new</b>` : ""}${closed ? " · " + esc(refs) : ""}</span>
          <button class="btn" data-doneall="${esc(ck)}" style="margin-left:auto;padding:3px 10px" title="Clear all of this customer's items off the list (they come back only if new stock comes in)">✓ Done (all ${rows.length})</button></div>
        ${closed ? "" : rows.map((r) => { const free = Math.max(0, Number(r.quantity || 0) - Number(r.held || 0)); const k = r.want_id + "|" + r.listing_id; return `<div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;margin-top:6px;padding:6px 8px;border-radius:8px;${r.seen ? "" : "background:#f0fdf4"}">
          <div style="flex:1;min-width:240px">${r.seen ? "" : '<span class="pill paid" style="margin-right:4px">NEW</span>'}<span class="mut">asked ${r.channel === "whatsapp" ? "on WhatsApp " : r.channel === "email" ? `<a href="#" data-em="${k}" style="color:#1d4ed8;font-weight:700;text-decoration:underline" title="Open the customer's email">✉️ by email</a> ` : ""}for</span> <b>${esc(String(r.asked || "").slice(0, 80))}</b>${r.qty_wanted ? ` <span class="mut">· wants ${r.qty_wanted}</span>` : ""}${r.max_price ? ` <span class="mut">· up to $${Number(r.max_price).toFixed(2)}</span>` : ""}${r.in_date_only ? ' <span class="pill gray">in-date only</span>' : ""}
            <div style="margin-top:3px">${esc(r.mfg || "")} <b>${esc(r.ref || "")}</b> — ${esc(String(r.name || "").slice(0, 70))}</div>
            <div class="mut" style="font-size:12px">${esc(r.account)}${r.account !== "Medstock" ? " #" + esc(r.listing_id) : ""} · <b style="color:${free ? "#15803d" : "#b91c1c"}">${free} available</b>${r.held ? ` (${r.held} on hold)` : ""}${r.uom ? " · " + esc(r.uom) : ""}${r.price != null ? " · $" + Number(r.price).toFixed(2) : ""}${r.exp_date && !/^2099/.test(r.exp_date) ? " · exp " + esc(r.exp_date) : ""} · came in ${esc(CRM.dshort(r.listed_on))}${r.why === "stock" ? ' · <span class="pill gray" title="Already in stock when the customer asked">in stock before they asked</span>' : ""}</div></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${r.conversation_id ? `<a class="btn" style="background:#25d366;border-color:#25d366;color:#fff" href="chat.html?c=${encodeURIComponent(r.conversation_id)}${r.asked_on ? "&d=" + encodeURIComponent(r.asked_on) : ""}${r.want_ref ? "&q=" + encodeURIComponent(r.want_ref) : ""}" title="Open this customer's WhatsApp conversation at the message where they asked">💬 WhatsApp chat</a>` : ""}${r.channel === "email" ? `<button class="btn" data-em="${k}" style="background:#1d4ed8;border-color:#1d4ed8;color:#fff" title="Read the customer's email and reply from your mailbox">✉️ Email · Reply</button>` : ""}<a class="btn acc" href="${invLink(r)}" title="Open it in Inventory to add it to a cart">Open in Inventory</a>${dmLink(r) ? `<a class="btn" target="_blank" rel="noopener" href="${dmLink(r)}">DotMed</a>` : ""}
            <button class="btn" data-arr="done" data-k="${k}" style="background:#15803d;border-color:#15803d;color:#fff" title="Taken care of: clear it off the list. It comes back only if new stock of it comes in.">✓ Done</button>${r.seen ? `<button class="btn" data-arr="clear" data-k="${k}">Mark new</button>` : `<button class="btn" data-arr="seen" data-k="${k}" title="Mark as seen (it stays on the list)">Got it</button>`}<button class="btn" data-mv="${k}" title="Pass this customer request to another rep">➡️ Move to rep</button><button class="btn" data-arr="dismissed" data-k="${k}" title="Hide this match">Not a match</button></div></div>`; }).join("")}</div>`;
    }).join("");
    body.querySelectorAll("[data-em]").forEach((b) => b.onclick = (ev) => { ev.preventDefault(); const [w, l] = b.dataset.em.split("|"); const r = DATA.find((x) => String(x.want_id) === w && String(x.listing_id) === l); if (r) emailBox(r, box); });
    body.querySelectorAll("[data-mv]").forEach((b) => b.onclick = () => { const [w, l] = b.dataset.mv.split("|"); const r = DATA.find((x) => String(x.want_id) === w && String(x.listing_id) === l); if (r) moveBox(r, box); });
    body.querySelectorAll("[data-arr]").forEach((b) => b.onclick = async () => {
      const [w, l] = b.dataset.k.split("|"); const st = b.dataset.arr;
      await sb.rpc("crm_arrival_mark", { p_want_id: +w, p_listing_id: l, p_state: st });
      const r = DATA.find((x) => String(x.want_id) === w && String(x.listing_id) === l);
      if (st === "dismissed" || st === "done") DATA = DATA.filter((x) => x !== r); else if (r) r.seen = st === "seen" ? "seen" : null;
      draw(box, false); badge();
      if (st === "done" && r) undoToast([r], box);
    });
    body.querySelectorAll("[data-ck]").forEach((b) => b.onclick = () => { const k = b.dataset.ck; COLL.has(k) ? COLL.delete(k) : COLL.add(k); saveColl(); draw(box, false); });
    body.querySelectorAll("[data-doneall]").forEach((b) => b.onclick = async () => {
      const k = b.dataset.doneall, rs = DATA.filter((x) => shown(x) && String(x.customer_id || x.customer) === k);
      b.disabled = true; b.textContent = "Clearing…";
      await Promise.all(rs.map((r) => sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "done" })));
      DATA = DATA.filter((x) => !rs.includes(x)); draw(box, false); badge(); undoToast(rs, box);
    });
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
  function undoToast(rs, box) {
    document.getElementById("arrUndo")?.remove();
    const t = document.createElement("div"); t.id = "arrUndo";
    t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 14px;border-radius:10px;z-index:9999;display:flex;gap:12px;align-items:center;font-size:14px;box-shadow:0 6px 20px #0005";
    t.innerHTML = `<span>✓ ${rs.length} item${rs.length === 1 ? "" : "s"} cleared — back only if new stock comes in</span><button style="background:#fff;color:#0f172a;border:0;border-radius:8px;padding:5px 10px;font-weight:700;cursor:pointer">Undo</button>`;
    document.body.appendChild(t);
    const tm = setTimeout(() => t.remove(), 8000);
    t.querySelector("button").onclick = async () => { clearTimeout(tm); t.remove(); await Promise.all(rs.map((r) => sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "clear" }))); draw(box, true); badge(); };
  }
  // menu badge: unseen matches for my customers, on every page's Today link
  async function badge() {
    try {
      const { data } = await sb.rpc("crm_new_arrivals", { p_days: 14, p_scope: "mine" });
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
