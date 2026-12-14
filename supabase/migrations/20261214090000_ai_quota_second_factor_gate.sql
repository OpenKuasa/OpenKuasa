-- Ask-Jebat's daily counter keeps the second-factor gate it had on 2026-10-10.
--
-- 20261010130000 put `uid is null or not private.mfa_ok()` at the top of
-- consume_ai_quota, so a session that still owes an authenticator code got -1
-- from the function, the same answer as having no session, and no counter row
-- was written. 20261030113000 restated the function "unchanged" but copied the
-- first version from 20261009090700, which predates the gate. The later file
-- wins on apply, so since then a session at aal1 with a verified authenticator
-- has been counted and let through: the RLS policy on ai_usage does not help,
-- because the writes happen inside a SECURITY DEFINER function owned by the
-- table owner. Restore the gate on the current body.

create or replace function public.consume_ai_quota(daily_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  uid uuid := auth.uid();
  new_count integer;
begin
  if uid is null or not private.mfa_ok() then
    return -1;
  end if;

  insert into public.ai_usage as u (user_id, day, count)
  values (uid, today, 1)
  on conflict (user_id, day)
  do update set count = u.count + 1
  returning u.count into new_count;

  if new_count > daily_limit then
    return -1;
  end if;
  return daily_limit - new_count;
end;
$$;

revoke all on function public.consume_ai_quota(integer) from public, anon;
grant execute on function public.consume_ai_quota(integer) to authenticated;
