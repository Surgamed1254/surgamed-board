/* SurgaMed board — holds and "notify me" (Dec 28, 2026).
   HOLDS.dialog(item)  put an item on hold: soft (a flag for the team) or strong (nobody else can cart or invoice it), 1 day–1 week, note required.
   HOLDS.watch(item)   "Notify me when this item comes in" — the rep gets a WhatsApp and sees it on the Holds page.
   item: { id, account|src, name, mfg, ref, qty, held } — inventory rows already have these. */
window.HOLDS = (function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toast = (m) => (window.CRM && CRM.toast ? CRM.toast(m) : alert(m));
  const css = `.hd-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;align-items:flex-start;justify-content:center;padding:60px 10px;overflow:auto}
  .hd-bx{background:#fff;border-radius:12px;width:min(480px,100%);padding:16px 18px;box-shadow:0 10px 30px #0004;color:#1a2330}
  .hd-bx h3{margin:0 0 4px}.hd-bx label{display:block;font-size:12px;font-weight:700;color:#64748b;margin:10px 0 4px}
  .hd-seg{display:flex;gap:6px;flex-wrap:wrap}.hd-seg button{flex:1;min-width:70px;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-weight:700;font-size:13px;color:#1a2330}
  .hd-seg button.on{background:#1f4e78;border-color:#1f4e78;color:#fff}.hd-seg button small{display:block;font-weight:400;font-size:11px;opacity:.8}
  .hd-bx input,.hd-bx textarea{width:100%;box-sizing:border-box;padding:8px;border:1px solid #cbd5e1;border-radius:8px;font:14px Arial,sans-serif}
  .hd-q{display:flex;align-items:center;gap:6px}.hd-q input{width:80px;text-align:center}.hd-q button{width:36px;height:36px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;font-size:18px;cursor:pointer}
  html[data-theme="dark"] .hd-bx{background:#111a2b;color:#e5edf7}html[data-theme="dark"] .hd-seg button,html[data-theme="dark"] .hd-q button{background:#17243a;color:#e5edf7;border-color:#33465f}html[data-theme="dark"] .hd-seg button.on{background:#2563eb;border-color:#2563eb}`;
  if (!document.getElementById("hdCss")) { const st = document.createElement("style"); st.id = "hdCss"; st.textContent = css; document.head.appendChild(st); }
  const acct = (it) => it.account || it.src || "Medstock";
  function box(html) {
    document.getElementById("hdOv")?.remove();
    const ov = document.createElement("div"); ov.id = "hdOv"; ov.className = "hd-ov";
    ov.innerHTML = `<div class="hd-bx">${html}</div>`; document.body.appendChild(ov);
    ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    return ov;
  }
  function dialog(it, done) {
    const a = acct(it), medstock = a === "Medstock";
    const free = Math.max(0, Number(it.qty || 0) - Number(it.held || 0));
    let kind = medstock ? "soft" : "strong", days = 1, qty = 1;
    const ov = box(`<h3>📌 Put on hold</h3>
      <div class="mut" style="font-size:13px">${esc([it.mfg, it.ref].filter(Boolean).join(" "))} — ${esc(it.name || "")}<br>${esc(a)} · ${free} free of ${Number(it.qty || 0)}</div>
      <label>Quantity</label><div class="hd-q"><button type="button" data-q="-1">−</button><input id="hdQ" type="number" min="1" value="1"><button type="button" data-q="1">+</button>${free > 1 ? `<button type="button" id="hdAll" style="width:auto;padding:0 10px;font-size:13px">All ${free}</button>` : ""}</div>
      <label>Type of hold</label><div class="hd-seg" id="hdK">
        <button type="button" data-k="soft">🟡 Soft<small>a heads-up for the team</small></button>
        <button type="button" data-k="strong" ${medstock ? "disabled title='Medstock stock can only get a soft hold'" : ""}>🔒 Strong<small>nobody else can cart or invoice it</small></button></div>
      <label>For how long</label><div class="hd-seg" id="hdD"><button type="button" data-d="1">1 day</button><button type="button" data-d="2">2 days</button><button type="button" data-d="3">3 days</button><button type="button" data-d="7">1 week</button></div>
      <label>Customer (optional)</label><input id="hdC" placeholder="Who is it for?">
      <label>Note (required)</label><textarea id="hdN" rows="2" placeholder="e.g. Waiting on their PO, call back Friday"></textarea>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;align-items:center"><span id="hdM" class="mut" style="margin-right:auto;font-size:13px;color:#b91c1c"></span><button class="btn" id="hdX">Cancel</button><button class="btn acc" id="hdGo">Hold</button></div>`);
    const $ = (s) => ov.querySelector(s);
    const paint = () => {
      ov.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("on", b.dataset.k === kind));
      ov.querySelectorAll("[data-d]").forEach((b) => b.classList.toggle("on", +b.dataset.d === days));
      $("#hdGo").textContent = `Hold ${qty} · ${days === 7 ? "1 week" : days + (days === 1 ? " day" : " days")} · ${kind}`;
    };
    ov.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => { if (!b.disabled) { kind = b.dataset.k; paint(); } });
    ov.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { days = +b.dataset.d; paint(); });
    ov.querySelectorAll("[data-q]").forEach((b) => b.onclick = () => { qty = Math.max(1, qty + +b.dataset.q); $("#hdQ").value = qty; paint(); });
    $("#hdQ").oninput = () => { qty = Math.max(1, Math.floor(+$("#hdQ").value || 1)); paint(); };
    if ($("#hdAll")) $("#hdAll").onclick = () => { qty = free; $("#hdQ").value = qty; paint(); };
    $("#hdX").onclick = () => ov.remove();
    $("#hdGo").onclick = async () => {
      const note = $("#hdN").value.trim();
      if (!note) { $("#hdM").textContent = "Add a note: who it's for and why."; $("#hdN").focus(); return; }
      $("#hdGo").disabled = true;
      const { data, error } = await CRM.sb.rpc("crm_hold_manual", { p_listing_id: String(it.id), p_account: a, p_qty: qty, p_kind: kind, p_days: days, p_note: note, p_customer: $("#hdC").value.trim() || null });
      if (error || !data || !data.ok) { $("#hdM").textContent = (error && error.message) || (data && data.error) || "Not held"; $("#hdGo").disabled = false; return; }
      ov.remove(); toast(`${kind === "strong" ? "🔒 Strong" : "🟡 Soft"} hold on ${qty} until ${new Date(data.until).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`);
      window.dispatchEvent(new Event("holds-changed")); if (done) done(data);
    };
    paint(); setTimeout(() => $("#hdN").focus(), 50);
  }
  function watch(it, done) {
    const ov = box(`<h3>🔔 Notify me when it comes in</h3>
      <div class="mut" style="font-size:13px">You'll get a WhatsApp as soon as stock with this Ref # comes in (SurgaMed, ShortDated or Medstock), and it shows on your Holds page.</div>
      <label>Ref #</label><input id="wR" value="${esc(it.ref || "")}">
      <label>Manufacturer (optional)</label><input id="wM" value="${esc(it.mfg || "")}">
      <label>Note (optional)</label><input id="wN" placeholder="e.g. Hector wants 10, in-date only">
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;align-items:center"><span id="wE" class="mut" style="margin-right:auto;font-size:13px;color:#b91c1c"></span><button class="btn" id="wX">Cancel</button><button class="btn acc" id="wGo">Notify me</button></div>`);
    const $ = (s) => ov.querySelector(s);
    $("#wX").onclick = () => ov.remove();
    $("#wGo").onclick = async () => {
      $("#wGo").disabled = true;
      const { data, error } = await CRM.sb.rpc("crm_watch_add", { p_ref: $("#wR").value, p_mfg: $("#wM").value || null, p_label: $("#wR").value, p_note: $("#wN").value || null });
      if (error || !data || !data.ok) { $("#wE").textContent = (error && error.message) || (data && data.error) || "Not saved"; $("#wGo").disabled = false; return; }
      ov.remove(); toast("🔔 You'll be told when " + $("#wR").value + " comes in"); if (done) done(data);
    };
    setTimeout(() => $("#wN").focus(), 50);
  }
  return { dialog, watch };
})();
