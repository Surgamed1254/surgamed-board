// New stock for customers' requests (Dec 23, 2026): open customer requests (wants) whose Ref # matches a listing that came in
// recently (DotMed SurgaMed / ShortDated by the SKU upload date, Medstock by first seen). Shown on Today; badge on the menu.
window.ARRIVALS = (function () {
  const { sb, esc, toast } = CRM;
  let SCOPE = "mine", DAYS = 14, DATA = [];
  try { SCOPE = localStorage.getItem("arr.scope") || "mine"; DAYS = +(localStorage.getItem("arr.days") || 14); } catch (_e) { }
  const invLink = (r) => `inventory.html?q=${encodeURIComponent(r.ref || "")}&src=${encodeURIComponent(r.account)}`;
  const dmLink = (r) => r.account === "Medstock" ? "" : `https://www.dotmed.com/listing/${encodeURIComponent(r.listing_id)}`;

  async function load() {
    const { data, error } = await sb.rpc("crm_new_arrivals", { p_days: DAYS, p_scope: SCOPE });
    if (error) throw new Error(error.message);
    DATA = data || []; return DATA;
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
        <select id="arrDays"><option value="1">Today</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option></select>
        <button class="btn" id="arrAll" title="Mark everything here as seen">Mark all seen</button></span></h2><div id="arrBody" class="mut">Loading…</div></div>`;
    const sc = box.querySelector("#arrScope"), dy = box.querySelector("#arrDays");
    sc.value = SCOPE; dy.value = String(DAYS);
    sb.rpc("crm_can_see_all").then(({ data }) => { if (data) sc.style.display = ""; else if (SCOPE === "all") { SCOPE = "mine"; sc.value = "mine"; draw(box, true); } });
    sc.onchange = () => { SCOPE = sc.value; try { localStorage.setItem("arr.scope", SCOPE); } catch (_e) { } draw(box, true); };
    dy.onchange = () => { DAYS = +dy.value; try { localStorage.setItem("arr.days", DAYS); } catch (_e) { } draw(box, true); };
    box.querySelector("#arrAll").onclick = async () => { const un = DATA.filter((r) => !r.seen); for (const r of un) await sb.rpc("crm_arrival_mark", { p_want_id: r.want_id, p_listing_id: r.listing_id, p_state: "seen" }); toast(un.length + " marked seen"); draw(box, true); badge(); };
    draw(box, true);
  }
  async function draw(box, reload) {
    const body = box.querySelector("#arrBody");
    if (reload) { body.innerHTML = '<div class="mut">Loading…</div>'; try { await load(); } catch (e) { body.innerHTML = `<div class="mut">${esc(e.message)}</div>`; return; } }
    const fresh = DATA.filter((r) => !r.seen).length;
    box.querySelector("#arrSum").textContent = DATA.length ? `${fresh} new · ${DATA.length} match${DATA.length === 1 ? "" : "es"}` : "";
    if (!DATA.length) { body.innerHTML = `<div class="empty">Nothing new for ${SCOPE === "all" ? "anyone's" : "your"} customers' requests in this period. When stock comes in that matches a Ref # a customer asked about, it shows up here.</div>`; return; }
    const groups = new Map();
    for (const r of DATA) { const k = (r.customer_id || "x") + "|" + r.customer; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    const sorted = [...groups.values()].sort((a, b) => (b.some((r) => !r.seen) - a.some((r) => !r.seen)) || String(b[0].listed_on).localeCompare(String(a[0].listed_on)));
    body.innerHTML = sorted.map((rows) => {
      const c = rows[0];
      return `<div style="border-top:1px solid var(--line,#e2e8f0);padding:10px 0">
        <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b style="font-size:15px">${c.customer_id ? `<a href="customers.html#c=${c.customer_id}">${esc(c.customer)}</a>` : esc(c.customer)}</b>
          ${c.contact && c.contact !== c.customer ? `<span class="mut">${esc(c.contact)}</span>` : ""}${SCOPE === "all" && c.rep ? `<span class="pill gray">${esc(c.rep)}</span>` : ""}</div>
        ${rows.map((r) => { const free = Math.max(0, Number(r.quantity || 0) - Number(r.held || 0)); const k = r.want_id + "|" + r.listing_id; return `<div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;margin-top:6px;padding:6px 8px;border-radius:8px;${r.seen ? "" : "background:#f0fdf4"}">
          <div style="flex:1;min-width:240px">${r.seen ? "" : '<span class="pill paid" style="margin-right:4px">NEW</span>'}<span class="mut">asked ${r.channel === "whatsapp" ? "on WhatsApp " : r.channel === "email" ? "by email " : ""}for</span> <b>${esc(String(r.asked || "").slice(0, 80))}</b>${r.qty_wanted ? ` <span class="mut">· wants ${r.qty_wanted}</span>` : ""}${r.max_price ? ` <span class="mut">· up to $${Number(r.max_price).toFixed(2)}</span>` : ""}${r.in_date_only ? ' <span class="pill gray">in-date only</span>' : ""}
            <div style="margin-top:3px">${esc(r.mfg || "")} <b>${esc(r.ref || "")}</b> — ${esc(String(r.name || "").slice(0, 70))}</div>
            <div class="mut" style="font-size:12px">${esc(r.account)}${r.account !== "Medstock" ? " #" + esc(r.listing_id) : ""} · <b style="color:${free ? "#15803d" : "#b91c1c"}">${free} available</b>${r.held ? ` (${r.held} on hold)` : ""}${r.uom ? " · " + esc(r.uom) : ""}${r.price != null ? " · $" + Number(r.price).toFixed(2) : ""}${r.exp_date && !/^2099/.test(r.exp_date) ? " · exp " + esc(r.exp_date) : ""} · came in ${esc(CRM.dshort(r.listed_on))}</div></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${r.conversation_id ? `<a class="btn" style="background:#25d366;border-color:#25d366;color:#fff" href="chat.html?c=${encodeURIComponent(r.conversation_id)}${r.asked_on ? "&d=" + encodeURIComponent(r.asked_on) : ""}${r.want_ref ? "&q=" + encodeURIComponent(r.want_ref) : ""}" title="Open this customer's WhatsApp conversation at the message where they asked">💬 WhatsApp chat</a>` : ""}<a class="btn acc" href="${invLink(r)}" title="Open it in Inventory to add it to a cart">Open in Inventory</a>${dmLink(r) ? `<a class="btn" target="_blank" rel="noopener" href="${dmLink(r)}">DotMed</a>` : ""}
            ${r.seen ? `<button class="btn" data-arr="clear" data-k="${k}">Mark new</button>` : `<button class="btn" data-arr="seen" data-k="${k}">Got it</button>`}<button class="btn" data-arr="dismissed" data-k="${k}" title="Hide this match">Not a match</button></div></div>`; }).join("")}</div>`;
    }).join("");
    body.querySelectorAll("[data-arr]").forEach((b) => b.onclick = async () => {
      const [w, l] = b.dataset.k.split("|"); const st = b.dataset.arr;
      await sb.rpc("crm_arrival_mark", { p_want_id: +w, p_listing_id: l, p_state: st });
      const r = DATA.find((x) => String(x.want_id) === w && String(x.listing_id) === l);
      if (st === "dismissed") DATA = DATA.filter((x) => x !== r); else if (r) r.seen = st === "seen" ? "seen" : null;
      draw(box, false); badge();
    });
  }
  // menu badge: unseen matches for my customers, on every page's Today link
  async function badge() {
    try {
      const { data } = await sb.rpc("crm_new_arrivals", { p_days: 14, p_scope: "mine" });
      const n = (data || []).filter((r) => !r.seen).length;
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
