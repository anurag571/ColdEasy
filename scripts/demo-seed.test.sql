-- Demo seed may mark only its own lead alerts as skipped.
-- The functions are not a migration. scripts/run-demo-db-test.ts inserts
-- supabase/sql/demo-seed-functions.sql at the marker, inside this transaction.
begin;
-- {{demo-seed-functions}}
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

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

-- A seeded database already has this tier. Reuse it; an empty one gets the row.
insert into dealer_price_tiers (id, name, discount_bps)
select '00000000-0000-0000-0000-000000000d31', 'Demo Dealer Standard', 1000
where not exists (
  select 1 from dealer_price_tiers where name = 'Demo Dealer Standard'
);
insert into dealer_price_tiers (id, name, discount_bps) values
  ('00000000-0000-0000-0000-000000000d32', 'Kept Dealer Tier', 500);
insert into organisations (id, name, type, state, state_code) values
  ('00000000-0000-0000-0000-000000000d21', 'Demo Clear Traders', 'dealer', 'Kerala', '32'),
  ('00000000-0000-0000-0000-000000000d22', 'Kept Cold Stores', 'dealer', 'Kerala', '32');
insert into dealer_profiles (organisation_id, territory_state_codes, price_tier_id) values
  ('00000000-0000-0000-0000-000000000d21', '{32}', (select id from dealer_price_tiers where name = 'Demo Dealer Standard')),
  ('00000000-0000-0000-0000-000000000d22', '{32}', '00000000-0000-0000-0000-000000000d32');
insert into dealer_notes (organisation_id, body, kind) values
  ('00000000-0000-0000-0000-000000000d21', 'demo-seed clear me', 'note'),
  ('00000000-0000-0000-0000-000000000d22', 'keep this note', 'note');
insert into quotes (
  quote_no, public_token, organisation_id, contact_id, owner_id,
  place_of_supply_state_code, valid_until, internal_notes
) values
  ('Q-99-90001', repeat('a', 32), '00000000-0000-0000-0000-000000000d21', '00000000-0000-0000-0000-000000000d02', '00000000-0000-0000-0000-000000000d01', '32', current_date + 15, 'demo-seed:clear'),
  ('Q-99-90002', repeat('b', 32), '00000000-0000-0000-0000-000000000d22', '00000000-0000-0000-0000-000000000d02', '00000000-0000-0000-0000-000000000d01', '32', current_date + 15, 'kept quote');

select public.demo_clear('00000000-0000-0000-0000-000000000d01');

select is(
  (select count(*)::int from dealer_profiles where organisation_id = '00000000-0000-0000-0000-000000000d21'),
  0, 'demo_clear removes the demo dealer profile');
select is(
  (select count(*)::int from dealer_profiles where organisation_id = '00000000-0000-0000-0000-000000000d22'),
  1, 'a dealer that is not demo data stays');
select is(
  (select count(*)::int from dealer_price_tiers where name = 'Demo Dealer Standard'),
  0, 'demo_clear removes the demo tier');
select is(
  (select count(*)::int from dealer_price_tiers where name = 'Kept Dealer Tier'),
  1, 'a tier that is not the demo tier stays');
select is(
  (select count(*)::int from dealer_notes where organisation_id = '00000000-0000-0000-0000-000000000d21'),
  0, 'demo_clear removes demo dealer notes');
select is(
  (select count(*)::int from dealer_notes where organisation_id = '00000000-0000-0000-0000-000000000d22'),
  1, 'a note on a dealer that is not demo data stays');
select is(
  (select count(*)::int from quotes where internal_notes = 'demo-seed:clear'),
  0, 'demo_clear removes a demo quote');
select is(
  (select count(*)::int from quotes where internal_notes = 'kept quote'),
  1, 'a quote that is not demo data stays');

select * from finish();
rollback;
