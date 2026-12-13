-- DRAFT, NOT APPLIED. Shared sign-in, step 2 of 2: UltraViolet's tables move into a "uv" schema on
-- Infrared's Supabase project (bazqlqgoqamqofgzoioq). Run after 03-shared-core.sql.
-- Written from UltraViolet's live project (igdvjbgaawncwqwotvpr) on Dec 13, 2026: same tables, checks,
-- policies, column grants and functions, renamed public -> uv. Changes from the original:
--   * no trigger on auth.users: public.site_setup makes the UltraViolet profile and newsletter row when
--     someone signs up on UltraViolet or first uses their account there (newsletter only if they ticked it there)
--   * uv.admin_users counts UltraViolet members only (site_admin.ultraviolet_users)
--   * uv.delete_my_account leaves UltraViolet only (public.leave_site)
-- After applying: add "uv" to Exposed schemas. The data copy is step 2b at the end of this file.

begin;

create schema if not exists uv;
grant usage on schema uv to anon, authenticated;

-- Tables ---------------------------------------------------------------------------------------

create table uv.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (full_name is null or (char_length(btrim(full_name)) between 1 and 80)),
  role text not null default 'student' check (role in ('student', 'coach', 'admin')),
  created_at timestamptz not null default now()
);

create table uv.user_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  schools jsonb not null default '[]'::jsonb check (jsonb_typeof(schools) = 'array' and jsonb_array_length(schools) <= 40),
  med jsonb constraint med_small check (med is null or pg_column_size(med) < 200000),
  notes jsonb not null default '{}'::jsonb check (jsonb_typeof(notes) = 'object' and pg_column_size(notes) < 100000),
  newsletter boolean not null default false,
  updated_at timestamptz not null default now(),
  coaching_waitlist boolean not null default false,
  nl_topics text[] not null default '{}' constraint user_prefs_nl_topics_card check (cardinality(nl_topics) <= 12),
  email_token uuid not null default gen_random_uuid()
);
create unique index user_prefs_email_token on uv.user_prefs (email_token);

create table uv.coach_applications (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'needs_info', 'approved', 'rejected')),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  med_school text not null check (char_length(med_school) <= 120),
  training_level text not null check (char_length(training_level) <= 80),
  schools_coached text[] not null default '{}' check (cardinality(schools_coached) between 1 and 20),
  services text[] not null default '{}' check (cardinality(services) between 1 and 10),
  admissions_story text not null check (char_length(admissions_story) between 20 and 3000),
  bio text not null check (char_length(bio) between 20 and 1500),
  conflict_role boolean not null,
  conflict_details text check (conflict_details is null or char_length(conflict_details) <= 1000),
  proof_path text check (proof_path is null or char_length(proof_path) <= 300),
  agreed_terms boolean not null check (agreed_terms),
  reviewer_note text check (reviewer_note is null or char_length(reviewer_note) <= 2000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index coach_applications_one_open on uv.coach_applications (user_id) where status in ('pending', 'needs_info');
create index coach_applications_reviewed_by_idx on uv.coach_applications (reviewed_by);
create index coach_applications_status_idx on uv.coach_applications (status, created_at);
create index coach_applications_user_idx on uv.coach_applications (user_id);

create table uv.coaches (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 80),
  headline text check (headline is null or char_length(headline) <= 120),
  bio text check (bio is null or char_length(bio) <= 1500),
  schools text[] not null default '{}' constraint coaches_schools_card check (cardinality(schools) <= 20),
  services text[] not null default '{}' constraint coaches_services_card check (cardinality(services) <= 10),
  photo_url text check (photo_url is null or char_length(photo_url) <= 500)
            constraint coaches_photo_https check (photo_url is null or photo_url ~ '^https://'),
  visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table uv.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  visitor text not null check (char_length(visitor) between 8 and 40),
  session text not null check (char_length(session) between 8 and 40),
  kind text not null check (kind in ('view', 'search', 'outbound', 'error', 'signup', 'login', 'waitlist', 'coach_apply', 'save_school')),
  path text check (char_length(path) <= 200),
  ref text check (char_length(ref) <= 200),
  device text check (device in ('phone', 'tablet', 'desktop')),
  tz text check (char_length(tz) <= 60),
  lang text check (char_length(lang) <= 20),
  detail text check (char_length(detail) <= 300),
  signed_in boolean not null default false,
  constraint events_ids_safe check (visitor ~ '^[A-Za-z0-9_-]{8,40}$' and session ~ '^[A-Za-z0-9_-]{8,40}$'),
  constraint events_lang_safe check (lang is null or lang ~ '^[A-Za-z0-9-]{0,20}$'),
  constraint events_path_safe check (path is null or path !~ '[<>"''`\\[:cntrl:]]'),
  constraint events_ref_safe check (ref is null or ref !~ '[<>"''`\\[:cntrl:][:space:]]'),
  constraint events_tz_safe check (tz is null or tz ~ '^[A-Za-z0-9_+/-]{0,60}$')
);
create index events_created_idx on uv.events (created_at);
create index events_kind_created_idx on uv.events (kind, created_at);
create index events_session_created_idx on uv.events (session, created_at);

create table uv.feedback (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  email text,
  page text check (char_length(page) <= 200) constraint feedback_page_hash check (page is null or page ~ '^#'),
  kind text not null check (kind in ('error', 'data', 'idea', 'other')),
  message text not null check (char_length(message) between 5 and 4000),
  status text not null default 'new' check (status in ('new', 'reviewing', 'fixed', 'wont_fix')),
  reply text,
  created_at timestamptz not null default now()
);
create index feedback_user_idx on uv.feedback (user_id);

create table uv.news (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  school text check (school is null or char_length(school) <= 20),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  body text check (body is null or char_length(body) <= 4000),
  url text check (url is null or url ~ '^https://'),
  published boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null
);
create index news_created_by_idx on uv.news (created_by);
create index news_created_idx on uv.news (created_at desc);

create table uv.nl_sends (
  week date primary key,
  subject text,
  sent_at timestamptz not null default now(),
  recipients integer not null default 0,
  failed integer not null default 0,
  note text
);

-- Not reachable from the API (no grants); the newsletter's cron job reads its key here.
create table uv.app_secrets (name text primary key, value text not null);

alter table uv.profiles enable row level security;
alter table uv.user_prefs enable row level security;
alter table uv.coach_applications enable row level security;
alter table uv.coaches enable row level security;
alter table uv.events enable row level security;
alter table uv.feedback enable row level security;
alter table uv.news enable row level security;
alter table uv.nl_sends enable row level security;
alter table uv.app_secrets enable row level security;

-- Functions ------------------------------------------------------------------------------------

create or replace function uv.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from uv.profiles where id = (select auth.uid()) and role = 'admin')
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;

-- Policies -------------------------------------------------------------------------------------

create policy "read own profile" on uv.profiles for select to authenticated using (((select auth.uid()) = id) or (select uv.is_admin()));
create policy "update own name" on uv.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "insert own prefs" on uv.user_prefs for insert to authenticated with check ((select auth.uid()) = user_id and exists (select 1 from public.site_members m where m.user_id = (select auth.uid()) and m.site = 'ultraviolet'));
create policy "read own prefs" on uv.user_prefs for select to authenticated using ((select auth.uid()) = user_id);
create policy "update own prefs" on uv.user_prefs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "edit when info requested" on uv.coach_applications for update to authenticated
  using (((select auth.uid()) = user_id) and status = 'needs_info')
  with check (((select auth.uid()) = user_id) and status = 'pending' and (proof_path is null or split_part(proof_path, '/', 1) = ((select auth.uid()))::text));
create policy "read own or admin" on uv.coach_applications for select to authenticated using (((select auth.uid()) = user_id) or (select uv.is_admin()));
create policy "submit own application" on uv.coach_applications for insert to authenticated
  with check (((select auth.uid()) = user_id) and exists (select 1 from public.site_members m where m.user_id = (select auth.uid()) and m.site = 'ultraviolet') and status = 'pending' and reviewer_note is null and reviewed_by is null and reviewed_at is null
              and (proof_path is null or split_part(proof_path, '/', 1) = ((select auth.uid()))::text));
create policy "coach edits own profile" on uv.coaches for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "members see visible, own, or all if admin" on uv.coaches for select to authenticated using (visible or (select auth.uid()) = user_id or (select uv.is_admin()));
create policy "visitors see visible coaches" on uv.coaches for select to anon using (visible);
create policy "anyone adds events" on uv.events for insert to anon, authenticated with check (true);
create policy "read own feedback" on uv.feedback for select to authenticated using (((select auth.uid()) = user_id) or (select uv.is_admin()));
create policy "send feedback" on uv.feedback for insert to authenticated with check ((select auth.uid()) = user_id and exists (select 1 from public.site_members m where m.user_id = (select auth.uid()) and m.site = 'ultraviolet'));
create policy "admins add news" on uv.news for insert to authenticated with check ((select uv.is_admin()));
create policy "admins delete news" on uv.news for delete to authenticated using ((select uv.is_admin()));
create policy "admins edit news" on uv.news for update to authenticated using ((select uv.is_admin())) with check ((select uv.is_admin()));
create policy "everyone reads published news" on uv.news for select to anon using (published);
create policy "members read published, admins all" on uv.news for select to authenticated using (published or (select uv.is_admin()));
create policy "admins read sends" on uv.nl_sends for select to authenticated using ((select uv.is_admin()));

-- Grants (the same table and column grants UltraViolet has today) -------------------------------

revoke all on all tables in schema uv from anon, authenticated, public;
grant select on uv.profiles, uv.user_prefs, uv.coach_applications, uv.coaches, uv.feedback, uv.news, uv.nl_sends to authenticated;
grant select on uv.news to anon;
grant delete on uv.news to authenticated;
grant update (full_name) on uv.profiles to authenticated;
grant insert (user_id, schools, med, notes, newsletter, updated_at, coaching_waitlist, nl_topics),
      update (user_id, schools, med, notes, newsletter, updated_at, coaching_waitlist, nl_topics) on uv.user_prefs to authenticated;
grant insert (full_name, med_school, training_level, schools_coached, services, admissions_story, bio, conflict_role, conflict_details, proof_path, agreed_terms)
  on uv.coach_applications to authenticated;
grant update (status, full_name, med_school, training_level, schools_coached, services, admissions_story, bio, conflict_role, conflict_details, proof_path)
  on uv.coach_applications to authenticated;
grant select (display_name, headline, bio, schools, services, visible, created_at) on uv.coaches to anon;
grant update (display_name, headline, bio, schools, services, photo_url) on uv.coaches to authenticated;
grant insert (visitor, session, kind, path, ref, device, tz, lang, detail, signed_in) on uv.events to anon, authenticated;
grant insert (email, page, kind, message) on uv.feedback to authenticated;
grant insert (school, title, body, url, published), update (school, title, body, url, published) on uv.news to authenticated;

-- Functions, continued -------------------------------------------------------------------------

create or replace function uv.events_rate_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from uv.events e where e.session = new.session and e.created_at > now() - interval '1 minute') >= 60
     or (select count(*) from uv.events e where e.session = new.session and e.created_at > now() - interval '1 day') >= 2000 then
    return null;
  end if;
  return new;
end $$;
create trigger events_rate_limit before insert on uv.events for each row execute function uv.events_rate_limit();

create or replace function uv.feedback_set_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := (select auth.uid());
  new.email := (select u.email from auth.users u where u.id = new.user_id);
  return new;
end $$;
create trigger feedback_set_email before insert on uv.feedback for each row execute function uv.feedback_set_email();

-- UltraViolet members only, for uv.admin_users. Not exposed to the API.
create or replace view site_admin.ultraviolet_users as
  select u.id, u.email, m.joined_at as created_at, u.last_sign_in_at, u.email_confirmed_at, u.raw_user_meta_data
  from auth.users u join public.site_members m on m.user_id = u.id and m.site = 'ultraviolet';
revoke all on site_admin.ultraviolet_users from public, anon, authenticated;

create or replace function uv.admin_coaching()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  return json_build_object(
    'apps', (select coalesce(json_agg(json_build_object('k', status, 'n', n)), '[]') from (select status, count(*) n from uv.coach_applications group by 1) t),
    'avg_review_days', (select round(avg(extract(epoch from reviewed_at - created_at) / 86400)::numeric, 1) from uv.coach_applications where reviewed_at is not null),
    'oldest_pending_days', (select round((extract(epoch from now() - min(created_at)) / 86400)::numeric, 1) from uv.coach_applications where status = 'pending'),
    'coaches', (select count(*) from uv.coaches),
    'live', (select count(*) from uv.coaches where visible),
    'coverage', (select coalesce(json_agg(json_build_object('k', s, 'n', n, 'live', live) order by n desc), '[]') from (select s, count(*) n, count(*) filter (where visible) live from uv.coaches, unnest(schools) s group by 1) t),
    'services', (select coalesce(json_agg(json_build_object('k', s, 'n', n) order by n desc), '[]') from (select s, count(*) n from uv.coaches, unnest(services) s group by 1) t),
    'applied_for', (select coalesce(json_agg(json_build_object('k', s, 'n', n) order by n desc), '[]') from (select s, count(*) n from uv.coach_applications, unnest(schools_coached) s group by 1) t),
    'waitlist', (select count(*) from uv.user_prefs where coaching_waitlist)
  );
end $$;

create or replace function uv.admin_newsletter()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  return jsonb_build_object(
    'subscribers', (select count(*) from uv.user_prefs p join auth.users u on u.id = p.user_id where p.newsletter and u.email_confirmed_at is not null),
    'last', (select to_jsonb(s) from uv.nl_sends s order by week desc limit 1)
  );
end $$;

create or replace function uv.admin_stats()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  return json_build_object(
    'accounts', (select count(*) from uv.profiles),
    'new_this_week', (select count(*) from uv.profiles where created_at > now() - interval '7 days'),
    'coaches', (select count(*) from uv.profiles where role = 'coach'),
    'coaches_live', (select count(*) from uv.coaches where visible),
    'pending_apps', (select count(*) from uv.coach_applications where status = 'pending'),
    'newsletter', (select count(*) from uv.user_prefs where newsletter),
    'waitlist', (select count(*) from uv.user_prefs where coaching_waitlist),
    'feedback_new', (select count(*) from uv.feedback where status = 'new')
  );
end $$;

create or replace function uv.admin_traffic(days integer default 30)
returns json language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := date_trunc('day', now() at time zone 'America/Toronto') at time zone 'America/Toronto' - make_interval(days => greatest(1, least(days, 365)) - 1);
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  return (
    with v as (select * from uv.events where created_at >= since),
    views as (select * from v where kind = 'view'),
    sess as (select session, count(*) n, min(created_at) t0, max(created_at) t1 from views group by session),
    prev as (select count(distinct visitor) visitors, count(*) views from uv.events where kind = 'view' and created_at >= since - (now() - since) and created_at < since)
    select json_build_object(
      'since', since,
      'visitors', (select count(distinct visitor) from views),
      'views', (select count(*) from views),
      'sessions', (select count(*) from sess),
      'pages_per_session', (select round(avg(n)::numeric, 1) from sess),
      'bounce_rate', (select round(100.0 * count(*) filter (where n = 1) / nullif(count(*), 0)) from sess),
      'avg_session_min', (select round(avg(extract(epoch from t1 - t0) / 60) filter (where n > 1 and t1 - t0 < interval '3 hours')::numeric, 1) from sess),
      'prev_visitors', (select visitors from prev),
      'prev_views', (select views from prev),
      'today_visitors', (select count(distinct visitor) from views where created_at >= date_trunc('day', now() at time zone 'America/Toronto') at time zone 'America/Toronto'),
      'returning_pct', (select round(100.0 * count(*) filter (where first_seen < since) / nullif(count(*), 0)) from (select visitor, (select min(created_at) from uv.events e2 where e2.visitor = x.visitor) first_seen from (select distinct visitor from views) x) r),
      'signed_in_pct', (select round(100.0 * count(*) filter (where signed_in) / nullif(count(*), 0)) from views),
      'daily', (select coalesce(json_agg(json_build_object('d', d, 'visitors', coalesce(vis, 0), 'views', coalesce(vw, 0)) order by d), '[]') from (
                 select gs::date d, x.vis, x.vw from generate_series((since at time zone 'America/Toronto')::date, (now() at time zone 'America/Toronto')::date, interval '1 day') gs
                 left join (select (created_at at time zone 'America/Toronto')::date d, count(distinct visitor) vis, count(*) vw from views group by 1) x on x.d = gs::date) z),
      'pages', (select coalesce(json_agg(json_build_object('k', path, 'n', n, 'u', u) order by n desc), '[]') from (select coalesce(nullif(split_part(path, '/', 1), ''), 'home') || case when split_part(path, '/', 2) <> '' then '/' || split_part(path, '/', 2) else '' end path, count(*) n, count(distinct visitor) u from views group by 1 order by 2 desc limit 25) t),
      'schools', (select coalesce(json_agg(json_build_object('k', s, 'n', n, 'u', u) order by n desc), '[]') from (select substr(split_part(path, '/', 1), 8) s, count(*) n, count(distinct visitor) u from views where path like 'school-%' group by 1 order by 2 desc) t),
      'refs', (select coalesce(json_agg(json_build_object('k', r, 'n', n) order by n desc), '[]') from (select coalesce(nullif(ref, ''), 'Direct or unknown') r, count(distinct session) n from views where ref is not null or true group by 1 order by 2 desc limit 15) t),
      'devices', (select coalesce(json_agg(json_build_object('k', coalesce(device, 'unknown'), 'n', n) order by n desc), '[]') from (select device, count(distinct visitor) n from views group by 1) t),
      'regions', (select coalesce(json_agg(json_build_object('k', coalesce(tz, 'unknown'), 'n', n) order by n desc), '[]') from (select tz, count(distinct visitor) n from views group by 1 order by 2 desc limit 15) t),
      'langs', (select coalesce(json_agg(json_build_object('k', coalesce(lang, 'unknown'), 'n', n) order by n desc), '[]') from (select split_part(lang, '-', 1) lang, count(distinct visitor) n from views group by 1 order by 2 desc limit 8) t),
      'hours', (select coalesce(json_agg(json_build_object('h', h, 'n', coalesce(n, 0)) order by h), '[]') from (select gs h, x.n from generate_series(0, 23) gs left join (select extract(hour from created_at at time zone 'America/Toronto')::int h, count(*) n from views group by 1) x on x.h = gs) t),
      'weekdays', (select coalesce(json_agg(json_build_object('w', w, 'n', coalesce(n, 0)) order by w), '[]') from (select gs w, x.n from generate_series(0, 6) gs left join (select extract(dow from created_at at time zone 'America/Toronto')::int w, count(*) n from views group by 1) x on x.w = gs) t),
      'searches', (select coalesce(json_agg(json_build_object('k', detail, 'n', n) order by n desc), '[]') from (select lower(btrim(detail)) detail, count(*) n from v where kind = 'search' and detail is not null group by 1 order by 2 desc limit 20) t),
      'outbound', (select coalesce(json_agg(json_build_object('k', detail, 'n', n) order by n desc), '[]') from (select detail, count(*) n from v where kind = 'outbound' group by 1 order by 2 desc limit 15) t),
      'errors', (select coalesce(json_agg(json_build_object('k', detail, 'p', path, 'n', n, 'last', last) order by last desc), '[]') from (select detail, max(path) path, count(*) n, max(created_at) last from v where kind = 'error' group by 1 order by 4 desc limit 20) t),
      'funnel', json_build_object(
        'visitors', (select count(distinct visitor) from views),
        'viewed_school', (select count(distinct visitor) from views where path like 'school-%'),
        'signups', (select count(distinct visitor) from v where kind = 'signup'),
        'saved_school', (select count(distinct visitor) from v where kind = 'save_school'),
        'waitlist', (select count(distinct visitor) from v where kind = 'waitlist'))
    )
  );
end $$;

create or replace function uv.admin_update_feedback(fid bigint, new_status text, new_reply text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  update uv.feedback set status = new_status, reply = coalesce(new_reply, reply) where id = fid;
end $$;

create or replace function uv.admin_users(days integer default 30)
returns json language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(days, 365)));
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  return json_build_object(
    'total', (select count(*) from site_admin.ultraviolet_users),
    'confirmed', (select count(*) from site_admin.ultraviolet_users where email_confirmed_at is not null),
    'new', (select count(*) from site_admin.ultraviolet_users where created_at >= since),
    'active_7', (select count(*) from site_admin.ultraviolet_users where last_sign_in_at >= now() - interval '7 days'),
    'active_30', (select count(*) from site_admin.ultraviolet_users where last_sign_in_at >= now() - interval '30 days'),
    'roles', (select coalesce(json_agg(json_build_object('k', role, 'n', n)), '[]') from (select role, count(*) n from uv.profiles group by 1) t),
    'newsletter', (select count(*) from uv.user_prefs where newsletter),
    'waitlist', (select count(*) from uv.user_prefs where coaching_waitlist),
    'with_schools', (select count(*) from uv.user_prefs where med ? 'mine' and med->'mine' <> '{}'::jsonb),
    'avg_schools', (select round(avg(cnt)::numeric, 1) from (select (select count(*) from jsonb_object_keys(med->'mine')) cnt from uv.user_prefs where med ? 'mine' and jsonb_typeof(med->'mine') = 'object' and med->'mine' <> '{}'::jsonb) t),
    'tracked', (select coalesce(json_agg(json_build_object('k', k, 'n', n) order by n desc), '[]') from (select k, count(*) n from uv.user_prefs, jsonb_object_keys(case when jsonb_typeof(med->'mine') = 'object' then med->'mine' else '{}'::jsonb end) k group by 1 order by 2 desc) t),
    'statuses', (select coalesce(json_agg(json_build_object('k', st, 'n', n) order by n desc), '[]') from (select x.value->>'st' st, count(*) n from uv.user_prefs, jsonb_each(case when jsonb_typeof(med->'mine') = 'object' then med->'mine' else '{}'::jsonb end) x group by 1) t),
    'cycles', (select coalesce(json_agg(json_build_object('k', c, 'n', n) order by c), '[]') from (select med->>'cycle' c, count(*) n from uv.user_prefs where med ? 'cycle' group by 1) t),
    'daily', (select coalesce(json_agg(json_build_object('d', d, 'n', coalesce(n, 0)) order by d), '[]') from (
               select gs::date d, x.n from generate_series((since at time zone 'America/Toronto')::date, (now() at time zone 'America/Toronto')::date, interval '1 day') gs
               left join (select (created_at at time zone 'America/Toronto')::date d, count(*) n from site_admin.ultraviolet_users group by 1) x on x.d = gs::date) z),
    'recent', (select coalesce(json_agg(json_build_object('name', p.full_name, 'role', p.role, 'at', u.created_at, 'confirmed', u.email_confirmed_at is not null, 'last', u.last_sign_in_at) order by u.created_at desc), '[]')
               from (select * from site_admin.ultraviolet_users order by created_at desc limit 15) u join uv.profiles p on p.id = u.id)
  );
end $$;

create or replace function uv.review_coach_application(app_id bigint, decision text, note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a uv.coach_applications;
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  if decision not in ('approved', 'rejected', 'needs_info') then raise exception 'bad decision'; end if;
  select * into a from uv.coach_applications where id = app_id for update;
  if not found then raise exception 'no such application'; end if;
  if a.status not in ('pending', 'needs_info') then raise exception 'already decided'; end if;
  update uv.coach_applications set status = decision, reviewer_note = note, reviewed_by = auth.uid(), reviewed_at = now() where id = app_id;
  if decision = 'approved' then
    update uv.profiles set role = 'coach' where id = a.user_id and role = 'student';
    insert into uv.coaches (user_id, display_name, bio, schools, services)
    values (a.user_id, a.full_name, a.bio, a.schools_coached, a.services) on conflict (user_id) do nothing;
  end if;
end $$;

create or replace function uv.set_coach_visible(coach uuid, show boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not uv.is_admin() then raise exception 'admins only'; end if;
  update uv.coaches set visible = show, updated_at = now() where user_id = coach;
end $$;

-- "Delete my account" on UltraViolet leaves UltraViolet only.
create or replace function uv.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.leave_site('ultraviolet');
end $$;

revoke execute on all functions in schema uv from public, anon;
grant execute on function uv.is_admin(), uv.admin_coaching(), uv.admin_newsletter(), uv.admin_stats(), uv.admin_traffic(integer),
  uv.admin_update_feedback(bigint, text, text), uv.admin_users(integer), uv.review_coach_application(bigint, text, text),
  uv.set_coach_visible(uuid, boolean), uv.delete_my_account() to authenticated;
revoke execute on function uv.events_rate_limit(), uv.feedback_set_email() from authenticated;

-- Joining and leaving UltraViolet (fills in the empty hooks from 03-shared-core.sql) --------------

create or replace function public.site_setup(p_user uuid, p_site text, p_consent jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_site = 'ultraviolet' then
    insert into uv.profiles (id, full_name)
    select u.id, nullif(left(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), 80), '')
    from auth.users u where u.id = p_user
    on conflict (id) do nothing;
    -- newsletter only if they ticked it on UltraViolet (its sign-up form, or the welcome when joining)
    insert into uv.user_prefs (user_id, newsletter)
    values (p_user, coalesce(p_consent ->> 'email_ok', '') = 'true')
    on conflict (user_id) do nothing;
  end if;
end $$;
revoke execute on function public.site_setup(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.site_leave_uv(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update uv.feedback set email = null, user_id = null where user_id = p_user;
  update uv.news set created_by = null where created_by = p_user;
  update uv.coach_applications set reviewed_by = null where reviewed_by = p_user;
  delete from uv.coach_applications where user_id = p_user;
  delete from uv.coaches where user_id = p_user;
  delete from uv.user_prefs where user_id = p_user;
  delete from uv.profiles where id = p_user;
end $$;
revoke execute on function public.site_leave_uv(uuid) from public, anon, authenticated;

-- Coach documents bucket and its rules (same as on UltraViolet's project) ------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coach-docs', 'coach-docs', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;
create policy "uv admin removes coach docs" on storage.objects for delete to authenticated
  using (bucket_id = 'coach-docs' and (select uv.is_admin()));
create policy "uv read own coach docs or admin" on storage.objects for select to authenticated
  using (bucket_id = 'coach-docs' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select uv.is_admin())));
create policy "uv remove own coach docs" on storage.objects for delete to authenticated
  using (bucket_id = 'coach-docs' and (storage.foldername(name))[1] = ((select auth.uid()))::text);
create policy "uv upload own coach docs" on storage.objects for insert to authenticated
  with check (bucket_id = 'coach-docs' and (storage.foldername(name))[1] = ((select auth.uid()))::text);

commit;

-- Step 2b, at switch-over (run by Claude with Nali's yes, not part of this file's transaction) --------
-- UltraViolet has 3 accounts. 2 already exist on Infrared with the same email: their UltraViolet rows
-- are copied onto the Infrared account's id. 1 is new: its auth.users and auth.identities rows are
-- copied as they are (same id, same password hash), so that person logs in with the same password.
-- Then copied: uv.profiles, uv.user_prefs (with the id mapping), uv.nl_sends, uv.events (no user ids),
-- and public.site_members rows ('ultraviolet', joined_at = their UltraViolet sign-up date, consent from
-- their UltraViolet sign-up). The admin's UltraViolet admin role carries over in uv.profiles.role;
-- the admin's two-step sign-in factor already exists on Infrared, so is_admin() keeps working.
-- No coach applications, coaches, feedback, news or coach documents exist yet, so none to copy.
-- Cron jobs (same schedules, now pointing at this project and the uv tables):
--   select cron.schedule('uv-events-retention', '15 7 * * *', $$ delete from uv.events where created_at < now() - interval '12 months' $$);
--   uv-sunday-12 / uv-sunday-13: as on UltraViolet, with url https://bazqlqgoqamqofgzoioq.supabase.co/functions/v1/uv-newsletter
--   and the key read from uv.app_secrets (a new key, set in the function's secrets at the same time).
