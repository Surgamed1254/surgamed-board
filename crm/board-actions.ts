// board-actions v3 (12/23/26: + send_list, email_reply) (12/22/26, Meir): actions the board (surgamed-board pages) runs for a signed-in @surgamed.com rep.
//  upload      {filename, account, b64, upload_anyway?}  Excel/CSV inventory -> the SAME upload engine the Assistant uses (bot-file-upload);
//                                                       the rep gets the usual WhatsApp report; progress is in bot_file_jobs.
//  jobs        {}                                       the rep's recent upload jobs (managers: everyone's)
//  invoice     {invoice_id | invoice_number}            current PayPal invoice (status, lines, shipping, discount, recipient)
//  drafts      {}                                       open PayPal DRAFT invoices (the rep's by initials; managers all)
//  mark_paid   {invoice_id | invoice_number, method, amount?, payment_date?, note?}
//              records a payment received outside PayPal (check / QuickBooks / cash / Zelle / wire / other) on a SENT invoice - same as the
//              Assistant's mark_paid. pp-invoice-watch then creates the ShipStation order (orderKey ppinv-<id>, never twice) and alerts the rep;
//              any stock still linked to the invoice comes off DotMed now.
//  send_list   {to, cc?, subject, text, filename, b64, from?}  emails an inventory Excel built on the board, from the rep's own mailbox
//              (managers may send from orders@); logged in board_list_sends.
//  email_reply {email_id, text, reply_all?}  replies to a customer email from the rep's own mailbox (threaded when the email is in it)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const PP = "https://api-m.paypal.com";
const FN = "https://ecjemcrpbzeocoiwslcu.supabase.co/functions/v1/";
const BOT = Deno.env.get("BOT_KEY") ?? ""; // set BOT_KEY in Supabase function secrets — never commit the key
const OWNER = "18482268748";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info", "access-control-allow-methods": "POST, OPTIONS" };
const J = (o: any, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...CORS } });
const INIT: Record<string, string> = { deysi: "DC", jennifer: "JL", mirian: "MA", meir: "MW", tehila: "TC", steven: "SG", jay: "JF", jack: "JK", aaron: "AT", ari: "AT" };
const MANAGERS = ["mweinreb@surgamed.com", "sgluck@surgamed.com", "orders@surgamed.com", "ari.inventory@surgamed.com"];

async function ppToken() { const e = Deno.env.get("PAYPAL_CLIENT_ID"), t = Deno.env.get("PAYPAL_SECRET"); if (!e || !t) return null; const r = await fetch(PP + "/v1/oauth2/token", { method: "POST", headers: { Authorization: "Basic " + btoa(e + ":" + t), "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" }); const j = await r.json().catch(() => ({})); return j.access_token ?? null; }
function dmAuth(account: string) { if (/surga/i.test(account)) { const k = (Deno.env.get("DOTMED_KEY_SURGAMED") || "").trim(), e = (Deno.env.get("DOTMED_EMAIL_SURGAMED") || "").trim(); return k && e ? k + ":" + e : null; } const k = (Deno.env.get("DOTMED_KEY_SHORTDATED") || "").trim(), e = (Deno.env.get("DOTMED_EMAIL_SHORTDATED") || "").trim(); return k && e ? k + ":" + e : null; }
const ny = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
async function wa(to: string, text: string) { try { await fetch(FN + "wa-senddoc", { method: "POST", headers: { "x-bot-key": BOT, "content-type": "application/json" }, body: JSON.stringify({ to, text, source: "board-actions" }) }); } catch (_e) { /* best effort */ } }

// find a PayPal invoice id from an invoice number (exact match only)
async function ppFind(H: any, num: string) {
  const r = await fetch(PP + "/v2/invoicing/search-invoices?page_size=20", { method: "POST", headers: H, body: JSON.stringify({ invoice_number: num }) });
  const j: any = await r.json().catch(() => ({}));
  const hit = (j?.items || []).filter((x: any) => String(x?.detail?.invoice_number || "").toUpperCase() === num.toUpperCase());
  if (hit.length > 1) return { error: "more than one PayPal invoice is numbered " + num };
  if (hit.length) return { id: String(hit[0].id) };
  const { data } = await sb.from("sent_invoices").select("invoice_id").ilike("invoice_number", num).limit(1);
  return data?.length ? { id: String(data[0].invoice_id) } : { error: "no PayPal invoice numbered " + num };
}

// stock still linked to the invoice comes off DotMed (same as cart-invoice / pp-invoice-link)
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
    try { await sb.from("dotmed_delete_queue").insert({ listing_id: String(L.listing_id), account: L.account, name: String(cur?.name ?? L.model ?? "").slice(0, 120), model: L.model, action: del ? "delete" : "reduce", qty_sold: take, new_qty: Math.max(0, left), requested_by: String(L.rep ?? "") + " via invoice " + String(L.invoice_number ?? invoiceId), via: "invoice", customer: String(L.customer_email ?? ""), status: "done", note: "stock update on invoice marked paid (board)", done_at: new Date().toISOString() }); } catch (_e) { /* log only */ }
    await sb.from("invoice_links").update({ status: "done", detail: act, done_at: new Date().toISOString() }).eq("id", L.id);
    out.push(L.account + " #" + L.listing_id + " " + act);
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return J({ error: "POST only" }, 405);
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await sb.auth.getUser(jwt);
  const email = String(u?.user?.email ?? "").toLowerCase();
  if (!email.endsWith("@surgamed.com")) return J({ error: "Sign in with your SurgaMed account." }, 401);
  const { data: rep } = await sb.from("reps").select("id,name,phone,email,role").is("deleted_at", null).ilike("email", email).maybeSingle();
  if (!rep) return J({ error: "Your account is not set up as a rep on the board." }, 403);
  const mgr = MANAGERS.includes(email) || rep.role === "owner";
  const phone10 = String(rep.phone ?? "").replace(/\D/g, "").slice(-10);
  const initials = INIT[String(rep.name).split(/\s+/)[0].toLowerCase()] ?? "";
  const b = await req.json().catch(() => ({}));
  const op = String(b.op ?? "");

  // ---------- inventory upload ----------
  if (op === "upload") {
    const account = String(b.account ?? "");
    if (!["SurgaMed", "ShortDated Surgical"].includes(account)) return J({ ok: false, error: "Pick the account: SurgaMed (expired) or ShortDated Surgical (in-date)." }, 400);
    const name = String(b.filename ?? "inventory.xlsx").replace(/[^\w.\- ()]/g, "_").slice(0, 120);
    if (!/\.(xlsx|xls|csv)$/i.test(name)) return J({ ok: false, error: "Upload an Excel (.xlsx / .xls) or CSV file." }, 400);
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(String(b.b64 ?? "")), (c) => c.charCodeAt(0)); } catch (_e) { return J({ ok: false, error: "Could not read the file." }, 400); }
    if (!bytes.length || bytes.length > 20 * 1024 * 1024) return J({ ok: false, error: "The file is empty or larger than 20 MB." }, 400);
    const path = "board-uploads/" + email.split("@")[0] + "/" + Date.now() + "-" + name;
    const up = await sb.storage.from("wa-media").upload(path, bytes, { contentType: /csv$/i.test(name) ? "text/csv" : "application/octet-stream", upsert: false });
    if (up.error) return J({ ok: false, error: "Could not store the file: " + up.error.message }, 500);
    const { data: pub } = sb.storage.from("wa-media").getPublicUrl(path);
    let d: any = {};
    try {
      const r = await fetch(FN + "bot-file-upload", { method: "POST", headers: { "x-bot-key": BOT, "content-type": "application/json" },
        body: JSON.stringify({ file_url: pub.publicUrl, rep_phone: phone10, account, requested_by: rep.name + " (board)", filename: name, upload_anyway: b.upload_anyway === true }) });
      d = await r.json().catch(() => ({ ok: false, error: "upload engine answered HTTP " + r.status }));
    } catch (e) { return J({ ok: false, error: "upload engine not reachable: " + String(e).slice(0, 120) }, 502); }
    return J({ ...d, filename: name, account });
  }
  if (op === "jobs") {
    let q = sb.from("bot_file_jobs").select("id,filename,account,total,done,live,failed,held,replaced,status,summary,result_text,error,rep_name,created_at,updated_at").order("id", { ascending: false }).limit(15);
    if (!mgr) q = q.or(`rep_email.eq.${email},rep_phone.eq.${phone10}`);
    const { data, error } = await q; if (error) return J({ ok: false, error: error.message }, 500);
    return J({ ok: true, jobs: data ?? [] });
  }

  // ---------- send an inventory list (Excel built on the board) to a customer, from the rep's own Microsoft 365 mailbox ----------
  if (op === "send_list") {
    const okEmail = (x: string) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i.test(x);
    const to = (Array.isArray(b.to) ? b.to : String(b.to ?? "").split(/[,;\s]+/)).map((x: string) => String(x).trim()).filter(Boolean);
    const cc = (Array.isArray(b.cc) ? b.cc : String(b.cc ?? "").split(/[,;\s]+/)).map((x: string) => String(x).trim()).filter(Boolean);
    if (!to.length || to.length + cc.length > 10 || ![...to, ...cc].every(okEmail)) return J({ ok: false, error: "Enter up to 10 valid email addresses." }, 400);
    const b64 = String(b.b64 ?? ""); const fname = String(b.filename ?? "SurgaMed inventory.xlsx").replace(/[^\w .()-]/g, "").slice(0, 120) || "inventory.xlsx";
    if (!b64 || b64.length * 0.75 > 3 * 1024 * 1024) return J({ ok: false, error: "The Excel file is missing or over 3 MB - narrow the list (search or filters) and try again." }, 400);
    const from = (mgr && String(b.from ?? "").toLowerCase() === "orders@surgamed.com") ? "orders@surgamed.com" : email;
    const subject = String(b.subject ?? "").trim().slice(0, 200) || "SurgaMed inventory list";
    const text = String(b.text ?? "").slice(0, 5000);
    const html = "<div style=\"font-family:Arial,sans-serif;font-size:14px\">" + text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>") + "</div>";
    const T = Deno.env.get("AZURE_TENANT_ID"), CI = Deno.env.get("AZURE_CLIENT_ID"), CS = Deno.env.get("AZURE_CLIENT_SECRET");
    if (!T || !CI || !CS) return J({ ok: false, error: "Email is not set up for the board (Microsoft 365 credentials missing)." }, 500);
    const tr = await fetch(`https://login.microsoftonline.com/${T}/oauth2/v2.0/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: CI, client_secret: CS, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" }) });
    const td = await tr.json().catch(() => ({})); if (!tr.ok) return J({ ok: false, error: "Microsoft 365 sign-in failed." }, 500);
    const rc = (a: string[]) => a.map((x) => ({ emailAddress: { address: x } }));
    const msg: any = { subject, body: { contentType: "HTML", content: html }, toRecipients: rc(to), ccRecipients: rc(cc),
      attachments: [{ "@odata.type": "#microsoft.graph.fileAttachment", name: fname, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", contentBytes: b64 }] };
    const r = await fetch(`https://graph.microsoft.com/v1.0/users/${from}/sendMail`, { method: "POST", headers: { Authorization: "Bearer " + td.access_token, "content-type": "application/json" }, body: JSON.stringify({ message: msg, saveToSentItems: true }) });
    if (!r.ok) return J({ ok: false, error: "Sending failed (" + r.status + "): " + (await r.text()).slice(0, 200) }, 500);
    await sb.from("board_list_sends").insert({ rep_email: email, rep_name: rep.name, from_mailbox: from, to_emails: to, cc_emails: cc, subject, filename: fname, rows: Number(b.rows) || null, accounts: String(b.accounts ?? "").slice(0, 200), scope: String(b.scope ?? "").slice(0, 300) });
    return J({ ok: true, from, to, cc });
  }
  // ---------- reply to a customer's email (Today -> New in stock card), from the rep's own Microsoft 365 mailbox ----------
  if (op === "email_reply") {
    const eid = Number(b.email_id); const text = String(b.text ?? "").trim().slice(0, 8000);
    if (!eid || !text) return J({ ok: false, error: "Write a reply first." }, 400);
    // permission check runs as the signed-in rep (customer locks apply)
    const usb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: "Bearer " + jwt } } });
    const { data: th } = await usb.rpc("crm_email_thread", { p_email_id: eid });
    if (!th) return J({ ok: false, error: "You can't reply to this email (it may belong to another rep's locked customer)." }, 403);
    const { data: em } = await sb.from("email_messages").select("id,graph_message_id,mailbox,subject,direction,from_name,from_email,to_emails,cc_emails,received_at,sent_at,body_content").eq("id", eid).maybeSingle();
    if (!em) return J({ ok: false, error: "Email not found." }, 404);
    const T = Deno.env.get("AZURE_TENANT_ID"), CI = Deno.env.get("AZURE_CLIENT_ID"), CS = Deno.env.get("AZURE_CLIENT_SECRET");
    if (!T || !CI || !CS) return J({ ok: false, error: "Email is not set up for the board (Microsoft 365 credentials missing)." }, 500);
    const tr = await fetch(`https://login.microsoftonline.com/${T}/oauth2/v2.0/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: CI, client_secret: CS, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" }) });
    const td = await tr.json().catch(() => ({})); if (!tr.ok) return J({ ok: false, error: "Microsoft 365 sign-in failed." }, 500);
    const GH = { Authorization: "Bearer " + td.access_token, "content-type": "application/json" };
    const escH = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
    const html = "<div style=\"font-family:Arial,sans-serif;font-size:14px\">" + escH(text) + "</div>";
    const all = b.reply_all === true;
    const mb = String(em.mailbox ?? "").toLowerCase();
    // 1) the email is in the rep's own mailbox: a real threaded Outlook reply (keeps the conversation and quotes the original)
    if (mb === email && em.graph_message_id) {
      const r = await fetch(`https://graph.microsoft.com/v1.0/users/${email}/messages/${encodeURIComponent(em.graph_message_id)}/${all ? "replyAll" : "reply"}`, { method: "POST", headers: GH, body: JSON.stringify({ comment: html }) });
      if (r.ok || r.status === 202) return J({ ok: true, from: email, threaded: true });
      if (r.status !== 404) return J({ ok: false, error: "Sending failed (" + r.status + "): " + (await r.text()).slice(0, 200) }, 500);
    }
    // 2) otherwise (another rep's mailbox, or the original was moved): a new email from the rep's own mailbox, "Re:" subject, original quoted
    const cust = em.direction === "inbound" ? [String(em.from_email ?? "")] : (em.to_emails ?? []).map(String);
    const cc = all ? (em.cc_emails ?? []).map(String).filter((x: string) => x.toLowerCase() !== email) : [];
    const to = cust.filter((x) => /@/.test(x) && !/@surgamed\.com$/i.test(x));
    if (!to.length) return J({ ok: false, error: "No customer address on this email." }, 400);
    const subj = "Re: " + String(em.subject ?? "").replace(/^\s*(re|fw|fwd)\s*:\s*/i, "");
    const when = new Date(em.received_at ?? em.sent_at ?? Date.now()).toLocaleString("en-US", { timeZone: "America/New_York" });
    const quoted = html + "<br><hr><div style=\"font-size:12px;color:#555\">On " + when + ", " + escH(String(em.from_name || em.from_email || "")) + " wrote:</div>" + String(em.body_content ?? "");
    const rc = (a: string[]) => a.map((x) => ({ emailAddress: { address: x } }));
    const r = await fetch(`https://graph.microsoft.com/v1.0/users/${email}/sendMail`, { method: "POST", headers: GH, body: JSON.stringify({ message: { subject: subj, body: { contentType: "HTML", content: quoted }, toRecipients: rc(to), ccRecipients: rc(cc) }, saveToSentItems: true }) });
    if (!r.ok) return J({ ok: false, error: "Sending failed (" + r.status + "): " + (await r.text()).slice(0, 200) }, 500);
    return J({ ok: true, from: email, threaded: false, to });
  }
  // ---------- invoices ----------
  const tok = await ppToken(); if (!tok) return J({ ok: false, error: "PayPal API credentials are not configured." }, 500);
  const H = { Authorization: "Bearer " + tok, "content-type": "application/json" };
  if (op === "drafts") {
    const r = await fetch(PP + "/v2/invoicing/search-invoices?page_size=100&total_required=false", { method: "POST", headers: H, body: JSON.stringify({ status: ["DRAFT"] }) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return J({ ok: false, error: "PayPal search failed: HTTP " + r.status }, 502);
    const items = (j.items ?? []).map((x: any) => ({ id: x.id, number: x.detail?.invoice_number, date: x.detail?.invoice_date, email: x.primary_recipients?.[0]?.billing_info?.email_address ?? null,
      name: [x.primary_recipients?.[0]?.billing_info?.name?.given_name, x.primary_recipients?.[0]?.billing_info?.name?.surname].filter(Boolean).join(" ").trim(), total: Number(x.amount?.value ?? 0), currency: x.amount?.currency_code ?? "USD" }))
      .filter((x: any) => mgr || (initials && String(x.number ?? "").toUpperCase().endsWith(initials)));
    return J({ ok: true, drafts: items });
  }
  const ref = String(b.invoice_id ?? b.invoice_number ?? "").trim();
  if (!ref) return J({ ok: false, error: "invoice number needed" }, 400);
  let id = ref;
  if (!/^INV2-/i.test(ref)) { const f = await ppFind(H, ref); if (f.error) return J({ ok: false, error: f.error }, 404); id = f.id!; }
  const g = await fetch(PP + "/v2/invoicing/invoices/" + encodeURIComponent(id), { headers: H });
  const inv: any = await g.json().catch(() => ({}));
  if (!g.ok) return J({ ok: false, error: "could not open the invoice: HTTP " + g.status }, 502);
  const num = String(inv?.detail?.invoice_number ?? id);
  const { data: si } = await sb.from("sent_invoices").select("rep_name").eq("invoice_id", id).maybeSingle();
  const owner = String(si?.rep_name ?? "");
  const mine = mgr || (owner && owner.toLowerCase() === String(rep.name).toLowerCase()) || (initials && num.toUpperCase().endsWith(initials));
  if (!mine) return J({ ok: false, error: "Invoice #" + num + " belongs to " + (owner || "another rep") + "." }, 403);

  if (op === "invoice") {
    const rc = inv?.primary_recipients?.[0] ?? {};
    return J({ ok: true, invoice: { id, number: num, status: inv.status, date: inv?.detail?.invoice_date, note: inv?.detail?.note ?? "",
      email: rc?.billing_info?.email_address ?? null, name: [rc?.billing_info?.name?.given_name, rc?.billing_info?.name?.surname].filter(Boolean).join(" ").trim(),
      items: (inv.items ?? []).map((x: any) => ({ name: x.name, description: x.description ?? "", qty: Number(x.quantity ?? 1), unit_price: Number(x.unit_amount?.value ?? 0) })),
      shipping: Number(inv?.amount?.breakdown?.shipping?.amount?.value ?? 0), discount: Number(inv?.amount?.breakdown?.discount?.invoice_discount?.amount?.value ?? 0),
      total: Number(inv?.amount?.value ?? 0), due: Number(inv?.due_amount?.value ?? inv?.amount?.value ?? 0), currency: inv?.amount?.currency_code ?? "USD",
      link: inv?.detail?.metadata?.recipient_view_url ?? null } });
  }

  if (op === "mark_paid") {
    const st = String(inv?.status ?? ""), cur = String(inv?.amount?.currency_code ?? "USD"), tot = Number(inv?.amount?.value ?? 0), due = Number(inv?.due_amount?.value ?? tot);
    const cust = String(inv?.primary_recipients?.[0]?.billing_info?.email_address ?? "");
    if (st === "PAID" || st === "MARKED_AS_PAID") return J({ ok: false, error: "Invoice #" + num + " is already paid." });
    if (st === "DRAFT") return J({ ok: false, error: "Invoice #" + num + " is still a draft. Send it first - PayPal only records a payment on a sent invoice." });
    if (!/^(SENT|UNPAID|PARTIALLY_PAID|PAYMENT_PENDING|SCHEDULED)$/.test(st)) return J({ ok: false, error: "Invoice #" + num + " is " + st + " - a payment can't be recorded on it." });
    const m = String(b.method ?? "").toLowerCase().trim();
    const METHOD: Record<string, [string, string]> = { check: ["CHECK", ""], cash: ["CASH", ""], zelle: ["OTHER", "Zelle"], quickbooks: ["OTHER", "QuickBooks"], wire: ["WIRE_TRANSFER", ""], bank: ["BANK_TRANSFER", ""], card: ["CREDIT_CARD", ""], other: ["OTHER", ""] };
    const mm = METHOD[m]; if (!mm) return J({ ok: false, error: "Pick how the customer paid." }, 400);
    let amt = b.amount != null && b.amount !== "" ? Number(b.amount) : due;
    if (!(amt > 0)) return J({ ok: false, error: "Enter an amount greater than 0." }, 400);
    amt = Math.round(amt * 100) / 100;
    if (amt > due + 0.01) return J({ ok: false, error: "Only $" + due.toFixed(2) + " is still due on #" + num + "." }, 400);
    const pd = /^\d{4}-\d{2}-\d{2}$/.test(String(b.payment_date ?? "")) ? String(b.payment_date) : ny();
    const note = ([mm[1], String(b.note ?? "").trim()].filter(Boolean).join(" - ") + " (recorded by " + rep.name + " on the board)").slice(0, 1900);
    const pr = await fetch(PP + "/v2/invoicing/invoices/" + encodeURIComponent(id) + "/payments", { method: "POST", headers: H, body: JSON.stringify({ method: mm[0], payment_date: pd, amount: { currency_code: cur, value: amt.toFixed(2) }, note }) });
    const pj: any = await pr.json().catch(() => ({}));
    if (!pr.ok) return J({ ok: false, error: "PayPal refused the payment record: HTTP " + pr.status + " " + JSON.stringify(pj).slice(0, 200) }, 502);
    const full = amt >= due - 0.01;
    if (full) await sb.from("sent_invoices").update({ status: "MARKED_AS_PAID", paid_at: new Date().toISOString() }).eq("invoice_id", id);
    const stock = full ? await applyLinks(id) : [];
    await wa(OWNER, "🧾 " + rep.name + " recorded a " + (mm[1] || mm[0].replace(/_/g, " ")) + " payment of $" + amt.toFixed(2) + " on invoice #" + num + (cust ? " (" + cust + ")" : "") + " - " + (full ? "now PAID in full" : "partial, $" + (due - amt).toFixed(2) + " still due") + " (from the board)." + (String(b.note ?? "").trim() ? " Note: " + String(b.note).trim().slice(0, 200) : ""));
    return J({ ok: true, number: num, full, still_due: Math.max(0, Math.round((due - amt) * 100) / 100), stock,
      shipstation: full ? "The ShipStation order is created automatically within 5 minutes (Awaiting Shipment, order #" + num + ")." : "Partial payment - ShipStation gets the order once it's paid in full." });
  }
  return J({ ok: false, error: "unknown op" }, 400);
});
