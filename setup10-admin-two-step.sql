-- Admin tools need two-step sign-in.
-- DO NOT RUN until the admin account has two-step sign-in turned on (Settings > Two-step sign-in)
-- and has logged out and back in with a code. Running it earlier locks the admin panel.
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
