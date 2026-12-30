// Customer order sheet -> cart (Dec 23, 2026). A customer sends back an Excel/CSV (our own list with quantities filled in, or
// their own sheet): find the listing # / Ref # / manufacturer / quantity-wanted columns, match each row to in-stock DotMed
// listings (listing # first, else Ref #), split combined lines across their listings, review, then add everything to a cart
// with holds - exactly like Add to cart.
window.CARTSHEET = (function () {
  const { sb, esc, toast } = CRM;
  const nrm = (x) => String(x ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  let XP = null;
  const xlsxLib = () => window.XLSX ? Promise.resolve(window.XLSX) : (XP = XP || new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js"; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error("Could not load the Excel reader — check your connection.")); document.head.appendChild(s); }));
  const ROLES = [
    ["listing", "DotMed listing #", /listing|dotmed/i],
    ["ref", "Ref #", /^\s*(ref|reference|cat(alog)?|part|model|item\s*(#|no|number)|sku|reorder|product\s*(#|code|no))/i],
    ["mfg", "Manufacturer", /manuf|^mfg|brand|vendor|maker/i],
    ["desc", "Description", /desc|item\s*name|product\s*name|^item$|^product$/i],
    ["want", "Quantity wanted", /(order|want|request|need|buy|purchase|req)/i],
    ["qty", "Qty", /^\s*(qty|quantity|count|units?)\b/i],
    ["price", "Price", /price|cost|each/i],
    ["exp", "Expiration", /exp/i],
    ["uom", "UOM", /^\s*(uom|unit|pack)/i],
  ];
  function findHeader(rows) {
    let best = { i: -1, score: 0 };
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const cells = (rows[i] || []).map((c) => String(c ?? "").trim());
      let sc = 0; for (const [, , re] of ROLES) if (cells.some((c) => c && c.length < 40 && re.test(c))) sc++;
      if (sc > best.score) best = { i, score: sc };
    }
    return best.score >= 2 ? best.i : -1;
  }
  function guessCols(head) {
    const map = {}; const used = new Set();
    const order = ["listing", "want", "ref", "mfg", "desc", "qty", "price", "exp", "uom"];
    for (const role of order) {
      const re = ROLES.find((r) => r[0] === role)[2];
      const k = head.findIndex((h, i) => !used.has(i) && h && re.test(String(h)) && !(role === "ref" && /listing|dotmed/i.test(String(h))) && !(role === "qty" && /(order|want|request|need)/i.test(String(h))));
      if (k >= 0) { map[role] = k; used.add(k); }
    }
    return map;
  }
  const num = (v) => { if (v == null || v === "") return null; const n = Number(String(v).replace(/[$,\s]/g, "")); return isFinite(n) ? n : null; };

  function open() {
    const ov = document.createElement("div"); ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:80;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 8px";
    ov.innerHTML = `<div class="box" style="max-width:1100px;width:100%;padding:16px 18px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">Customer sheet → cart</h3><button class="btn" data-x>Close</button></div>
      <p class="mut" style="margin:6px 0 10px">Upload the Excel the customer sent back (our list with the quantities they want, or their own sheet). Each line is matched to our stock by DotMed listing #, or by Ref # if there's no listing #. You check everything before it goes into a cart.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input type="file" id="csF" accept=".xlsx,.xls,.csv">
        <select id="csA"><option value="both">Match SurgaMed + ShortDated</option><option value="SurgaMed">SurgaMed only</option><option value="ShortDated Surgical">ShortDated only</option></select>
      </div>
      <div id="csCols" style="margin-top:10px"></div>
      <div id="csOut" style="margin-top:10px"></div>
    </div>`;
    document.body.appendChild(ov);
    const $ = (id) => ov.querySelector("#" + id);
    ov.querySelector("[data-x]").onclick = () => ov.remove();
    let SHEETS = [], MATCH = [], LINES = [];

    $("csF").onchange = async () => {
      const f = $("csF").files[0]; if (!f) return;
      $("csOut").innerHTML = '<div class="mut">Reading the file…</div>'; $("csCols").innerHTML = "";
      try {
        const X = await xlsxLib(); const wb = X.read(new Uint8Array(await f.arrayBuffer()), { type: "array" });
        SHEETS = [];
        for (const name of wb.SheetNames) {
          const ws = wb.Sheets[name]; const rows = X.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true });
          const h = findHeader(rows); if (h < 0) continue;
          // listing numbers hidden in hyperlinks (our own lists link each listing # to DotMed)
          const links = {}; Object.keys(ws).forEach((a) => { if (a[0] === "!") return; const c = ws[a]; const m = c && c.l && /listing\/(?:[^\s"]*\/)?(\d{5,9})/.exec(String(c.l.Target || "")); if (m) { const rc = X.utils.decode_cell(a); (links[rc.r] = links[rc.r] || []).push(m[1]); } });
          SHEETS.push({ name, head: rows[h].map((x) => String(x ?? "").trim()), rows: rows.slice(h + 1), first: h + 1, links, map: guessCols(rows[h].map((x) => String(x ?? "").trim())) });
        }
        if (!SHEETS.length) { $("csOut").innerHTML = '<div class="mut" style="color:#b91c1c">Couldn\'t find a header row (Ref #, Qty…) in this file.</div>'; return; }
        drawCols(); await match();
      } catch (e) { $("csOut").innerHTML = `<div class="mut" style="color:#b91c1c">${esc(e.message)}</div>`; }
    };
    $("csA").onchange = () => SHEETS.length && match();

    function drawCols() {
      $("csCols").innerHTML = SHEETS.map((S, si) => {
        const opt = (role) => `<select data-s="${si}" data-role="${role}"><option value="">—</option>${S.head.map((h, i) => `<option value="${i}" ${S.map[role] === i ? "selected" : ""}>${esc(h || "Column " + (i + 1))}</option>`).join("")}</select>`;
        const wantCol = S.map.want != null ? S.map.want : S.map.qty;
        const warn = S.map.want == null && S.map.qty != null ? `<div class="mut" style="color:#b45309;font-size:12px;margin-top:4px">No "quantity wanted" column found, so the <b>${esc(S.head[S.map.qty])}</b> column is used. On our own lists that column is what we have in stock. Make sure the customer changed it to the amount they want, or pick the right column.</div>` : "";
        return `<div style="border:1px solid var(--line,#e2e8f0);border-radius:10px;padding:8px 10px;margin-bottom:8px"><b>Tab “${esc(S.name)}”</b> <span class="mut">· ${S.rows.length} rows</span>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;font-size:13px">
            <label>Quantity wanted ${`<select data-s="${si}" data-role="want"><option value="">—</option>${S.head.map((h, i) => `<option value="${i}" ${wantCol === i ? "selected" : ""}>${esc(h || "Column " + (i + 1))}</option>`).join("")}</select>`}</label>
            <label>Listing # ${opt("listing")}</label><label>Ref # ${opt("ref")}</label><label>Manufacturer ${opt("mfg")}</label><label>Description ${opt("desc")}</label><label>Price ${opt("price")}</label><label>Expiration ${opt("exp")}</label>
          </div>${warn}</div>`;
      }).join("");
      SHEETS.forEach((S) => { if (S.map.want == null && S.map.qty != null) S.map.want = S.map.qty; });
      $("csCols").querySelectorAll("select").forEach((el) => el.onchange = () => { const S = SHEETS[+el.dataset.s]; S.map[el.dataset.role] = el.value === "" ? undefined : +el.value; match(); });
    }

    function sheetLines() {
      const out = [];
      SHEETS.forEach((S) => S.rows.forEach((row, k) => {
        const g = (role) => S.map[role] != null ? row[S.map[role]] : "";
        const want = num(g("want"));
        const ids = [...new Set([...(String(g("listing") ?? "").match(/\d{5,9}/g) || []), ...(S.map.listing != null ? (S.links[S.first + k] || []) : [])])];
        const ref = String(g("ref") ?? "").trim(), mfg = String(g("mfg") ?? "").trim(), desc = String(g("desc") ?? "").trim();
        if (!ref && !ids.length && !desc) return;
        out.push({ tab: S.name, rowNo: S.first + k + 1, want: want && want > 0 ? Math.floor(want) : 0, ids, ref, mfg, desc, price: num(g("price")), exp: String(g("exp") ?? "").trim() });
      }));
      return out;
    }

    async function match() {
      const lines = sheetLines();
      const ordered = lines.filter((l) => l.want > 0);
      if (!ordered.length) { $("csOut").innerHTML = `<div class="mut">${lines.length ? "No line has a quantity wanted greater than 0 — check the Quantity wanted column above." : "No item lines found."}</div>`; return; }
      $("csOut").innerHTML = '<div class="mut">Matching to stock…</div>';
      const acc = $("csA").value === "both" ? ["SurgaMed", "ShortDated Surgical"] : [$("csA").value];
      const { data, error } = await sb.rpc("crm_sheet_match", { p_ids: [...new Set(ordered.flatMap((l) => l.ids))], p_refs: [...new Set(ordered.map((l) => l.ref).filter(Boolean))], p_accounts: acc });
      if (error) { $("csOut").innerHTML = `<div class="mut" style="color:#b91c1c">${esc(error.message)}</div>`; return; }
      MATCH = data || [];
      const used = {}; // listing -> qty already allocated on this sheet
      const free = (L) => Math.max(0, Number(L.quantity || 0) - Number(L.held || 0) - (used[L.id] || 0));
      LINES = ordered.map((l) => {
        let cand = l.ids.map((id) => MATCH.find((m) => m.id === id)).filter(Boolean), how = "listing #";
        if (!cand.length && l.ref) {
          const k = nrm(l.ref); cand = MATCH.filter((m) => m.mk === k || m.sk === k); how = "Ref #";
          if (l.mfg && cand.length > 1) { const mm = cand.filter((m) => nrm(m.mfg) === nrm(l.mfg) || nrm(m.mfg).startsWith(nrm(l.mfg).slice(0, 5))); if (mm.length) cand = mm; }
          // best first: same price as the sheet, then the account the tab is named for, then the longest dating
          const tabAcct = /short/i.test(l.tab) ? "ShortDated Surgical" : /surga/i.test(l.tab) ? "SurgaMed" : "";
          const score = (m) => (l.price != null && Math.abs(Number(m.price) - l.price) < 0.01 ? 2 : 0) + (tabAcct && m.account === tabAcct ? 1 : 0);
          cand.sort((a, b) => score(b) - score(a) || String(b.exp_date || "").localeCompare(String(a.exp_date || "")));
        }
        let left = l.want; const alloc = [];
        for (const m of cand) { if (left <= 0) break; const f = free(m); if (f <= 0) continue; const n = Math.min(f, left); alloc.push({ m, n }); used[m.id] = (used[m.id] || 0) + n; left -= n; }
        const got = l.want - left;
        return { ...l, how, cand, alloc, got, short: left, on: got > 0, status: !cand.length ? "notfound" : got === 0 ? "nofree" : left > 0 ? "partial" : "ok" };
      });
      drawReview();
    }

    // pricing for the cart: DotMed price or the sheet's price, with an optional % discount already taken off each line
    let PM = "dm", DISC = 0;
    const unitPrice = (l, a) => { const base = PM === "sheet" && l.price != null ? l.price : (a.m.price != null ? Number(a.m.price) : null); if (base == null) return null; return Math.round(base * (1 - Math.min(Math.max(DISC, 0), 100) / 100) * 100) / 100; };
    const sumUp = () => { const u = LINES.reduce((t, l) => t + (l.on ? l.got : 0), 0), tt = LINES.reduce((t, l) => t + (l.on ? l.alloc.reduce((s2, a) => s2 + a.n * (unitPrice(l, a) || 0), 0) : 0), 0); return [u, tt]; };
    function drawReview() {
      const carts = (window.CART && CART.listCarts ? CART.listCarts() : []);
      const ok = LINES.filter((l) => l.status === "ok").length, part = LINES.filter((l) => l.status === "partial").length, nf = LINES.filter((l) => l.status === "notfound").length, nofree = LINES.filter((l) => l.status === "nofree").length;
      const [units, total] = sumUp(), hasSheet = LINES.some((l) => l.price != null);
      const pill = (s) => s === "ok" ? '<span class="pill paid">All found</span>' : s === "partial" ? '<span class="pill due">Short</span>' : s === "nofree" ? '<span class="pill due">None free</span>' : '<span class="pill gray">Not found</span>';
      $("csOut").innerHTML = `<div class="mut" style="margin-bottom:6px"><b>${LINES.length}</b> line${LINES.length > 1 ? "s" : ""} ordered · ${ok} all found · ${part} short · ${nofree} none free · ${nf} not found</div>
      <div style="overflow:auto"><table><thead><tr><th></th><th>On the sheet</th><th>Wanted</th><th>Our stock</th><th>Adding</th><th>Status</th></tr></thead><tbody>${LINES.map((l, i) => `<tr>
        <td><input type="checkbox" data-on="${i}" ${l.on ? "checked" : ""} ${l.got ? "" : "disabled"}></td>
        <td><b>${esc(l.ref || (l.ids.length ? "#" + l.ids.join(", #") : ""))}</b>${l.mfg ? " · " + esc(l.mfg) : ""}<div class="mut">${esc(l.desc).slice(0, 90)}</div><div class="mut" style="font-size:11px">${esc(l.tab)} row ${l.rowNo}${l.price != null ? " · sheet price $" + l.price.toFixed(2) : ""}</div></td>
        <td><b>${l.want}</b></td>
        <td style="font-size:12px">${l.alloc.length ? l.alloc.map((a) => `<div>${a.n} × <a target="_blank" rel="noopener" href="https://www.dotmed.com/listing/${esc(a.m.id)}">#${esc(a.m.id)}</a> ${esc(a.m.account === "SurgaMed" ? "" : "(ShortDated)")} · ${a.m.price != null ? "$" + Number(a.m.price).toFixed(2) : "no price"}${a.m.uom ? " " + esc(a.m.uom) : ""}${a.m.exp_date && !/^2099/.test(a.m.exp_date) ? " · exp " + esc(a.m.exp_date) : ""}${l.price != null && a.m.price != null && Math.abs(Number(a.m.price) - l.price) >= 0.01 ? ' <span style="color:#b45309">(sheet $' + l.price.toFixed(2) + ")</span>" : ""}</div>`).join("") : l.cand.length ? `<span class="mut">${l.cand.length} listing${l.cand.length > 1 ? "s" : ""} found, all on hold or sold</span>` : `<span class="mut">No in-stock listing with this ${esc(l.ids.length ? "listing # or Ref #" : "Ref #")}</span>`}<div class="mut" style="font-size:11px">matched by ${esc(l.how)}</div></td>
        <td><b>${l.got}</b>${l.short && l.got ? `<div class="mut" style="color:#b45309">${l.short} short</div>` : ""}</td>
        <td>${pill(l.status)}</td></tr>`).join("")}</tbody></table></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:12px;border-top:1px solid var(--line,#e2e8f0);padding-top:10px">
        <label>Put into <select id="csT"><option value="new">New cart</option>${carts.map((c) => `<option value="${esc(c.id)}">${esc(c.label)} — ${c.items} item${c.items === 1 ? "" : "s"}</option>`).join("")}</select></label>
        <label id="csNw" style="position:relative">Customer name <input id="csN" placeholder="Type a name, company or email" autocomplete="off"></label>
        <label id="csEw">Email <input id="csE" placeholder="customer@hospital.org" autocomplete="off"></label>
        <label>Price <select id="csPM"><option value="dm" ${PM === "dm" ? "selected" : ""}>DotMed price</option>${hasSheet ? `<option value="sheet" ${PM === "sheet" ? "selected" : ""}>Price on the sheet</option>` : ""}</select></label>
        <label>Discount % <input id="csDisc" type="number" min="0" max="100" step="0.5" value="${DISC || ""}" placeholder="optional" style="width:90px"></label>
        <span class="mut" id="csSum">${units} unit${units === 1 ? "" : "s"} · $${total.toFixed(2)}</span>
        <button class="btn pri" id="csGo" ${units ? "" : "disabled"}>Add to cart and hold</button>
      </div><div id="csRes" style="margin-top:8px"></div>`;
      const tgt = $("csT"), syncT = () => { const n = tgt.value === "new"; $("csNw").style.display = n ? "" : "none"; $("csEw").style.display = n ? "" : "none"; if (!n) $("csSug").innerHTML = ""; }; tgt.onchange = syncT;
      // customer lookup: typing a name, company or email in either box shows matching customers from the database; pick one to fill both, or keep typing for a new customer
      $("csNw").parentNode.insertAdjacentHTML("afterend", '<div id="csSug" style="max-width:620px"></div>'); syncT();
      let sugT = null, sugN = 0;
      const findCust = async (raw) => {
        const q = String(raw || "").trim().replace(/[,%()*"]/g, " "), box = $("csSug"), my = ++sugN;
        if (q.length < 2) { box.innerHTML = ""; return; }
        const { data } = await CRM.sb.from("customers").select("id,name,company,email,phone").is("deleted_at", null).is("merged_into", null).or(["name", "company", "email"].map((x) => `${x}.ilike.%${q}%`).join(",")).order("last_purchase_at", { ascending: false, nullsFirst: false }).limit(8);
        if (my !== sugN) return;
        const D = data || [];
        box.innerHTML = D.length ? `<div class="sug">${D.map((x, i) => `<div data-ci="${i}"><b>${esc(x.company || x.name || x.email)}</b>${x.company && x.name ? " · " + esc(x.name) : ""} <span class="mut">${esc(x.email || "no email on file")}</span></div>`).join("")}<div data-ci="new" class="mut">➕ Keep “${esc(q)}” as a new customer</div></div>`
          : `<div class="mut" style="font-size:12px;margin-top:4px">No customer found for “${esc(q)}” — it'll go in as a new customer.</div>`;
        box.querySelectorAll("[data-ci]").forEach((el) => el.onclick = () => { if (el.dataset.ci !== "new") { const x = D[+el.dataset.ci]; $("csN").value = x.company || x.name || ""; if (x.email) $("csE").value = x.email; } box.innerHTML = ""; });
      };
      ["csN", "csE"].forEach((id) => { $(id).oninput = () => { clearTimeout(sugT); sugT = setTimeout(() => findCust($(id).value), 250); }; $(id).onkeydown = (e) => { if (e.key === "Escape") $("csSug").innerHTML = ""; }; });
      const resum = () => { const [u, tt] = sumUp(); $("csSum").textContent = u + " unit" + (u === 1 ? "" : "s") + " · $" + tt.toFixed(2) + (DISC > 0 ? " after " + DISC + "% off" : ""); $("csGo").disabled = !u; };
      $("csOut").querySelectorAll("[data-on]").forEach((el) => el.onchange = () => { LINES[+el.dataset.on].on = el.checked; resum(); });
      $("csPM").onchange = () => { PM = $("csPM").value; resum(); };
      $("csDisc").oninput = () => { const v = Number($("csDisc").value); DISC = Number.isFinite(v) && v > 0 ? Math.min(v, 100) : 0; resum(); };
      resum();
      $("csGo").onclick = async () => {
        const list = LINES.filter((l) => l.on).flatMap((l) => l.alloc.map((a) => ({ n: a.n, r: { id: a.m.id, account: a.m.account, name: a.m.name, mfg: a.m.mfg, ref: a.m.model || a.m.sku || "", exp: a.m.exp_date || "", uom: CRM.uomFmt ? CRM.uomFmt(a.m.uom) : a.m.uom || "", qty: a.m.quantity, price: unitPrice(l, a) } })));
        if (!list.length) return;
        $("csGo").disabled = true; $("csRes").innerHTML = '<div class="mut">Adding and placing holds…</div>';
        const target = tgt.value === "new" ? { name: $("csN").value.trim(), email: $("csE").value.trim() } : { cartId: tgt.value };
        const r = await CART.importItems(target, list);
        const bad = r.out.filter((x) => !x.res || !x.res.ok);
        const added = r.out.filter((x) => x.res && x.res.ok).reduce((t, x) => t + (x.res.qty || 0), 0);
        $("csRes").innerHTML = `<div class="mut" style="color:${bad.length ? "#b45309" : "#15803d"}"><b>${added} unit${added === 1 ? "" : "s"} added and on hold.</b>${bad.length ? " Couldn't add: " + bad.map((x) => esc((x.r.ref || x.r.name) + " #" + x.r.id + " — " + (x.res ? x.res.msg : "error"))).join("; ") : ""}</div>`;
        toast(added + " units added to the cart from the customer's sheet");
        if (!bad.length) setTimeout(() => ov.remove(), 1200);
      };
    }
  }
  return { open, _guess: guessCols, _header: findHeader };
})();
