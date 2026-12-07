-- Coupon money rules. Each case uses its own code so a seeded database still passes.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(27);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000c601', 'owner-cpn@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000c602', 'ops-cpn@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000c603', 'mkt-cpn@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000c601', 'Coupon Owner', 'owner'),
  ('00000000-0000-0000-0000-00000000c602', 'Coupon Ops', 'operations'),
  ('00000000-0000-0000-0000-00000000c603', 'Coupon Marketing', 'marketing');

insert into products (id, slug, name, range_group, is_published) values
  ('00000000-0000-0000-0000-00000000c6a1', 'coupon-box-a', 'Coupon Box A', 'other', true),
  ('00000000-0000-0000-0000-00000000c6a2', 'coupon-box-b', 'Coupon Box B', 'other', true);
insert into product_variants (product_id, sku, variant_key, price_paise, mrp_paise, gst_rate_bps, hsn_code, stock_qty, status)
values
  ('00000000-0000-0000-0000-00000000c6a1', 'CE-CPN-A', 'default', 100000, 100000, 1800, '84186990', 40, 'in_stock'),
  ('00000000-0000-0000-0000-00000000c6a2', 'CE-CPN-B', 'default', 50000, 50000, 1800, '84186990', 40, 'in_stock');

update shop_settings
set checkout_enabled = true, free_shipping_above_paise = 500000, shipping_flat_paise = 25000
where id = 1;

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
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

create function pg_temp.cart(p_mobile text, p_code text, p_qty_a int, p_qty_b int)
returns jsonb language sql as $$
  select public.create_checkout_order(jsonb_build_object(
    'items', (
      select jsonb_agg(x.item) from (
        select jsonb_build_object('sku', 'CE-CPN-A', 'qty', p_qty_a) as item where p_qty_a > 0
        union all
        select jsonb_build_object('sku', 'CE-CPN-B', 'qty', p_qty_b) where p_qty_b > 0
      ) x
    ),
    'contact', jsonb_build_object('name', 'Coupon Buyer', 'mobile', p_mobile),
    'address', jsonb_build_object('line1', '1 Coupon Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001'),
    'coupon_code', p_code,
    'discount_paise', 1
  ));
$$;
grant execute on function pg_temp.cart(text, text, int, int) to anon, authenticated, service_role;

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, status
) values (
  'PCTCAP01', 'Percent cap', 'percent', 5000, 10000, now() - interval '1 day', now() + interval '10 days', 20, 'active'
);

select pg_temp.act_as_service();
select is(
  (pg_temp.cart('+919161000001', 'PCTCAP01', 1, 1) ->> 'discount_paise')::int,
  10000,
  'a percent discount stops at its cap'
);
select is(
  (select discount_paise from order_items where order_id = (
    select id from orders where coupon_code = 'PCTCAP01' and ship_name = 'Coupon Buyer'
      and contact_id = (select id from contacts where mobile_e164 = '+919161000001')
  ) and sku = 'CE-CPN-A'),
  6667,
  'the larger remainder goes to the larger line'
);
select is(
  (select sum(i.discount_paise)::int from order_items i
    join orders o on o.id = i.order_id
    where o.coupon_code = 'PCTCAP01' and o.contact_id = (select id from contacts where mobile_e164 = '+919161000001')),
  10000,
  'line discounts add up to the order discount'
);
select is(
  (select i.tax_paise from order_items i
    join orders o on o.id = i.order_id
    where o.coupon_code = 'PCTCAP01' and i.sku = 'CE-CPN-A'
      and o.contact_id = (select id from contacts where mobile_e164 = '+919161000001')),
  ((100000 - 6667) * 1800) / 11800,
  'GST is worked out on the discounted line'
);
select is(
  (select total_paise from orders
    where coupon_code = 'PCTCAP01'
      and contact_id = (select id from contacts where mobile_e164 = '+919161000001')),
  150000 - 10000 + 25000,
  'the total is subtotal minus discount plus shipping'
);

insert into coupons (
  code, campaign, kind, flat_paise, starts_at, ends_at, max_redemptions, status
) values (
  'FLATCLAMP', 'Flat clamp', 'flat', 900000, now() - interval '1 day', now() + interval '10 days', 5, 'active'
);
select is(
  (pg_temp.cart('+919161000002', 'FLATCLAMP', 1, 1) ->> 'discount_paise')::int,
  150000,
  'a flat discount cannot exceed the eligible subtotal'
);

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, min_order_paise, starts_at, ends_at, max_redemptions, status
) values (
  'NEEDMORE1', 'Min order', 'percent', 1000, 50000, 200000, now() - interval '1 day', now() + interval '10 days', 5, 'active'
);
select is(
  pg_temp.cart('+919161000003', 'NEEDMORE1', 1, 1) ->> 'error',
  'min_order',
  'a cart under the minimum is refused'
);

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, status
) values
  ('NOTYET001', 'Early', 'percent', 1000, 50000, now() + interval '1 day', now() + interval '10 days', 5, 'active'),
  ('ENDED0001', 'Late', 'percent', 1000, 50000, now() - interval '10 days', now() - interval '1 hour', 5, 'active'),
  ('PAUSED001', 'Paused', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 5, 'paused');
select is(pg_temp.cart('+919161000004', 'NOTYET001', 1, 1) ->> 'error', 'unusable', 'a code before its start is refused');
select is(pg_temp.cart('+919161000005', 'ENDED0001', 1, 1) ->> 'message', 'This code has expired', 'an ended code says it has expired');
select is(pg_temp.cart('+919161000006', 'PAUSED001', 1, 1) ->> 'error', 'unusable', 'a paused code is refused');

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, applies_to, status
) values (
  'SCOPEB001', 'Scope B', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 5, 'products', 'active'
);
insert into coupon_products (coupon_id, product_id)
select id, '00000000-0000-0000-0000-00000000c6a2' from coupons where code = 'SCOPEB001';
select is(
  (pg_temp.cart('+919161000007', 'SCOPEB001', 1, 1) ->> 'discount_paise')::int,
  5000,
  'a product-scoped code discounts only the matching line'
);
select is(pg_temp.cart('+919161000008', 'SCOPEB001', 1, 0) ->> 'error', 'unusable', 'a cart outside the product scope is refused');

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, first_order_only, status
) values (
  'FIRST0001', 'First order', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 5, true, 'active'
);
select pg_temp.cart('+919161000009', null, 1, 0);
update orders set razorpay_order_id = 'order_cpn_first'
where contact_id = (select id from contacts where mobile_e164 = '+919161000009') and coupon_id is null;
select public.mark_order_paid(
  'order_cpn_first',
  jsonb_build_object('id', 'pay_cpn_first', 'amount', (select total_paise from orders where razorpay_order_id = 'order_cpn_first'), 'method', 'upi')
);
select is(pg_temp.cart('+919161000009', 'FIRST0001', 1, 0) ->> 'error', 'unusable', 'a first-order code refuses a mobile that already paid');

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, max_per_mobile, status
) values (
  'ONEMOB001', 'One mobile', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 5, 1, 'active'
);
select ok((pg_temp.cart('+919161000010', 'ONEMOB001', 1, 0) ->> 'ok')::boolean, 'the first use for a mobile is reserved');
select is(pg_temp.cart('+919161000010', 'ONEMOB001', 1, 0) ->> 'error', 'unusable', 'a second order on the same mobile is refused');

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, max_per_mobile, status
) values (
  'LASTUSE01', 'Last use', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 1, 5, 'active'
);
select ok((pg_temp.cart('+919161000011', 'LASTUSE01', 1, 0) ->> 'ok')::boolean, 'the last use is reserved by the first order');
select is(pg_temp.cart('+919161000012', 'LASTUSE01', 1, 0) ->> 'error', 'unusable', 'a second order cannot take a use that is already reserved');

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, status
) values (
  'EXPIRE001', 'Expire', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 5, 'active'
);
select pg_temp.cart('+919161000013', 'EXPIRE001', 1, 0);
update orders set expires_at = now() - interval '1 minute'
where coupon_code = 'EXPIRE001';
select public.expire_unpaid_orders();
select is(
  (select status from coupon_redemptions where coupon_id = (select id from coupons where code = 'EXPIRE001')),
  'released',
  'an expired unpaid order releases the use'
);

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, status
) values (
  'FAIL00001', 'Fail', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 5, 'active'
);
select pg_temp.cart('+919161000014', 'FAIL00001', 1, 0);
update orders set razorpay_order_id = 'order_cpn_fail' where coupon_code = 'FAIL00001';
select public.mark_payment_failed('order_cpn_fail', jsonb_build_object('id', 'pay_cpn_fail', 'amount', 1));
select is(
  (select status from coupon_redemptions where coupon_id = (select id from coupons where code = 'FAIL00001')),
  'released',
  'a failed payment releases the use'
);

insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, status
) values (
  'PAID00001', 'Paid', 'percent', 1000, 50000, now() - interval '1 day', now() + interval '10 days', 5, 'active'
);
select pg_temp.cart('+919161000015', 'PAID00001', 1, 0);
update orders set razorpay_order_id = 'order_cpn_paid' where coupon_code = 'PAID00001';
select public.mark_order_paid(
  'order_cpn_paid',
  jsonb_build_object('id', 'pay_cpn_paid', 'amount', (select total_paise from orders where razorpay_order_id = 'order_cpn_paid'), 'method', 'upi')
);
select is(
  (select status from coupon_redemptions where coupon_id = (select id from coupons where code = 'PAID00001')),
  'redeemed',
  'a paid order redeems the use'
);
select public.mark_order_refunded(
  'pay_cpn_paid',
  jsonb_build_object('id', 'rfnd_cpn_paid', 'amount', (select total_paise from orders where razorpay_order_id = 'order_cpn_paid'))
);
select is(
  (select status from coupon_redemptions where coupon_id = (select id from coupons where code = 'PAID00001')),
  'redeemed',
  'a refund keeps the use redeemed'
);

insert into product_variants (product_id, sku, variant_key, price_paise, mrp_paise, gst_rate_bps, hsn_code, stock_qty, status)
values ('00000000-0000-0000-0000-00000000c6a1', 'CE-CPN-BIG', 'big', 600000, 600000, 1800, '84186990', 5, 'in_stock');
insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, status
) values (
  'SHIPAFTER', 'After discount shipping', 'percent', 5000, 150000, now() - interval '1 day', now() + interval '10 days', 5, 'active'
);
select is(
  (public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-CPN-BIG', 'qty', 1)),
    'contact', jsonb_build_object('name', 'Ship Buyer', 'mobile', '+919161000016'),
    'address', jsonb_build_object('line1', '1 Coupon Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001'),
    'coupon_code', 'SHIPAFTER'
  )) ->> 'shipping_paise')::int,
  25000,
  'free shipping uses the subtotal after the discount'
);

select is(
  (public.coupon_preview(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-CPN-A', 'qty', 1), jsonb_build_object('sku', 'CE-CPN-B', 'qty', 1)),
    'coupon_code', 'PCTCAP01',
    'discount_paise', 1
  )) ->> 'discount_paise')::int,
  (select discount_paise from orders where coupon_code = 'PCTCAP01' and contact_id = (select id from contacts where mobile_e164 = '+919161000001')),
  'preview uses the same discount as checkout'
);

select pg_temp.reset_actor();
insert into coupons (
  code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions, status
) values
  ('MKT20PCT1', 'Too big', 'percent', 2000, 50000, now(), now() + interval '30 days', 100, 'draft'),
  ('MKT10PCT1', 'Small', 'percent', 1000, 50000, now(), now() + interval '30 days', 100, 'draft');

select pg_temp.act_as('00000000-0000-0000-0000-00000000c603');
select throws_ok(
  $$update coupons set status = 'active' where code = 'MKT20PCT1'$$,
  '42501',
  'The owner activates a discount this large',
  'marketing cannot activate a 20% code'
);
select lives_ok(
  $$update coupons set status = 'active' where code = 'MKT10PCT1'$$,
  'marketing can activate a 10% code'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000c602');
select throws_ok(
  $$insert into coupons (code, campaign, kind, percent_bps, max_discount_paise, starts_at, ends_at, max_redemptions)
    values ('OPSBLOCK1', 'Ops', 'percent', 1000, 1000, now(), now() + interval '7 days', 10)$$,
  '42501',
  'new row violates row-level security policy for table "coupons"',
  'operations cannot create a code'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000c601');
select lives_ok(
  $$update coupons set status = 'active' where code = 'MKT20PCT1'$$,
  'the owner can activate a 20% code'
);

select * from finish();
rollback;
