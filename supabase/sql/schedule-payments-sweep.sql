-- Needs: Database > Extensions: pg_cron and pg_net enabled.
-- Needs Vault secrets: payments_sweep_url = https://<ref>.supabase.co/functions/v1/razorpay-webhook?job=sweep
--                      payments_cron_secret = same value as the PAYMENTS_CRON_SECRET function secret
-- Do NOT put the service-role key or the Razorpay secret in Vault.
-- To stop: select cron.unschedule('payments-sweep');

select cron.unschedule(jobname) from cron.job where jobname = 'payments-sweep';

select cron.schedule('payments-sweep', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'payments_sweep_url'),
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'payments_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$$);
