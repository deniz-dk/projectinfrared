-- DRAFT, NOT APPLIED. Shared sign-in, step 1 of 2: runs on Infrared's Supabase project (bazqlqgoqamqofgzoioq).
-- Gives one account to Infrared and Gamma now; UltraViolet joins in step 2 (04-uv-move.sql).
--
-- What it does
--  1. public.site_members: which sites each account has joined. A sign-up joins the site it came from
--     (sign-up passes data.site). Using the same account on a sister site for the first time calls
--     public.join_site, after the person accepts that site's terms.
--  2. Infrared's admin pages count and list Infrared members only, never Gamma or UltraViolet people.
--  3. "Delete my account" on a site now leaves that site only. The account itself is deleted when it
--     belongs to no site any more.
--  4. Gamma's progress table (one row per block, the same shape the site keeps in the browser).
--
-- Safe to run twice. Nothing here changes what an existing Infrared member sees.

begin;

-- 1. Membership -------------------------------------------------------------------------------

create table if not exists public.site_members (
  user_id   uuid not null references auth.users(id) on delete cascade,
  site      text not null check (site in ('infrared', 'ultraviolet', 'gamma')),
  joined_at timestamptz not null default now(),
  consent   jsonb not null default '{}'::jsonb check (pg_column_size(consent) < 4000),
  primary key (user_id, site)
);
alter table public.site_members enable row level security;
drop policy if exists "read own sites" on public.site_members;
create policy "read own sites" on public.site_members for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.site_members from anon, public;
revoke insert, update, delete on public.site_members from authenticated;
grant select on public.site_members to authenticated;

-- Everyone who has an Infrared account today is an Infrared member, with the consent they gave at sign-up.
insert into public.site_members (user_id, site, joined_at, consent)
select u.id, 'infrared', u.created_at,
       coalesce(u.raw_user_meta_data - 'full_name' - 'site', '{}'::jsonb)
from auth.users u
on conflict do nothing;

-- A new account joins the site it signed up on. Sign-ups from an older copy of Infrared's page
-- don't send a site yet, so they count as Infrared.
create or replace function public.site_member_on_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s text := coalesce(new.raw_user_meta_data ->> 'site', 'infrared');
begin
  if s not in ('infrared', 'ultraviolet', 'gamma') then s := 'infrared'; end if;
  insert into public.site_members (user_id, site, joined_at, consent)
  values (new.id, s, new.created_at, coalesce(new.raw_user_meta_data - 'full_name' - 'site', '{}'::jsonb))
  on conflict do nothing;
  if s = 'ultraviolet' then perform public.site_setup(new.id, s, coalesce(new.raw_user_meta_data, '{}'::jsonb)); end if;
  return new;
end $$;
drop trigger if exists site_member_on_signup on auth.users;
create trigger site_member_on_signup after insert on auth.users
  for each row execute function public.site_member_on_signup();

-- Per-site rows a site needs the moment someone joins. Only UltraViolet has any (its profile and
-- newsletter row); step 2 fills this in. Infrared and Gamma make their rows when first used.
create or replace function public.site_setup(p_user uuid, p_site text, p_consent jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  return;
end $$;
revoke execute on function public.site_setup(uuid, text, jsonb) from public, anon, authenticated;

-- The site calls this after log-in. Returns true the first time this account is used here.
-- p_consent is what the person ticked in the one-time welcome: {"terms": true, "email_ok": bool}.
-- Without terms = true it joins nothing and returns false, so the site keeps showing the welcome.
create or replace function public.join_site(p_site text, p_consent jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  c jsonb;
  n int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_site not in ('infrared', 'ultraviolet', 'gamma') then raise exception 'unknown site'; end if;
  if exists (select 1 from public.site_members where user_id = uid and site = p_site) then return false; end if;
  if coalesce(p_consent ->> 'terms', '') <> 'true' then return false; end if;
  c := jsonb_build_object('terms_accepted_at', now(),
                          'email_ok', coalesce(p_consent ->> 'email_ok', '') = 'true',
                          'terms_version', left(p_consent ->> 'terms_version', 20),
                          'privacy_version', left(p_consent ->> 'privacy_version', 20));
  insert into public.site_members (user_id, site, consent) values (uid, p_site, c) on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform public.site_setup(uid, p_site, c); end if;
  return n > 0;
end $$;
revoke execute on function public.join_site(text, jsonb) from public, anon;
grant execute on function public.join_site(text, jsonb) to authenticated;

-- What a page needs to decide whether to show the welcome: the sites this account has joined.
create or replace function public.my_sites()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(site order by site), '{}') from public.site_members where user_id = (select auth.uid());
$$;
revoke execute on function public.my_sites() from public, anon;
grant execute on function public.my_sites() to authenticated;

-- Infrared's saved favorites and settings: only for accounts that have joined Infrared.
drop policy if exists "insert own prefs" on public.user_prefs;
create policy "insert own prefs" on public.user_prefs for insert to authenticated
  with check ((select auth.uid()) = user_id
              and exists (select 1 from public.site_members m where m.user_id = (select auth.uid()) and m.site = 'infrared'));

-- 2. Leaving one site --------------------------------------------------------------------------

-- Deletes this site's data for the signed-in account, and the account itself if no site is left.
-- Returns true when the whole account was deleted.
create or replace function public.leave_site(p_site text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_site = 'infrared' then
    update public.feedback set email = null, user_id = null where user_id = uid;
    update public.events set user_id = null where user_id = uid;
    delete from public.email_log where user_id = uid;
    delete from public.user_prefs where user_id = uid;
    delete from public.admins where user_id = uid;
  elsif p_site = 'gamma' then
    delete from gamma.progress where user_id = uid;
  elsif p_site = 'ultraviolet' then
    perform public.site_leave_uv(uid);  -- defined in step 2
  else
    raise exception 'unknown site';
  end if;
  delete from public.site_members where user_id = uid and site = p_site;
  if not exists (select 1 from public.site_members where user_id = uid) then
    delete from auth.users where id = uid;
    return true;
  end if;
  return false;
end $$;
revoke execute on function public.leave_site(text) from public, anon;
grant execute on function public.leave_site(text) to authenticated;

-- Infrared's page already calls this; it now leaves Infrared only.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.leave_site('infrared');
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- 3. Infrared's admin pages see Infrared members only -----------------------------------------

-- Not exposed to the API (leave site_admin out of Exposed schemas); only the admin functions read it.
create schema if not exists site_admin;
revoke all on schema site_admin from public, anon, authenticated;
create or replace view site_admin.infrared_users as
  select u.id, u.email, m.joined_at as created_at, u.last_sign_in_at, u.email_confirmed_at, u.raw_user_meta_data
  from auth.users u join public.site_members m on m.user_id = u.id and m.site = 'infrared';
revoke all on site_admin.infrared_users from public, anon, authenticated;

-- admin_overview and admin_users count and list accounts; point them at Infrared members.
-- (admin_user, admin_feed, admin_live and admin_feedback only look up an email by id, so they stay.)
do $$
declare f text;
begin
  for f in select pg_get_functiondef(p) from unnest(array['public.admin_overview(integer)'::regprocedure,
                                                          'public.admin_users()'::regprocedure]) p loop
    if position('site_admin.infrared_users' in f) = 0 then
      execute replace(f, 'auth.users', 'site_admin.infrared_users');
    end if;
  end loop;
end $$;

-- 4. Gamma ------------------------------------------------------------------------------------

-- After applying: add "gamma" to Exposed schemas (Project Settings > Data API).
create schema if not exists gamma;
grant usage on schema gamma to authenticated;

-- One row per block, holding what the site keeps in the browser as gm-med-<block>
-- ({"rev": {"lectureId": [true, false, ...]}}), plus k = 'set' for the notes settings (gm-med-set).
create table if not exists gamma.progress (
  user_id    uuid not null references auth.users(id) on delete cascade,
  k          text not null check (k ~ '^[a-z0-9-]{1,60}$'),
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000),
  updated_at timestamptz not null default now(),
  primary key (user_id, k)
);
alter table gamma.progress enable row level security;
drop policy if exists "own progress" on gamma.progress;
create policy "own progress" on gamma.progress for all to authenticated
  using ((select auth.uid()) = user_id
         and exists (select 1 from public.site_members m where m.user_id = (select auth.uid()) and m.site = 'gamma'))
  with check ((select auth.uid()) = user_id
         and exists (select 1 from public.site_members m where m.user_id = (select auth.uid()) and m.site = 'gamma'));
revoke all on gamma.progress from anon, public;
grant select, insert, update, delete on gamma.progress to authenticated;

commit;
