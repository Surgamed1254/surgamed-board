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
      <div id="upConfirm" style="margin-top:12px"></div>
      <div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn pri" id="upGo">Upload</button></div>
      <div id="upRes"></div>
      <h3>Recent uploads</h3><div id="upJobs" class="mut">Loading…</div></div>`;
    document.body.appendChild(ov); const $ = s => ov.querySelector(s);
    const close = () => { clearInterval(poll); ov.remove(); };
    $("#upX").onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
    $("#upGo").onclick = () => {
      const f = $("#upF").files[0], acc = $("#upA").value;
      if (!f) return toast("Choose the Excel file"); if (!acc) return toast("Pick the account");
      if (f.size > 20 * 1024 * 1024) return toast("The file is larger than 20 MB");
      $("#upConfirm").innerHTML = `<div class="res warn" style="background:#fff4e5;border-radius:10px;padding:12px">Upload <b>${esc(f.name)}</b> to <b>${esc(acc)}</b>? Its rows go live on DotMed now.<div class="row" style="margin-top:8px"><button class="btn acc" id="upYes">Yes, upload</button><button class="btn" id="upNo">Cancel</button></div></div>`;
      $("#upNo").onclick = () => $("#upConfirm").innerHTML = "";
      $("#upYes").onclick = () => go(f, acc, false);
    };
    async function go(f, acc, anyway) {
      $("#upConfirm").innerHTML = ""; $("#upGo").disabled = true; $("#upRes").innerHTML = '<p class="mut">Uploading the file and starting the listing…</p>';
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(f); });
      const d = await call({ op: "upload", filename: f.name, account: acc, b64, upload_anyway: anyway });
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
        <td>${j.total ? `${esc(j.done ?? 0)}/${esc(j.total)} rows · <b>${esc(j.live ?? 0)} live</b>${j.held ? ` · ${esc(j.held)} waiting` : ""}${j.failed ? ` · <span class="late">${esc(j.failed)} failed</span>` : ""}` : ""}</td>
        <td><span class="pill ${j.status === "done" ? "paid" : j.status === "error" ? "due" : ""}">${esc(j.status || "")}</span>${j.error ? `<div class="late" style="font-size:11px">${esc(String(j.error).slice(0, 120))}</div>` : ""}</td></tr>`).join("")}</tbody></table>` : "No uploads yet.";
      clearInterval(poll); if (J.some(j => ["running", "prepared"].includes(j.status))) poll = setInterval(jobs, 10000);
    }
    jobs();
  }
  return { open };
})();
