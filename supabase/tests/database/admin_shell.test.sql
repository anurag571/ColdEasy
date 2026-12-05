-- Admin shell: stock ledger, shop settings, order timeline, home counts.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(27);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ops@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'mkt@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'support@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Owner', 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'Test Ops', 'operations'),
  ('00000000-0000-0000-0000-0000000000a3', 'Test Marketing', 'marketing'),
  ('00000000-0000-0000-0000-0000000000a4', 'Test Support', 'support');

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
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

select is(
  (select coalesce(sum(m.delta), 0)::int from stock_movements m join product_variants v on v.id = m.variant_id where v.sku = 'CE-BOX'),
  (select stock_qty from product_variants where sku = 'CE-BOX'),
  'opening ledger matches CE-BOX stock'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  $$update product_variants set stock_qty = stock_qty + 1 where sku = 'CE-BOX'$$,
  '42501', 'Stock changes go through the inventory screen',
  'operations cannot change stock outside the ledger'
);
select throws_ok(
  $$select public.admin_adjust_stock('CE-BOX', 1, 'damage', null)$$,
  '42501', 'A note is required for this stock reason',
  'damage needs a note'
);
select throws_ok(
  $$select public.admin_adjust_stock('CE-BOX', 1, 'manual_adjust', '   ')$$,
  '42501', 'A note is required for this stock reason',
  'manual adjust needs a note'
);
select throws_ok(
  $$select public.admin_adjust_stock('CE-BOX', 1, 'correction', '')$$,
  '42501', 'A note is required for this stock reason',
  'correction needs a note'
);
select throws_ok(
  $$select public.admin_adjust_stock('CE-BOX', -100000, 'received', 'too many')$$,
  '42501', 'Not enough stock for that change',
  'stock cannot go below zero'
);
select lives_ok(
  $$select public.admin_adjust_stock('CE-BOX', 10, 'received', 'received ten')$$,
  'operations can receive stock'
);
select is(
  (select actor_name from public.admin_stock_history('CE-BOX', 1, 0)),
  'Test Ops',
  'the latest movement names the staff member'
);
select pg_temp.reset_actor();

select is(
  (select coalesce(sum(m.delta), 0)::int from stock_movements m join product_variants v on v.id = m.variant_id where v.sku = 'CE-BOX'),
  (select stock_qty from product_variants where sku = 'CE-BOX'),
  'ledger still matches stock after the adjustment'
);

select pg_temp.act_as_service();
select throws_ok(
  $$update product_variants set stock_qty = stock_qty + 1 where sku = 'CE-BOX'$$,
  '42501', 'Stock changes go through the inventory screen',
  'service role cannot change stock outside adjust_stock'
);
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok(
  $$select public.admin_adjust_stock('CE-BOX', 1, 'received', 'no')$$,
  '42501', 'Only the owner or operations can change stock',
  'marketing cannot adjust stock'
);
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  $$select public.admin_adjust_stock('CE-BOX', 1, 'received', 'no')$$,
  '42501', 'Only the owner or operations can change stock',
  'support cannot adjust stock'
);
select ok(not (public.admin_todo_counts() ? 'alerts_failed_24h'), 'support does not see failed-alert counts');
select ok(public.admin_todo_counts() ? 'low_stock', 'support does see the low-stock count');
select pg_temp.reset_actor();

select throws_ok($$update stock_movements set note = 'changed'$$, 'P0001', 'stock_movements is append-only', 'stock movements cannot be edited');
select throws_ok($$delete from stock_movements$$, 'P0001', 'stock_movements is append-only', 'stock movements cannot be deleted');

insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-0000000000c1', '+919999900001', 'Synthetic Person');
insert into orders (id, contact_id, status, ship_name, ship_line1, ship_city, ship_state, ship_pincode, subtotal_paise, total_paise)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'pending_payment',
        'Synthetic Person', '1 Test Road', 'Hyderabad', 'Telangana', '500001', 399000, 399000);
update orders set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000e1';
select is(
  (select kind from order_events where order_id = '00000000-0000-0000-0000-0000000000e1'),
  'status_change',
  'a status change writes a timeline row'
);
select throws_ok($$update order_events set body = 'changed'$$, 'P0001', 'order_events is append-only', 'order events cannot be edited');
select throws_ok($$delete from order_events$$, 'P0001', 'order_events is append-only', 'order events cannot be deleted');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$select public.admin_update_shop_settings('{"low_stock_default": 4}'::jsonb)$$,
  'owner can change shop settings'
);
select ok(public.admin_todo_counts() ? 'alerts_failed_24h', 'owner sees failed-alert counts');
select pg_temp.reset_actor();
select is((select low_stock_default from shop_settings), 4, 'the new low-stock default is stored');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  $$select public.admin_update_shop_settings('{"low_stock_default": 5}'::jsonb)$$,
  '42501', 'Only the owner can change shop settings',
  'operations cannot change shop settings'
);
select is((select low_stock_default from shop_settings), 4, 'operations can read shop settings');
select pg_temp.reset_actor();

select pg_temp.act_as_anon();
select throws_ok('select * from shop_settings', '42501', null, 'anon cannot read shop settings');
select throws_ok('select * from stock_movements', '42501', null, 'anon cannot read the stock ledger');
select throws_ok('select * from order_events', '42501', null, 'anon cannot read the order timeline');
select pg_temp.reset_actor();

select * from finish();
rollback;
