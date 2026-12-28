# Undo the Dec 17, 2026 CRM change

Everything added on Dec 17, 2026 can be removed in two steps. Nothing that existed before was deleted, so undoing puts the board back exactly as it was. (You can also just ask Claude to "roll back the CRM change".)

## 1. Website (GitHub)

The site as it was right before the change is saved as the branch **`backup/pre-crm-2026-12-17`**.

In a clone of this repo:

```
git checkout main && git pull
git checkout origin/backup/pre-crm-2026-12-17 -- pipeline.html
git rm -q today.html customers.html inventory.html invoices.html orders.html crm-common.js crm.css cart.js assistant.js upload.js invoice-actions.js export.js filters.js cartsheet.js arrivals.js custmerge.js chatlink.js sw.js manifest.webmanifest app-icon-192.png app-icon-512.png
git commit -m "Undo Dec 17 CRM change" && git push origin main
```

This restores the old pipeline page and removes the new pages. It leaves the automatic `data.json` refreshes alone.

## 2. Database (Supabase, project surgamed-board)

Run `crm/rollback.sql` in the Supabase SQL editor. It:
- removes the two follow-up triggers and the new functions (follow-up schedules, stock search, invoice list)
- puts the `crm_pipeline_cards` view back to its saved definition
- puts each lead's follow-up date back to what it was before
- removes the four new columns on `active_leads`

The board's server functions `cart-invoice` and `board-actions` can be switched off by deleting it under Supabase → Edge Functions. Invoices it already created stay in PayPal as normal invoices.

The saved copies are in the table `crm_backup_20261217`. Keep that table until you're sure you won't need to undo.

Do step 2 after step 1 (the new pages need the new columns).

- Dec 23 (evening): Today → email popup + reply. Undo: the two `drop function` lines for crm_want_email / crm_email_thread in rollback.sql; board-actions v3 only adds the `email_reply` action (redeploy v2 from git history to remove it); revert arrivals.js.
- Dec 24: Inventory "All 3 inventories" (default), pinned top bar on Today/Pipeline/Import, "Move to rep" on New-in-stock cards (crm_want_transfer, crm_active_reps, crm_want_transfers log). Undo: the drop lines in rollback.sql (run the commented update first to give moved requests back), and revert inventory.html, filters.js, export.js, arrivals.js, today.html, pipeline.html, import.html.
- Dec 24 (late morning): New in stock gets a mode (new arrivals / everything in stock by request date / both), ✓ Done (state 'done' in crm_arrival_seen) and collapsible customers. crm_new_arrivals now takes a 3rd arg p_mode; the previous versions of crm_new_arrivals and crm_arrival_mark are saved word for word in table crm_backup_fn_20261224 (run `drop function crm_new_arrivals(int,text,text);` then execute the saved def). Revert arrivals.js.
- Dec 24 (noon): WhatsApp customer requests are read again (wa-want-extract-runner edge function, source in crm/wa-want-extract-runner.ts; Claude Haiku via stage2-want-extract). Cron 'wa-want-extract-runner' every 2 min (skips when nothing to read) + 'want-thread-keys' every 15 min. Settings/cutoff/totals in crm_job_settings 'wa_want_extract' (set "enabled": false to pause). WhatsApp requests now belong to the rep whose line got the message (unless the customer is locked to another rep) - set_want_thread_keys; old version saved in crm_backup_fn_20261224. Undo: `select cron.unschedule('wa-want-extract-runner'); select cron.unschedule('want-thread-keys');` then restore set_want_thread_keys from the backup table; requests already made can be closed with `update wants set status='handled', closed_reason='undo wa reader' where source_channel='whatsapp' and created_at > '2026-12-24 16:00+00';`.
- Dec 28: Holds page (holds.html), strong/soft holds (inventory_holds.kind/note, crm_soft_holds, crm_hold_manual/crm_hold_change/crm_my_holds), Notify-me watch list (crm_item_watch, crm_item_watch_hits, crm_watch_add/remove, crm_my_watches, cron crm-watch-notify), saved customer details (crm_customer_profile, crm_customer_profile_get/save, crm_customer_invoice_defaults), quick filter chips on Inventory and Customers. Undo: `select cron.unschedule('crm-watch-notify');` then drop those functions/tables; revert holds.js, custdetails.js, holds.html, cart.js, inventory.html, customers.html, crm-common.js.
