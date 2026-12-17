-- Checkout pricing, payment state, and the new payment tables.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'owner-pay@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'Pay Owner', 'owner');

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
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
  public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1, 'shown_paise', 1)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000001'),
    'address', jsonb_build_object('line1', '1 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )) ->> 'error',
  'checkout_closed',
  'checkout stays closed until the launch switch is on'
);

update product_variants set gst_rate_bps = null, hsn_code = '8419' where sku = 'CE-BOX';
update shop_settings set checkout_enabled = true where id = 1;
select pg_temp.act_as_service();
select is(
  public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000001'),
    'address', jsonb_build_object('line1', '1 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )) ->> 'error',
  'not_sellable',
  'a variant with no GST rate cannot be sold'
);

select pg_temp.reset_actor();
update product_variants set price_paise = 399000, gst_rate_bps = 1800, hsn_code = '8419' where sku = 'CE-BOX';
select pg_temp.act_as_service();
select app.adjust_stock((select id from product_variants where sku = 'CE-BOX'), 4, 'received', null, 'test stock');
select is(
  (public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1, 'shown_paise', 100)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000001'),
    'address', jsonb_build_object('line1', '1 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )) #>> '{prices,0,price_paise}')::int,
  399000,
  'a changed price comes back from the database'
);

select pg_temp.reset_actor();
select pg_temp.act_as_service();
select ok(
  (public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 2)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000001'),
    'address', jsonb_build_object('line1', '1 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )) ->> 'total_paise')::int = 399000 * 2,
  'the order total is the database price with free shipping above ₹5,000'
);

update orders set razorpay_order_id = 'order_test_1' where order_no = (
  select order_no from orders order by created_at desc limit 1
);
select is(
  (public.mark_order_paid('order_test_1', jsonb_build_object('id', 'pay_test_1', 'amount', 798000, 'method', 'upi')) ->> 'ok')::boolean,
  true,
  'a matching capture marks the order paid'
);
select is(
  (public.mark_order_paid('order_test_1', jsonb_build_object('id', 'pay_test_1', 'amount', 798000, 'method', 'upi')) ->> 'already')::boolean,
  true,
  'the second capture reports already paid'
);
select is((select status from orders where razorpay_order_id = 'order_test_1'), 'paid', 'the second capture leaves the order paid');
select is((select count(*)::int from payments where razorpay_payment_id = 'pay_test_1'), 1, 'the payment row is written once');
select is(
  (select count(*)::int from stock_movements where reason = 'sale' and order_id = (select id from orders where razorpay_order_id = 'order_test_1')),
  1,
  'stock is decremented once'
);

update orders set status = 'packed' where razorpay_order_id = 'order_test_1';
select is(
  (public.mark_order_paid('order_test_1', jsonb_build_object('id', 'pay_test_1', 'amount', 798000, 'method', 'upi')) ->> 'already')::boolean,
  true,
  'a capture after packing reports already paid'
);
select is(
  (select status from orders where razorpay_order_id = 'order_test_1'),
  'packed',
  'packing is left as it is'
);

select ok(
  jsonb_exists(public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000002'),
    'address', jsonb_build_object('line1', '2 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )), 'order_id'),
  'a second order can be created'
);
update orders set razorpay_order_id = 'order_ck_mismatch'
where id = (
  select id from orders
  where status = 'pending_payment'
    and contact_id = (select id from contacts where mobile_e164 = '+919000000002')
  order by created_at desc
  limit 1
);
select is(
  public.mark_order_paid('order_ck_mismatch', jsonb_build_object('id', 'pay_bad', 'amount', 1)) ->> 'error',
  'amount_mismatch',
  'a wrong amount does not mark the order paid'
);
select is((select status from orders where razorpay_order_id = 'order_ck_mismatch'), 'pending_payment', 'the mismatched order stays unpaid');

select app.adjust_stock((select id from product_variants where sku = 'CE-BOX'), 3, 'received', null, 'refund stock');

create temporary table pg_temp.created_refund_once on commit drop as
select public.create_checkout_order(jsonb_build_object(
  'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
  'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000003'),
  'address', jsonb_build_object('line1', '3 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
)) as result;
update orders set razorpay_order_id = 'order_refund_once'
where id = ((select result from pg_temp.created_refund_once) ->> 'order_id')::uuid;
select public.mark_order_paid(
  'order_refund_once',
  jsonb_build_object('id', 'pay_refund_once', 'amount', (select total_paise from orders where razorpay_order_id = 'order_refund_once'), 'method', 'upi')
);
select public.mark_order_refunded('pay_refund_once', jsonb_build_object('id', 'rfnd_once', 'amount', 1000));
select public.mark_order_refunded('pay_refund_once', jsonb_build_object('id', 'rfnd_once', 'amount', 1000));
select is(
  (select refunded_paise from payments where razorpay_payment_id = 'pay_refund_once'),
  1000,
  'the same refund id is counted once'
);
select is(
  (select status from payments where razorpay_payment_id = 'pay_refund_once'),
  'captured',
  'a partial Razorpay refund leaves the payment captured'
);
select is(
  app.order_paid_paise((select id from orders where razorpay_order_id = 'order_refund_once')),
  (select total_paise - 1000 from orders where razorpay_order_id = 'order_refund_once'),
  'a partial Razorpay refund still counts the money that remains'
);

create temporary table pg_temp.created_refund_full on commit drop as
select public.create_checkout_order(jsonb_build_object(
  'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
  'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000004'),
  'address', jsonb_build_object('line1', '4 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
)) as result;
update orders set razorpay_order_id = 'order_refund_full'
where id = ((select result from pg_temp.created_refund_full) ->> 'order_id')::uuid;
select public.mark_order_paid(
  'order_refund_full',
  jsonb_build_object('id', 'pay_refund_full', 'amount', (select total_paise from orders where razorpay_order_id = 'order_refund_full'), 'method', 'upi')
);
select public.mark_order_refunded(
  'pay_refund_full',
  jsonb_build_object('id', 'rfnd_a', 'amount', 200000)
);
select public.mark_order_refunded(
  'pay_refund_full',
  jsonb_build_object('id', 'rfnd_b', 'amount', (select total_paise - 200000 from orders where razorpay_order_id = 'order_refund_full'))
);
select is(
  (select status from payments where razorpay_payment_id = 'pay_refund_full'),
  'refunded',
  'partial refunds that add up are a full refund'
);
select is(
  (select status from orders where razorpay_order_id = 'order_refund_full'),
  'refunded',
  'a fully refunded payment refunds the order'
);
select is(
  app.order_paid_paise((select id from orders where razorpay_order_id = 'order_refund_full')),
  0,
  'a full Razorpay refund leaves nothing paid'
);

create temporary table pg_temp.created_cancel on commit drop as
select public.create_checkout_order(jsonb_build_object(
  'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
  'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000005'),
  'address', jsonb_build_object('line1', '5 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
)) as result;
update orders set razorpay_order_id = 'order_cancel'
where id = ((select result from pg_temp.created_cancel) ->> 'order_id')::uuid;
select public.cancel_checkout_order((select id from orders where razorpay_order_id = 'order_cancel'), 'buyer left');
select is(
  (public.mark_order_paid(
    'order_cancel',
    jsonb_build_object('id', 'pay_cancel', 'amount', (select total_paise from orders where razorpay_order_id = 'order_cancel'), 'method', 'upi')
  ) ->> 'late')::boolean,
  true,
  'a capture on a cancelled order is recorded and left cancelled'
);
select is(
  (select status from orders where razorpay_order_id = 'order_cancel'),
  'cancelled',
  'a cancelled order is not reopened'
);
select is(
  (select count(*)::int from stock_movements where order_id = (select id from orders where razorpay_order_id = 'order_cancel') and reason = 'sale'),
  0,
  'a cancelled capture does not change stock'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
update orders set status = 'paid' where razorpay_order_id = 'order_ck_mismatch';
select is(
  (select status::text from orders where razorpay_order_id = 'order_ck_mismatch'),
  'pending_payment',
  'staff cannot set paid'
);
update orders set total_paise = 1 where razorpay_order_id = 'order_ck_mismatch';
select is(
  (select total_paise > 1 from orders where razorpay_order_id = 'order_ck_mismatch'),
  true,
  'staff cannot change amounts'
);
select pg_temp.reset_actor();
select throws_ok(
  $$update order_events set body = 'changed'$$,
  'P0001', 'order_events is append-only',
  'order events cannot be edited'
);
select throws_ok(
  $$delete from stock_movements$$,
  'P0001', 'stock_movements is append-only',
  'the stock ledger cannot be deleted'
);
select throws_ok(
  $$update product_variants set stock_qty = 0 where sku = 'CE-BOX'$$,
  '42501', 'Stock changes go through the inventory screen',
  'stock cannot change outside adjust_stock'
);

select ok(
  not exists (
    select 1 from product_variants v
    where v.stock_qty <> coalesce((select sum(m.delta) from stock_movements m where m.variant_id = v.id), 0)
  ),
  'every variant ledger sums to its current stock'
);

select pg_temp.act_as_anon();
select throws_ok('select * from payments', '42501', null, 'anon cannot read payments');
select throws_ok('select * from webhook_events', '42501', null, 'anon cannot read webhook events');
select throws_ok('select * from payment_refunds', '42501', null, 'anon cannot read refunds');

select * from finish();
rollback;
