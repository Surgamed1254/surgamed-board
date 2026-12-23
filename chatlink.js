// chat.html deep links from the board: chat.html?c=<conversation>&d=<YYYY-MM-DD the customer asked>&q=<Ref #>
// Opens that exact conversation (also when it's older than the 500 most recent chats), then scrolls to the customer's
// message that mentions the Ref # (nearest that day) — or to that day — and highlights it.
(function () {
  const P = new URLSearchParams(location.search); const cid = P.get("c"); if (!cid) return;
  const day = P.get("d") || "", rawQ = P.get("q") || "";
  const q = rawQ.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const has = (n) => { try { return typeof eval(n) !== "undefined"; } catch (_e) { return false; } };
  let fetched = false, done = false, jumpedAt = 0, target = null;
  const t0 = Date.now();

  function note(text, tone) {
    const nb = document.createElement("div");
    nb.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9999;font:14px system-ui;max-width:92vw;padding:10px 14px;border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.15);" +
      (tone === "ok" ? "background:#d9fdd3;color:#0b3d1a;border:1px solid #9de0a8" : "background:#fff3cd;color:#664d03;border:1px solid #ffe69c");
    nb.textContent = text; document.body.appendChild(nb); setTimeout(() => nb.remove(), 9000);
  }
  function dayLabelOf(iso) { try { return dayLabel(iso + "T12:00:00"); } catch (_e) { return ""; } }
  function sepOf(bubble) { let el = bubble.closest(".msg"); while (el && (el = el.previousElementSibling)) if (el.classList.contains("daysep")) return el.textContent.trim(); return ""; }
  function highlight(el) {
    el.scrollIntoView({ block: "center" });
    const old = el.style.boxShadow; el.style.transition = "box-shadow .3s, background .3s";
    el.style.boxShadow = "0 0 0 3px #f7b928"; if (el.classList.contains("bubble")) el.style.background = "#fff6b0";
    setTimeout(() => { el.style.boxShadow = old; if (el.classList.contains("bubble")) el.style.background = ""; }, 6000);
  }
  function jump() {
    const box = document.getElementById("msgs"); if (!box) return false;
    const bubbles = [...box.querySelectorAll(".msg .bubble")]; if (!bubbles.length) return false;
    const want = day ? dayLabelOf(day) : "";
    let t = null;
    if (q.length >= 3) {
      const hits = bubbles.filter((b) => norm(b.textContent).includes(q));
      const inc = hits.filter((b) => b.closest(".msg.in"));
      t = (want && (inc.find((b) => sepOf(b) === want) || hits.find((b) => sepOf(b) === want))) || inc[0] || hits[0] || null;
    }
    if (!t && want) { const sep = [...box.querySelectorAll(".daysep")].find((s) => s.textContent.trim() === want); if (sep) t = sep; }
    if (!t) return false;
    target = t; highlight(t); jumpedAt = Date.now(); return true;
  }
  // the chat re-draws now and then (and jumps to the bottom); keep the asked-about message in view for a few seconds
  function wrapRender() {
    if (!has("renderMsgs") || renderMsgs.__wrapped) return;
    const orig = renderMsgs;
    renderMsgs = function () { const r = orig.apply(this, arguments); if (jumpedAt && Date.now() - jumpedAt < 15000) setTimeout(jump, 0); return r; };
    renderMsgs.__wrapped = true;
  }
  function tick() {
    if (done || Date.now() - t0 > 30000) return;
    if (!has("CHATS") || !has("openChat") || !has("rest")) return setTimeout(tick, 300);
    wrapRender();
    const open = has("CUR") && CUR && String(CUR.conversation_id) === String(cid);
    if (!open) {
      if (!Array.isArray(CHATS) || (!CHATS.length && Date.now() - t0 < 8000)) return setTimeout(tick, 300);
      const c = CHATS.find((x) => String(x.conversation_id) === String(cid));
      if (c) { openChat(c); return setTimeout(tick, 400); }
      if (!fetched) {
        fetched = true;
        rest("rpc/wa_chat_by_id?p_conversation_id=" + encodeURIComponent(cid)).then((a) => {
          if (a && a[0]) { CHATS.push(a[0]); openChat(a[0]); setTimeout(tick, 400); }
          else { done = true; note("That WhatsApp conversation isn\u2019t on your WhatsApp line \u2014 it belongs to another rep. Ask them, or search the customer\u2019s name here."); }
        }).catch(() => { done = true; note("Couldn\u2019t open that conversation. Search the customer\u2019s name here."); });
      }
      return;
    }
    if (jump()) {
      done = true;
      const onDay = target && target.classList.contains("daysep");
      note(onDay ? `No message mentions ${rawQ || "the item"} \u2014 jumped to ${dayLabelOf(day)}, the day the customer asked.` : `Customer asked about ${rawQ}${day ? " on " + dayLabelOf(day) : ""} \u2014 highlighted below.`, "ok");
      return;
    }
    const loaded = CUR._msgs && document.querySelector("#msgs .msg");
    if (loaded && Date.now() - t0 > 6000) { done = true; if (q) note(`Opened the chat. No message mentions ${rawQ} \u2014 it may have been in a photo or voice note.`); return; }
    setTimeout(tick, 400);
  }
  setTimeout(tick, 300);
})();
