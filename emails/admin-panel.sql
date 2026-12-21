-- Project Infrared: site analytics and the admin panel (applied to Supabase on 2026-11-27).
-- Visitors' browsers send page views and actions through public.track(); nobody can read or change the events table
-- directly. Only accounts listed in public.admins can call the admin_* functions. The admin account is added
-- separately (not in this file) so no email address is committed to the repo:
--   insert into public.admins (user_id) select id from auth.users where email = '<admin email>';

create table if not exists public.admins (user_id uuid primary key references auth.users (id) on delete cascade);
alter table public.admins enable row level security; -- no policies: invisible to the site

-- Browsers of admins (counted out of every statistic, including visits made while logged out)
create table if not exists public.excluded_vids (vid text primary key, added_at timestamptz not null default now());
alter table public.excluded_vids enable row level security;

create table if not exists public.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  vid text not null,          -- random id kept in the browser (localStorage), no cookie
  sid text not null,          -- one visit (sessionStorage, ends when the tab closes or after 30 idle minutes)
  user_id uuid references auth.users (id) on delete set null,
  kind text not null,         -- view, time, tab, search, save, unsave, note, share, compare, print, report, outbound, signup, login, logout, feedback, quiz
  page text,                  -- the page's address, e.g. #ent/income
  label text,                 -- tab name, search words, outbound domain, specialty saved…
  ref text,                   -- referring site (first view of a visit only)
  device text, browser text, os text, tz text, lang text,
  w int,                      -- screen width
  secs int                    -- time on page (kind = time)
);
alter table public.events enable row level security; -- no policies: writes only through track(), reads only through admin_*
create index if not exists events_at on public.events (at desc);
create index if not exists events_kind_at on public.events (kind, at desc);
create index if not exists events_user on public.events (user_id, at desc) where user_id is not null;
create index if not exists events_vid on public.events (vid, at desc);
create index if not exists events_sid on public.events (sid, at);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Up to 40 events per call. The account is taken from the signed-in session, never from the browser.
create or replace function public.track(e jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare n int; v text;
begin
  if jsonb_typeof(e) is distinct from 'array' then return 0; end if;
  v := left(e -> 0 ->> 'vid', 40);
  if public.is_admin() then
    if v is not null and v <> '' then
      insert into public.excluded_vids (vid) values (v) on conflict do nothing;
      delete from public.events where vid = v;
    end if;
    return 0;
  end if;
  insert into public.events (vid, sid, user_id, kind, page, label, ref, device, browser, os, tz, lang, w, secs)
  select left(x ->> 'vid', 40), left(x ->> 'sid', 40), auth.uid(), x ->> 'kind',
         left(x ->> 'page', 200), left(x ->> 'label', 200), left(x ->> 'ref', 200),
         left(x ->> 'device', 10), left(x ->> 'browser', 20), left(x ->> 'os', 20), left(x ->> 'tz', 60), left(x ->> 'lang', 20),
         case when x ->> 'w' ~ '^\d{1,5}$' then (x ->> 'w')::int end,
         case when x ->> 'secs' ~ '^\d{1,6}$' then least((x ->> 'secs')::int, 7200) end
  from jsonb_array_elements(e) with ordinality as t (x, i)
  where i <= 40
    and coalesce(x ->> 'vid', '') <> '' and coalesce(x ->> 'sid', '') <> ''
    and x ->> 'kind' in ('view','time','tab','search','save','unsave','note','share','compare','print','report','outbound','signup','login','logout','feedback','quiz')
    and not exists (select 1 from public.excluded_vids ex where ex.vid = left(x ->> 'vid', 40));
  get diagnostics n = row_count;
  -- Keep visit records for two years (the privacy policy promises this)
  if random() < 0.002 then delete from public.events where at < now() - interval '2 years'; end if;
  return n;
end $$;
revoke all on function public.track(jsonb) from public;
grant execute on function public.track(jsonb) to anon, authenticated;

-- ---------- admin read functions ----------
create or replace function public.admin_overview(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d int := least(greatest(coalesce(p_days, 30), 1), 400);
  zone text := 'America/Toronto';
  since timestamptz := now() - make_interval(days => d);
  prev timestamptz := now() - make_interval(days => 2 * d);
  today timestamptz := date_trunc('day', now() at time zone zone) at time zone zone;
  r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  with ev as (select * from public.events where at >= prev and vid not in (select vid from public.excluded_vids)),
  cur as (select * from ev where at >= since),
  vw as (select * from cur where kind = 'view'),
  sess as (select sid, count(*) filter (where kind = 'view') views, min(at) started from cur group by sid),
  firsts as (select distinct on (sid) sid, page, ref, device, browser, os, tz, lang, vid from vw order by sid, at),
  prof as (select p.*, u.email, u.created_at ucreated from public.user_prefs p join auth.users u on u.id = p.user_id)
  select jsonb_build_object(
    'days', d,
    'kpi', jsonb_build_object(
      'users', (select count(*) from auth.users),
      'users_new', (select count(*) from auth.users where created_at >= since),
      'users_new_prev', (select count(*) from auth.users where created_at >= prev and created_at < since),
      'users_new_7', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
      'members_active', (select count(distinct user_id) from cur where user_id is not null),
      'signins_7', (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
      'newsletter', (select count(*) from public.user_prefs where prep -> 'notify' ->> 'email' = 'true'),
      'carms', (select count(*) from public.user_prefs where prep ->> 'carms' = 'true'),
      'quiz', (select count(*) from public.user_prefs where quiz is not null),
      'visitors_today', (select count(distinct vid) from ev where at >= today),
      'views_today', (select count(*) from ev where at >= today and kind = 'view'),
      'visitors', (select count(distinct vid) from cur),
      'visitors_prev', (select count(distinct vid) from ev where at < since),
      'views', (select count(*) from vw),
      'views_prev', (select count(*) from ev where at < since and kind = 'view'),
      'sessions', (select count(*) from sess where views > 0),
      'bounce', (select round(100.0 * count(*) filter (where views = 1) / nullif(count(*) filter (where views > 0), 0)) from sess),
      'pps', (select round(avg(views)::numeric, 1) from sess where views > 0),
      'secs', (select round(avg(secs)) from cur where kind = 'time' and secs between 2 and 1800),
      'returning', (select round(100.0 * count(*) filter (where exists (select 1 from public.events o where o.vid = c.vid and o.at < since)) / nullif(count(*), 0))
                    from (select distinct vid from cur) c),
      'feedback_open', (select count(*) from public.feedback where coalesce(status, 'new') in ('new', 'reviewing')),
      'emails', (select count(*) from public.email_log where sent_at >= since),
      'live', (select count(distinct vid) from ev where at >= now() - interval '5 minutes')
    ),
    'daily', (select jsonb_agg(jsonb_build_object('d', dd::date,
                'views', (select count(*) from vw where (vw.at at time zone zone)::date = dd::date),
                'visitors', (select count(distinct vid) from cur where (cur.at at time zone zone)::date = dd::date),
                'members', (select count(distinct user_id) from cur where (cur.at at time zone zone)::date = dd::date),
                'signups', (select count(*) from auth.users u where (u.created_at at time zone zone)::date = dd::date)) order by dd)
              from generate_series((now() at time zone zone)::date - (d - 1), (now() at time zone zone)::date, interval '1 day') dd),
    'pages', (select coalesce(jsonb_agg(x order by x.views desc), '[]') from (
                select page, count(*) views, count(distinct vid) visitors,
                       (select round(avg(secs)) from cur t where t.kind = 'time' and t.page = vw.page and t.secs between 2 and 1800) secs
                from vw group by page order by count(*) desc limit 600) x),
    'tabs', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select label, count(*) n from cur where kind = 'tab' group by label order by n desc limit 30) x),
    'actions', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from cur where kind not in ('view', 'time', 'tab') group by kind) x),
    'saved', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select label, count(*) n from cur where kind = 'save' group by label order by n desc limit 30) x),
    'searches', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select lower(label) label, count(*) n, count(distinct vid) people from cur where kind = 'search' group by lower(label) order by n desc limit 40) x),
    'outbound', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select label, count(*) n from cur where kind = 'outbound' group by label order by n desc limit 25) x),
    'referrers', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select coalesce(nullif(ref, ''), '(direct)') ref, count(*) n from firsts group by 1 order by n desc limit 25) x),
    'entries', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select page, count(*) n from firsts group by page order by n desc limit 20) x),
    'devices', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(device, '?') k, count(distinct vid) n from firsts group by 1) x),
    'browsers', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(browser, '?') k, count(distinct vid) n from firsts group by 1) x),
    'oses', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(os, '?') k, count(distinct vid) n from firsts group by 1) x),
    'tzs', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select coalesce(tz, '?') k, count(distinct vid) n from firsts group by 1 order by n desc limit 15) x),
    'langs', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select coalesce(lang, '?') k, count(distinct vid) n from firsts group by 1 order by n desc limit 10) x),
    'hours', (select coalesce(jsonb_agg(jsonb_build_array(dw, hr, n)), '[]') from (
                select extract(isodow from at at time zone zone)::int dw, extract(hour from at at time zone zone)::int hr, count(*) n from vw group by 1, 2) x),
    'favorites', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
                select k, count(*) n from public.user_prefs p, jsonb_array_elements_text(case when jsonb_typeof(p.shortlist) = 'array' then p.shortlist else '[]' end) k group by k order by n desc limit 40) x),
    'picks', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
                select k, count(*) n from public.user_prefs p, jsonb_array_elements_text(case when jsonb_typeof(p.top_picks) = 'array' then p.top_picks else '[]' end) k group by k order by n desc limit 20) x),
    'topics', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
                select k, count(*) n from public.user_prefs p, jsonb_array_elements_text(case when jsonb_typeof(p.prep -> 'notify' -> 'topics') = 'array' then p.prep -> 'notify' -> 'topics' else '[]' end) k
                where p.prep -> 'notify' ->> 'email' = 'true' group by k) x),
    'quiz_top', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
                select quiz -> 'top' -> 0 ->> 'id' k, count(*) n from public.user_prefs where quiz -> 'top' -> 0 ->> 'id' is not null group by 1 order by n desc limit 15) x),
    'new_users', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
                select u.id, u.email, p.username, u.created_at from auth.users u left join public.user_prefs p on p.user_id = u.id order by u.created_at desc limit 8) x),
    'signup_refs', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
                select coalesce(nullif(f.ref, ''), '(direct)') ref, count(*) n from auth.users u
                cross join lateral (select e.ref from public.events e where e.vid in (select distinct vid from public.events where user_id = u.id) and e.kind = 'view' order by e.at limit 1) f
                where u.created_at >= since group by 1 order by n desc limit 10) x)
  ) into r;
  return r;
end $$;

create or replace function public.admin_live() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(x order by x.last desc), '[]') from (
    select e.vid, max(e.at) last, min(e.at) first, count(*) filter (where kind = 'view') views,
           (array_agg(e.page order by e.at desc) filter (where kind = 'view'))[1] page,
           (array_agg(e.device order by e.at desc))[1] device, (array_agg(e.tz order by e.at desc))[1] tz,
           (array_agg(e.ref order by e.at) filter (where e.ref is not null))[1] ref,
           (array_agg(e.user_id order by e.at desc) filter (where e.user_id is not null))[1] user_id,
           (select u.email from auth.users u where u.id = (array_agg(e.user_id order by e.at desc) filter (where e.user_id is not null))[1]) email
    from public.events e where e.at >= now() - interval '30 minutes' group by e.vid) x);
end $$;

create or replace function public.admin_feed(p_limit int default 200, p_kind text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(x order by x.at desc), '[]') from (
    select e.at, e.vid, e.kind, e.page, e.label, e.ref, e.device, e.tz, e.secs, e.user_id, u.email
    from public.events e left join auth.users u on u.id = e.user_id
    where (p_kind is null or e.kind = p_kind) and e.kind <> 'time'
    order by e.at desc limit least(greatest(coalesce(p_limit, 200), 1), 1000)) x);
end $$;

create or replace function public.admin_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select u.id, u.email, p.username, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null confirmed,
           exists (select 1 from public.admins a where a.user_id = u.id) admin,
           case when jsonb_typeof(p.shortlist) = 'array' then jsonb_array_length(p.shortlist) else 0 end favs,
           case when jsonb_typeof(p.notes) = 'object' then (select count(*) from jsonb_object_keys(p.notes)) else 0 end notes,
           case when jsonb_typeof(p.top_picks) = 'array' then jsonb_array_length(p.top_picks) else 0 end picks,
           p.quiz is not null quiz,
           coalesce(p.prep -> 'notify' ->> 'email' = 'true', false) newsletter,
           coalesce(p.prep ->> 'carms' = 'true', false) carms,
           p.prep ->> 'year' yr,
           (select count(*) from public.events e where e.user_id = u.id and e.kind = 'view') views,
           (select count(*) from public.events e where e.user_id = u.id and e.kind = 'view' and e.at >= now() - interval '30 days') views30,
           (select count(distinct e.sid) from public.events e where e.user_id = u.id) sessions,
           (select max(e.at) from public.events e where e.user_id = u.id) last_seen,
           (select count(*) from public.feedback f where f.user_id = u.id) feedback
    from auth.users u left join public.user_prefs p on p.user_id = u.id) x);
end $$;

create or replace function public.admin_user(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare vids text[];
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select array_agg(distinct vid) into vids from public.events where user_id = p_id;
  return jsonb_build_object(
    'user', (select to_jsonb(x) from (select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.raw_user_meta_data -> 'consent' consent from auth.users u where u.id = p_id) x),
    'prefs', (select to_jsonb(x) from (select p.username, p.shortlist, p.top_picks, p.comparisons, p.quiz, p.weights, p.sort, p.updated_at,
                (select coalesce(jsonb_agg(k), '[]') from jsonb_object_keys(case when jsonb_typeof(p.notes) = 'object' then p.notes else '{}' end) k) note_keys,
                p.prep -> 'notify' notify, p.prep ->> 'carms' carms, p.prep ->> 'year' yr, p.prep ->> 'applying' applying
              from public.user_prefs p where p.user_id = p_id) x),
    'devices', coalesce(array_length(vids, 1), 0),
    'events', (select coalesce(jsonb_agg(x order by x.at desc), '[]') from (
                select e.at, e.sid, e.kind, e.page, e.label, e.ref, e.device, e.browser, e.os, e.tz, e.secs, e.user_id is not null signed_in
                from public.events e where e.vid = any (coalesce(vids, '{}')) or e.user_id = p_id order by e.at desc limit 600) x),
    'emails', (select coalesce(jsonb_agg(x order by x.sent_at desc), '[]') from (select key, sent_at from public.email_log where user_id = p_id order by sent_at desc limit 60) x),
    'feedback', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (select id, kind, page, message, status, reply, created_at from public.feedback where user_id = p_id) x)
  );
end $$;

create or replace function public.admin_feedback() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select f.id, f.user_id, coalesce(u.email, f.email) email, p.username, f.kind, f.page, f.message, coalesce(f.status, 'new') status, f.reply, f.created_at
    from public.feedback f left join auth.users u on u.id = f.user_id left join public.user_prefs p on p.user_id = f.user_id) x);
end $$;

create or replace function public.admin_feedback_set(p_id bigint, p_status text, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('new', 'reviewing', 'fixed', 'wont_fix') then raise exception 'bad status'; end if;
  update public.feedback set status = p_status, reply = nullif(left(trim(coalesce(p_reply, '')), 4000), '') where id = p_id;
end $$;

create or replace function public.admin_content() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare zone text := 'America/Toronto';
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'sweeps', (select coalesce(jsonb_agg(x order by x.ran_at desc), '[]') from (select s.ran_at, s.checked, s.found, s.note from public.news_sweeps s order by ran_at desc limit 12) x),
    'news_weeks', (select coalesce(jsonb_agg(x order by x.wk), '[]') from (
                    select date_trunc('week', added_at at time zone zone)::date wk, count(*) n
                    from public.news_items where added_at >= now() - interval '120 days' group by 1) x),
    'news_kinds', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from public.news_items group by kind) x),
    'news_total', (select count(*) from public.news_items),
    'news_specs', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (select k, count(*) n from public.news_items, unnest(specs) k group by k order by n desc limit 50) x),
    'updates', (select coalesce(jsonb_agg(x order by x.day desc), '[]') from (select day, specs, title from public.site_updates order by day desc limit 15) x),
    'emails', (select coalesce(jsonb_agg(x order by x.d desc), '[]') from (
                select (sent_at at time zone zone)::date d, key k, count(*) n from public.email_log where sent_at >= now() - interval '90 days' group by 1, 2) x),
    'email_total', (select count(*) from public.email_log),
    'subs', (select count(*) from public.user_prefs where prep -> 'notify' ->> 'email' = 'true'),
    'sub_specs', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
                select k, count(*) n from public.user_prefs p, jsonb_array_elements_text(case when jsonb_typeof(p.prep -> 'notify' -> 'specs') = 'array' then p.prep -> 'notify' -> 'specs' else '[]' end) k
                where p.prep -> 'notify' ->> 'email' = 'true' group by k order by n desc limit 30) x)
  );
end $$;

-- Devices that keep coming back, with or without an account (added 2026-12-21).
-- A device is the random browser id (vid). "Coming back" means visits on two or more different days, Toronto time.
create or replace function public.admin_devices() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare zone text := 'America/Toronto';
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return (
    with ev as (select * from public.events where vid not in (select vid from public.excluded_vids)),
    dev as (
      select e.vid, min(e.at) first, max(e.at) last,
             count(distinct (e.at at time zone zone)::date) days,
             count(distinct (e.at at time zone zone)::date) filter (where e.at >= now() - interval '30 days') days30,
             count(distinct e.sid) visits,
             count(*) filter (where e.kind = 'view') views,
             coalesce(sum(e.secs) filter (where e.kind = 'time' and e.secs between 2 and 1800), 0) secs,
             (array_agg(e.device order by e.at desc))[1] device,
             (array_agg(e.browser order by e.at desc))[1] browser,
             (array_agg(e.os order by e.at desc))[1] os,
             (array_agg(e.tz order by e.at desc))[1] tz,
             (array_agg(e.ref order by e.at) filter (where e.ref <> ''))[1] ref,
             (array_agg(e.user_id order by e.at desc) filter (where e.user_id is not null))[1] user_id
      from ev e group by e.vid),
    fav as (
      select distinct on (vid) vid, page from (
        select vid, page, count(*) n from ev where kind = 'view' and page not in ('#home', '#account') group by vid, page) p
      order by vid, n desc, page)
    select jsonb_build_object(
      'total', (select count(*) from dev),
      'returning', (select count(*) from dev where days >= 2),
      'returning_anon', (select count(*) from dev where days >= 2 and user_id is null),
      'active7', (select count(*) from dev where days >= 2 and last >= now() - interval '7 days'),
      'list', (select coalesce(jsonb_agg(x order by x.days desc, x.last desc), '[]') from (
                 select d.*, f.page top, u.email, p.username
                 from dev d left join fav f on f.vid = d.vid
                 left join auth.users u on u.id = d.user_id
                 left join public.user_prefs p on p.user_id = d.user_id
                 where d.days >= 2 order by d.days desc, d.last desc limit 1000) x)));
end $$;

-- One device's history. Works for any browser that has been counted, signed in or not.
create or replace function public.admin_device(p_vid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'vid', p_vid,
    'totals', (select to_jsonb(x) from (
                 select min(at) first, max(at) last, count(distinct (at at time zone 'America/Toronto')::date) days,
                        count(distinct sid) visits, count(*) filter (where kind = 'view') views
                 from public.events where vid = p_vid) x),
    'member', (select to_jsonb(x) from (
                 select e.user_id id, u.email, p.username from public.events e
                 join auth.users u on u.id = e.user_id left join public.user_prefs p on p.user_id = e.user_id
                 where e.vid = p_vid order by e.at desc limit 1) x),
    'events', (select coalesce(jsonb_agg(x order by x.at desc), '[]') from (
                 select at, sid, kind, page, label, ref, device, browser, os, tz, secs, user_id is not null signed_in
                 from public.events where vid = p_vid order by at desc limit 1000) x));
end $$;

do $$ declare f text; begin
  foreach f in array array['admin_overview(int)', 'admin_live()', 'admin_feed(int, text)', 'admin_users()', 'admin_user(uuid)', 'admin_feedback()', 'admin_feedback_set(bigint, text, text)', 'admin_content()', 'admin_devices()', 'admin_device(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Defence in depth: the raw tables are never reachable from the site, even if a policy were added by mistake
revoke all on table public.events, public.admins, public.excluded_vids from anon, authenticated;
