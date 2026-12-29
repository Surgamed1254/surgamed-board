/* SurgaMed board — Upload inventory from Excel/CSV (Dec 22, 2026). Uses board-actions -> bot-file-upload, the same upload engine as the
   Assistant (column detection, duplicates, waiting-for-photo/price holds, expired rows rerouted to SurgaMed). Rows go live on DotMed. */
window.UPLOAD = (function () {
  const { sb, esc, toast } = CRM;
  const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/board-actions";
  const APIKEY = "sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  let poll = null;
  async function call(body) {
    const { data: { session } } = await sb.auth.getSession(); if (!session) return { ok: false, error: "Your sign-in expired — reload the page." };
    const r = await fetch(FN, { method: "POST", headers: { "content-type": "application/json", apikey: APIKEY, Authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) });
    return await r.json().catch(() => ({ ok: false, error: "No answer from the server (HTTP " + r.status + ")" }));
  }
  const list = (a, label) => Array.isArray(a) && a.length ? `<div><b>${esc(label)} (${a.length}):</b> ${esc(a.slice(0, 15).join("; "))}${a.length > 15 ? " …" : ""}</div>` : "";
  function open() {
    const ov = document.createElement("div"); ov.className = "ov"; ov.id = "upOv";
    ov.innerHTML = `<div class="drw"><div class="row" style="align-items:center"><h2 style="flex:1">Upload inventory from Excel</h2><button class="btn" id="upX">Close</button></div>
      <p class="mut">Same as sending the file to the Assistant on WhatsApp: it reads the columns, skips rows already uploaded, holds rows that still need a photo or price, and moves expired rows to SurgaMed. Rows go <b>live on DotMed</b> right away, and you get the usual WhatsApp report when it's done.</p>
      <label>Excel or CSV file</label><input type="file" id="upF" accept=".xlsx,.xls,.csv">
      <label>Account</label><select id="upA"><option value="">Pick one…</option><option value="SurgaMed">SurgaMed (expired)</option><option value="ShortDated Surgical">ShortDated Surgical (in-date)</option></select>
      <label>Send the WhatsApp report to</label><select id="upTo"><option value="">Loading…</option></select>
      <div id="upConfirm" style="margin-top:12px"></div>
      <div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn pri" id="upGo">Upload</button></div>
      <div id="upRes"></div>
      <h3>Recent uploads</h3><div id="upJobs" class="mut">Loading…</div></div>`;
    document.body.appendChild(ov); const $ = s => ov.querySelector(s);
    const close = () => { clearInterval(poll); ov.remove(); };
    $("#upX").onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
    // who gets the WhatsApp report: yourself by default; accounts with no phone (orders@ Main Office) pick a rep
    (async () => {
      const { data: R } = await sb.from("reps").select("name,email,phone").is("deleted_at", null).order("name");
      const me = String(CRM.ME || "").toLowerCase(), ph = (x) => String(x || "").replace(/\D/g, "").slice(-10);
      const ok = (R || []).filter((r) => ph(r.phone).length === 10), mine = ok.find((r) => String(r.email || "").toLowerCase() === me);
      $("#upTo").innerHTML = (mine ? "" : '<option value="">Pick who gets the report…</option>') + ok.map((r) => `<option value="${esc(ph(r.phone))}" ${mine && r === mine ? "selected" : ""}>${esc(r.name)}${mine && r === mine ? " (me)" : ""}</option>`).join("");
    })();
    $("#upGo").onclick = async () => {
      const f = $("#upF").files[0], acc = $("#upA").value;
      if (!f) return toast("Choose the Excel file"); if (!acc) return toast("Pick the account");
      if (!$("#upTo").value) return toast("Pick who gets the WhatsApp report");
      if (f.size > 20 * 1024 * 1024) return toast("The file is larger than 20 MB");
      return checkCols(f, acc);
    };
    // ---------- step 2: check the columns before anything goes live ----------
    const FIELDS = [["desc", "Description", "Description", /desc|item\s*name|product|^name$|title/i], ["mfg", "Manufacturer", "Manufacturer", /manuf|^mfg$|^mfr$|brand|vendor|maker/i],
      ["ref", "Ref # / Catalog #", "REF", /\bref|catalog|cat\.?\s*#|cat\s*no|part\s*(#|no|num)|model|item\s*#|\bsku\b|mfr\s*#/i], ["lot", "Lot", "Lot", /\blot|batch/i],
      ["exp", "Expiration", "Expiration Date", /exp|use\s*by|best\s*before/i], ["qty", "Quantity", "Quantity", /qty|quant|on\s*hand|^count$|^units?$/i],
      ["uom", "UOM (EA, BX/10…)", "UOM", /uom|unit\s*of|package|pkg|^unit$/i], ["price", "Price", "Price", /price|cost|\$|amount/i], ["photo", "Photo / image link", "Photo", /photo|image|picture|\bpic\b|img/i]];
    let XL = null; const xlsx = () => window.XLSX ? Promise.resolve(window.XLSX) : (XL = XL || new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js"; sc.onload = () => res(window.XLSX); sc.onerror = () => rej(new Error("Couldn't load the Excel reader")); document.head.appendChild(sc); }));
    const headRow = (rows) => { for (let i = 0; i < Math.min(15, rows.length); i++) { const r = rows[i] || [], t = r.filter((v) => String(v ?? "").trim() !== ""); if (t.length >= 3 && t.filter((v) => isNaN(Number(v))).length >= Math.ceil(t.length * 0.6)) return i; } return -1; };
    async function checkCols(f, acc) {
      $("#upConfirm").innerHTML = '<p class="mut">Reading the columns…</p>';
      let X, wb, buf; try { X = await xlsx(); buf = new Uint8Array(await f.arrayBuffer()); wb = X.read(buf, { type: "array", cellDates: false, bookFiles: true }); } catch (e) { $("#upConfirm").innerHTML = `<div class="late">Couldn't read this file: ${esc(String(e.message || e))}</div>`; return; }
      const hasPics = Object.keys(wb.files || wb.keys || {}).some((k) => /^xl\/media\//i.test(k)) || (Array.isArray(wb.keys) && wb.keys.some((k) => /^xl\/media\//i.test(k)));
      const sheets = []; const heads = [];
      for (const sn of wb.SheetNames) { const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: "" }); const h = headRow(rows); if (h < 0) continue;
        sheets.push({ sn, h, rows }); for (const c of rows[h]) { const t = String(c ?? "").trim(); if (t && !heads.includes(t)) heads.push(t); } }
      if (!sheets.length) { $("#upConfirm").innerHTML = '<div class="late">No header row found in this file (a row with column names like Description, Ref, Qty).</div>'; return; }
      const guess = {}, used = new Set();
      for (const [k, , , re] of FIELDS) { const h = heads.find((x) => re.test(x) && !used.has(x) && !(k === "ref" && /desc/i.test(x)) && !(k === "mfg" && /ref|#/i.test(x))); if (h) { guess[k] = h; used.add(h); } }
      const S0 = sheets[0], sample = (h) => { const i = S0.rows[S0.h].findIndex((c) => String(c ?? "").trim() === h); if (i < 0) return ""; return S0.rows.slice(S0.h + 1).map((r) => String(r[i] ?? "").trim()).filter(Boolean).slice(0, 3).join(" · "); };
      const opts = (sel) => `<option value="">— not in this file —</option>` + heads.map((h) => `<option value="${esc(h)}" ${h === sel ? "selected" : ""}>${esc(h)}</option>`).join("");
      $("#upConfirm").innerHTML = `<div style="border:1px solid var(--line,#dbe3ea);border-radius:10px;padding:12px">
        <b>Check the columns</b> <span class="mut" style="font-size:12px">— ${esc(f.name)} · ${sheets.length} tab${sheets.length > 1 ? "s" : ""} (${esc(sheets.map((s) => s.sn).join(", "))}) · ${sheets.reduce((a, s) => a + Math.max(0, s.rows.length - s.h - 1), 0)} rows</span>
        <div class="mut" style="font-size:12px;margin:4px 0 8px">Make sure each item lines up with the right column in your file. Change any that are wrong.</div>
        <table style="width:100%;font-size:13px"><thead><tr><th style="text-align:left">Item</th><th style="text-align:left">Column in your file</th><th style="text-align:left">First values</th></tr></thead><tbody>
        ${FIELDS.map(([k, lab]) => `<tr><td><b>${esc(lab)}</b></td><td><select data-col="${k}" style="width:100%">${opts(guess[k])}</select></td><td class="mut" data-smp="${k}" style="font-size:12px">${esc(sample(guess[k]))}</td></tr>`).join("")}</tbody></table>
        <div id="upColMsg" style="margin-top:8px;font-size:13px"></div>
        <div class="res warn" style="background:#fff4e5;border-radius:10px;padding:10px;margin-top:10px">Upload <b>${esc(f.name)}</b> to <b>${esc(acc)}</b>? Its rows go live on DotMed now.
        <div class="row" style="margin-top:8px"><button class="btn acc" id="upYes">Columns look right — upload</button><button class="btn" id="upNo">Cancel</button></div></div></div>`;
      const cur = () => Object.fromEntries([...$("#upConfirm").querySelectorAll("[data-col]")].map((s) => [s.dataset.col, s.value]));
      const msg = () => { const c = cur(), miss = ["desc", "ref", "qty"].filter((k) => !c[k]).map((k) => FIELDS.find((x) => x[0] === k)[1]);
        const dup = Object.values(c).filter(Boolean).filter((v, i, a) => a.indexOf(v) !== i);
        $("#upColMsg").innerHTML = (miss.length ? `<div class="late">Missing: ${esc(miss.join(", "))} — rows without these may be held or skipped.</div>` : "") + (dup.length ? `<div class="late">The same column is picked twice: ${esc([...new Set(dup)].join(", "))}</div>` : "") + (!c.exp ? `<div class="mut">No expiration column — rows go up without an expiration date.</div>` : ""); };
      $("#upConfirm").querySelectorAll("[data-col]").forEach((s) => s.onchange = () => { $("#upConfirm").querySelector(`[data-smp="${s.dataset.col}"]`).textContent = sample(s.value); msg(); });
      msg();
      $("#upNo").onclick = () => $("#upConfirm").innerHTML = "";
      $("#upYes").onclick = async () => {
        const c = cur(); if (Object.values(c).filter(Boolean).some((v, i, a) => a.indexOf(v) !== i)) return toast("Pick a different column for each item");
        const changed = FIELDS.filter(([k]) => (c[k] || "") !== (guess[k] || ""));
        if (!changed.length) return go(f, acc, false);            // nothing changed: the original file goes up untouched
        if (hasPics) { $("#upColMsg").innerHTML = `<div class="late">This file has pictures inside it, so the board can't rewrite it without losing them. In Excel, rename these column headers and upload again: ${esc(changed.filter(([k]) => c[k]).map(([k, , canon]) => "“" + c[k] + "” → “" + canon + "”").join(", ") || "(clear the column you unpicked)")}.</div>`; return; }
        // rename the header cells you changed to plain names the upload engine always recognizes; unpicked columns get "(ignore)"
        const ren = {}; for (const [k, , canon] of FIELDS) { if ((c[k] || "") === (guess[k] || "")) continue; if (c[k]) ren[c[k]] = canon; if (guess[k] && !Object.values(c).includes(guess[k])) ren[guess[k]] = guess[k] + " (ignore)"; }
        const canonUsed = new Set(Object.values(ren));
        for (const s of sheets) { const ws = wb.Sheets[s.sn]; const rg = X.utils.decode_range(ws["!ref"]);
          for (let C = rg.s.c; C <= rg.e.c; C++) { const a = X.utils.encode_cell({ r: s.h, c: C }), cell = ws[a]; if (!cell) continue; const t = String(cell.v ?? "").trim();
            if (ren[t]) { ws[a] = { t: "s", v: ren[t] }; } else if (canonUsed.has(t)) { ws[a] = { t: "s", v: t + " (old)" }; } } }
        const out = X.write(wb, { type: "base64", bookType: "xlsx" });
        go(new File([Uint8Array.from(atob(out), (ch) => ch.charCodeAt(0))], f.name.replace(/\.(csv|xls)$/i, ".xlsx"), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), acc, false);
      };
    }
    async function go(f, acc, anyway) {
      $("#upConfirm").innerHTML = ""; $("#upGo").disabled = true; $("#upRes").innerHTML = '<p class="mut">Uploading the file and starting the listing…</p>';
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(f); });
      const d = await call({ op: "upload", filename: f.name, account: acc, b64, upload_anyway: anyway, report_phone: $("#upTo").value });
      $("#upGo").disabled = false;
      if (!d.ok) {
        const closed = /CLOSED/.test(d.error || "");
        $("#upRes").innerHTML = `<div style="background:#fde8e8;border-radius:10px;padding:12px;margin-top:10px"><b>Not uploaded:</b> ${esc(String(d.error || "unknown error").replace(/^CLOSED:\s*/, ""))}${closed ? `<div class="row" style="margin-top:8px"><button class="btn" id="upAgain">Upload it again anyway</button></div>` : ""}</div>`;
        if (closed) $("#upAgain").onclick = () => go(f, acc, true);
        return;
      }
      $("#upRes").innerHTML = `<div style="background:#e7f6ee;border-radius:10px;padding:12px;margin-top:10px;font-size:13px">
        <b>${d.finished ? "Done" : "Started"}: ${esc(d.filename)} → ${esc(d.account)}</b>${d.total != null ? ` · ${esc(d.total)} rows` : ""}${d.live != null ? ` · ${esc(d.live)} live` : d.live_so_far != null ? ` · ${esc(d.live_so_far)} live so far` : ""}
        ${list(d.will_replace, "Replacing older duplicate listings")}${list(d.skipped_dupes, "Skipped — already uploaded from this file")}${list(d.held_no_photo, "Waiting for a photo")}${list(d.bad_price, "Waiting for a price")}${list(d.rerouted, "Expired rows sent to SurgaMed")}
        ${d.result_text ? `<div style="white-space:pre-wrap;margin-top:6px">${esc(d.result_text)}</div>` : `<div class="mut" style="margin-top:6px">${d.finished ? "" : "It's running in the background — progress below; you'll get the WhatsApp report when it's done."}</div>`}</div>`;
      jobs(); window.dispatchEvent(new Event("crm-refresh"));
    }
    async function jobs() {
      const d = await call({ op: "jobs" }); const el = $("#upJobs"); if (!el) return;
      if (!d.ok) { el.textContent = d.error || "Could not load uploads"; return; }
      const J = d.jobs || [];
      el.innerHTML = J.length ? `<table><thead><tr><th>File</th><th>Progress</th><th>Status</th></tr></thead><tbody>${J.map(j => `<tr><td><b>${esc(j.filename || "")}</b><div class="mut">${esc(j.account || "")} · ${esc(j.rep_name || "")} · ${esc(new Date(j.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</div></td>
        <td>${j.total ? `${esc(j.done ?? 0)}/${esc(j.total)} rows · <b>${esc(j.live ?? 0)} live</b>${(() => { const n = (x) => Array.isArray(x) ? x.length : Number(x) || 0; return (n(j.held) ? ` · ${n(j.held)} waiting` : "") + (n(j.failed) ? ` · <span class="late">${n(j.failed)} failed</span>` : ""); })()}` : ""}</td>
        <td><span class="pill ${j.status === "done" ? "paid" : j.status === "error" ? "due" : ""}">${esc(j.status || "")}</span>${j.error ? `<div class="late" style="font-size:11px">${esc(String(j.error).slice(0, 120))}</div>` : ""}</td></tr>`).join("")}</tbody></table>` : "No uploads yet.";
      clearInterval(poll); if (J.some(j => ["running", "prepared"].includes(j.status))) poll = setInterval(jobs, 10000);
    }
    jobs();
  }
  return { open };
})();
