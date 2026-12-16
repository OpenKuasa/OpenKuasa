-- An order made from a quoted RFQ is dated on the Malaysian day, not the database's UTC day.
--
-- private.finance_make_rfq_order dated the purchase order it inserts with current_date, and looked up the order's
-- exchange rate for that same day. On a UTC connection current_date flips at 08:00 in Kuala Lumpur, so converting a
-- quoted RFQ at 07:30 on 1 January produced an order dated 31 December, in the previous year, with the rate of the
-- day before. Both public entry points that make an order (finance_convert_rfq and finance_award_rfq_lines) go
-- through this one function, so the fix is here. The repo already works out every other day in Malaysia with
-- (now() at time zone 'Asia/Kuala_Lumpur')::date; every other line of the definition is carried over unchanged from
-- 20261202090000_bendahara_rfq_split.sql.

create or replace function private.finance_make_rfq_order(target_org uuid, target_rfq uuid, only_lines uuid[], why text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r record;
  pid uuid;
  -- Scalars, null until set: a record that is never assigned cannot be read (55000) on the ringgit path.
  r_rate numeric;
  r_rate_date date;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  select status, supplier_id, notes, currency into r from public.finance_rfqs
  where org_id = target_org and id = target_rfq for update;
  if not found then
    raise exception 'the RFQ no longer exists' using errcode = 'FIN11';
  end if;
  if r.status <> 'quoted' then
    raise exception 'only a quoted RFQ becomes a purchase order' using errcode = 'FIN01';
  end if;
  if exists (
    select 1 from public.finance_purchase_orders
    where org_id = target_org and rfq_id = target_rfq and status <> 'cancelled'
  ) then
    raise exception 'the RFQ has a purchase order' using errcode = 'FIN22';
  end if;

  -- The order keeps the RFQ's currency; its rate is the one rule's for the order's own date (the RFQ's was
  -- indicative), marked 'bnm'; none when the rule has none (the form asks; FIN38 at submit).
  if r.currency <> 'MYR' then
    select s.rate, s.rate_date into r_rate, r_rate_date from private.finance_sst_fx_rate(r.currency, today) s;
  end if;

  insert into public.finance_purchase_orders
    (org_id, supplier_id, rfq_id, po_date, notes, status, payment_terms_days,
     currency, fx_rate, fx_rate_source, fx_rate_date, award_reason)
  values (
    target_org, r.supplier_id, target_rfq, today, r.notes, 'draft',
    (select c.payment_terms_days from public.finance_contacts c
      where c.org_id = target_org and c.id = r.supplier_id),
    r.currency,
    case when r.currency = 'MYR' then 1 else r_rate end,
    case when r.currency <> 'MYR' and r_rate is not null then 'bnm' end,
    case when r.currency <> 'MYR' then r_rate_date end,
    nullif(btrim(why), '')
  )
  returning id into pid;

  insert into public.finance_purchase_order_lines
    (org_id, purchase_order_id, position, product_id, description, quantity, uom, pack_size, unit_price, sst_rate)
  select target_org, pid, l.position, l.product_id, l.description, l.quantity, l.uom, l.pack_size, l.unit_price, l.sst_rate
  from public.finance_rfq_lines l
  where l.org_id = target_org and l.rfq_id = target_rfq and (only_lines is null or l.id = any (only_lines))
  order by l.position, l.id;

  return pid;
end $$;
revoke all on function private.finance_make_rfq_order(uuid, uuid, uuid[], text) from public, anon, service_role;
grant execute on function private.finance_make_rfq_order(uuid, uuid, uuid[], text) to authenticated;
