-- The push sender keeps no table grant, on a fresh project too.
--
-- 20261125200500_push_subscriptions.sql states the boundary in words ("The sender (service
-- role) gets no table grants: it works only through push_pending and push_result") and
-- revoked public, anon and authenticated, but not service_role. A fresh Supabase project
-- grants service_role ALL on every table a migration creates, so on a project built from
-- these migrations the sender held select, insert, update, delete and truncate on both
-- tables. 20261010100000_activity_invites_notifications_avatars.sql left public.notifications
-- the same way.
--
-- push_notifications_check reads the boundary off the catalogue and has therefore read
-- `FAILED (1): the sender holds 4 table privileges and 9 notification columns, or usage on
-- private: it should hold none` on any database with a Supabase project's defaults.
--
-- A table-level revoke also drops the matching column grants. Only service_role is named
-- here: anon and authenticated were already closed by the two migrations above, and their
-- own grants on push_subscriptions (select, delete) and notifications (select, read_at) are
-- what the app reads them with.

revoke all on public.push_subscriptions from service_role;
revoke all on public.notifications from service_role;
