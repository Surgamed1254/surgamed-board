/* SurgaMed board — the WhatsApp CRM Assistant inside the board (Dec 22, 2026).
   Talks to the Assistant's web chat (wa-bot /chat) with the rep's board sign-in: same assistant, tools and permissions as on WhatsApp.
   After every answer the page reloads its data, so whatever the Assistant did (invoice, upload, hold, lead) shows up in its tab. */
window.ASSIST = (function () {
  const { sb, esc } = CRM;
  const URL_CHAT = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/wa-bot/chat";
  const APIKEY = "sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  let loaded = false, busy = false;
  const css = document.createElement("style");
  css.textContent = `#asBtn{position:fixed;left:18px;bottom:18px;z-index:40;background:#1f4e78;color:#fff;border:0;border-radius:999px;padding:13px 20px;font-weight:700;font-size:15px;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer}
  #asPanel{position:fixed;left:18px;bottom:76px;z-index:45;width:min(440px,calc(100vw - 36px));height:min(620px,calc(100vh - 110px));background:#fff;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.3);display:none;flex-direction:column;overflow:hidden}
  #asPanel.open{display:flex}#asHead{background:#1f4e78;color:#fff;padding:10px 14px;display:flex;align-items:center;gap:8px}#asHead b{flex:1}
  #asHead button{background:rgba(255,255,255,.18);color:#fff;border:0;border-radius:8px;padding:4px 10px;cursor:pointer}
  #asLog{flex:1;overflow:auto;padding:12px;background:#f4f6f9}.am{max-width:88%;margin:6px 0;padding:8px 11px;border-radius:12px;font-size:14px;line-height:1.4;white-space:pre-wrap;word-break:break-word}
  .am.me{margin-left:auto;background:#1f4e78;color:#fff;border-bottom-right-radius:4px}.am.bot{background:#fff;border:1px solid #e2e8f0;border-bottom-left-radius:4px}.am a{color:inherit;text-decoration:underline}
  .am.wait{color:#64748b;font-style:italic}#asForm{display:flex;gap:6px;padding:10px;border-top:1px solid #e2e8f0}#asForm textarea{flex:1;resize:none;height:56px;padding:8px;border:1px solid #cbd5e1;border-radius:8px;font:14px Arial,sans-serif}
  #asForm button{background:#d6127e;color:#fff;border:0;border-radius:8px;padding:0 16px;font-weight:700;cursor:pointer}.asHint{font-size:11px;color:#64748b;padding:0 12px 8px}
  @media(max-width:700px){#asBtn{padding:11px 16px;font-size:14px;left:12px;bottom:calc(12px + env(safe-area-inset-bottom))}#asPanel{left:0;right:0;top:0;bottom:0;width:100%;height:100%;height:100dvh;border-radius:0;z-index:70}#asPanel textarea,#asPanel input{font-size:16px}}`;
  document.head.appendChild(css);
  const btn = document.createElement("button"); btn.id = "asBtn"; btn.textContent = "💬 Assistant"; document.body.appendChild(btn);
  const panel = document.createElement("div"); panel.id = "asPanel";
  panel.innerHTML = `<div id="asHead"><b>SurgaMed Assistant</b><button id="asClose" aria-label="Close">✕</button></div><div id="asLog"><div class="am bot wait">Loading…</div></div>
    <form id="asForm"><textarea id="asIn" placeholder="Ask anything you'd ask on WhatsApp — find stock, build or change an invoice, mark one paid…"></textarea><button>Send</button></form>
    <div class="asHint">Same assistant as WhatsApp. What it does shows up in the matching tab here (invoices, inventory, pipeline).</div>`;
  document.body.appendChild(panel);
  const log = panel.querySelector("#asLog"), input = panel.querySelector("#asIn");
  const linkify = t => esc(t).replace(/https:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  function add(role, text) { const d = document.createElement("div"); d.className = "am " + role; d.innerHTML = role === "wait" ? esc(text) : linkify(text); if (role === "wait") d.className = "am bot wait"; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  async function call(body) {
    const { data: { session } } = await sb.auth.getSession(); if (!session) throw new Error("Your sign-in expired — reload the page.");
    const r = await fetch(URL_CHAT, { method: "POST", headers: { "content-type": "application/json", apikey: APIKEY, Authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "The assistant answered HTTP " + r.status); return j;
  }
  async function load() {
    if (loaded) return; loaded = true;
    try { const j = await call({ load: true }); log.innerHTML = ""; const items = (j.log || []).slice(-30);
      if (!items.length) add("bot", "Hi" + (j.me ? " " + String(j.me).split(" ")[0] : "") + "! I'm the same assistant you use on WhatsApp. What do you need?");
      for (const m of items) add(m.role === "user" ? "me" : "bot", m.body || ""); }
    catch (e) { log.innerHTML = ""; add("bot", "⚠️ " + e.message); loaded = false; }
  }
  async function send(text) {
    text = String(text || "").trim(); if (!text || busy) return; busy = true; input.value = "";
    add("me", text); const w = add("wait", "Working on it…");
    try { const j = await call({ text }); w.remove(); add("bot", j.reply || "(no answer)"); }
    catch (e) { w.remove(); add("bot", "⚠️ " + e.message); }
    busy = false; window.dispatchEvent(new Event("crm-refresh"));
  }
  function open(prefill, autoSend) {
    panel.classList.add("open"); load();
    if (prefill) { if (autoSend) send(prefill); else { input.value = prefill; input.focus(); input.setSelectionRange(input.value.length, input.value.length); } }
    else input.focus();
  }
  btn.onclick = () => panel.classList.contains("open") ? panel.classList.remove("open") : open();
  panel.querySelector("#asClose").onclick = () => panel.classList.remove("open");
  panel.querySelector("#asForm").onsubmit = e => { e.preventDefault(); send(input.value); };
  input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input.value); } });
  return { open, send };
})();
