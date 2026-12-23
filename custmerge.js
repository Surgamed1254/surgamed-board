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

  function merge(c, after) {
    const ov = modal(`<h2>Merge a duplicate into ${esc(nm(c))}</h2>
      <p class="mut">Use this when one customer got split into two records (different email, WhatsApp number, typo in the name…). Everything from the other record moves onto this one. The other record is hidden, not deleted, and you can undo the merge from History.</p>
      <input id="mgQ" type="search" placeholder="Search by name, company, email or phone…" style="width:100%">
      <div class="mut" style="margin:8px 0 4px;font-size:12px" id="mgHint">Possible duplicates</div><div id="mgL"><div class="mut">Looking for duplicates…</div></div>
      <div id="mgPick"></div>
      <div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn" data-mx>Close</button></div>`);
    const L = ov.querySelector("#mgL");
    const list = async (q) => {
      L.innerHTML = '<div class="mut">Searching…</div>';
      const { data, error } = await sb.rpc("crm_customer_dupes", { p_id: c.id, p_q: q || null });
      if (error) { L.innerHTML = `<div class="mut">${esc(error.message)}</div>`; return; }
      ov.querySelector("#mgHint").textContent = q ? "Matches" : "Possible duplicates (same email domain, phone, or a similar name)";
      L.innerHTML = (data || []).length ? data.map((o) => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line,#e2e8f0);padding:6px 0"><div><b>${esc(nm(o))}</b>${o.company && o.name ? ` <span class="mut">${esc(o.name)}</span>` : ""}
          <div class="mut" style="font-size:12px">${esc([o.email, o.phone].filter(Boolean).join(" · "))}${o.orders ? " · " + o.orders + " order" + (o.orders === 1 ? "" : "s") : ""}${o.last_purchase_at ? " · last " + esc(CRM.dshort(o.last_purchase_at)) : ""}${o.emails > 1 ? " · " + o.emails + " emails" : ""}</div></div>
          <button class="btn acc" data-pick='${esc(JSON.stringify(o))}'>Merge this one</button></div>`).join("") : `<div class="mut">${q ? "No customer matches that." : "No likely duplicates found — search above."}</div>`;
      L.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => confirmMerge(JSON.parse(b.dataset.pick)));
    };
    let tm; ov.querySelector("#mgQ").oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => list(e.target.value.trim()), 300); };
    list("");

    function confirmMerge(o) {
      const P = ov.querySelector("#mgPick");
      const cell = (x) => `<div style="flex:1;min-width:220px;border:1px solid var(--line,#e2e8f0);border-radius:10px;padding:8px"><b>${esc(nm(x))}</b>${x.company && x.name ? `<div>${esc(x.name)}</div>` : ""}<div class="mut" style="font-size:12px">${esc(x.email || "no email")}${x.phone ? " · " + esc(x.phone) : ""}</div><div class="mut" style="font-size:12px">${x.orders_count ?? x.orders ?? 0} orders${x.lifetime_spend ? " · " + money(x.lifetime_spend) : ""}</div></div>`;
      P.innerHTML = `<div style="border:2px solid #f59e0b55;border-radius:12px;padding:10px;margin-top:10px"><b>Merge these two?</b>
        <div class="row" style="gap:8px;align-items:stretch;margin:8px 0">${cell(c)}<div style="align-self:center;font-size:20px">⟵</div>${cell(o)}</div>
        <div class="mut" style="font-size:12px;margin-bottom:6px">Everything from <b>${esc(nm(o))}</b> moves onto <b>${esc(nm(c))}</b>.</div>
        <label style="font-size:13px">Name to keep</label>
        <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:13px"><label><input type="radio" name="mgN" value="a" checked> ${esc(nm(c))}</label><label><input type="radio" name="mgN" value="b"> ${esc(nm(o))}</label><label><input type="radio" name="mgN" value="c"> Other: <input id="mgNew" placeholder="Company name" style="width:180px"></label></div>
        <div id="mgE" class="mut" style="color:#b91c1c;min-height:18px"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn" id="mgNo">Not these</button><button class="btn pri" id="mgGo">Merge</button></div></div>`;
      P.scrollIntoView({ behavior: "smooth", block: "nearest" });
      P.querySelector("#mgNo").onclick = () => (P.innerHTML = "");
      P.querySelector("#mgGo").onclick = async () => {
        const pick = P.querySelector('input[name="mgN"]:checked').value;
        const company = pick === "b" ? (o.company || o.name) : pick === "c" ? P.querySelector("#mgNew").value.trim() : null;
        if (pick === "c" && !company) { P.querySelector("#mgE").textContent = "Type the name to keep."; return; }
        P.querySelector("#mgGo").disabled = true;
        const { data, error } = await sb.rpc("crm_customer_merge", { p_keep: c.id, p_merge: o.id, p_name: pick === "b" ? o.name : null, p_company: company });
        if (error || !data || !data.ok) { P.querySelector("#mgE").textContent = (error && error.message) || (data && data.error) || "Could not merge"; P.querySelector("#mgGo").disabled = false; return; }
        ov.remove();
        undoToast(data.log_id, `Merged — ${data.moved} record${data.moved === 1 ? "" : "s"} moved onto ${nm(c)}`, after);
        after && after();
      };
    }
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
  return { rename, merge, history };
})();
