// Inventory → Excel list for customers (download, or email from the rep's own mailbox via board-actions send_list).
// SurgaMed expired stock: listings with the same manufacturer + REF + UOM + price are combined into one line (quantities added).
window.EXPORT = (function () {
  const { sb, esc, toast } = CRM;
  const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/board-actions";
  const ACCTS = ["SurgaMed", "ShortDated Surgical"];
  const FIELDS = "id,name,mfg,model,sku,exp_date,quantity,price,uom,condition,url";
  const nrm = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const ymd = (d) => d.toLocaleDateString("en-CA");
  const todayS = () => ymd(new Date());
  let XLSX_P = null;
  function xlsxLib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!XLSX_P) XLSX_P = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js"; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error("Could not load the Excel maker — check your connection.")); document.head.appendChild(s); });
    return XLSX_P;
  }
  function carts() { try { return (JSON.parse(localStorage.getItem("smcarts.v2") || "null") || {}).carts || []; } catch (_e) { return []; } }
  const cartLabel = (c, i) => (c.form && (c.form.name || c.form.email)) || "Cart " + (i + 1);

  async function fetchAll(build, onProgress) {
    const out = []; const P = 1000;
    for (let from = 0; from < 40000; from += P) {
      const { data, error } = await build().range(from, from + P - 1);
      if (error) throw new Error(error.message);
      out.push(...(data || [])); onProgress && onProgress(out.length);
      if (!data || data.length < P) break;
    }
    return out;
  }
  // rows → customer lines (combine SurgaMed expired duplicates)
  function toLines(rows, account, combine) {
    const t = todayS(), lines = [], groups = new Map(); let merged = 0;
    for (const r of rows) {
      const uom = CRM.uomFmt ? CRM.uomFmt(r.uom) : (r.uom || "");
      const exp = r.exp_date && !/^2099/.test(r.exp_date) ? r.exp_date : "";
      const expired = !!exp && exp < t;
      const price = r.price != null && Number(r.price) > 0 ? Number(r.price) : null;
      const base = { mfg: r.mfg || "", ref: r.model || r.sku || "", name: r.name || "", qty: Number(r.quantity) || 0, uom, price, expMin: exp, expMax: exp, expired, n: 1, cond: r.condition || "", ids: r.id ? [String(r.id)] : [], urls: [r.url || ""] };
      if (combine && account === "SurgaMed" && expired && nrm(base.ref)) {
        const k = [nrm(base.mfg), nrm(base.ref), nrm(uom), price == null ? "" : price.toFixed(2)].join("|");
        const g = groups.get(k);
        if (g) { g.qty += base.qty; g.n++; merged++; g.ids.push(...base.ids); g.urls.push(...base.urls); if (exp < g.expMin) g.expMin = exp; if (exp > g.expMax) g.expMax = exp; if (base.name.length > g.name.length) g.name = base.name; continue; }
        groups.set(k, base);
      }
      lines.push(base);
    }
    lines.sort((a, b) => a.mfg.localeCompare(b.mfg) || a.ref.localeCompare(b.ref) || String(a.expMin).localeCompare(String(b.expMin)));
    return { lines, merged };
  }
  // columns the rep can pick before downloading / emailing
  const COLDEF = [
    { k: "mfg", h: "Manufacturer", w: 22, on: true }, { k: "ref", h: "Ref #", w: 18, on: true }, { k: "desc", h: "Description", w: 60, on: true },
    { k: "exp", h: "Expiration", w: 24, on: true }, { k: "qty", h: "Qty", w: 7, on: true }, { k: "uom", h: "UOM", w: 10, on: true },
    { k: "price", h: "Price (each)", w: 12, on: true }, { k: "listing", h: "DotMed listing #", w: 18, on: false, tip: "Each number opens the listing on DotMed" },
  ];
  function pickedCols() { let saved = null; try { saved = JSON.parse(localStorage.getItem("exp.cols") || "null"); } catch (_e) { } return COLDEF.filter((c) => (saved ? saved.includes(c.k) : c.on)); }
  const dmLink = (id, url) => /^https:\/\/www\.dotmed\.com\/listing\//i.test(url || "") ? url : "https://www.dotmed.com/listing/" + id;
  function sheetFor(XLSX, lines, cols) {
    const head = cols.map((c) => c.h);
    const val = (l, k) => k === "mfg" ? l.mfg : k === "ref" ? l.ref : k === "desc" ? l.name : k === "exp" ? (!l.expMin ? "No expiry" : l.expMin === l.expMax ? l.expMin : l.expMin + " to " + l.expMax)
      : k === "qty" ? l.qty : k === "uom" ? l.uom : k === "price" ? (l.price == null ? "Call" : l.price)
      : k === "listing" ? (l.ids.length === 1 && /^\d+$/.test(l.ids[0]) ? Number(l.ids[0]) : l.ids.join(", ")) : "";
    const aoa = [head].concat(lines.map((l) => cols.map((c) => val(l, c.k))));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = cols.map((c) => ({ wch: c.w }));
    ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, aoa.length - 1), c: head.length - 1 } }) };
    // header bold on light blue; every other line light grey; thin grey borders; listing # is a link to DotMed
    const bd = { style: "thin", color: { rgb: "D9D9D9" } }, border = { top: bd, bottom: bd, left: bd, right: bd };
    for (let i = 0; i < aoa.length; i++) for (let c = 0; c < cols.length; c++) {
      const ref = XLSX.utils.encode_cell({ r: i, c }); const cell = ws[ref] || (ws[ref] = { t: "s", v: "" }); const k = cols[c].k, l = lines[i - 1];
      cell.s = i === 0 ? { font: { bold: true, color: { rgb: "1F2937" } }, fill: { patternType: "solid", fgColor: { rgb: "DCE6F1" } }, border, alignment: { vertical: "center" } }
        : { border, alignment: { vertical: "top", wrapText: k === "desc" || k === "listing" }, ...(i % 2 === 0 ? { fill: { patternType: "solid", fgColor: { rgb: "EFEFEF" } } } : {}) };
      if (i > 0 && k === "price" && typeof cell.v === "number") cell.z = "$#,##0.00";
      if (i > 0 && k === "listing" && l && l.ids.length) {
        cell.l = { Target: dmLink(l.ids[0], l.urls && l.urls[0]), Tooltip: l.ids.length > 1 ? "Opens listing " + l.ids[0] + " on DotMed (this line combines " + l.ids.length + " listings)" : "Open on DotMed" };
        cell.s.font = { color: { rgb: "1D4ED8" }, underline: true }; cell.s.alignment = { ...cell.s.alignment, horizontal: "left" }; if (typeof cell.v === "number") cell.z = "0";
      }
    }
    return ws;
  }
  function freezeTopRow(XLSX, arr) {
    const u8 = new Uint8Array(arr);
    try {
      const z = XLSX.CFB.read(u8, { type: "array" });
      z.FullPaths.forEach((path, k) => {
        if (!/\/xl\/worksheets\/sheet\d+\.xml$/.test(path)) return;
        const f = z.FileIndex[k]; let x = new TextDecoder().decode(f.content);
        const pane = '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>';
        if (/<sheetView\b[^>]*\/>/.test(x)) x = x.replace(/<sheetView\b([^>]*)\/>/, "<sheetView$1>" + pane + "</sheetView>");
        else if (!/<sheetViews>/.test(x)) x = x.replace(/(<sheetPr\b[^>]*\/>|<sheetPr\b[\s\S]*?<\/sheetPr>)?(<dimension\b[^>]*\/>)/, "$1$2<sheetViews><sheetView workbookViewId=\"0\">" + pane + "</sheetView></sheetViews>");
        f.content = new TextEncoder().encode(x); f.size = f.content.length;
      });
      return new Uint8Array(XLSX.CFB.write(z, { fileType: "zip", type: "array" }));
    } catch (_e) { return u8; } // still a valid file, just without the frozen row
  }
  // preset (from Today → New in stock): { label, email, contact, rows:[{account,id,name,mfg,model,exp_date,quantity,price,uom,url}] }
  function open(preset) {
    const onStockView = !!window.INVQ && (!document.getElementById("view") || document.getElementById("view").value === "stock");
    const curSrc = document.getElementById("src") ? document.getElementById("src").value : "SurgaMed";
    const cs = carts().filter((c) => (c.items || []).length);
    const q = (document.getElementById("q") || {}).value || "";
    const ov = document.createElement("div"); ov.className = "ov"; ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:80;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 10px";
    ov.innerHTML = `<div class="box" style="max-width:620px;width:100%;padding:18px 20px">
      <div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">Inventory list for a customer</h3><button class="btn" data-x>Close</button></div>
      <p class="mut" style="margin:6px 0 12px">Makes an Excel file you can download or email. On SurgaMed expired stock, listings with the same manufacturer, REF #, UOM and price go out as one line with the quantities added together.</p>
      <div style="display:grid;gap:8px">
        ${preset ? `<label><input type="radio" name="exS" value="cust" checked> ${preset.kind === "sel" ? `<b>Selected items</b> — ${preset.rows.length} item${preset.rows.length === 1 ? "" : "s"} you ticked in Inventory` : `<b>Items for ${esc(preset.label)}</b> — ${preset.rows.length} in-stock item${preset.rows.length === 1 ? "" : "s"} matching their requests`}</label>` : ""}
        <label><input type="radio" name="exS" value="full" ${preset ? "" : "checked"}> <b>Full list</b> for
          <select id="exA"><option value="SurgaMed">SurgaMed</option><option value="ShortDated Surgical">ShortDated Surgical</option><option value="both">Both (one tab each)</option></select></label>
        <label${onStockView && curSrc !== "Medstock" ? "" : ' style="opacity:.5"'}><input type="radio" name="exS" value="screen" ${onStockView && curSrc !== "Medstock" ? "" : "disabled"}> <b>What's on screen now</b> — ${esc(curSrc === "All" ? "SurgaMed + ShortDated (Medstock is not in customer lists)" : curSrc)}${q.trim() ? `, search “${esc(q.trim())}”` : ""}${window.FILT && FILT.describe(curSrc) ? " · " + esc(FILT.describe(curSrc)) : ""}, with the filters you picked${onStockView ? "" : " (switch to In stock first)"}${curSrc === "Medstock" ? " (not for Medstock)" : ""}</label>
        <label${cs.length ? "" : ' style="opacity:.5"'}><input type="radio" name="exS" value="cart" ${cs.length ? "" : "disabled"}> <b>A cart</b> <select id="exC" ${cs.length ? "" : "disabled"}>${cs.map((c, i) => `<option value="${i}">${esc(cartLabel(c, i))} — ${c.items.length} item${c.items.length > 1 ? "s" : ""}</option>`).join("") || "<option>No carts with items</option>"}</select></label>
        <div style="margin-top:6px"><div style="font-weight:700;font-size:12px;margin-bottom:4px">Columns in the file</div><div id="exCols" style="display:flex;gap:6px 14px;flex-wrap:wrap">${COLDEF.map((c) => `<label title="${esc(c.tip || "")}"><input type="checkbox" data-col="${c.k}" ${pickedCols().some((p) => p.k === c.k) ? "checked" : ""}> ${esc(c.h)}${c.k === "listing" ? " (link)" : ""}</label>`).join("")}</div></div>
        <label style="margin-top:4px"><input type="checkbox" id="exM" checked> Combine matching SurgaMed expired lines into one</label>
      </div>
      <div id="exInfo" class="mut" style="margin:12px 0 0"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn pri" id="exDl">⬇ Download Excel</button><button class="btn acc" id="exEm">✉ Email to customer…</button></div>
      <div id="exMail" style="display:none;margin-top:14px;border-top:1px solid var(--line,#e2e8f0);padding-top:12px">
        <div style="display:grid;gap:8px">
          <label>To <input id="exTo" placeholder="customer@hospital.org (several: separate with commas)" style="width:100%"></label>
          <label>CC <input id="exCc" placeholder="optional" style="width:100%"></label>
          ${CRM.isMgr ? `<label>From <select id="exFrom"><option value="me">My mailbox (${esc((CRM.ME || "").toLowerCase())})</option><option value="orders@surgamed.com">orders@surgamed.com</option></select></label>` : ""}
          <label>Subject <input id="exSub" style="width:100%"></label>
          <label>Message <textarea id="exTxt" rows="7" style="width:100%"></textarea></label>
        </div>
        <div id="exConfirm" style="margin-top:10px"></div>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn acc" id="exSend">Send</button></div>
      </div>
    </div>`;
    document.body.appendChild(ov);
    const $ = (id) => ov.querySelector("#" + id);
    ov.querySelector("[data-x]").onclick = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) ov.remove(); });
    if (cs.length && !onStockView) { /* keep full as default */ }
    let BUILT = null; // {wb, b64, name, lines, scopeText, accounts}
    const scope = () => ov.querySelector('input[name="exS"]:checked').value;
    ov.querySelectorAll('input[name="exS"],#exA,#exC,#exM,#exCols input').forEach((el) => el.addEventListener("change", () => { BUILT = null; $("exInfo").textContent = ""; prefill(); }));

    function brand(accts) { return accts.length === 1 && accts[0] === "ShortDated Surgical" ? "ShortDated Surgical" : "SurgaMed"; }
    function prefill() {
      const s = scope(); let accts = s === "cust" ? [...new Set(preset.rows.map((r) => r.account))] : s === "full" ? ($("exA").value === "both" ? ACCTS : [$("exA").value]) : s === "screen" ? (curSrc === "All" ? ACCTS : [curSrc]) : [...new Set((cs[+$("exC").value]?.items || []).map((i) => i.account || "SurgaMed"))];
      const c = s === "cart" ? cs[+$("exC").value] : null;
      if (c && c.form && c.form.email && !$("exTo").value) $("exTo").value = c.form.email;
      if (s === "cust" && preset.email && !$("exTo").value) $("exTo").value = preset.email;
      const first = s === "cust" ? String(preset.contact || "").split(/\s+/)[0].replace(/[^A-Za-z'-]/g, "") : c && c.form && c.form.name ? String(c.form.name).split(/\s+/)[0] : "";
      const d = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      $("exSub").value = brand(accts) + " – available inventory (" + d + ")";
      $("exTxt").value = (first ? "Hi " + first + "," : "Hi,") + "\n\nAttached is our current list of available inventory. Let me know which items you're interested in and I'll send you a quote.\n\nThank you,\n" + (CRM.MYREP && CRM.MYREP.name ? CRM.MYREP.name : "") + "\n" + brand(accts);
      if (s === "cust" && preset.kind === "sel") { const ba = [...new Set(preset.rows.map((r) => r.account))].filter((a) => a !== "Medstock"); $("exSub").value = (ba.length ? brand(ba) : "SurgaMed") + " – selected inventory (" + d + ")"; }
      else if (s === "cust") { $("exSub").value = "Items you asked about – available now (" + d + ")"; $("exTxt").value = (first ? "Hi " + first + "," : "Hi,") + "\n\nGood news: we have stock of items you asked us about. The attached list shows what's available right now.\n\nLet me know which ones you'd like and I'll send an invoice.\n\nThank you,\n" + (CRM.MYREP && CRM.MYREP.name ? CRM.MYREP.name : ""); }
    }
    prefill();

    async function build() {
      if (BUILT) return BUILT;
      const XLSX = await xlsxLib();
      const s = scope(), combine = $("exM").checked;
      const want = [...ov.querySelectorAll("#exCols input:checked")].map((x) => x.dataset.col);
      if (!want.length) { $("exInfo").textContent = "Pick at least one column."; throw new Error("empty"); }
      try { localStorage.setItem("exp.cols", JSON.stringify(want)); } catch (_e) { }
      const cols = COLDEF.filter((c) => want.includes(c.k));
      const info = $("exInfo"); info.textContent = "Getting the inventory…";
      let byAcct = {}, scopeText = "";
      if (s === "full") {
        const accts = $("exA").value === "both" ? ACCTS : [$("exA").value];
        for (const a of accts) byAcct[a] = await fetchAll(() => sb.from("crm_inventory_listings").select(FIELDS).eq("account", a).eq("in_stock", true).eq("status", "running").order("id"), (n) => (info.textContent = "Getting " + a + "… " + n.toLocaleString()));
        scopeText = "full list: " + accts.join(" + ");
      } else if (s === "screen") {
        for (const a of (curSrc === "All" ? ACCTS : [curSrc])) byAcct[a] = await fetchAll(() => window.INVQ(a), (n) => (info.textContent = "Getting " + a + "… " + n.toLocaleString()));
        scopeText = "on screen: " + curSrc + (q.trim() ? " search \"" + q.trim() + "\"" : "") + (window.FILT && FILT.describe(curSrc) ? " · " + FILT.describe(curSrc) : "") + " (filters as picked)";
      } else if (s === "cust") {
        for (const r of preset.rows) (byAcct[r.account] = byAcct[r.account] || []).push({ ...r, id: r.account === "Medstock" ? "" : r.id, url: r.account === "Medstock" ? "" : r.url });
        scopeText = preset.kind === "sel" ? "selected in Inventory (" + preset.rows.length + " items)" : "customer requests: " + preset.label;
      } else {
        const c = cs[+$("exC").value];
        for (const i of c.items) (byAcct[i.account || "SurgaMed"] = byAcct[i.account || "SurgaMed"] || []).push({ id: i.listing_id, url: "", name: i.name, mfg: i.mfg, model: i.ref, exp_date: i.exp, quantity: Number(i.qty) || 1, price: i.price === "" ? null : Number(i.price), uom: i.uomPick ? (i.uomCount ? i.uomPick + "/" + i.uomCount : i.uomPick) : i.uom });
        scopeText = "cart: " + cartLabel(c, +$("exC").value);
      }
      const wb = XLSX.utils.book_new(); let total = 0, listings = 0, merged = 0;
      const accts = Object.keys(byAcct);
      for (const a of accts) {
        const r = toLines(byAcct[a], a, combine && s !== "cart");
        total += r.lines.length; listings += byAcct[a].length; merged += r.merged;
        XLSX.utils.book_append_sheet(wb, sheetFor(XLSX, r.lines, cols), a.slice(0, 31));
      }
      if (!total) { info.textContent = "Nothing to export — the list is empty."; throw new Error("empty"); }
      const tag = s === "cust" && preset.kind === "sel" ? (q.trim() ? " - " + q.trim().replace(/[^\w .-]/g, "").slice(0, 30) : " - selected") : s === "cust" ? " - " + String(preset.label).replace(/[^\w .-]/g, "").slice(0, 30) : s === "screen" && q.trim() ? " - " + q.trim().replace(/[^\w .-]/g, "").slice(0, 30) : s === "cart" ? " - " + String(cartLabel(cs[+$("exC").value], 0)).replace(/[^\w .-]/g, "").slice(0, 30) : "";
      const name = (s === "cust" && preset.kind !== "sel" ? "SurgaMed" : accts.length > 1 ? "SurgaMed and ShortDated" : brand(accts)) + " inventory" + tag + " " + todayS() + ".xlsx";
      const bytes = freezeTopRow(XLSX, XLSX.write(wb, { bookType: "xlsx", type: "array" }));
      let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const b64 = btoa(bin);
      info.innerHTML = `<b>${total.toLocaleString()} line${total > 1 ? "s" : ""}</b> from ${listings.toLocaleString()} listing${listings > 1 ? "s" : ""}${merged ? ` — ${merged.toLocaleString()} matching expired listing${merged > 1 ? "s" : ""} combined into existing lines` : ""} · ${(b64.length * 0.75 / 1024 / 1024).toFixed(1)} MB`;
      BUILT = { bytes, b64, name, total, scopeText, accounts: accts.join(" + ") };
      return BUILT;
    }

    $("exDl").onclick = async () => {
      try { const B = await build(); const url = URL.createObjectURL(new Blob([B.bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
        const a = document.createElement("a"); a.href = url; a.download = B.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); toast("Downloaded " + B.name); }
      catch (e) { if (e.message !== "empty") $("exInfo").textContent = e.message; }
    };
    $("exEm").onclick = async () => { $("exMail").style.display = ""; $("exTo").focus(); try { await build(); } catch (e) { if (e.message !== "empty") $("exInfo").textContent = e.message; } };
    $("exSend").onclick = async () => {
      const to = $("exTo").value.trim(); if (!to) { $("exTo").focus(); return; }
      let B; try { B = await build(); } catch (e) { if (e.message !== "empty") $("exInfo").textContent = e.message; return; }
      if (B.b64.length * 0.75 > 3 * 1024 * 1024) { $("exConfirm").innerHTML = '<div class="mut" style="color:#b91c1c">This file is over 3 MB, too big to email. Download it instead, or narrow the list with a search or filters.</div>'; return; }
      const from = $("exFrom") && $("exFrom").value !== "me" ? $("exFrom").value : (CRM.ME || "your mailbox");
      $("exConfirm").innerHTML = `<div class="box" style="background:#fff7ed;padding:10px 12px">Send <b>${esc(B.name)}</b> (${B.total.toLocaleString()} line${B.total>1?"s":""}) to <b>${esc(to)}</b>${$("exCc").value.trim() ? " (cc " + esc($("exCc").value.trim()) + ")" : ""} from <b>${esc(from)}</b>? <button class="btn acc" id="exYes">Yes, send it</button> <button class="btn" id="exNo">Not yet</button></div>`;
      $("exNo").onclick = () => ($("exConfirm").innerHTML = "");
      $("exYes").onclick = async () => {
        $("exConfirm").innerHTML = '<div class="mut">Sending…</div>';
        const { data: { session } } = await sb.auth.getSession(); if (!session) { $("exConfirm").innerHTML = '<div class="mut">Your sign-in expired — reload the page.</div>'; return; }
        const r = await fetch(FN, { method: "POST", headers: { Authorization: "Bearer " + session.access_token, "content-type": "application/json" },
          body: JSON.stringify({ op: "send_list", to, cc: $("exCc").value.trim(), from: $("exFrom") ? $("exFrom").value : "me", subject: $("exSub").value, text: $("exTxt").value, filename: B.name, b64: B.b64, rows: B.total, accounts: B.accounts, scope: B.scopeText }) });
        const d = await r.json().catch(() => ({}));
        if (!d.ok) { $("exConfirm").innerHTML = `<div class="mut" style="color:#b91c1c">${esc(d.error || "Sending failed.")}</div>`; return; }
        $("exConfirm").innerHTML = `<div class="mut" style="color:#15803d"><b>Sent</b> to ${esc((d.to || []).join(", "))} from ${esc(d.from)} — it's in that mailbox's Sent Items.</div>`;
        toast("Inventory list sent to " + (d.to || []).join(", "));
      };
    };
  }
  return { open, _toLines: toLines };
})();
