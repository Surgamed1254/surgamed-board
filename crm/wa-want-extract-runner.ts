// wa-want-extract-runner v1.1 (Dec 24, 2026; 3 batches in parallel): turns customers' WhatsApp messages into customer requests (wants), like
// want-extract-runner does for email. One window per conversation per UTC day (source_key 'waep:<conversation>:<YYYY-MM-DD>',
// the same key the Sept 2026 import used), plus ':2', ':3'… when the customer writes again that day after a window was read.
// Only customers' messages are labelled; our reps' messages are context. Windows come newest first from wa_want_extract_candidates
// (cutoff + on/off in crm_job_settings 'wa_want_extract'). Calls stage2-want-extract (Haiku) in batches of 8 and stores the result
// in historical_want_backfill_stage; promote_wants (cron) turns open demand into wants. x-bot-key gated (same key as the email runner).
const SUPA = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT_KEY = Deno.env.get("OUTLOOK_SYNC_KEY")!;
const EXTRACT_URL = `${SUPA}/functions/v1/stage2-want-extract`;
const H = { apikey: SRK, Authorization: `Bearer ${SRK}`, "content-type": "application/json" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
async function db(path: string, init: RequestInit = {}) { const r = await fetch(`${SUPA}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`DB ${r.status} ${path.slice(0, 120)}: ${t.slice(0, 600)}`); return t ? JSON.parse(t) : null; }
async function rpc(fn: string, args: any) { const r = await fetch(`${SUPA}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify(args) }); const t = await r.text(); if (!r.ok) throw new Error(`RPC ${r.status} ${fn}: ${t.slice(0, 600)}`); return t ? JSON.parse(t) : null; }
const clip = (s: string, n: number) => s.length > n ? s.slice(0, n) + " …" : s;
const normKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
function candidateTokens(t: string) {
  const out = new Set<string>();
  for (const m of t.matchAll(/\b[A-Za-z0-9][A-Za-z0-9\-\.\/]{2,24}[A-Za-z0-9]\b/g)) {
    const raw = m[0]; if (!/\d/.test(raw)) continue;
    if (/^\d{1,2}([\/\-\.]\d{1,2}){1,2}$/.test(raw)) continue;
    if (/^\d+(\.\d+)?$/.test(raw) && raw.length < 5) continue;
    const k = normKey(raw); if (k.length >= 4 && k.length <= 26) out.add(k);
  }
  return [...out].slice(0, 60);
}
async function catalogMatches(tokens: string[]) {
  if (!tokens.length) return [];
  const inList = tokens.map((t) => `"${t}"`).join(",");
  const [cat, ali] = await Promise.all([
    db(`want_item_catalog?select=ref_key,canonical_ref,manufacturer,canonical_name&ref_key=in.(${inList})&limit=40`),
    db(`want_item_ref_aliases?select=alias_key,alias_raw,ref_key&alias_key=in.(${inList})&limit=40`)]);
  const byRef = new Map<string, any>();
  for (const c of cat || []) byRef.set(c.ref_key, { exact_ref: c.ref_key, canonical_ref: c.canonical_ref, manufacturer: c.manufacturer, name: c.canonical_name, aliases: [] as string[] });
  const need = [...new Set((ali || []).map((a: any) => a.ref_key).filter((r: string) => !byRef.has(r)))];
  if (need.length) { const more = await db(`want_item_catalog?select=ref_key,canonical_ref,manufacturer,canonical_name&ref_key=in.(${need.map((t) => `"${t}"`).join(",")})`); for (const c of more || []) byRef.set(c.ref_key, { exact_ref: c.ref_key, canonical_ref: c.canonical_ref, manufacturer: c.manufacturer, name: c.canonical_name, aliases: [] }); }
  for (const a of ali || []) { const e = byRef.get(a.ref_key); if (e && !e.aliases.includes(a.alias_key)) e.aliases.push(a.alias_key); }
  return [...byRef.values()].slice(0, 25);
}
// one WhatsApp message as text for the model
function line(m: any) {
  let t = String(m.text ?? "").trim();
  if (m.translated_text && m.translated_text.trim() && m.translated_text.trim() !== t) t += ` (English: ${m.translated_text.trim()})`;
  if (!t && m.media_type) t = `[${m.media_type}]`;
  else if (m.media_type) t = `[${m.media_type}] ` + t;
  return t;
}
const iso = (d: Date) => d.toISOString();

Deno.serve(async (req) => {
  const t0 = Date.now();
  try {
    if (!BOT_KEY || req.headers.get("x-bot-key") !== BOT_KEY) return json({ ok: false, error: "Unauthorized" }, 401);
    const body = await req.json().catch(() => ({}));
    const limit = Math.max(8, Math.min(120, Number(body.limit) || 48));
    const budget = t0 + (Number(body.budget_ms) > 0 ? Number(body.budget_ms) : 100000);
    const dry = !!body.dry_run;
    const cands = await rpc("wa_want_extract_candidates", { p_limit: limit });
    if (!cands?.length) return json({ ok: true, candidates: 0 });
    const reps = await db("reps?select=id,name&deleted_at=is.null"); const repName = new Map<number, string>(); for (const r of reps || []) repName.set(r.id, r.name);
    const cids = [...new Set(cands.map((c: any) => c.customer_id).filter(Boolean))];
    const custs = cids.length ? await db(`customers?select=id,name,company,phone&id=in.(${cids.join(",")})`) : [];
    const cust = new Map<number, any>(); for (const c of custs || []) cust.set(c.id, c);

    const windows: any[] = [], skipped: any[] = [];
    for (const c of cands) {
      if (Date.now() > budget - 40000) break;
      const day = new Date(c.day + "T00:00:00Z");
      const from = new Date(day.getTime() - 5 * 864e5), to = new Date(day.getTime() + 4 * 864e5);
      const ms = await db(`messages?select=id,direction,text,translated_text,media_type,ts&conversation_id=eq.${c.conversation_id}&deleted_at=is.null&ts=gte.${encodeURIComponent(iso(from))}&ts=lt.${encodeURIComponent(iso(to))}&order=ts.asc&limit=400`);
      const newFrom = c.new_from && !/infinity/i.test(String(c.new_from)) ? new Date(c.new_from).getTime() : -Infinity;
      const dayEnd = day.getTime() + 864e5;
      const isNew = (m: any) => m.direction === "in" && new Date(m.ts).getTime() > newFrom && new Date(m.ts).getTime() >= day.getTime() && new Date(m.ts).getTime() < dayEnd;
      const news = (ms || []).filter(isNew);
      const text = news.map((m: any) => line(m)).filter(Boolean).join("\n");
      const cu = cust.get(c.customer_id) || {};
      const base = { source_key: c.source_key, source_channel: "whatsapp", source_id: null, conversation_key: String(c.conversation_id), customer_id: c.customer_id || null, customer_handle: cu.phone || null, customer_name: cu.company || cu.name || null, rep_id: c.rep_id || null, rep_name: repName.get(c.rep_id) || null, occurred_at: c.last_in };
      if (!news.length || text.replace(/\[[a-z]+\]/gi, "").trim().length < 2 && !news.some((m: any) => m.media_type)) { skipped.push({ ...base, source_text: null, extraction: { skipped: "empty" }, state: "skipped", updated_at: new Date().toISOString() }); continue; }
      const firstNew = new Date(news[0].ts).getTime(), newIds = new Set(news.map((m: any) => m.id));
      const before = (ms || []).filter((m: any) => new Date(m.ts).getTime() < firstNew).slice(-6).map((m: any) => ({ when: m.ts, from: m.direction === "in" ? "customer" : "SurgaMed rep", text: clip(line(m), 600) }));
      const after = (ms || []).filter((m: any) => new Date(m.ts).getTime() > firstNew && !newIds.has(m.id)).slice(0, 8).map((m: any) => ({ when: m.ts, from: m.direction === "in" ? "customer" : "SurgaMed rep", text: clip(line(m), 600) }));
      const catalog_matches = await catalogMatches(candidateTokens(text));
      windows.push({ _base: base, id: c.source_key, channel: "whatsapp", rep: base.rep_name, customer: { name: base.customer_name, phone: base.customer_handle, customer_id: base.customer_id }, occurred_at: news[0].ts, message: clip(text, 3500), thread_before: before, thread_after: after, catalog_matches });
    }
    if (dry) return json({ ok: true, dry_run: true, candidates: cands.length, windows: windows.length, skipped: skipped.length, sample: windows.slice(0, 2).map((w) => ({ ...w, _base: undefined })) });
    if (skipped.length) await db("historical_want_backfill_stage?on_conflict=source_key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(skipped) });

    let extracted = 0, wants = 0, inTok = 0, outTok = 0; const errors: any[] = [];
    const batches: any[][] = []; for (let i = 0; i < windows.length; i += 8) batches.push(windows.slice(i, i + 8));
    // 3 batches at a time (about 30 s per batch)
    const runBatch = async (batch: any[], i: number) => {
      const r = await fetch(EXTRACT_URL, { method: "POST", headers: H, body: JSON.stringify({ mode: "extract", windows: batch.map((w) => ({ ...w, _base: undefined })) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !Array.isArray(d.result)) { errors.push({ batch: i, status: r.status, err: String(d.error || d.raw || "no result").slice(0, 200) }); return; }
      inTok += Number(d.usage?.input_tokens || 0); outTok += Number(d.usage?.output_tokens || 0);
      const byId = new Map<string, any>(); for (const x of d.result) if (x && x.id) byId.set(x.id, x);
      const rows = batch.map((w) => { const x = byId.get(w.id) || null; return { ...w._base, source_text: w.message, extraction: x ? { ...x, model: d.model || null, runner: "wa-want-extract-runner v1" } : { error: "no result for id" }, state: x ? "extracted" : "error", updated_at: new Date().toISOString() }; });
      await db("historical_want_backfill_stage?on_conflict=source_key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
      extracted += rows.filter((r) => r.state === "extracted").length;
      wants += rows.filter((r) => r.extraction?.is_want === true && r.extraction?.demand_state === "open").length;
    };
    for (let g = 0; g < batches.length && Date.now() < budget - 35000; g += 3) await Promise.all(batches.slice(g, g + 3).map((b, j) => runBatch(b, (g + j) * 8)));
    // running totals + milestone WhatsApps to Meir
    try {
      const st = (await db("crm_job_settings?key=eq.wa_want_extract&select=value"))?.[0]?.value || {};
      const tot = { ...st, windows_done: Number(st.windows_done || 0) + extracted + skipped.length, open_requests: Number(st.open_requests || 0) + wants, in_tokens: Number(st.in_tokens || 0) + inTok, out_tokens: Number(st.out_tokens || 0) + outTok, last_run: new Date().toISOString() };
      const cost = (tot.in_tokens / 1e6) * 1 + (tot.out_tokens / 1e6) * 5;
      const drained = cands.length < limit && windows.length + skipped.length >= cands.length;
      const msgs: string[] = [];
      tot.sent = [...(st.sent || [])];
      const hit = [1000, 2500, 4000, 5500, 7000, 8500].filter((n) => tot.windows_done >= n && !tot.sent.includes(n));
      if (hit.length) { tot.sent.push(...hit); msgs.push(`📲 WhatsApp requests catch-up: ${tot.windows_done.toLocaleString()} customer chat-days read so far, ${tot.open_requests.toLocaleString()} open requests found. AI cost so far about $${cost.toFixed(2)}.`); }
      if (drained && !st.drained_at) { tot.drained_at = new Date().toISOString(); msgs.push(`✅ WhatsApp requests catch-up done back to ${st.cutoff || "the cutoff"}: ${tot.windows_done.toLocaleString()} chat-days read, ${tot.open_requests.toLocaleString()} open requests found (AI cost about $${cost.toFixed(2)}). New WhatsApps are now read every few minutes and show on each rep's Today.`); }
      await db("crm_job_settings?key=eq.wa_want_extract", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value: tot, updated_at: new Date().toISOString() }) });
      for (const m of msgs.slice(-1)) await rpc("crm_notify_owner", { p_text: m });
    } catch (_e) { /* totals are best effort */ }
    return json({ ok: true, candidates: cands.length, windows: windows.length, skipped: skipped.length, extracted, open_requests: wants, tokens: { in: inTok, out: outTok }, errors, elapsed_ms: Date.now() - t0 });
  } catch (e) { return json({ ok: false, error: String(e).slice(0, 600) }, 500); }
});
