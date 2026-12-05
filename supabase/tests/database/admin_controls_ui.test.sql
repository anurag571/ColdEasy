-- Spec save is one transaction: a bad row leaves the old specs in place.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'owner-d@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d2', 'ops-d@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d3', 'mkt-d@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d4', 'support-d@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'Owner D', 'owner'),
  ('00000000-0000-0000-0000-0000000000d2', 'Ops D', 'operations'),
  ('00000000-0000-0000-0000-0000000000d3', 'Marketing D', 'marketing'),
  ('00000000-0000-0000-0000-0000000000d4', 'Support D', 'support');

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.act_as(uuid) to anon, authenticated, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select lives_ok(
  $$select public.admin_save_product_specs(
      (select id from products where slug = 'coldeasy-box'),
      jsonb_build_array(jsonb_build_object('section', 'measurements', 'label', 'Width', 'value', '45 cm')))$$,
  'operations can save specs'
);
select is(
  (select value from product_specs where label = 'Width' and product_id = (select id from products where slug = 'coldeasy-box')),
  '45 cm',
  'the saved spec is stored'
);
select ok(
  (select count(*) > 0 from audit_log where table_name = 'product_specs' and actor_id = '00000000-0000-0000-0000-0000000000d2'),
  'saving specs writes an audit row'
);
select throws_ok(
  $$select public.admin_save_product_specs(
      (select id from products where slug = 'coldeasy-box'),
      jsonb_build_array(jsonb_build_object('section', 'measurements', 'label', '', 'value', 'nope')))$$,
  '42501', 'A spec needs a label and a value',
  'a blank spec does not replace the saved list'
);
select is(
  (select count(*) from product_specs where label = 'Width'),
  1::bigint,
  'the failed save rolls back'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
select throws_ok(
  $$select public.admin_save_product_specs(
      (select id from products where slug = 'coldeasy-box'),
      '[]'::jsonb)$$,
  '42501', 'You cannot edit specs',
  'marketing cannot save specs through the batch function'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
select throws_ok(
  $$select public.admin_save_product_specs(
      (select id from products where slug = 'coldeasy-box'),
      '[]'::jsonb)$$,
  '42501', 'You cannot edit specs',
  'support cannot save specs'
);

select * from finish();
rollback;
