-- Needs: Database > Extensions: pg_cron and pg_net enabled.
-- Needs Vault secrets: site_rebuild_url = https://<ref>.supabase.co/functions/v1/site-rebuild
--                      site_rebuild_cron_secret = same value as SITE_REBUILD_CRON_SECRET
-- Set the function secret DEPLOY_HOOK_URL to the Vercel (staging) or Cloudflare Pages (production) deploy hook.
-- To stop: select cron.unschedule('site-rebuild');

select cron.unschedule(jobname) from cron.job where jobname = 'site-rebuild';

select cron.schedule('site-rebuild', '*/10 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'site_rebuild_url'),
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'site_rebuild_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$$);
