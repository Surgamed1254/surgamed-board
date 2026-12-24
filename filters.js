// Inventory "Filters ▾" dropdown: manufacturers (pick any), expiration between, price range, minimum quantity.
// FILT.apply(q, src) adds the chosen filters to the Inventory query (also used by "What's on screen now" Excel lists).
window.FILT = (function () {
  const { sb, esc } = CRM;
  let F = { src: "", mfgs: [], expFrom: "", expTo: "", priceMin: "", priceMax: "", qtyMin: "" };
  try { const s = JSON.parse(sessionStorage.getItem("inv.filters") || "null"); if (s) F = { ...F, ...s }; } catch (_e) { }
  const save = () => { try { sessionStorage.setItem("inv.filters", JSON.stringify(F)); } catch (_e) { } };
  const MF = {}; // src -> manufacturer list
  let onChange = () => { };
  const cols = (src) => src === "Medstock" ? { mfg: "manufacturer", price: "dmp", qty: "quantity", exp: "exp_date" } : { mfg: "mfg", price: "price", qty: "quantity", exp: "exp_date" };
  const quote = (v) => '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

  function count(src) {
    const m = F.src === src ? F.mfgs.length : 0;
    return (m ? 1 : 0) + (F.expFrom || F.expTo ? 1 : 0) + (F.priceMin !== "" || F.priceMax !== "" ? 1 : 0) + (F.qtyMin !== "" ? 1 : 0);
  }
  function apply(q, src, view) {
    const c = cols(src);
    if (F.src === (view || src) && F.mfgs.length) {
      const vals = F.mfgs.flatMap((m) => m.variants || []), none = F.mfgs.some((m) => m.none);
      if (none) q = q.or([vals.length ? `${c.mfg}.in.(${vals.map(quote).join(",")})` : null, `${c.mfg}.is.null`, `${c.mfg}.eq.""`].filter(Boolean).join(","));
      else q = q.filter(c.mfg, "in", "(" + vals.map(quote).join(",") + ")");
    }
    if (F.expFrom) q = q.gte(c.exp, F.expFrom);
    if (F.expTo) q = q.lte(c.exp, F.expTo);
    if (F.priceMin !== "" && !isNaN(+F.priceMin)) q = q.gte(c.price, +F.priceMin);
    if (F.priceMax !== "" && !isNaN(+F.priceMax)) q = q.lte(c.price, +F.priceMax);
    if (F.qtyMin !== "" && !isNaN(+F.qtyMin)) q = q.gte(c.qty, +F.qtyMin);
    return q;
  }
  function label(src) { const n = count(src); return "Filters" + (n ? " (" + n + ")" : "") + " ▾"; }
  function describe(src) {
    const p = [];
    if (F.src === src && F.mfgs.length) p.push(F.mfgs.length <= 3 ? F.mfgs.map((m) => m.label).join(", ") : F.mfgs.length + " manufacturers");
    if (F.expFrom || F.expTo) p.push("exp " + (F.expFrom || "…") + " to " + (F.expTo || "…"));
    if (F.priceMin !== "" || F.priceMax !== "") p.push("$" + (F.priceMin || "0") + "–" + (F.priceMax || "any"));
    if (F.qtyMin !== "") p.push("qty ≥ " + F.qtyMin);
    return p.join(" · ");
  }
  async function mfgList(src) {
    if (MF[src]) return MF[src];
    if (src === "All") { // all 3 inventories: one list, same manufacturer names added together
      const parts = await Promise.all(["SurgaMed", "ShortDated Surgical", "Medstock"].map(mfgList)), m = new Map();
      for (const l of parts) for (const x of l) { const k = x.label.toUpperCase(), y = m.get(k) || { label: x.label, n: 0, units: 0, variants: [], none: !!x.none };
        y.n += x.n || 0; y.units += Number(x.units || 0); y.variants = [...new Set([...y.variants, ...(x.variants || [])])]; y.none = y.none || !!x.none; m.set(k, y); }
      return (MF[src] = [...m.values()].sort((a, b) => (a.none - b.none) || a.label.localeCompare(b.label, "en", { sensitivity: "base" })));
    }
    const { data, error } = await sb.rpc("crm_inventory_mfgs", { p_src: src });
    if (error) throw new Error(error.message);
    return (MF[src] = (data || []).slice().sort((a, b) => (a.none - b.none) || a.label.localeCompare(b.label, "en", { sensitivity: "base" })));
  }

  function open(btn, src) {
    const old = document.getElementById("fPanel"); if (old) { old.remove(); return; }
    if (F.src !== src) { F.mfgs = []; F.src = src; }
    const sel = new Map(F.mfgs.map((m) => [m.label.toUpperCase(), m]));
    const p = document.createElement("div"); p.id = "fPanel";
    p.style.cssText = "position:absolute;z-index:60;background:#fff;border:1px solid var(--line,#e2e8f0);border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.18);padding:14px;width:min(420px,calc(100vw - 20px))";
    const r = btn.getBoundingClientRect(); p.style.top = (window.scrollY + r.bottom + 6) + "px"; p.style.left = Math.max(10, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - 440)) + "px";
    p.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>Filters</b><span class="mut" style="font-size:12px">${esc(src === "All" ? "All 3 inventories" : src)} · in stock</span></div>
      <div style="font-weight:700;font-size:12px;margin:6px 0 4px">Manufacturer <span class="mut" style="font-weight:400">(A–Z · listings in stock · units)</span></div>
      <input id="fMq" type="search" placeholder="Find a manufacturer…" style="width:100%">
      <div id="fMsel" style="display:flex;flex-wrap:wrap;gap:4px;margin:6px 0"></div>
      <div id="fMl" style="max-height:220px;overflow:auto;border:1px solid var(--line,#e2e8f0);border-radius:8px;padding:4px 8px"><div class="mut">Loading…</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">
        <label style="font-size:12px;font-weight:700">Expires from<input id="fEf" type="date" value="${esc(F.expFrom)}" style="width:100%"></label>
        <label style="font-size:12px;font-weight:700">Expires to<input id="fEt" type="date" value="${esc(F.expTo)}" style="width:100%"></label>
        <label style="font-size:12px;font-weight:700">Price from $<input id="fPa" type="number" min="0" step="0.01" value="${esc(F.priceMin)}" style="width:100%"></label>
        <label style="font-size:12px;font-weight:700">Price to $<input id="fPb" type="number" min="0" step="0.01" value="${esc(F.priceMax)}" style="width:100%"></label>
        <label style="font-size:12px;font-weight:700">Qty at least<input id="fQ" type="number" min="1" step="1" value="${esc(F.qtyMin)}" style="width:100%"></label>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="fClr">Clear all</button><button class="btn pri" id="fGo">Apply</button></div>`;
    document.body.appendChild(p);
    const $ = (id) => p.querySelector("#" + id);
    let LIST = [];
    function chips() { $("fMsel").innerHTML = [...sel.values()].map((m) => `<span class="pill" style="cursor:pointer" data-un="${esc(m.label.toUpperCase())}" title="Remove">${esc(m.label)} ✕</span>`).join(""); }
    function draw() {
      const t = $("fMq").value.trim().toUpperCase();
      const L = LIST.filter((m) => !t || m.label.toUpperCase().includes(t));
      $("fMl").innerHTML = L.length ? L.map((m) => `<label style="display:flex;gap:6px;align-items:center;padding:3px 0;font-size:13px"><input type="checkbox" data-m="${esc(m.label.toUpperCase())}" ${sel.has(m.label.toUpperCase()) ? "checked" : ""}> <span style="flex:1">${esc(m.label)}</span><span class="mut" style="font-size:12px;white-space:nowrap" title="${m.n.toLocaleString()} listings in stock, ${Number(m.units || 0).toLocaleString()} units in total">${m.n.toLocaleString()} listing${m.n === 1 ? "" : "s"} · ${Number(m.units || 0).toLocaleString()} units</span></label>`).join("")  : '<div class="mut">No manufacturer matches.</div>';
    }
    chips();
    mfgList(src).then((l) => { LIST = l; draw(); }).catch((e) => ($("fMl").innerHTML = `<div class="mut">${esc(e.message)}</div>`));
    $("fMq").oninput = draw;
    $("fMl").addEventListener("change", (e) => { const k = e.target.dataset.m; if (!k) return; const m = LIST.find((x) => x.label.toUpperCase() === k); if (e.target.checked && m) sel.set(k, m); else sel.delete(k); chips(); });
    $("fMsel").addEventListener("click", (e) => { const k = e.target.closest("[data-un]"); if (!k) return; sel.delete(k.dataset.un); chips(); draw(); });
    $("fGo").onclick = () => {
      F = { src, mfgs: [...sel.values()].map((m) => ({ label: m.label, variants: m.variants, none: !!m.none })), expFrom: $("fEf").value, expTo: $("fEt").value, priceMin: $("fPa").value, priceMax: $("fPb").value, qtyMin: $("fQ").value };
      save(); p.remove(); onChange();
    };
    $("fClr").onclick = () => { F = { src, mfgs: [], expFrom: "", expTo: "", priceMin: "", priceMax: "", qtyMin: "" }; save(); p.remove(); onChange(); };
    setTimeout(() => document.addEventListener("click", function off(e) { if (!document.getElementById("fPanel")) return document.removeEventListener("click", off); if (!p.contains(e.target) && e.target !== btn) { p.remove(); document.removeEventListener("click", off); } }), 0);
  }
  function clear() { F = { src: F.src, mfgs: [], expFrom: "", expTo: "", priceMin: "", priceMax: "", qtyMin: "" }; save(); onChange(); }
  return { apply, open, clear, label, count, describe, set onChange(f) { onChange = f; } };
})();
