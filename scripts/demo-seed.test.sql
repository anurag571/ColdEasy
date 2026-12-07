-- Demo seed may mark only its own lead alerts as skipped.
-- The functions are not a migration. scripts/run-demo-db-test.ts inserts
-- supabase/sql/demo-seed-functions.sql at the marker, inside this transaction.
begin;
-- {{demo-seed-functions}}
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000d01', 'demo-seed-owner@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-000000000d01', 'Demo Seed Owner', 'owner');
insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-000000000d02', '+919000000998', 'Demo Seed Contact');

-- The fail-safe default is production. This change rolls back with the test.
update app.settings set environment = 'local';

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;

insert into leads (id, contact_id, type, utm) values
  ('00000000-0000-0000-0000-000000000d11', '00000000-0000-0000-0000-000000000d02', 'product_enquiry', '{"source":"demo-seed"}'::jsonb),
  ('00000000-0000-0000-0000-000000000d12', '00000000-0000-0000-0000-000000000d02', 'product_enquiry', '{"source":"website"}'::jsonb);

select public.demo_skip_lead_alerts(
  '00000000-0000-0000-0000-000000000d01',
  '00000000-0000-0000-0000-000000000d11'
);

select is(
  (select status::text from lead_alerts where lead_id = '00000000-0000-0000-0000-000000000d11'),
  'skipped', 'a demo lead alert is skipped and is not sent');
select is(
  (select status::text from lead_alerts where lead_id = '00000000-0000-0000-0000-000000000d12'),
  'pending', 'a lead without the demo tag is left pending');

select throws_ok(
  $$select public.demo_skip_lead_alerts(
      '00000000-0000-0000-0000-000000000d01',
      '00000000-0000-0000-0000-000000000d12')$$,
  '42501',
  null,
  'skip refuses a lead that is not demo data');

select * from finish();
rollback;
