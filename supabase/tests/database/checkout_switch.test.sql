-- Owner can turn online checkout on, and the audit log records it.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-checkout@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ops-checkout@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Owner', 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'Test Ops', 'operations');

create function pg_temp.act_as(p_uid uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.reset_actor() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

select is((select checkout_enabled from shop_settings where id = 1), false, 'online checkout starts off');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$select public.admin_update_shop_settings('{"checkout_enabled": true}'::jsonb)$$,
  'owner can turn online checkout on'
);
select is((select checkout_enabled from shop_settings where id = 1), true, 'online checkout is stored on');
select is(
  (
    select after ->> 'checkout_enabled'
    from audit_log
    where table_name = 'shop_settings' and action = 'update'
    order by id desc
    limit 1
  ),
  'true',
  'the audit log records online checkout'
);
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  $$select public.admin_update_shop_settings('{"checkout_enabled": false}'::jsonb)$$,
  '42501',
  'Only the owner can change shop settings',
  'operations cannot change online checkout'
);
select pg_temp.reset_actor();

select * from finish();
rollback;
