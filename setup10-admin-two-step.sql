-- Admin tools need two-step sign-in.
-- Run on Dec 11, 2026 after the admin account turned on two-step sign-in (verified authenticator factor).
-- If the admin ever loses the authenticator app, run the Undo below in the SQL editor first.
--
-- What it does: is_admin() only answers true when this browser's login went through the
-- authenticator-app code (aal2). Every admin_* function and track()'s "leave admins out of the
-- stats" check call is_admin(), so they all follow. No RLS policy uses it.
--
-- Undo: run the same statement without the "and ... = 'aal2'" line.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;
