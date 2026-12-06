-- Run by hand after the quote desk migration. pg_cron calls the database function.
-- 18:30 UTC is just after midnight in Asia/Kolkata.
-- To stop: select cron.unschedule('expire-quotes');

select cron.unschedule(jobname) from cron.job where jobname = 'expire-quotes';

select cron.schedule(
  'expire-quotes',
  '30 18 * * *',
  $$select app.expire_quotes();$$
);
