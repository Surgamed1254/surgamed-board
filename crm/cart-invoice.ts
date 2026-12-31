// cart-invoice v1.4 (12/31/26): op shop_checkout {token, email, ship_to, dry_run?} - customer checkout from a shared cart link (shop.html): no offers pending,
//   accepted offer or list price, estimated shipping (shop_ship_estimate), invoice numbered with the sharing rep's initials, sent to the customer, rep gets a WhatsApp.
// cart-invoice v1.3 (12/28/26): bill_to {name, company, address_line_1/2, city, state, postal_code, country_code} goes on the invoice as the bill-to address.
// cart-invoice v1.2 (12/17/26, Meir): cart holds (inventory_holds) - stock another rep holds can't be invoiced; the cart's own holds
//   stay until the invoice is sent or its draft is deleted.
// cart-invoice v1.1 (12/17/26, Meir): every line must carry a unit of measure.
// cart-invoice v1 (12/17/26, Meir): PayPal invoices from the board's Inventory cart (inventory.html).
// Same rules as the WhatsApp Assistant (wa-bot v152): house invoice number + rep initials, lines carry mfg/REF,
// "(x)" on SurgaMed lines, the expiration date on ShortDated lines, unit of measure ("- Box of 20"), "Listing # id";
// every line is linked in invoice_links so stock comes off DotMed when the invoice is sent; invoice_stock_claim
// blocks a send when someone else already took the stock. Caller must be signed in with a @surgamed.com rep account.
// ops: create {customer_email, customer_name?, items:[{listing_id, qty, unit_price, uom?}], shipping?, discount?, note?, bill_to?, ship_to?, send?, dry_run?}
//      send {invoice_id}   cancel {invoice_id} (drafts only)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const PP = "https://api-m.paypal.com";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info", "access-control-allow-methods": "POST, OPTIONS" };
const J = (o: any, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...CORS } });
const INIT: Record<string, string> = { deysi: "DC", jennifer: "JL", mirian: "MA", meir: "MW", tehila: "TC", steven: "SG", jay: "JF", jack: "JK" };
const UW: Record<string, string> = { BX: "Box", BOX: "Box", CS: "Case", CASE: "Case", PK: "Pack", PACK: "Pack", PKG: "Pack", EA: "Each", EACH: "Each", BG: "Bag", BAG: "Bag", KT: "Kit", KIT: "Kit", PR: "Pair", RL: "Roll", CT: "Carton", DZ: "Dozen" };
// same unit clean-up as the board pages: BOX /1 -> BX/1, 10/Box -> BX/10, Each/1 -> EA, CASE/25 -> CS/25
function uomNorm(raw: any) { let s = String(raw || "").toUpperCase().replace(/\s+/g, ""); if (!s || s === "-" || s === "/-") return "";
  s = s.replace(/OPENBOX|OPENBX/, "OPENBX").replace(/BOX/g, "BX").replace(/EACH/g, "EA").replace(/CASE/g, "CS").replace(/PACK|PKG/g, "PK");
  const m = s.match(/^(\d+)\/(BX|EA|CS|PK)$/); if (m) s = m[2] + "/" + m[1];
  return s.replace(/\/-$/, "").replace(/^(BX|CS|PK)(\d+)$/, "$1/$2").replace(/^EA(\/1){1,2}$/, "EA"); }
const nk = (x: any) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

async function ppToken() { const e = Deno.env.get("PAYPAL_CLIENT_ID"), t = Deno.env.get("PAYPAL_SECRET"); if (!e || !t) return null; const r = await fetch(PP + "/v1/oauth2/token", { method: "POST", headers: { Authorization: "Basic " + btoa(e + ":" + t), "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" }); const j = await r.json().catch(() => ({})); return j.access_token ?? null; }
function dmAuth(account: string) { if (/surga/i.test(account)) { const k = (Deno.env.get("DOTMED_KEY_SURGAMED") || "").trim(), e = (Deno.env.get("DOTMED_EMAIL_SURGAMED") || "").trim(); return k && e ? k + ":" + e : null; } const k = (Deno.env.get("DOTMED_KEY_SHORTDATED") || "").trim(), e = (Deno.env.get("DOTMED_EMAIL_SHORTDATED") || "").trim(); return k && e ? k + ":" + e : null; }

// next house invoice number (one sequence across all reps) + the rep's initials — same as wa-bot lt()
async function nextNumber(initials: string) {
  const seen: string[] = [];
  const { data: a } = await sb.from("purchases").select("invoice").not("invoice", "is", null).order("order_date", { ascending: false }).limit(400);
  for (const x of a ?? []) seen.push(String(x.invoice ?? ""));
  const { data: b } = await sb.from("sent_invoices").select("invoice_number").order("sent_at", { ascending: false, nullsFirst: false }).limit(200);
  for (const x of b ?? []) seen.push(String(x.invoice_number ?? ""));
  let n = 0, len = 7;
  for (const v of seen) { const m = v.match(/^(\d+)[A-Za-z]{2}$/); if (m) { const u = Number(m[1]); if (u > n) { n = u; len = m[1].length; } } }
  return n ? String(n + 1).padStart(len, "0") + initials : "";
}

// invoice line text — same rules as wa-bot __invLine for a line sold from a listing
function lineName(l: any) {
  const ref = String(l.model || l.sku || "").replace(/\s+/g, " ").trim();
  const nm = String(l.name || "").replace(/\s+/g, " ").trim();
  let name = nm;
  if (ref && nm && !nk(nm).includes(nk(ref))) name = ref + " - " + nm; else if (!nm) name = ref;
  const mf = String(l.mfg || "").replace(/\s+/g, " ").trim();
  if (mf && !/^(n\/?a|none|unknown|other|unbranded|generic|various|misc\.?)$/i.test(mf) && !nk(name).includes(nk(mf))) name = mf + " " + name;
  name = name.slice(0, 190);
  if (l.account === "SurgaMed") {
    if (!/\(\s*x\s*\)/i.test(name)) { let at = -1; if (mf && name.toLowerCase().startsWith(mf.toLowerCase())) at = mf.length; else { const sp = name.indexOf(" "); if (sp > 0 && /^[A-Za-z&.'\-]+$/.test(name.slice(0, sp))) at = sp; } name = (at > 0 ? name.slice(0, at) + " (x)" + name.slice(at) : "(x) " + name).slice(0, 190); }
  } else if (l.exp_date && !/^2099/.test(String(l.exp_date))) {
    const m = String(l.exp_date).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m && !/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b20\d{2}-\d{2}-\d{2}\b/.test(name)) { const tail = " (" + m[2] + "/" + m[3] + "/" + m[1] + ")"; name = name.slice(0, 190 - tail.length) + tail; }
  }
  const u = String(l.uom ?? "").replace(/\s+/g, "").toUpperCase();
  if (u && !/\b(bx|box|cs|case|pk|caja)\s*(of|\/|de|x)?\s*\d+\b|\bbox of\b|\b(ea|each)\b|\b\d+\s*(pc|pcs|ea)\b/i.test(name)) {
    const m = u.match(/^([A-Z]+)\/?(\d+)?$/);
    if (m) { const w = UW[m[1]] ?? m[1]; const t = " - " + (w === "Each" ? "Each" : (m[2] ? w + " of " + m[2] : w)); name = name.slice(0, 190 - t.length) + t; }
  }
  return name;
}

function shipInfo(a: any) {
  if (!a) return null; const l1 = String(a.address_line_1 ?? "").trim(); const cc = String(a.country_code ?? "US").trim().toUpperCase().slice(0, 2);
  if (!l1 || !/^[A-Z]{2}$/.test(cc)) return null; const nm = String(a.name ?? "").replace(/\s+/g, " ").trim();
  const o: any = { address: { address_line_1: l1.slice(0, 100), country_code: cc } };
  if (String(a.address_line_2 ?? "").trim()) o.address.address_line_2 = String(a.address_line_2).trim().slice(0, 100);
  if (String(a.city ?? "").trim()) o.address.admin_area_2 = String(a.city).trim().slice(0, 100);
  if (String(a.state ?? "").trim()) o.address.admin_area_1 = String(a.state).trim().slice(0, 100);
  if (String(a.postal_code ?? "").trim()) o.address.postal_code = String(a.postal_code).trim().slice(0, 20);
  if (nm) o.name = { given_name: nm.split(" ")[0].slice(0, 100), surname: nm.split(" ").slice(1).join(" ").slice(0, 100) || " " };
  if (String(a.company ?? "").trim()) o.business_name = String(a.company).trim().slice(0, 200);
  return o;
}

// take linked stock off DotMed for a sent invoice — same as wa-bot __applyLinks / pp-invoice-link applyLink
async function applyLinks(invoiceId: string) {
  const out: string[] = [];
  const { data: lks } = await sb.from("invoice_links").select("*").eq("invoice_id", invoiceId).eq("status", "pending");
  for (const L of lks ?? []) {
    const { data: claim } = await sb.from("invoice_links").update({ status: "applying" }).eq("id", L.id).eq("status", "pending").select("id"); if (!claim?.length) continue;
    const auth = dmAuth(String(L.account ?? "SurgaMed")); if (!auth) { await sb.from("invoice_links").update({ status: "failed", detail: "no API key" }).eq("id", L.id); out.push("#" + L.listing_id + ": no DotMed key - take it off by hand"); continue; }
    const { data: cur } = await sb.from("listings").select("quantity,in_stock,name").eq("id", String(L.listing_id)).maybeSingle();
    const have = Number(cur?.quantity ?? 0), take = Math.max(1, Number(L.qty ?? 1)), left = have - take, del = left <= 0;
    if (!cur || !cur.in_stock || have <= 0) { await sb.from("invoice_links").update({ status: "failed", detail: "no stock left - already sold" }).eq("id", L.id); out.push("OVERSOLD: #" + L.listing_id + " had no stock left"); continue; }
    const body = del ? { listings: { listing: [{ id: Number(L.listing_id), delete: "yes" }] } } : { listings: { listing: [{ id: Number(L.listing_id), quantity: left }] } };
    let ok = false; for (let i = 0; i < 3 && !ok; i++) { try { const r = await fetch("https://api.dotmed.com/ajax/requests/api/v2/update_small.json", { method: "POST", headers: { "X-DOTMED-AUTH": auth, "content-type": "application/json" }, body: JSON.stringify(body) }); const d: any = await r.json().catch(() => ({})); if (Number(d?.updated ?? 0) >= 1) ok = true; } catch (_e) { /* retry */ } if (!ok) await new Promise((res) => setTimeout(res, 2500)); }
    if (!ok) { await sb.from("invoice_links").update({ status: "failed", detail: "dotmed update failed" }).eq("id", L.id); out.push("#" + L.listing_id + ": DotMed update FAILED - take it off by hand"); continue; }
    const act = del ? "deleted (sold out)" : "qty " + have + " → " + left;
    if (del) await sb.from("listings").update({ in_stock: false, status: "deleted", quantity: 0, updated_at: new Date().toISOString() }).eq("id", String(L.listing_id));
    else await sb.from("listings").update({ quantity: left, updated_at: new Date().toISOString() }).eq("id", String(L.listing_id));
    try { await sb.from("dotmed_delete_queue").insert({ listing_id: String(L.listing_id), account: L.account, name: String(cur?.name ?? L.model ?? "").slice(0, 120), model: L.model, action: del ? "delete" : "reduce", qty_sold: take, new_qty: Math.max(0, left), requested_by: String(L.rep ?? "") + " via invoice " + String(L.invoice_number ?? invoiceId), via: "invoice", customer: String(L.customer_email ?? ""), status: "done", note: "auto stock update on invoice send (board cart)", done_at: new Date().toISOString() }); } catch (_e) { /* log only */ }
    await sb.from("invoice_links").update({ status: "done", detail: act, done_at: new Date().toISOString() }).eq("id", L.id);
    out.push(L.account + " #" + L.listing_id + " " + act);
  }
  return out;
}

async function releaseHolds(email: string, cartId: string) { if (cartId) await sb.from("inventory_holds").delete().eq("rep_email", email).eq("cart_id", cartId); }

async function sendInvoice(tok: string, rep: any, invoiceId: string, customerEmail: string) {
  const H = { Authorization: "Bearer " + tok, "content-type": "application/json" };
  const { data: clm } = await sb.rpc("invoice_stock_claim", { p_invoice_id: invoiceId });
  if (clm && clm.ok === false) return { ok: false, conflicts: clm.conflicts };
  const f = await fetch(PP + "/v2/invoicing/invoices/" + encodeURIComponent(invoiceId) + "/send", { method: "POST", headers: H, body: JSON.stringify({ send_to_invoicer: false }) });
  if (!(f.ok || f.status === 202)) { await sb.rpc("invoice_stock_release", { p_invoice_id: invoiceId }); const t = await f.text(); return { ok: false, error: "PayPal send failed: HTTP " + f.status + " " + t.slice(0, 200) }; }
  const g = await fetch(PP + "/v2/invoicing/invoices/" + encodeURIComponent(invoiceId), { headers: H }); const inv: any = await g.json().catch(() => ({}));
  const num = String(inv?.detail?.invoice_number ?? ""), link = inv?.detail?.metadata?.recipient_view_url ?? null;
  await sb.from("sent_invoices").upsert({ invoice_id: invoiceId, invoice_number: num, rep_name: rep.name, rep_phone: String(rep.phone ?? "").replace(/\D/g, "") || null, customer_email: customerEmail || null, amount: inv?.amount?.value ? Number(inv.amount.value) : null, currency: inv?.amount?.currency_code ?? "USD", status: "SENT", sent_at: new Date().toISOString() }, { onConflict: "invoice_id" });
  const stock = await applyLinks(invoiceId);
  return { ok: true, invoice_number: num, payer_link: link, stock };
}


// ---- customer checkout from a shared cart link (no sign-in; the cart token is the key) ----
async function shopCheckout(b: any) {
  const token = String(b.token ?? ""); if (token.length < 24) return J({ ok: false, error: "This cart link is not valid." }, 400);
  const { data: c } = await sb.from("crm_shared_carts").select("*").eq("token", token).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!c) return J({ ok: false, error: "This cart link is not valid or has expired." }, 404);
  if (c.checked_out_at) return J({ ok: false, already: true, invoice_number: c.invoice_number, error: "This cart was already checked out" + (c.invoice_number ? " - invoice #" + c.invoice_number + " was emailed to you." : ".") });
  const email = String(b.email ?? c.customer_email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return J({ ok: false, error: "Enter the email address the PayPal invoice should go to." }, 400);
  const st = b.ship_to ?? {}; const cc = String(st.country_code ?? "US").trim().toUpperCase().slice(0, 2) || "US";
  const si = shipInfo({ ...st, country_code: cc });
  if (!si || !String(st.city ?? "").trim() || !String(st.postal_code ?? "").trim() || !String(st.name ?? "").trim()) return J({ ok: false, error: "Enter the full shipping address (name, street, city, ZIP)." }, 400);
  const { data: q } = await sb.rpc("shop_quote", { p_token: token, p_country: cc });
  if (!q?.ok) return J({ ok: false, error: q?.error ?? "Could not price the cart." }, 400);
  if (!q.can_checkout) return J({ ok: false, error: q.reason === "offers" ? "Your SurgaMed rep still has to answer your price offers." : q.reason === "unavailable" ? "Some items are no longer available in that quantity." : q.reason === "closed" ? "This cart is closed." : "The cart is empty." }, 400);
  const { data: rep } = await sb.from("reps").select("id,name,phone,email").is("deleted_at", null).ilike("email", String(c.rep_email ?? "")).maybeSingle();
  if (!rep) return J({ ok: false, error: "This cart's rep is not set up for invoicing. Please send the cart back to your rep instead." }, 400);
  const first = String(rep.name).split(/\s+/)[0].toLowerCase();
  const initials = INIT[first] ?? (String(rep.name).split(/\s+/).filter(Boolean).map((w: string) => w[0]).join("").toUpperCase() + "XX").slice(0, 2);
  const { data: its } = await sb.from("crm_shared_cart_items").select("listing_id,qty,list_price,offer_price,rep_status").eq("cart_id", c.id);
  const { data: rows } = await sb.from("listings").select("id,account,name,mfg,model,sku,exp_date,quantity,price,uom,in_stock,status").in("id", (its ?? []).map((x: any) => String(x.listing_id)));
  const lines: any[] = [], links: any[] = [], problems: string[] = [];
  for (const it of its ?? []) {
    const l = (rows ?? []).find((r: any) => String(r.id) === String(it.listing_id)); const qty = Math.floor(Number(it.qty));
    if (!l || !l.in_stock || l.status !== "running" || !["SurgaMed", "ShortDated Surgical"].includes(l.account) || qty > Number(l.quantity ?? 0) || !(qty >= 1)) { problems.push((l?.model || l?.name || "Listing #" + it.listing_id) + " is no longer available in that quantity."); continue; }
    const price = it.rep_status === "accepted" && it.offer_price != null ? Number(it.offer_price) : Number(it.list_price ?? l.price ?? 0);
    const uomUse = uomNorm(l.uom) || "EA";
    lines.push({ name: lineName({ ...l, uom: uomUse }), description: "Listing # " + l.id, quantity: String(qty), unit_amount: { currency_code: "USD", value: price.toFixed(2) } });
    links.push({ listing_id: String(l.id), account: l.account, qty, model: l.model || l.sku || null });
  }
  if (problems.length || !lines.length) return J({ ok: false, problems, error: problems[0] ?? "The cart is empty." }, 400);
  const ship = Number(q.shipping) || 0;
  const note = "Thank you for your order! Shipping on this invoice is an estimate. If the actual shipping costs more, your SurgaMed rep " + rep.name.split(/\s+/)[0] + " will contact you before your order ships.";
  let number = await nextNumber(initials);
  const nm = String(st.name).trim();
  const draft: any = {
    detail: { currency_code: "USD", ...(number ? { invoice_number: number } : {}), note, memo: "Customer checkout from shared cart #" + c.id },
    primary_recipients: [{ billing_info: { email_address: email, name: { given_name: nm.split(" ")[0].slice(0, 60), surname: nm.split(" ").slice(1).join(" ").slice(0, 60) || " " }, ...(si.business_name ? { business_name: si.business_name } : {}), address: si.address }, shipping_info: si }],
    items: lines,
    ...(ship ? { amount: { breakdown: { shipping: { amount: { currency_code: "USD", value: ship.toFixed(2) } } } } } : {}),
  };
  if (b.dry_run) return J({ ok: true, dry_run: true, rep: rep.name, invoice_number: number, quote: q, draft });
  // lock the cart so a double tap can't make two invoices
  const { data: lk } = await sb.from("crm_shared_carts").update({ checked_out_at: new Date().toISOString() }).eq("id", c.id).is("checked_out_at", null).select("id");
  if (!lk?.length) return J({ ok: false, already: true, error: "This cart is already being checked out." });
  const unlock = async () => { await sb.from("crm_shared_carts").update({ checked_out_at: null }).eq("id", c.id); };
  const tok = await ppToken(); if (!tok) { await unlock(); return J({ ok: false, error: "Online checkout is not available right now. Please send the cart back to your rep." }, 500); }
  const H = { Authorization: "Bearer " + tok, "content-type": "application/json" };
  const mk = async () => { const r = await fetch(PP + "/v2/invoicing/invoices", { method: "POST", headers: H, body: JSON.stringify(draft) }); return [r, await r.json().catch(() => ({}))] as const; };
  let [r, y]: any = await mk();
  for (let k = 0; k < 8 && !r.ok && r.status !== 403 && /DUPLICATE|invoice_number/i.test(JSON.stringify(y)); k++) {
    const m = String(number).match(/^(\d+)([A-Za-z]{2})$/); if (!m) break;
    number = String(Number(m[1]) + 1).padStart(m[1].length, "0") + m[2]; draft.detail.invoice_number = number; [r, y] = await mk();
  }
  if (!r.ok) { await unlock(); return J({ ok: false, error: "Checkout failed (PayPal " + r.status + "). Please send the cart back to your rep instead." }, 502); }
  const invoiceId = String(y?.id ?? String(y?.href ?? "").split("/").pop() ?? "");
  await sb.from("invoice_links").insert(links.map((x) => ({ ...x, invoice_id: invoiceId, invoice_number: number || null, rep: rep.name, customer_email: email, status: "pending" })));
  const s: any = await sendInvoice(tok, rep, invoiceId, email);
  if (!s.ok) {
    await fetch(PP + "/v2/invoicing/invoices/" + encodeURIComponent(invoiceId), { method: "DELETE", headers: H }).catch(() => null);
    await sb.from("invoice_links").delete().eq("invoice_id", invoiceId).eq("status", "pending"); await unlock();
    return J({ ok: false, error: s.conflicts ? "Some items were just sold to someone else. Please send the cart back to your rep." : "Checkout failed. Please send the cart back to your rep instead." }, 409);
  }
  await sb.from("crm_shared_carts").update({ invoice_number: s.invoice_number || number, invoice_id: invoiceId, status: "closed", customer_email: c.customer_email ?? email, updated_at: new Date().toISOString(), last_customer_at: new Date().toISOString() }).eq("id", c.id);
  await sb.from("crm_soft_holds").delete().eq("note", "shared cart #" + c.id);
  const total = Number(q.subtotal) + ship;
  await sb.rpc("crm_notify_rep", { p_phone: c.rep_phone ?? rep.phone ?? "", p_text: "💳 " + (c.customer_name || email) + " checked out their shared cart #" + c.id + ": PayPal invoice #" + (s.invoice_number || number) + " sent to " + email + " for $" + total.toFixed(2) + " (incl. $" + ship.toFixed(2) + " estimated shipping). Ship to: " + [st.name, st.company, st.address_line_1, st.city, st.state, st.postal_code, cc].filter(Boolean).join(", ") });
  return J({ ok: true, invoice_number: s.invoice_number || number, payer_link: s.payer_link, total });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return J({ error: "POST only" }, 405);
  const b = await req.json().catch(() => ({}));
  if (b?.op === "shop_checkout") return shopCheckout(b);
  // who is calling: a signed-in @surgamed.com rep
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await sb.auth.getUser(jwt);
  const email = String(u?.user?.email ?? "").toLowerCase();
  if (!email.endsWith("@surgamed.com")) return J({ error: "Sign in with your SurgaMed account." }, 401);
  const { data: rep } = await sb.from("reps").select("id,name,phone,email").is("deleted_at", null).ilike("email", email).maybeSingle();
  if (!rep) return J({ error: "Your account is not set up as a rep on the board." }, 403);
  const first = String(rep.name).split(/\s+/)[0].toLowerCase();
  const initials = INIT[first] ?? (String(rep.name).split(/\s+/).filter(Boolean).map((w: string) => w[0]).join("").toUpperCase() + "XX").slice(0, 2);

  const op = String(b.op ?? "create");
  const tok = b.dry_run ? "dry" : await ppToken(); if (!tok) return J({ error: "PayPal API credentials are not configured." }, 500);
  const H = { Authorization: "Bearer " + tok, "content-type": "application/json" };

  if (op === "send" || op === "cancel") {
    const id = String(b.invoice_id ?? ""); if (!/^INV2-/.test(id)) return J({ error: "invoice_id needed" }, 400);
    const { data: lk } = await sb.from("invoice_links").select("rep,customer_email").eq("invoice_id", id).limit(1);
    if (!lk?.length || lk[0].rep !== rep.name) return J({ error: "That draft was not created by you from the board." }, 403);
    const cartId = String(b.cart_id ?? "");
    if (op === "send") { const r = await sendInvoice(tok, rep, id, String(lk[0].customer_email ?? "")); if (r.ok) await releaseHolds(email, cartId); return J(r); }
    const f = await fetch(PP + "/v2/invoicing/invoices/" + encodeURIComponent(id), { method: "DELETE", headers: H });
    if (f.status === 204) { await sb.from("invoice_links").delete().eq("invoice_id", id).eq("status", "pending"); await releaseHolds(email, cartId); return J({ ok: true }); }
    return J({ ok: false, error: "Only drafts can be deleted here (HTTP " + f.status + ")." });
  }

  // ---- create ----
  const cust = String(b.customer_email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cust)) return J({ error: "Enter the customer's email." }, 400);
  const items = Array.isArray(b.items) ? b.items.slice(0, 100) : [];
  if (!items.length) return J({ error: "The cart is empty." }, 400);
  const ids = [...new Set(items.map((x: any) => String(x.listing_id ?? "").replace(/\D/g, "")).filter(Boolean))];
  const { data: rows } = await sb.from("listings").select("id,account,name,mfg,model,sku,exp_date,quantity,price,uom,in_stock,status").in("id", ids);
  const cartId = String(b.cart_id ?? "");
  const { data: hl } = await sb.from("inventory_holds").select("listing_id,qty,rep_name,rep_email,cart_id,customer").in("listing_id", ids).gt("expires_at", new Date().toISOString());
  const problems: string[] = []; const lines: any[] = []; const links: any[] = [];
  for (const it of items) {
    const id = String(it.listing_id ?? "").replace(/\D/g, ""); const l = (rows ?? []).find((r: any) => String(r.id) === id);
    const qty = Math.floor(Number(it.qty)); const price = Number(it.unit_price);
    if (!l) { problems.push("Listing #" + id + " was not found."); continue; }
    if (!["SurgaMed", "ShortDated Surgical"].includes(l.account)) { problems.push("Listing #" + id + " is not SurgaMed or ShortDated stock."); continue; }
    if (!l.in_stock || l.status !== "running") { problems.push("Listing #" + id + " (" + (l.model || l.name) + ") is no longer in stock."); continue; }
    if (!(qty >= 1)) { problems.push("Listing #" + id + ": quantity must be at least 1."); continue; }
    if (qty > Number(l.quantity ?? 0)) { problems.push("Listing #" + id + " (" + (l.model || l.name) + "): only " + l.quantity + " in stock, cart has " + qty + "."); continue; }
    const others = (hl ?? []).filter((h: any) => h.listing_id === id && !(h.rep_email === email && h.cart_id === cartId));
    const held = others.reduce((t: number, h: any) => t + Number(h.qty || 0), 0);
    if (qty > Number(l.quantity ?? 0) - held) { problems.push("Listing #" + id + " (" + (l.model || l.name) + "): only " + Math.max(0, Number(l.quantity ?? 0) - held) + " free - on hold by " + others.map((h: any) => h.qty + " for " + h.rep_name + (h.customer ? " (" + h.customer + ")" : "")).join(", ") + "."); continue; }
    if (!(price >= 0) || isNaN(price)) { problems.push("Listing #" + id + ": enter a price."); continue; }
    // a unit of measure is required on every line: the listing's, or the one the rep picked in the cart when the listing has none
    const uomUse = uomNorm(l.uom) || uomNorm(it.uom);
    if (!/^[A-Z]{2,6}(\/\d+)?$/.test(uomUse)) { problems.push("Listing #" + id + " (" + (l.model || l.name) + ") has no unit of measure - pick one in the cart."); continue; }
    lines.push({ name: lineName({ ...l, uom: uomUse }), description: "Listing # " + id, quantity: String(qty), unit_amount: { currency_code: "USD", value: price.toFixed(2) } });
    links.push({ listing_id: id, account: l.account, qty, model: l.model || l.sku || null });
  }
  if (problems.length) return J({ ok: false, problems }, 400);

  let number = await nextNumber(initials);
  const ship = Number(b.shipping) > 0 ? Number(b.shipping) : 0, disc = Number(b.discount) > 0 ? Number(b.discount) : 0;
  const si = b.ship_to ? shipInfo(b.ship_to) : null;
  const bi = b.bill_to ? shipInfo(b.bill_to) : null; // bill-to address the rep checked/edited on the board
  const nm = String(b.customer_name ?? "").trim();
  const draft: any = {
    detail: { currency_code: "USD", ...(number ? { invoice_number: number } : {}), ...(b.note ? { note: String(b.note).slice(0, 500) } : {}) },
    primary_recipients: [{ billing_info: { email_address: cust, ...(bi?.name ? { name: bi.name } : nm ? { name: { given_name: nm.split(" ")[0].slice(0, 60), surname: nm.split(" ").slice(1).join(" ").slice(0, 60) || " " } } : {}), ...(bi?.business_name ? { business_name: bi.business_name } : {}), ...(bi?.address ? { address: bi.address } : {}) }, ...(si ? { shipping_info: si } : {}) }],
    items: lines,
    ...((ship || disc) ? { amount: { breakdown: { ...(disc ? { discount: { invoice_discount: { amount: { currency_code: "USD", value: disc.toFixed(2) } } } } : {}), ...(ship ? { shipping: { amount: { currency_code: "USD", value: ship.toFixed(2) } } } : {}) } } } : {}),
  };
  if (b.dry_run) return J({ ok: true, dry_run: true, rep: rep.name, invoice_number: number, draft });

  const mk = async () => { const r = await fetch(PP + "/v2/invoicing/invoices", { method: "POST", headers: H, body: JSON.stringify(draft) }); return [r, await r.json().catch(() => ({}))] as const; };
  let [r, y]: any = await mk();
  for (let k = 0; k < 8 && !r.ok && r.status !== 403 && /DUPLICATE|invoice_number/i.test(JSON.stringify(y)); k++) {
    const m = String(number).match(/^(\d+)([A-Za-z]{2})$/); if (!m) break;
    number = String(Number(m[1]) + 1).padStart(m[1].length, "0") + m[2]; draft.detail.invoice_number = number; [r, y] = await mk();
  }
  if (r.status === 403) return J({ ok: false, error: "PayPal refused (403): the Invoicing feature may be off on the API app." }, 502);
  if (!r.ok) return J({ ok: false, error: "PayPal draft failed: HTTP " + r.status + " " + JSON.stringify(y?.details ?? y).slice(0, 250) }, 502);
  const invoiceId = String(y?.id ?? String(y?.href ?? "").split("/").pop() ?? "");
  await sb.from("invoice_links").insert(links.map((x) => ({ ...x, invoice_id: invoiceId, invoice_number: number || null, rep: rep.name, customer_email: cust, status: "pending" })));
  // heads-up when another open draft holds the same listing
  const { data: other } = await sb.from("invoice_links").select("listing_id,invoice_number,rep").in("listing_id", links.map((x) => x.listing_id)).neq("invoice_id", invoiceId).eq("status", "pending").gte("created_at", new Date(Date.now() - 5 * 864e5).toISOString());
  const warnings = (other ?? []).map((o: any) => "Listing #" + o.listing_id + " is also on open draft #" + (o.invoice_number ?? "?") + " by " + (o.rep || "another rep") + ". Whoever sends first gets the stock.");
  if (!b.send) return J({ ok: true, status: "DRAFT", invoice_id: invoiceId, invoice_number: number, warnings });
  const s = await sendInvoice(tok, rep, invoiceId, cust);
  if (s.ok) await releaseHolds(email, cartId);
  return J({ ...s, status: s.ok ? "SENT" : "DRAFT", invoice_id: invoiceId, invoice_number: s.ok ? s.invoice_number : number, warnings });
});


