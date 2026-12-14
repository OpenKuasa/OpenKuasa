-- Ask-Jebat daily quota second-factor check. Run it after
-- 20261214090000_ai_quota_second_factor_gate.sql. It leaves nothing behind: the
-- block always ends with RAISE, so every user, counter row and helper below is
-- rolled back. Read the message:
--   AI_QUOTA_SECOND_FACTOR_CHECK PASSED ...   or   ... FAILED: <what went wrong>
-- It acts as a signed-in person the way the app does (the authenticated role,
-- with that person's id and assurance level in request.jwt.claims).
do $$
declare
  plain_id uuid := gen_random_uuid();
  owed_id uuid := gen_random_uuid();
  passed_id uuid := gen_random_uuid();
  got integer;
  n int;
  fails text[] := '{}';
begin
  insert into auth.users (id, email) values
    (plain_id, 'quota-plain@example.com'),
    (owed_id, 'quota-owed@example.com'),
    (passed_id, 'quota-passed@example.com');
  -- Two of the three have a verified authenticator, so their aal1 session owes a code.
  insert into auth.mfa_factors (user_id, status, factor_type, secret) values
    (owed_id, 'verified', 'totp', 'x'),
    (passed_id, 'verified', 'totp', 'x');

  -- One call to the quota as `who`, in a session at assurance level `aal`.
  execute $f$
    create function pg_temp.q(who uuid, aal text) returns integer language plpgsql as $b$
    declare answer integer;
    begin
      perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text, true);
      set local role authenticated;
      answer := public.consume_ai_quota(50);
      reset role;
      return answer;
    end $b$
  $f$;

  got := pg_temp.q(plain_id, 'aal1');
  if got is distinct from 49 then fails := fails || format('a user with no authenticator got %s, expected 49', got); end if;

  got := pg_temp.q(owed_id, 'aal1');
  if got is distinct from -1 then fails := fails || format('a session that owes a code got %s, expected -1', got); end if;

  got := pg_temp.q(passed_id, 'aal2');
  if got is distinct from 49 then fails := fails || format('a verified session got %s, expected 49', got); end if;

  select count(*) into n from public.ai_usage where user_id = owed_id;
  if n <> 0 then fails := fails || format('the refused session still wrote %s counter rows', n); end if;
  select count(*) into n from public.ai_usage where user_id = plain_id;
  if n <> 1 then fails := fails || format('the user without an authenticator left %s counter rows, expected 1', n); end if;
  select count(*) into n from public.ai_usage where user_id = passed_id;
  if n <> 1 then fails := fails || format('the verified session left %s counter rows, expected 1', n); end if;

  fails := array_remove(fails, null);
  if array_length(fails, 1) is null then
    raise exception 'AI_QUOTA_SECOND_FACTOR_CHECK PASSED (everything rolled back)';
  end if;
  raise exception 'AI_QUOTA_SECOND_FACTOR_CHECK FAILED: %', array_to_string(fails, ' | ');
end $$;
