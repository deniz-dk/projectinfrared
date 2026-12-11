-- Project Infrared: keep the daily email job's secret in Supabase Vault instead of in plain text in the schedule.
-- The secret is made inside the database and never written anywhere else. The "notify" function reads it through
-- public.notify_cron_secret() (service role only), and the notify-daily job reads it straight from Vault.
-- To rotate it later: select vault.update_secret(id, encode(extensions.gen_random_bytes(32), 'hex'))
--   from vault.secrets where name = 'notify_cron_secret';
-- The old CRON_SECRET function setting is no longer used.

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notify_cron_secret',
  'x-cron-secret header for the notify-daily job and the notify function')
where not exists (select 1 from vault.secrets where name = 'notify_cron_secret');

create or replace function public.notify_cron_secret() returns text
language sql stable security definer set search_path = ''
as $$ select decrypted_secret from vault.decrypted_secrets where name = 'notify_cron_secret' $$;
revoke all on function public.notify_cron_secret() from public, anon, authenticated;
grant execute on function public.notify_cron_secret() to service_role;

-- The daily job (replaces setup7-schedule.sql). 8:00 a.m. Toronto time in winter (13:00 UTC).
select cron.unschedule('notify-daily') where exists (select 1 from cron.job where jobname = 'notify-daily');
select cron.schedule(
  'notify-daily',
  '0 13 * * *',
  $$
  select net.http_post(
    url := 'https://bazqlqgoqamqofgzoioq.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_cron_secret')),
    body := '{}'::jsonb
  );
  $$
);
