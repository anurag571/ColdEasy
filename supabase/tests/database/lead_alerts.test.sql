-- Lead alert outbox, routing, claim locking, and RLS.
-- Run: npm run db:test  (needs Docker / supabase start).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000f1', 'alert-owner@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000f2', 'alert-ops@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000f3', 'alert-mkt@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000f4', 'alert-support@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000f1', 'Alert Owner', 'owner'),
  ('00000000-0000-0000-0000-0000000000f2', 'Alert Ops', 'operations'),
  ('00000000-0000-0000-0000-0000000000f3', 'Alert Marketing', 'marketing'),
  ('00000000-0000-0000-0000-0000000000f4', 'Alert Support', 'support');

insert into contacts (id, mobile_e164, name, email, pincode) values
  ('00000000-0000-0000-0000-0000000000f5', '+919876500099', 'Zzqx Testname', 'pii@example.test', '560001');

create function pg_temp.act_as(p_uid uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end $$;
create function pg_temp.act_as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
end $$;
create function pg_temp.reset_actor() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

select pg_temp.act_as_service();

insert into leads (id, contact_id, type, state, organisation, message) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f5', 'bulk', 'Karnataka', 'Testorg Pvt', 'secret message text'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000f5', 'contact', 'Karnataka', null, null),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000f5', 'distributor', 'Karnataka', null, null),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000f5', 'privacy', null, null, null);
insert into leads (id, contact_id, type, answers) values
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000f5', 'contact', '{"enquiry_type":"media"}'::jsonb);
insert into leads (id, contact_id, type) values
  ('00000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-0000000000f5', 'signup'),
  ('00000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000f5', 'notify_me');

select is(
  (select route::text from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a1'),
  'sales', 'bulk routes to sales');
select is(
  (select route::text from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a2'),
  'sales', 'contact routes to sales');
select is(
  (select route::text from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a3'),
  'partners', 'distributor routes to partners');
select is(
  (select route::text from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a4'),
  'escalation', 'privacy routes to escalation');
select is(
  (select route::text from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a5'),
  'partners', 'media contact routes to partners');
select is(
  (select count(*) from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a6'),
  0::bigint, 'signup creates no alert');
select is(
  (select count(*) from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a7'),
  0::bigint, 'notify_me creates no alert');

select is((select count(*) from claim_lead_alerts(20, null)), 5::bigint, 'claim takes each pending alert once');
select is((select count(*) from claim_lead_alerts(20, null)), 0::bigint, 'a second claim returns nothing');
update lead_alerts set claimed_at = now() - interval '11 minutes' where status = 'sending';
select is(
  (select count(*) from claim_lead_alerts(20, null)),
  5::bigint,
  'a claim stuck in sending for 10 minutes can be taken again');

select pg_temp.reset_actor();
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
insert into leads (id, contact_id, type) values
  ('00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000f5', 'bulk');
select is(
  (select count(*) from lead_alerts where lead_id = '00000000-0000-0000-0000-0000000000a8'),
  0::bigint, 'a staff insert does not alert');
select lives_ok(
  $$insert into alert_recipients (route, email, label) values ('sales', 'sales@example.test', 'Sales inbox')$$,
  'owner can add a recipient');
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select cmp_ok(
  (select count(*) from lead_alerts),
  '>=',
  5::bigint,
  'operations reads lead alerts');
select is((select count(*) from alert_recipients), 0::bigint, 'operations cannot read recipients');
select throws_ok(
  $$insert into alert_recipients (route, email) values ('sales', 'ops@example.test')$$,
  '42501', null, 'operations cannot add a recipient');
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f3');
select is((select count(*) from lead_alerts), 0::bigint, 'marketing cannot read lead alerts');
select is((select count(*) from alert_recipients), 0::bigint, 'marketing cannot read recipients');
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f4');
select is((select count(*) from lead_alerts), 0::bigint, 'support cannot read lead alerts');
select is((select count(*) from alert_recipients), 0::bigint, 'support cannot read recipients');
select pg_temp.reset_actor();

select pg_temp.act_as_anon();
select throws_ok('select * from lead_alerts', '42501', null, 'anon cannot read lead alerts');
select throws_ok('select * from alert_recipients', '42501', null, 'anon cannot read recipients');
select pg_temp.reset_actor();

select pg_temp.act_as_service();
insert into alert_digests (digest_date) values ('2026-12-04');
insert into alert_digests (digest_date) values ('2026-12-04') on conflict do nothing;
select is(
  (select count(*) from alert_digests where digest_date = '2026-12-04'),
  1::bigint,
  'second digest insert for the same date does nothing');

update leads
set created_at = now() - interval '30 hours'
where id = '00000000-0000-0000-0000-0000000000a1';

select ok(not (public.lead_digest_data(now() - interval '24 hours') ? 'name'), 'digest has no name key');
select ok(not (public.lead_digest_data(now() - interval '24 hours') ? 'email'), 'digest has no email key');
select ok(
  not (public.lead_digest_data(now() - interval '24 hours') ? 'mobile_e164'),
  'digest has no mobile key');
select ok(
  position('Zzqx' in public.lead_digest_data(now() - interval '24 hours')::text) = 0
    and position('pii@example.test' in public.lead_digest_data(now() - interval '24 hours')::text) = 0
    and position('mobile_e164' in public.lead_digest_data(now() - interval '24 hours')::text) = 0,
  'digest payload does not repeat contact fields');

select * from finish();
rollback;
