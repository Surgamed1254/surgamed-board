// sharecart.js - share a cart with a customer (link they open without logging in: browse stock, add items, offer a price per item)
// SHARECART.fromCart({name,email,customer_id,items:[{listing_id,qty,price,account}]})  -> creates the shared cart and shows the link
// SHARECART.linkFor(token) -> the customer's URL
window.SHARECART = (() => {
  const sb = CRM.sb, esc = CRM.esc, toast = CRM.toast;
  const BASE = location.origin + location.pathname.replace(/[^/]*$/, "");
  const linkFor = (token) => BASE + "shop.html?c=" + encodeURIComponent(token);
  function box(html) {
    document.getElementById("shOv")?.remove();
    const ov = document.createElement("div"); ov.id = "shOv";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:10050;display:flex;align-items:flex-start;justify-content:center;padding:50px 10px;overflow:auto";
    ov.innerHTML = `<div class="box" style="width:min(560px,100%);padding:16px 18px;margin:0">${html}</div>`;
    ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    document.body.appendChild(ov); return ov;
  }
  function showLink(token, cust, email, repName) {
    const url = linkFor(token);
    const msg = `Hi${cust ? " " + String(cust).split(/\s+/)[0] : ""}, here is your SurgaMed cart: ${url}\nYou can browse our inventory, add items and make an offer on any item, then send it back to me.${repName ? "\n- " + repName : ""}`;
    const ov = box(`<h3 style="margin:0 0 6px">🔗 Cart link for ${esc(cust || email || "the customer")}</h3>
      <div class="mut" style="font-size:13px;margin-bottom:8px">Anyone with this link can open the cart (no login). It works for 30 days. You'll get a WhatsApp when they send it back, and you can review it under <b>Customer carts</b>.</div>
      <input id="shUrl" readonly value="${esc(url)}" style="width:100%;box-sizing:border-box;font-size:13px">
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn acc" id="shCopy">Copy link</button>
        ${email ? `<a class="btn" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Your SurgaMed cart")}&body=${encodeURIComponent(msg)}">✉️ Email it</a>` : ""}
        <a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">💬 WhatsApp it</a>
        <a class="btn" target="_blank" rel="noopener" href="${esc(url)}">Open it</a>
        <a class="btn" href="sharedcarts.html">Customer carts</a>
        <span style="flex:1"></span><button class="btn" id="shX">Close</button></div>`);
    ov.querySelector("#shCopy").onclick = async () => { try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch (_e) { ov.querySelector("#shUrl").select(); document.execCommand("copy"); toast("Link copied"); } };
    ov.querySelector("#shX").onclick = () => ov.remove();
  }
  function fromCart(c) {
    const ok = (c.items || []).filter((i) => i.account !== "Medstock"), med = (c.items || []).length - ok.length;
    const ov = box(`<h3 style="margin:0 0 6px">🔗 Share this cart with the customer</h3>
      <div class="mut" style="font-size:13px;margin-bottom:8px">They get a link to see ${ok.length ? "these " + ok.length + " item" + (ok.length === 1 ? "" : "s") + " (at your prices)" : "an empty cart"}, browse our SurgaMed and ShortDated stock at DotMed prices, add items, offer a price on any item, and send it back to you. Items they add get a soft hold.${med ? `<br><b>${med} Medstock item${med === 1 ? "" : "s"} won't be included</b> — customers only see SurgaMed and ShortDated stock.` : ""}</div>
      <label style="display:block;font-size:12px;font-weight:700;margin:6px 0 3px">Customer name</label><input id="shN" value="${esc(c.name || "")}" style="width:100%;box-sizing:border-box">
      <label style="display:block;font-size:12px;font-weight:700;margin:6px 0 3px">Customer email</label><input id="shE" value="${esc(c.email || "")}" style="width:100%;box-sizing:border-box">
      <label style="display:block;font-size:12px;font-weight:700;margin:6px 0 3px">Title (optional, the customer sees it)</label><input id="shT" placeholder="e.g. Ethicon staplers for Dr. Lee" style="width:100%;box-sizing:border-box">
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="shX">Cancel</button><button class="btn acc" id="shGo">Create link</button></div>`);
    ov.querySelector("#shX").onclick = () => ov.remove();
    ov.querySelector("#shGo").onclick = async () => {
      const n = ov.querySelector("#shN").value.trim(), e = ov.querySelector("#shE").value.trim();
      if (!n && !e) return toast("Enter the customer's name or email");
      const b = ov.querySelector("#shGo"); b.disabled = true;
      const { data, error } = await sb.rpc("crm_shared_cart_create", { p_customer_name: n, p_customer_email: e, p_customer_id: c.customer_id || null, p_title: ov.querySelector("#shT").value.trim() || null,
        p_items: ok.map((i) => ({ listing_id: String(i.listing_id), qty: i.qty, price: i.price })) });
      if (error || !data || !data.ok) { b.disabled = false; return toast((error && error.message) || (data && data.error) || "Couldn't create the link"); }
      if (c.board_cart_id) await sb.rpc("crm_shared_cart_link_board", { p_token: data.token, p_board_cart_id: String(c.board_cart_id) }); // customer changes flow back into this cart
      if (data.skipped) toast(data.skipped + " item(s) were no longer in stock and were left out");
      showLink(data.token, n, e, (CRM.U && CRM.U.MYREP && CRM.U.MYREP.name) || "");
    };
  }
  return { fromCart, showLink, linkFor };
})();
