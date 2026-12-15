-- A sent quotation is expired on the Malaysian day, not the database's UTC day.
--
-- finance_quotation_totals compared valid_until with current_date, which on a UTC connection flips at 08:00 in
-- Kuala Lumpur: for the first eight hours of every Malaysian day a quotation whose valid-until date was yesterday
-- still read 'sent' in the quotation list, the sales screens and the Bendahara assistant. The repo already works out
-- every other day in Malaysia with (now() at time zone 'Asia/Kuala_Lumpur')::date (see the Lekiu migrations and
-- 20261215090000_bendahara_overdue_malaysia_day). Only the expiry branch changes; every column, join and sum is
-- carried over from the last definition of the view (20261119160000_bendahara_quotation_currency), and create or
-- replace view keeps the existing grants.

create or replace view public.finance_quotation_totals with (security_invoker = true) as
select
  q.id,
  q.org_id,
  q.customer_id,
  c.name as customer_name,
  q.quotation_no,
  q.quote_date,
  q.valid_until,
  q.notes,
  q.status,
  q.sent_at,
  q.accepted_at,
  q.created_by,
  q.created_at,
  q.updated_at,
  coalesce(l.subtotal, 0)::numeric(14,2) as subtotal,
  coalesce(l.sst, 0)::numeric(14,2) as sst,
  (coalesce(l.subtotal, 0) + coalesce(l.sst, 0))::numeric(14,2) as total,
  case
    when q.status = 'sent' and q.valid_until < (now() at time zone 'Asia/Kuala_Lumpur')::date then 'expired'
    else q.status
  end as display_status,
  x.id as invoice_id,
  x.invoice_no,
  q.currency,
  q.fx_rate,
  q.fx_rate_source,
  q.fx_rate_date,
  (case when q.fx_rate is null then null else coalesce(l.subtotal_myr, 0) end)::numeric(14,2) as subtotal_myr,
  (case when q.fx_rate is null then null else coalesce(l.sst_myr, 0) end)::numeric(14,2) as sst_myr,
  (case when q.fx_rate is null then null else coalesce(l.subtotal_myr, 0) + coalesce(l.sst_myr, 0) end)::numeric(14,2) as total_myr
from public.finance_quotations q
join public.finance_contacts c on c.org_id = q.org_id and c.id = q.customer_id
left join lateral (
  select sum(amount) as subtotal, sum(sst_amount) as sst, sum(amount_myr) as subtotal_myr, sum(sst_amount_myr) as sst_myr
  from public.finance_quotation_lines
  where org_id = q.org_id and quotation_id = q.id
) l on true
left join public.finance_invoices x
  on x.org_id = q.org_id and x.quotation_id = q.id and x.status <> 'void';
