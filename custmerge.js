// Customers: rename, merge duplicates, history with undo (Dec 23, 2026). Any rep, for customers they can see.
// Merging moves everything (emails, WhatsApp, email threads, shipments, wants, pipeline, history…) onto the customer you keep;
// the other record is hidden, never deleted, and the merge can be undone from History.
window.CUSTMERGE = (function () {
  const { sb, esc, toast, money } = CRM;
  const nm = (c) => c.company || c.name || c.email || "Customer #" + c.id;
  function modal(html) {
    const ov = document.createElement("div"); ov.className = "ov"; ov.style.zIndex = 95;
    ov.innerHTML = `<div class="drw" style="max-width:720px">${html}</div>`; document.body.appendChild(ov);
    ov.onclick = (e) => { if (e.target === ov || e.target.closest("[data-mx]")) ov.remove(); };
    return ov;
  }

  function rename(c, after) {
    const ov = modal(`<h2>Rename customer</h2><p class="mut">Change how this customer shows up everywhere on the board. The change is saved in the customer's history.</p>
      <label>Contact name</label><input id="rnN" value="${esc(c.name || "")}" style="width:100%">
      <label>Company</label><input id="rnC" value="${esc(c.company || "")}" style="width:100%">
      <div id="rnE" class="mut" style="color:#b91c1c;min-height:18px"></div>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-mx>Cancel</button><button class="btn pri" id="rnGo">Save</button></div>`);
    setTimeout(() => ov.querySelector("#rnN").focus(), 30);
    ov.querySelector("#rnGo").onclick = async () => {
      const { data, error } = await sb.rpc("crm_customer_rename", { p_id: c.id, p_name: ov.querySelector("#rnN").value, p_company: ov.querySelector("#rnC").value });
      if (error || !data || !data.ok) { ov.querySelector("#rnE").textContent = (error && error.message) || (data && data.error) || "Could not save"; return; }
      c.name = ov.querySelector("#rnN").value.trim() || null; c.company = ov.querySelector("#rnC").value.trim() || null;
      ov.remove(); toast("Renamed"); after && after();
    };
  }

  // simple merge: pick the other record, see both side by side, tap Merge
  const card = (x, tag, color) => `<div style="flex:1;min-width:200px;border:2px solid ${color};border-radius:12px;padding:10px">
      <div style="font-size:11px;font-weight:800;color:${color};letter-spacing:.04em">${tag}</div>
      <div style="font-size:16px;font-weight:700;margin-top:2px">${esc(nm(x))}</div>${x.company && x.name && x.company !== x.name ? `<div>${esc(x.name)}</div>` : ""}
      <div class="mut" style="font-size:12px">${esc(x.email || "no email")}</div><div class="mut" style="font-size:12px">${esc(x.phone || "no phone")}</div>
      <div class="mut" style="font-size:12px">${(x.orders_count ?? x.orders ?? 0)} orders${x.has_wa ? " · WhatsApp" : ""}${x.assigned_rep ? " · " + esc(x.assigned_rep) : ""}</div></div>`;
  async function doMerge(keep, other, nameFrom, after, onErr) {
    const useOther = nameFrom === "other";
    const { data, error } = await sb.rpc("crm_customer_merge", { p_keep: keep.id, p_merge: other.id, p_name: useOther ? other.name : null, p_company: useOther ? (other.company || null) : null });
    if (error || !data || !data.ok) { onErr && onErr((error && error.message) || (data && data.error) || "Could not merge"); return false; }
    undoToast(data.log_id, `Merged into ${useOther ? nm(other) : nm(keep)}`, after); after && after(); return true;
  }
  function confirmBox(box, keep, other, after, done) {
    let K = keep, O = other;
    const draw = () => {
      const same = nm(K).trim().toLowerCase() === nm(O).trim().toLowerCase();
      box.innerHTML = `<div style="display:flex;gap:8px;align-items:stretch;flex-wrap:wrap;margin:8px 0">${card(K, "KEEP", "#15803d")}
          <div style="align-self:center;text-align:center"><button class="btn" data-swap title="Swap which one is kept">⇄</button></div>${card(O, "MERGE IN (then hidden)", "#b45309")}</div>
        ${same ? "" : (() => { const real = (x) => /[A-Za-z]{2}/.test(nm(x)); const pickOther = !real(K) && real(O);
          const opt = (v, x, on) => `<label style="display:inline-flex;align-items:center;gap:6px;margin:0 6px 0 0;padding:5px 10px;border:1px solid var(--line,#cbd5e1);border-radius:999px;font-weight:600;font-size:13px;cursor:pointer;width:auto"><input type="radio" name="mgN" value="${v}" ${on ? "checked" : ""} style="width:auto;margin:0"> ${esc(nm(x))}</label>`;
          return `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:13px;margin:4px 0"><span class="mut">Keep the name</span>${opt("keep", K, !pickOther)}${opt("other", O, pickOther)}</div>`; })()}
        <div class="mgE mut" style="color:#b91c1c;min-height:16px;font-size:12px"></div>
        <div class="row" style="justify-content:flex-end;gap:6px"><button class="btn" data-no>Not the same customer</button><button class="btn pri" data-go>Merge</button></div>`;
      box.querySelector("[data-swap]").onclick = () => { [K, O] = [O, K]; draw(); };
      box.querySelector("[data-no]").onclick = async () => { await sb.rpc("crm_mark_not_duplicates", { p_a: K.id, p_b: O.id }); done && done("no"); };
      box.querySelector("[data-go]").onclick = async (e) => {
        e.target.disabled = true; const r = box.querySelector('input[name="mgN"]:checked');
        const ok = await doMerge(K, O, r ? r.value : "keep", after, (m) => { box.querySelector(".mgE").textContent = m; e.target.disabled = false; });
        if (ok) done && done("merged");
      };
    };
    draw();
  }

  function merge(c, after) {
    const ov = modal(`<div class="row" style="justify-content:space-between"><h2 style="margin:0">Merge duplicate</h2><button class="btn" data-mx>Close</button></div>
      <p class="mut" style="margin:4px 0 8px">Pick the other record of <b>${esc(nm(c))}</b>. Everything moves onto one record — you can undo it.</p>
      <input id="mgQ" type="search" placeholder="Search name, company, email or phone" style="width:100%">
      <div id="mgL" style="margin-top:6px"><div class="mut">Looking for duplicates…</div></div><div id="mgPick"></div>`);
    const L = ov.querySelector("#mgL"), P = ov.querySelector("#mgPick");
    const list = async (q) => {
      L.innerHTML = '<div class="mut">Searching…</div>';
      const { data, error } = await sb.rpc("crm_customer_dupes", { p_id: c.id, p_q: q || null });
      if (error) { L.innerHTML = `<div class="mut">${esc(error.message)}</div>`; return; }
      L.innerHTML = (data || []).length ? data.map((o) => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line,#e2e8f0);padding:6px 0;cursor:pointer" data-pick='${esc(JSON.stringify(o))}'>
          <div><b>${esc(nm(o))}</b> <span class="mut" style="font-size:12px">${esc([o.email, o.phone].filter(Boolean).join(" · "))}${o.orders ? " · " + o.orders + " orders" : ""}</div><span class="btn">Select</span></div>`).join("")
        : `<div class="mut">${q ? "No match." : "No likely duplicates — search above."}</div>`;
      L.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => { L.innerHTML = ""; confirmBox(P, c, JSON.parse(b.dataset.pick), after, (how) => { if (how === "merged") ov.remove(); else { P.innerHTML = ""; list(ov.querySelector("#mgQ").value.trim()); } }); });
    };
    let tm; ov.querySelector("#mgQ").oninput = (e) => { clearTimeout(tm); P.innerHTML = ""; tm = setTimeout(() => list(e.target.value.trim()), 300); };
    list("");
  }

  // all likely duplicate pairs (same phone or same name), one tap each
  async function duplicates(after) {
    const ov = modal(`<div class="row" style="justify-content:space-between"><h2 style="margin:0">Find duplicates</h2><button class="btn" data-mx>Close</button></div>
      <p class="mut" style="margin:4px 0 8px">Customers that look like the same person (same phone or same name). The suggested one to keep is on the left — tap ⇄ to swap. Every merge can be undone.</p>
      <div id="dpL"><div class="mut">Looking…</div></div>`);
    const L = ov.querySelector("#dpL");
    const { data, error } = await sb.rpc("crm_duplicate_pairs", { p_limit: 200 });
    if (error) { L.innerHTML = `<div class="mut">${esc(error.message)}</div>`; return; }
    const pairs = (data && data.pairs) || [];
    if (!pairs.length) { L.innerHTML = '<div class="empty">No duplicates found. 🎉</div>'; return; }
    L.innerHTML = `<div class="mut" style="margin-bottom:6px">${Number(data.total).toLocaleString()} possible duplicate pair${data.total === 1 ? "" : "s"}${data.total > pairs.length ? " — showing " + pairs.length + " (merge some and reopen for more)" : ""}</div>` +
      pairs.map((p, i) => `<div style="border-top:1px solid var(--line,#e2e8f0);padding:6px 0" data-i="${i}"><div class="mut" style="font-size:12px">${p.same_phone && p.same_name ? "Same name and phone" : p.same_phone ? "Same phone" : "Same name"}</div><div class="dpBox"></div></div>`).join("");
    pairs.forEach((p, i) => {
      const keep = String(p.keep) === String(p.b.id) ? p.b : p.a, other = keep === p.a ? p.b : p.a;
      const row = L.querySelector(`[data-i="${i}"]`);
      confirmBox(row.querySelector(".dpBox"), keep, other, after, (how) => { row.innerHTML = `<div class="mut" style="padding:6px 0">${how === "merged" ? "✅ Merged" : "Marked as different customers"}</div>`; });
    });
  }
  function undoToast(logId, text, after) {
    const t = document.createElement("div");
    t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 14px;border-radius:10px;z-index:120;display:flex;gap:12px;align-items:center;box-shadow:0 8px 24px rgba(0,0,0,.25)";
    t.innerHTML = `<span>${esc(text)}</span><button class="btn" style="background:#fff">Undo</button>`;
    document.body.appendChild(t); const kill = setTimeout(() => t.remove(), 12000);
    t.querySelector("button").onclick = async () => { clearTimeout(kill); t.remove(); const r = await unmerge(logId); toast(r); after && after(); };
  }
  async function unmerge(logId) {
    const { data, error } = await sb.rpc("crm_customer_unmerge", { p_log_id: logId });
    return error ? error.message : data && data.ok ? `Merge undone — ${data.moved_back} records moved back` : (data && data.error) || "Could not undo";
  }

  async function history(box, c, after) {
    const { data } = await sb.rpc("crm_customer_history", { p_id: c.id });
    if (!data || !data.length) { box.innerHTML = '<span class="mut">No renames or merges yet.</span>'; return; }
    box.innerHTML = data.map((h) => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line,#e2e8f0);padding:5px 0;font-size:13px"><div>
        ${h.action === "merge" ? `🔗 Merged <b>${esc(h.other || "a duplicate")}</b> into this customer${h.moved ? ` <span class="mut">(${h.moved} records)</span>` : ""}` : `✏️ Renamed from <b>${esc((h.before && (h.before.company || h.before.name)) || "—")}</b> to <b>${esc((h.after && (h.after.company || h.after.name)) || "—")}</b>`}
        <div class="mut" style="font-size:12px">${esc(h.by || "")} · ${esc(new Date(h.at).toLocaleString())}${h.undone_at ? " · undone " + esc(new Date(h.undone_at).toLocaleString()) : ""}</div></div>
        ${h.action === "merge" && !h.undone_at ? `<button class="btn" data-undo="${h.id}">Undo merge</button>` : ""}</div>`).join("");
    box.querySelectorAll("[data-undo]").forEach((b) => b.onclick = async () => { if (!confirm("Undo this merge? The other customer comes back as its own record, with everything that was moved.")) return; toast(await unmerge(+b.dataset.undo)); after && after(); });
  }
  return { rename, merge, history, duplicates };
})();
