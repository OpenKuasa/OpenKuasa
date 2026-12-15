-- A finance document is overdue on the Malaysian day, not the database's UTC day.
--
-- Both totals views compared due_date with current_date, which on a UTC connection flips at 08:00 in Kuala Lumpur:
-- for the first eight hours of every Malaysian day a bill or invoice due yesterday still read 'pending' or 'sent'
-- in the list, the dashboard's Overdue tile, the greeting counts and the Bendahara assistant. The repo already
-- works out every other day in Malaysia with (now() at time zone 'Asia/Kuala_Lumpur')::date (see the Lekiu
-- migrations). Only the overdue branch changes; every column, join and sum is carried over from the last definition
-- of each view (supplier_bill_totals 20261123110000, finance_invoice_totals 20261120120000), and create or replace
-- view keeps the existing grants.

create or replace view public.supplier_bill_totals with (security_invoker = true) as
select
  b.id,
  b.org_id,
  b.bill_no,
  b.supplier_ref,
  b.supplier_id,
  b.bill_date,
  b.due_date,
  b.status,
  b.notes,
  b.created_at,
  b.updated_at,
  b.posted_at,
  c.name as supplier_name,
  coalesce(l.total, 0)::numeric(14,2) as total,
  coalesce(p.paid, 0)::numeric(14,2) as paid,
  (coalesce(l.total, 0) - coalesce(p.paid, 0) - coalesce(sc.set_off, 0) - coalesce(k.credited, 0))::numeric(14,2) as balance,
  case
    when b.status in ('draft','void') then b.status
    -- A posted bill with no lines yet has nothing to pay; it is not Paid.
    when coalesce(l.total, 0) > 0 and coalesce(l.total, 0) - coalesce(p.paid, 0) - coalesce(sc.set_off, 0) - coalesce(k.credited, 0) <= 0 then 'paid'
    when b.due_date < (now() at time zone 'Asia/Kuala_Lumpur')::date then 'overdue'
    else 'pending'
  end as display_status,
  coalesce(sc.set_off, 0)::numeric(14,2) as set_off,
  -- 20261121100000: the bill's currency and rate, and its figures in ringgit (null while a foreign draft has no
  -- rate). balance_myr is the ringgit still carried on the bill; paid_myr is what posted payments carried off it.
  b.currency,
  b.fx_rate,
  b.fx_rate_source,
  b.fx_rate_date,
  b.fx_rate_provider,
  b.fx_rate_reference,
  (case when b.fx_rate is null then null else coalesce(l.subtotal_myr, 0) end)::numeric(14,2) as subtotal_myr,
  (case when b.fx_rate is null then null else coalesce(l.sst_myr, 0) end)::numeric(14,2) as sst_myr,
  (case when b.fx_rate is null then null else coalesce(l.subtotal_myr, 0) + coalesce(l.sst_myr, 0) end)::numeric(14,2) as total_myr,
  (case when b.fx_rate is null then null
        else coalesce(l.subtotal_myr, 0) + coalesce(l.sst_myr, 0) - coalesce(p.paid_myr, 0) - coalesce(sc.set_off, 0) - coalesce(k.credited, 0)
   end)::numeric(14,2) as balance_myr,
  (case when b.fx_rate is null then null else coalesce(p.paid_myr, 0) end)::numeric(14,2) as paid_myr,
  coalesce(k.credited, 0)::numeric(14,2) as credited
from public.supplier_bills b
join public.finance_contacts c on c.org_id = b.org_id and c.id = b.supplier_id
left join lateral (
  select sum(amount + sst_amount) as total, sum(amount_myr) as subtotal_myr, sum(sst_amount_myr) as sst_myr
  from public.supplier_bill_lines
  where org_id = b.org_id and bill_id = b.id
) l on true
left join lateral (
  -- Only posted money out counts as paid.
  -- 20261121100000: and in ringgit, what each carried off the bill (the amount, for a ringgit bill).
  select sum(a.amount) as paid, sum(coalesce(a.carried_myr, a.amount)) as paid_myr
  from public.finance_allocations a
  join public.finance_transactions t on t.org_id = a.org_id and t.id = a.transaction_id
  where a.org_id = b.org_id and a.bill_id = b.id and t.direction = 'out' and t.status = 'posted'
) p on true
left join lateral (
  -- Posted contra entries against the bill: settled with no money moving.
  select sum(cl.amount) as set_off
  from public.finance_contra_lines cl
  join public.finance_contras ce on ce.org_id = cl.org_id and ce.id = cl.contra_id
  where cl.org_id = b.org_id and cl.bill_id = b.id and ce.status = 'posted'
) sc on true
left join lateral (
  -- Credit from issued notes put on this bill. A note that is voided has none left on a bill.
  select sum(a.amount) as credited
  from public.finance_supplier_credit_applications a
  where a.org_id = b.org_id and a.bill_id = b.id
) k on true;

create or replace view public.finance_invoice_totals with (security_invoker = true) as
select
  i.id,
  i.org_id,
  i.customer_id,
  c.name as customer_name,
  i.invoice_no,
  i.invoice_date,
  i.due_date,
  i.notes,
  i.status,
  i.posted_at,
  i.einvoice_status,
  i.einvoice_uuid,
  i.created_by,
  i.created_at,
  i.updated_at,
  coalesce(l.subtotal, 0)::numeric(14,2) as subtotal,
  coalesce(l.sst, 0)::numeric(14,2) as sst,
  v.total::numeric(14,2) as total,
  v.paid::numeric(14,2) as paid,
  v.balance::numeric(14,2) as balance,
  case
    when i.status in ('draft','void') then i.status
    when v.total > 0 and v.balance <= 0 then 'paid'
    when i.due_date < (now() at time zone 'Asia/Kuala_Lumpur')::date then 'overdue'
    else 'sent'
  end as display_status,
  v.credited::numeric(14,2) as credited,
  v.refunded::numeric(14,2) as refunded,
  v.set_off::numeric(14,2) as set_off,
  i.currency,
  i.fx_rate,
  i.fx_rate_source,
  i.fx_rate_date,
  i.fx_rate_provider,
  i.fx_rate_reference,
  i.supply_date,
  (case when i.fx_rate is null then null else coalesce(l.subtotal_myr, 0) end)::numeric(14,2) as subtotal_myr,
  (case when i.fx_rate is null then null else coalesce(l.sst_myr, 0) end)::numeric(14,2) as sst_myr,
  (case when i.fx_rate is null then null else coalesce(l.subtotal_myr, 0) + coalesce(l.sst_myr, 0) end)::numeric(14,2) as total_myr,
  -- 20261120110000: what each posted payment carried off, in ringgit (balance for a ringgit invoice).
  (case when i.fx_rate is null then null else w.balance_myr end)::numeric(14,2) as balance_myr,
  (case when i.fx_rate is null then null else w.paid_myr end)::numeric(14,2) as paid_myr
from public.finance_invoices i
join public.finance_contacts c on c.org_id = i.org_id and c.id = i.customer_id
left join lateral (
  select sum(amount) as subtotal, sum(sst_amount) as sst, sum(amount_myr) as subtotal_myr, sum(sst_amount_myr) as sst_myr
  from public.finance_invoice_lines
  where org_id = i.org_id and invoice_id = i.id
) l on true
left join lateral (
  -- Only posted money in counts as paid.
  select sum(a.amount) as paid, sum(coalesce(a.carried_myr, a.amount)) as paid_myr
  from public.finance_allocations a
  join public.finance_transactions t on t.org_id = a.org_id and t.id = a.transaction_id
  where a.org_id = i.org_id and a.invoice_id = i.id and t.direction = 'in' and t.status = 'posted'
) p on true
left join lateral (
  -- Only issued credit notes reduce what is owed.
  -- 20261120120000: in ringgit, what each took off (amount_myr; the amount for a ringgit invoice).
  select sum(n.amount) as credited, sum(coalesce(n.amount_myr, n.amount)) as credited_myr
  from public.finance_credit_notes n
  where n.org_id = i.org_id and n.invoice_id = i.id and n.status = 'issued'
) k on true
left join lateral (
  -- Posted money out against the invoice itself.
  select sum(a.amount) as refunded, sum(coalesce(a.carried_myr, a.amount)) as refunded_myr
  from public.finance_allocations a
  join public.finance_transactions t on t.org_id = a.org_id and t.id = a.transaction_id
  where a.org_id = i.org_id and a.invoice_id = i.id and t.direction = 'out' and t.status = 'posted'
) ri on true
left join lateral (
  -- Posted money out against one of the invoice's credit notes.
  select sum(a.amount) as refunded, sum(coalesce(a.carried_myr, a.amount)) as refunded_myr
  from public.finance_credit_notes n
  join public.finance_allocations a on a.org_id = n.org_id and a.credit_note_id = n.id
  join public.finance_transactions t on t.org_id = a.org_id and t.id = a.transaction_id
  where n.org_id = i.org_id and n.invoice_id = i.id and t.direction = 'out' and t.status = 'posted'
) rn on true
left join lateral (
  -- Posted contra entries against the invoice: settled with no money moving.
  select sum(cl.amount) as set_off
  from public.finance_contra_lines cl
  join public.finance_contras ce on ce.org_id = cl.org_id and ce.id = cl.contra_id
  where cl.org_id = i.org_id and cl.invoice_id = i.id and ce.status = 'posted'
) sc on true
cross join lateral (
  select
    coalesce(l.subtotal, 0) + coalesce(l.sst, 0) as total,
    coalesce(p.paid, 0) as paid,
    coalesce(k.credited, 0) as credited,
    coalesce(ri.refunded, 0) + coalesce(rn.refunded, 0) as refunded,
    coalesce(sc.set_off, 0) as set_off,
    coalesce(l.subtotal, 0) + coalesce(l.sst, 0) - coalesce(p.paid, 0) - coalesce(k.credited, 0)
      + coalesce(ri.refunded, 0) + coalesce(rn.refunded, 0)
      - coalesce(sc.set_off, 0) as balance
) v
cross join lateral (
  -- 20261120110000: the same balance in ringgit. Money in and refunds count at what they carried
  -- (carried_myr; the amount for a ringgit document); 20261120120000: credit notes at what they took off
  -- (amount_myr); contra entries are ringgit (refused on a foreign invoice for all of stage 3).
  select
    coalesce(p.paid_myr, 0) as paid_myr,
    coalesce(l.subtotal_myr, 0) + coalesce(l.sst_myr, 0) - coalesce(p.paid_myr, 0) - coalesce(k.credited_myr, 0)
      + coalesce(ri.refunded_myr, 0) + coalesce(rn.refunded_myr, 0)
      - coalesce(sc.set_off, 0) as balance_myr
) w;
