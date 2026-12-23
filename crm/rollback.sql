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
