-- Needs: Database > Extensions: pg_cron and pg_net enabled.
-- Needs Vault secrets: lead_alerts_url = https://<ref>.supabase.co/functions/v1/lead-alerts
--                      lead_alerts_cron_secret = same value as the LEAD_ALERTS_CRON_SECRET function secret
-- Do NOT put the service-role key in Vault for this: pg_net writes decrypted headers into
-- net.http_request_queue, readable by any DB login. A single-purpose secret limits the blast radius.
-- To stop: select cron.unschedule('lead-alerts-sweep'); select cron.unschedule('lead-alerts-digest');

select cron.unschedule(jobname) from cron.job where jobname in ('lead-alerts-sweep', 'lead-alerts-digest');

select cron.schedule('lead-alerts-sweep', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'lead_alerts_url'),
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lead_alerts_cron_secret')),
    body := '{"job":"sweep"}'::jsonb, timeout_milliseconds := 30000);
$$);

-- 03:30 UTC = 09:00 IST
select cron.schedule('lead-alerts-digest', '30 3 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'lead_alerts_url'),
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lead_alerts_cron_secret')),
    body := '{"job":"digest"}'::jsonb, timeout_milliseconds := 30000);
$$);

-- To stop: select cron.unschedule('lead-alerts-sweep'); select cron.unschedule('lead-alerts-digest');
