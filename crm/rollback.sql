-- Undo the Dec 17, 2026 CRM change on surgamed-board. Safe to run more than once.
begin;

drop trigger if exists crm_events_cadence on public.active_lead_events;
drop trigger if exists crm_leads_cadence on public.active_leads;
drop function if exists public.crm_events_cadence();
drop function if exists public.crm_leads_cadence();
drop function if exists public.crm_stock_matches(text, int);
drop function if exists public.crm_invoices(int);
drop function if exists public.crm_customers(text, int);
drop function if exists public.crm_cadence_steps(text);
drop policy if exists "team read listing_photos" on public.listing_photos;
drop function if exists public.crm_hold_set(text, int, text, text);
drop function if exists public.crm_hold_cart(text, text, boolean);
-- Dec 23 (evening): new stock for customers' requests; rename / merge customers.
-- Undo any merges first from each customer's History (or: select crm_customer_unmerge(id) from crm_customer_log where action='merge' and undone_at is null;)
drop function if exists public.crm_new_arrivals(int, text);
drop function if exists public.wa_chat_by_id(bigint);
drop function if exists public.crm_is_internal_party(bigint, text, text);
drop function if exists public.crm_arrival_mark(bigint, text, text);
drop table if exists public.crm_arrival_seen;
drop function if exists public.crm_customer_rename(bigint, text, text);
drop function if exists public.crm_customer_dupes(bigint, text);
drop function if exists public.crm_customer_merge(bigint, bigint, text, text);
drop function if exists public.crm_customer_unmerge(bigint);
drop function if exists public.crm_customer_history(bigint);
drop function if exists public.crm_duplicate_pairs(int);
drop function if exists public.crm_mark_not_duplicates(bigint, bigint);
drop table if exists public.crm_not_duplicates;
drop function if exists public.crm_want_email(bigint);
drop function if exists public.crm_want_transfer(bigint[], bigint, text);
drop function if exists public.crm_active_reps();
-- moved requests: put them back first if you want (crm_want_transfers has from_rep_id), e.g.
-- update wants w set owner_rep_id = t.from_rep_id from crm_want_transfers t where t.want_id = w.id;
drop table if exists public.crm_want_transfers;
drop function if exists public.crm_email_thread(bigint);
-- keep crm_customer_log (it records what was renamed/merged) and the customers.merged_into / merged_at columns
-- Dec 23 (afternoon): all reps see all customers/invoices, locked customers stay with their rep, Meir's cart override
-- full-database list back to managers + orders@ + ari.inventory + owner
create or replace function public.crm_can_see_all() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select is_manager() or lower(coalesce(auth.jwt() ->> 'email', '')) in ('orders@surgamed.com', 'ari.inventory@surgamed.com')
      or exists (select 1 from reps r where r.deleted_at is null and r.role = 'owner' and lower(r.email) = lower(auth.jwt() ->> 'email')) $f$;
select cron.unschedule('crm-refresh-locks');
drop index if exists public.customer_email_map_email_lower;
drop trigger if exists crm_customer_holds_refresh on public.customer_holds;
drop trigger if exists crm_customer_holds_assign on public.customer_holds;
drop function if exists public.crm_customer_holds_refresh();
drop function if exists public.crm_customer_holds_assign();
drop function if exists public.crm_apply_lock_assignment(text, text);
drop function if exists public.crm_admin_carts();
drop function if exists public.crm_admin_clear_cart(text, text);
-- assigned reps back to how they were before locks were applied
update public.customers c set assigned_rep = b.assigned_rep, assigned_rep_id = b.assigned_rep_id
  from public.crm_backup_assigned_20261223 b where b.id = c.id and (c.assigned_rep_id is distinct from b.assigned_rep_id or c.assigned_rep is distinct from b.assigned_rep);
-- customers: back to managers + the rep's own customers
drop policy if exists customers_read on public.customers;
create policy customers_read on public.customers for select to authenticated using ((deleted_at is null) and (is_manager() or rep_has_customer(id)));
-- crm_invoices / crm_invoice_shipments / crm_orders / crm_customer_comms / crm_hold_set: re-create from the versions in
--   supabase migrations before 2026-12-23 15:30 (list_migrations shows them; their SQL is kept in supabase_migrations.schema_migrations)
drop function if exists public.crm_lock_ok(text);
drop function if exists public.crm_email_lock_owner(text);
drop function if exists public.crm_customer_lock_owner(bigint);
drop function if exists public.crm_refresh_locks();
drop table if exists public.crm_lock_customer;
drop table if exists public.crm_lock_email;
-- Dec 23: customer order sheet -> cart
drop function if exists public.crm_sheet_match(text[],text[],text[]);
-- Dec 23: carts saved on the server (synced across computer / phone / app). Rolling back cart.js returns carts to per-browser storage.
drop trigger if exists crm_carts_touch on public.crm_carts;
drop function if exists public.crm_carts_touch();
drop table if exists public.crm_carts;
-- Dec 23: Inventory Filters (manufacturer list)
drop function if exists public.crm_inventory_mfgs(text);
-- Dec 23: Excel inventory lists for customers (send log). The board-actions function's send_list action is removed by redeploying its v1.
drop table if exists public.board_list_sends;
-- Dec 22: Shipped button on Invoices
drop function if exists public.crm_invoice_shipments(bigint[]);
drop index if exists public.purchases_invoice_idx;
drop index if exists public.shipments_order_number_idx;
drop index if exists public.shipments_recipient_email_idx;
-- Dec 22: Inventory Sold / Deleted views
drop function if exists public.crm_inventory_gone(text,text,date,text,text,int,int);
drop index if exists public.purchases_listing_idx;
drop index if exists public.ddq_listing_idx;
-- Dec 22: upload dates for Inventory sort/filter
drop view if exists public.crm_inventory_listings;
drop trigger if exists crm_listing_first_seen on public.listings;
drop trigger if exists crm_upload_log_first_seen on public.ai_upload_log;
drop function if exists public.crm_listing_first_seen_ins();
drop function if exists public.crm_upload_log_first_seen();
drop function if exists public.crm_sku_date(text);
drop table if exists public.listing_first_seen;
drop trigger if exists crm_holds_stock_watch on public.listings;
drop function if exists public.crm_holds_stock_watch();
drop table if exists public.inventory_holds;
drop function if exists public.crm_orders(int);
drop function if exists public.crm_pick_mark(text, text, boolean);
drop function if exists public.crm_can_see_all();
drop table if exists public.pick_marks;
drop function if exists public.crm_price_summary(jsonb);
drop function if exists public.crm_price_history(text, text, text, text, int);
drop function if exists public.crm_customer_comms(bigint, int);
drop function if exists public.crm_ref_key(text);
drop function if exists public.crm_listing_photo(text, text);

-- Restore the pipeline view exactly as saved.
drop view if exists public.crm_pipeline_cards;
do $$
declare d text;
begin
  select val #>> '{}' into d from public.crm_backup_20261217 where kind = 'view' and key = 'crm_pipeline_cards';
  execute 'create view public.crm_pipeline_cards with (security_invoker = true) as ' || d;
end $$;
grant all on public.crm_pipeline_cards to anon, authenticated, service_role;

-- Put follow-up dates back for leads that existed before the change.
update public.active_leads l
   set next_followup = (b.val->>'next_followup')::date
  from public.crm_backup_20261217 b
 where b.kind = 'lead' and b.key = l.id::text;

alter table public.active_leads
  drop column if exists cadence,
  drop column if exists cadence_step,
  drop column if exists next_action,
  drop column if exists cadence_touched_on;

drop function if exists public.crm_today();

commit;

-- Dec 24: restore the previous crm_new_arrivals / crm_arrival_mark
-- drop function if exists public.crm_new_arrivals(integer, text, text);
-- do $$ declare d text; begin for d in select def from crm_backup_fn_20261224 loop execute d; end loop; end $$;
-- grant execute on function public.crm_new_arrivals(integer, text) to authenticated;

-- Dec 24: WhatsApp request reader
-- select cron.unschedule('wa-want-extract-runner'); select cron.unschedule('want-thread-keys');
-- update crm_job_settings set value = value || '{"enabled": false}' where key = 'wa_want_extract';   -- pause instead of removing
-- do $$ declare d text; begin select def into d from crm_backup_fn_20261224 where name = 'set_want_thread_keys'; execute d; end $$;
-- drop function if exists public.wa_want_extract_candidates(integer); drop function if exists public.crm_notify_owner(text);

-- 2026-12-28 · Mute Medstock per customer (Today → New in stock → customer ⋯)
-- Undo: drop function if exists public.crm_source_mute(text, boolean, text, bigint, text, text); drop table if exists public.crm_source_mutes;
-- Front end: revert arrivals.js to the commit before "Mute Medstock per customer".

-- 2026-12-28 · Set aside folders (Today → New in stock → customer ⋯ → 📁 Set aside…; page setaside.html)
-- Undo:
--   select def from crm_backup_fn_20261224 where name = 'crm_new_arrivals@2026-12-28-setaside';  -- run that def to restore crm_new_arrivals
--   drop function if exists public.crm_setaside_reason_add(text,text,text), public.crm_customer_setaside_set(bigint,bigint,text), public.crm_customer_setaside_restore(bigint),
--     public.crm_setaside_list(), public.crm_setaside_mark(bigint[],text,text), public.crm_setaside_folder_save(text,text,boolean), public.crm_setaside_reason_hide(bigint);
--   drop table if exists public.crm_setaside_log, public.crm_customer_setaside, public.crm_setaside_reasons, public.crm_setaside_folders;
-- 2026-12-28 · Set aside for unsaved contacts (handle). crm_new_arrivals before this: crm_backup_fn_20261224 name 'crm_new_arrivals@2026-12-28-setaside-handle'.
-- 2026-12-28 · Set aside → Email full list. Undo: drop function if exists public.crm_setaside_breakdown(bigint[]), public.crm_setaside_forwarded(bigint[],text); alter table crm_customer_setaside drop column if exists forwarded_to;
-- 2026-12-29 · crm_orders shipment matching (PayPal txn id via purchases; DotMed by buyer email + ship date). Undo: run def from crm_backup_fn_20261224 where name='crm_orders@2026-12-29'.
-- 2026-12-29 · Yatham #...258DC re-linked; old links saved in crm_backup_links_20261229.
-- 2026-12-29 · board-actions v3.1 (upload report_phone). Undo: redeploy v3 from crm/board-actions.ts history (only the upload block changed).
-- 2026-12-30 · Steven (sgluck@) full access: reps.role='owner'; board_sub_admin/board_sub_status/crm_admin_carts/crm_admin_clear_cart accept sgluck (old defs '...@2026-12-30-sgluck' in crm_backup_fn_20261224).
--   Undo role: update reps set role='rep' where lower(email)='sgluck@surgamed.com';
-- 2026-12-30 · crm_new_arrivals p_scope 'rep:<id>' for owners. Old def: 'crm_new_arrivals@2026-12-30-repscope'.
-- 2026-12-30 · board-actions v3.2 refresh_status + cron 'invoice-status-recheck' (hourly :41). Undo cron: select cron.unschedule('invoice-status-recheck');
--   One-time run fixed sent_invoices statuses from PayPal (128 unpaid -> 39). Previous statuses aren't kept; PayPal is the source of truth.
-- 2026-12-30 · crm_invoice_paid_hints(bigint[]). Undo: drop function public.crm_invoice_paid_hints(bigint[]);
-- 2026-12-30 · Shared customer carts (shop.html for customers, sharedcarts.html for reps, 🔗 Share with customer in the cart).
-- Undo: drop function if exists public.shop_cart_get(text), public.shop_search(text,text,integer), public.shop_cart_set(text,text,integer,numeric,text),
--   public.shop_cart_accept_counter(text,bigint), public.shop_cart_submit(text,text), public.crm_shared_cart_create(text,text,bigint,text,jsonb),
--   public.crm_shared_carts_list(), public.crm_shared_cart_detail(bigint), public.crm_shared_cart_respond(bigint,text,numeric,text), public.crm_shared_cart_status(bigint,text),
--   public._crm_cart_ok(bigint), public._shop_hold(crm_shared_carts,text,text,int), public._shop_items(bigint,boolean), public._shop_avail(text), public._shop_cart(text), public.crm_notify_rep(text,text);
--   delete from crm_soft_holds where note like 'shared cart #%'; drop table if exists public.crm_shared_cart_items, public.crm_shared_carts;
-- 2026-12-30 · shop_search: partial Ref # ignoring dashes/dots/spaces, Ref matches first (replaces the first version; same signature).
-- 2026-12-30 · Customer carts: assigned rep can see/answer carts for their customers (_crm_cart_mine, trigger crm_shared_carts_link_customer). Undo: drop trigger crm_shared_carts_link_customer on crm_shared_carts; restore _crm_cart_ok/crm_shared_carts_list from the first shared-carts migration.
-- 2026-12-30 · _shop_avail counts only strong holds (rep cart holds no longer block customers). Undo: re-add all inventory_holds to the sum.

-- 2026-12-31 customer checkout on shared cart links (shop.html "Check out & pay with PayPal")
-- DB: crm_shared_carts.invoice_number/invoice_id/checked_out_at (new columns), shop_ship_estimate(numeric,text), shop_quote(text,text) (new),
--     shop_cart_get now also returns invoice_number/checked_out.  Undo:
-- drop function if exists public.shop_quote(text, text); drop function if exists public.shop_ship_estimate(numeric, text);
-- (columns can stay; they are unused without the checkout)
-- Edge: cart-invoice v1.4 added op shop_checkout. To undo, redeploy the v1.3 source (git history of crm/cart-invoice.ts before 2026-12-31),
--       and revert shop.html to the previous commit.

-- 2026-12-31 customer shared-cart changes sync into the rep's board cart (crm_carts) + holds (inventory_holds)
-- New: crm_shared_carts.board_cart_id, _shop_board_cart, _shop_sync_board_item, trigger crm_shared_cart_items_sync,
--      trigger crm_shared_carts_checkout_board (customer checkout -> board cart shows SENT, holds released), crm_shared_cart_link_board.
-- _shop_hold now skips the soft hold when the cart is linked (old def in crm_backup_fn_20261224 '_shop_hold@2026-12-31-sync').
-- Backfill made board cart sc17d7118 (Zack Tegels, Meir) with 5 holds.  Undo:
-- drop trigger if exists crm_shared_cart_items_sync on crm_shared_cart_items; drop trigger if exists crm_shared_carts_checkout_board on crm_shared_carts;
-- do $$ begin execute (select def from crm_backup_fn_20261224 where name='_shop_hold@2026-12-31-sync'); end $$;
-- (optional) delete from inventory_holds where cart_id='sc17d7118'; update crm_carts set deleted=true, updated_at=now() where id='sc17d7118';

-- 2026-12-31 Today > New in stock "✓ Closed" view: crm_arrivals_closed(int,text), crm_arrival_reopen(bigint,text,text) (new, read/reopen only).
-- Undo: drop function if exists public.crm_arrivals_closed(integer, text); drop function if exists public.crm_arrival_reopen(bigint, text, text); revert arrivals.js.
