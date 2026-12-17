-- RLS and guard-rule tests. Run: npm run db:test  (needs `supabase start`).
-- Every test runs inside one transaction that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(38);

-- ---------------------------------------------------------------------------
-- Fixtures (synthetic data only)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ops@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'mkt@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'support@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'dev@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 'stranger@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Owner', 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'Test Ops', 'operations'),
  ('00000000-0000-0000-0000-0000000000a3', 'Test Marketing', 'marketing'),
  ('00000000-0000-0000-0000-0000000000a4', 'Test Support', 'support'),
  ('00000000-0000-0000-0000-0000000000a5', 'Test Developer', 'developer');

insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-0000000000c1', '+919999900001', 'Synthetic Person');

insert into leads (id, contact_id, type, owner_id, message) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'bulk', '00000000-0000-0000-0000-0000000000a4', 'private note'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1', 'contact', null, null);

insert into orders (id, contact_id, status, ship_name, ship_line1, ship_city, ship_state, ship_pincode, subtotal_paise, total_paise)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'pending_payment',
        'Synthetic Person', '1 Test Road', 'Hyderabad', 'Telangana', '500001', 399000, 399000);

-- Helper: act as a user with a given MFA level.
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
create function pg_temp.reset_actor() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public (anon)
-- ---------------------------------------------------------------------------
select pg_temp.act_as_anon();
select is((select count(*) from products), 6::bigint, 'anon sees the 6 published products');
select is((select count(*) from product_variants), 8::bigint, 'anon sees their 8 variants');
select ok((select count(*) from faqs) > 0, 'anon sees published FAQs');
select throws_ok('select * from contacts', '42501', null, 'anon cannot read contacts');
select throws_ok('select * from leads', '42501', null, 'anon cannot read leads');
select throws_ok('select * from orders', '42501', null, 'anon cannot read orders');
select throws_ok('select * from audit_log', '42501', null, 'anon cannot read the audit log');
select throws_ok($$insert into leads (contact_id, type) values ('00000000-0000-0000-0000-0000000000c1', 'contact')$$,
  '42501', null, 'anon cannot insert leads directly');
select throws_ok($$update product_variants set price_paise = 100$$, '42501', null, 'anon cannot change prices');
select pg_temp.reset_actor();

update products set is_published = false where slug = 'coldeasy-onion-keeper';
select pg_temp.act_as_anon();
select is((select count(*) from products), 5::bigint, 'unpublished product disappears for anon');
select is((select count(*) from product_specs s join product_variants v on v.sku = 'CE-ONION' where s.product_id = v.product_id),
  0::bigint, 'and so do its specs');
select pg_temp.reset_actor();
update products set is_published = true where slug = 'coldeasy-onion-keeper';

-- ---------------------------------------------------------------------------
-- Signed-in, but not staff, or staff without MFA
-- ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select is((select count(*) from leads), 0::bigint, 'a non-admin account sees no leads');
select is((select count(*) from admin_users), 0::bigint, 'a non-admin account sees no admin users');
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1', 'aal1');
select is((select count(*) from leads), 0::bigint, 'owner without MFA (aal1) sees no leads');
select pg_temp.reset_actor();

-- ---------------------------------------------------------------------------
-- Owner
-- ---------------------------------------------------------------------------
select set_config('rls.lead_count', (select count(*)::text from leads), true);
select set_config('rls.admin_count', (select count(*)::text from admin_users), true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from leads), current_setting('rls.lead_count')::bigint, 'owner sees all leads');
select is((select count(*) from admin_users), current_setting('rls.admin_count')::bigint, 'owner sees the team');
select lives_ok($$update product_variants set price_paise = 300000 where sku = 'CE-BOX'$$, 'owner can make a big price change');
select lives_ok($$update products set is_published = false where slug = 'coldeasy-mushroom-maker'$$, 'owner can unpublish');
update orders set status = 'paid' where id = '00000000-0000-0000-0000-0000000000e1';
select is((select status::text from orders where id = '00000000-0000-0000-0000-0000000000e1'),
  'pending_payment', 'even the owner cannot mark an order paid through the API');
select pg_temp.reset_actor();
update admin_users set is_active = false where role = 'owner' and id <> '00000000-0000-0000-0000-0000000000a1';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update admin_users set is_active = false where id = '00000000-0000-0000-0000-0000000000a1'$$,
  null, 'Cannot remove the last active owner', 'the last owner cannot be deactivated');
select pg_temp.reset_actor();

-- ---------------------------------------------------------------------------
-- Operations
-- ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$update product_variants set price_paise = 315000 where sku = 'CE-BOX'$$,
  'operations can move price by 5%');
select throws_ok($$update product_variants set price_paise = 200000 where sku = 'CE-BOX'$$,
  '42501', null, 'operations cannot move price by more than 10%');
select throws_ok($$update product_variants set mrp_paise = 600000 where sku = 'CE-BOX'$$,
  '42501', null, 'operations cannot change MRP');
select is((select count(*) from leads), current_setting('rls.lead_count')::bigint, 'operations sees all leads');
update orders set status = 'dispatched' where id = '00000000-0000-0000-0000-0000000000e1';
select is((select status::text from orders where id = '00000000-0000-0000-0000-0000000000e1'),
  'pending_payment', 'a direct order update from operations does nothing');
update orders set total_paise = 1, subtotal_paise = 1 where id = '00000000-0000-0000-0000-0000000000e1';
select is((select total_paise from orders where id = '00000000-0000-0000-0000-0000000000e1'),
  399000, 'operations cannot edit order amounts');
select pg_temp.reset_actor();

-- ---------------------------------------------------------------------------
-- Marketing
-- ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$update products set short_description = 'New copy' where slug = 'coldeasy-box'$$,
  'marketing can edit product copy');
select throws_ok($$update products set is_published = true where slug = 'coldeasy-mushroom-maker'$$,
  '42501', null, 'marketing cannot publish');
update product_variants set price_paise = 390000 where sku = 'CE-BOX';
select is((select price_paise from product_variants where sku = 'CE-BOX'), 315000, 'marketing cannot change price (update hits no rows)');
select is((select count(*) from contacts), 0::bigint, 'marketing sees no contacts');
select is((select count(*) from orders), 0::bigint, 'marketing sees no orders');
select pg_temp.reset_actor();

-- ---------------------------------------------------------------------------
-- Support
-- ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select is((select count(*) from leads), 1::bigint, 'support sees only leads assigned to them');
select is((select count(*) from orders where id = '00000000-0000-0000-0000-0000000000e1'), 1::bigint, 'support can read orders');
update orders set courier = 'X';
select is((select courier from orders where id = '00000000-0000-0000-0000-0000000000e1'), null, 'support cannot update orders (update hits no rows)');
select pg_temp.reset_actor();

-- ---------------------------------------------------------------------------
-- Developer: no production access unless break-glass; owner-level on staging
-- ---------------------------------------------------------------------------
update app.settings set environment = 'production';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is((select count(*) from leads), 0::bigint, 'developer has no access in production');
select pg_temp.reset_actor();
update app.settings set environment = 'staging';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is((select count(*) from leads), current_setting('rls.lead_count')::bigint, 'developer acts as owner on staging');
select pg_temp.reset_actor();

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
select ok(
  not exists (select 1 from audit_log where table_name in ('leads', 'contacts')
              and (coalesce(after, before)::text like '%private note%' or coalesce(after, before)::text like '%+9199999%')),
  'audit log holds no lead messages or phone numbers');
select throws_ok('update audit_log set actor_role = null', null, 'audit_log is append-only', 'audit log cannot be edited, even by postgres');

select * from finish();
rollback;
