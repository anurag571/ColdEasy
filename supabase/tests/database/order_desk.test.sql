-- Order desk. Own fixtures, and this transaction rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(42);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000b01', 'owner-od@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000b02', 'ops-od@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000b03', 'support-od@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-000000000b01', 'Owner Desk', 'owner'),
  ('00000000-0000-0000-0000-000000000b02', 'Ops Desk', 'operations'),
  ('00000000-0000-0000-0000-000000000b03', 'Support Desk', 'support');

update product_variants
set archived_at = null, gst_rate_bps = 1800, hsn_code = '84186990', price_paise = 399000, mrp_paise = 450000
where sku = 'CE-BOX';
select app.adjust_stock((select id from product_variants where sku = 'CE-BOX'), 30, 'received', null, 'order desk');

insert into contacts (id, mobile_e164, name, email) values
  ('00000000-0000-0000-0000-000000000b11', '+919811100001', 'Desk Buyer', 'desk@example.test');

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

insert into orders (
  id, contact_id, status, channel, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, shipping_paise, total_paise, amount_paid_paise, paid_at
) values (
  '00000000-0000-0000-0000-000000000b21',
  '00000000-0000-0000-0000-000000000b11',
  'paid', 'manual', 'Desk Buyer', '1 Lane', 'Patna', 'Bihar', '800001',
  399000, 0, 399000, 399000, now()
);

select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-0000-0000-000000000b01', 'role', 'authenticated', 'aal', 'aal2'
)::text, true);
set local role authenticated;
update orders set status = 'packed' where id = '00000000-0000-0000-0000-000000000b21';
select is(
  (select status::text from orders where id = '00000000-0000-0000-0000-000000000b21'),
  'paid',
  'a direct status update from authenticated fails'
);
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

insert into orders (
  id, contact_id, status, channel, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, shipping_paise, total_paise
) values (
  '00000000-0000-0000-0000-000000000b22',
  '00000000-0000-0000-0000-000000000b11',
  'pending_payment', 'manual', 'Desk Buyer', '1 Lane', 'Patna', 'Bihar', '800001',
  399000, 0, 399000
);
set local role service_role;
select throws_ok(
  $$update orders set status = 'dispatched' where id = '00000000-0000-0000-0000-000000000b22'$$,
  '23514', null,
  'pending_payment cannot jump to dispatched'
);
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select throws_ok(
  $$select public.admin_mark_packed('00000000-0000-0000-0000-000000000b03', (select order_no from orders where id = '00000000-0000-0000-0000-000000000b21'))$$,
  '42501', null,
  'support cannot pack'
);
select throws_ok(
  $$select public.admin_mark_dispatched('00000000-0000-0000-0000-000000000b02', (select order_no from orders where id = '00000000-0000-0000-0000-000000000b21'), 'Delhivery', 'TRK1', null)$$,
  '42501', null,
  'a paid order cannot be dispatched before it is packed'
);

select public.admin_mark_packed(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where id = '00000000-0000-0000-0000-000000000b21')
);
select throws_ok(
  $$select public.admin_mark_dispatched('00000000-0000-0000-0000-000000000b02', (select order_no from orders where id = '00000000-0000-0000-0000-000000000b21'), 'D', 'TRK1', null)$$,
  '42501', null,
  'dispatch needs a courier name'
);
select throws_ok(
  $$select public.admin_mark_dispatched('00000000-0000-0000-0000-000000000b02', (select order_no from orders where id = '00000000-0000-0000-0000-000000000b21'), 'Delhivery', 'NO', null)$$,
  '42501', null,
  'dispatch needs a tracking number'
);

-- ₹60,000 needs an e-way bill. 13 boxes at list price.
select public.admin_create_manual_order(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'contact_id', '00000000-0000-0000-0000-000000000b11',
    'ship_name', 'Desk Buyer', 'ship_line1', '12 Station Road', 'ship_city', 'Patna',
    'ship_state', 'Bihar', 'ship_pincode', '800001', 'shipping_paise', 0,
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from product_variants where sku = 'CE-BOX'), 'qty', 13
    ))
  )
);
select public.admin_record_payment(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'order_id', (select id from orders where ship_line1 = '12 Station Road'),
    'source', 'bank_transfer', 'amount_paise', 13 * 399000, 'reference', 'UTR-OD-EWAY', 'received_on', '2026-12-06'
  )
);
select public.admin_verify_payment(
  '00000000-0000-0000-0000-000000000b01',
  (select id from payments where reference = 'UTR-OD-EWAY')
);
select public.admin_mark_packed(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '12 Station Road')
);
select throws_ok(
  $$select public.admin_mark_dispatched('00000000-0000-0000-0000-000000000b02', (select order_no from orders where ship_line1 = '12 Station Road'), 'Delhivery', 'EWAYTRK1', null)$$,
  '42501', 'This order needs a 12-digit e-way bill number',
  'a ₹60,000 order cannot dispatch without an e-way bill'
);

-- Two boxes, paid, packed, dispatched. Dispatch adds no stock movement.
select public.admin_create_manual_order(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'mobile', '+919811100002', 'name', 'Phone Buyer',
    'ship_name', 'Phone Buyer', 'ship_line1', '2 Phone Lane', 'ship_city', 'Patna',
    'ship_state', 'Bihar', 'ship_pincode', '800001', 'shipping_paise', 0, 'dispatch_after', 'full_payment',
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from product_variants where sku = 'CE-BOX'), 'qty', 2
    ))
  )
);
select is(
  (select notice_version from consents where contact_id = (select id from contacts where mobile_e164 = '+919811100002') order by captured_at desc limit 1),
  'verbal, recorded by Ops Desk',
  'a phone order records verbal consent'
);
select public.admin_record_payment(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'order_id', (select id from orders where ship_line1 = '2 Phone Lane'),
    'source', 'bank_transfer', 'amount_paise', 798000, 'reference', 'UTR-OD-TWO', 'received_on', '2026-12-06'
  )
);
select public.admin_verify_payment(
  '00000000-0000-0000-0000-000000000b01',
  (select id from payments where reference = 'UTR-OD-TWO')
);
select is(
  (select count(*) from stock_movements where order_id = (select id from orders where ship_line1 = '2 Phone Lane') and reason = 'sale'),
  1::bigint,
  'stock is taken once when the manual order is verified'
);
select public.admin_mark_packed(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '2 Phone Lane')
);
select public.admin_mark_dispatched(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '2 Phone Lane'),
  'Delhivery', 'TRK-TWO', null
);
select is(
  (select count(*) from stock_movements where order_id = (select id from orders where ship_line1 = '2 Phone Lane') and reason = 'sale'),
  1::bigint,
  'dispatch writes no stock movement'
);
select is(
  (select actor_id from order_events where order_id = (select id from orders where ship_line1 = '2 Phone Lane') and to_status = 'dispatched'),
  '00000000-0000-0000-0000-000000000b02'::uuid,
  'the dispatch event names the actor'
);
select throws_ok(
  $$select public.admin_cancel_order('00000000-0000-0000-0000-000000000b02', (select order_no from orders where ship_line1 = '2 Phone Lane'), (select id from cancel_reasons limit 1), 'too late')$$,
  '42501', null,
  'a dispatched order cannot be cancelled'
);
select public.admin_mark_delivered(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '2 Phone Lane')
);

-- Cancel before any sale moves no stock. Cancel after payment restocks once.
select public.admin_create_manual_order(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'mobile', '+919811100003', 'name', 'Cancel Early',
    'ship_line1', '3 Early Lane', 'ship_city', 'Patna', 'ship_state', 'Bihar', 'ship_pincode', '800001',
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from product_variants where sku = 'CE-BOX'), 'qty', 1
    ))
  )
);
select public.admin_cancel_order(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '3 Early Lane'),
  (select id from cancel_reasons where label = 'Customer cancelled'),
  'changed mind'
);
select is(
  (select count(*) from stock_movements where order_id = (select id from orders where ship_line1 = '3 Early Lane') and reason = 'cancel_restock'),
  0::bigint,
  'cancel before payment restocks nothing'
);

select public.admin_create_manual_order(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'mobile', '+919811100004', 'name', 'Cancel Paid',
    'ship_line1', '4 Paid Lane', 'ship_city', 'Patna', 'ship_state', 'Bihar', 'ship_pincode', '800001',
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from product_variants where sku = 'CE-BOX'), 'qty', 1
    ))
  )
);
select public.admin_record_payment(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'order_id', (select id from orders where ship_line1 = '4 Paid Lane'),
    'source', 'upi_direct', 'amount_paise', 399000, 'reference', 'UTR-OD-PAID', 'received_on', '2026-12-06'
  )
);
select public.admin_verify_payment(
  '00000000-0000-0000-0000-000000000b01',
  (select id from payments where reference = 'UTR-OD-PAID')
);
select is(
  (public.admin_cancel_order(
    '00000000-0000-0000-0000-000000000b02',
    (select order_no from orders where ship_line1 = '4 Paid Lane'),
    (select id from cancel_reasons where label = 'Customer cancelled'),
    'refund please'
  ) ->> 'refundable_paise')::int,
  399000,
  'cancel after payment opens a refund for the money received'
);
select is(
  (select count(*) from stock_movements where order_id = (select id from orders where ship_line1 = '4 Paid Lane') and reason = 'cancel_restock'),
  1::bigint,
  'cancel after payment restocks the catalogue line once'
);
select is(
  (select status from payments where reference = 'UTR-OD-PAID'),
  'verified',
  'the offline payment stays verified when the refund is only requested'
);

select throws_ok(
  $$select public.admin_record_refund(
      '00000000-0000-0000-0000-000000000b02',
      (select id from refunds where order_id = (select id from orders where ship_line1 = '4 Paid Lane')),
      jsonb_build_object('method', 'upi_direct', 'reference', 'RF-OPS', 'refunded_on', '2026-12-06')
    )$$,
  '42501', null,
  'operations cannot record a refund'
);

-- Partial then the rest, on a second verified payment path: request two slices before recording.
select public.admin_create_manual_order(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'mobile', '+919811100005', 'name', 'Partial Refund',
    'ship_line1', '5 Partial Lane', 'ship_city', 'Patna', 'ship_state', 'Bihar', 'ship_pincode', '800001',
    'lines', jsonb_build_array(jsonb_build_object(
      'variant_id', (select id from product_variants where sku = 'CE-BOX'), 'qty', 1
    ))
  )
);
select public.admin_record_payment(
  '00000000-0000-0000-0000-000000000b02',
  jsonb_build_object(
    'order_id', (select id from orders where ship_line1 = '5 Partial Lane'),
    'source', 'bank_transfer', 'amount_paise', 399000, 'reference', 'UTR-OD-PART', 'received_on', '2026-12-06'
  )
);
select public.admin_verify_payment(
  '00000000-0000-0000-0000-000000000b01',
  (select id from payments where reference = 'UTR-OD-PART')
);
select public.admin_request_refund(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '5 Partial Lane'),
  (select id from payments where reference = 'UTR-OD-PART'),
  100000,
  (select id from refund_reasons where label = 'Goodwill'),
  'part'
);
select public.admin_record_refund(
  '00000000-0000-0000-0000-000000000b01',
  (select id from refunds where payment_id = (select id from payments where reference = 'UTR-OD-PART') and amount_paise = 100000),
  jsonb_build_object('method', 'bank_transfer', 'reference', 'RF-PART', 'refunded_on', '2026-12-06')
);
select is(
  (select amount_paid_paise from orders where ship_line1 = '5 Partial Lane'),
  299000,
  'a partial refund reduces the paid amount'
);
select is(
  (select status from payments where reference = 'UTR-OD-PART'),
  'verified',
  'a partial offline refund leaves the payment verified'
);
select is(
  app.order_paid_paise((select id from orders where ship_line1 = '5 Partial Lane')),
  299000,
  'a partial offline refund still counts the money that remains'
);
select throws_ok(
  $$select public.admin_request_refund(
      '00000000-0000-0000-0000-000000000b02',
      (select order_no from orders where ship_line1 = '5 Partial Lane'),
      (select id from payments where reference = 'UTR-OD-PART'),
      399000,
      (select id from refund_reasons limit 1),
      'too much'
    )$$,
  '42501', null,
  'a refund cannot exceed what was received'
);
select public.admin_request_refund(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '5 Partial Lane'),
  (select id from payments where reference = 'UTR-OD-PART'),
  299000,
  (select id from refund_reasons where label = 'Goodwill'),
  'rest'
);
select public.admin_cancel_order(
  '00000000-0000-0000-0000-000000000b02',
  (select order_no from orders where ship_line1 = '5 Partial Lane'),
  (select id from cancel_reasons where label = 'Customer cancelled'),
  'finish'
);
select public.admin_record_refund(
  '00000000-0000-0000-0000-000000000b01',
  (select id from refunds where payment_id = (select id from payments where reference = 'UTR-OD-PART') and amount_paise = 299000 and status = 'requested'),
  jsonb_build_object('method', 'bank_transfer', 'reference', 'RF-REST', 'refunded_on', '2026-12-06')
);
select is(
  (select amount_paid_paise from orders where ship_line1 = '5 Partial Lane'),
  0,
  'the remaining refund brings the paid amount to zero'
);
select is(
  (select status::text from orders where ship_line1 = '5 Partial Lane'),
  'refunded',
  'a cancelled order becomes refunded when nothing is still owed'
);

-- The paid cancel's own refund, recorded by the owner.
select public.admin_record_refund(
  '00000000-0000-0000-0000-000000000b01',
  (select id from refunds where order_id = (select id from orders where ship_line1 = '4 Paid Lane')),
  jsonb_build_object('method', 'upi_direct', 'reference', 'RF-FULL', 'refunded_on', '2026-12-06')
);
select is(
  (select status::text from orders where ship_line1 = '4 Paid Lane'),
  'refunded',
  'recording the opened refund finishes the cancelled order'
);
select is(
  (select refunded_paise from payments where reference = 'UTR-OD-PAID'),
  399000,
  'the verified payment remembers how much was refunded'
);
select is(
  (select status from payments where reference = 'UTR-OD-PAID'),
  'refunded',
  'a full offline refund marks the payment refunded'
);
select is(
  app.order_paid_paise((select id from orders where ship_line1 = '4 Paid Lane')),
  0,
  'a full refund leaves nothing paid'
);

insert into products (slug, name, range_group, is_published) values
  ('order-desk-archived', 'Archived Box', 'other', false),
  ('order-desk-untaxed', 'Untaxed Box', 'other', false);
insert into product_variants (product_id, sku, price_paise, mrp_paise, gst_rate_bps, hsn_code, archived_at, status) values
  ((select id from products where slug = 'order-desk-archived'), 'CE-OD-ARCH', 100000, 100000, 1800, '84186990', now(), 'in_stock');
insert into product_variants (product_id, sku, status) values
  ((select id from products where slug = 'order-desk-untaxed'), 'CE-OD-NOTAX', 'enquire_only');
select throws_ok(
  $$select public.admin_create_manual_order('00000000-0000-0000-0000-000000000b02', jsonb_build_object(
      'mobile', '+919811100006', 'name', 'Bad Sku',
      'ship_line1', '6 Bad', 'ship_city', 'Patna', 'ship_state', 'Bihar', 'ship_pincode', '800001',
      'lines', jsonb_build_array(jsonb_build_object('variant_id', (select id from product_variants where sku = 'CE-OD-ARCH'), 'qty', 1))
    ))$$,
  '42501', 'That product is archived',
  'a manual order refuses an archived variant'
);
select throws_ok(
  $$select public.admin_create_manual_order('00000000-0000-0000-0000-000000000b02', jsonb_build_object(
      'mobile', '+919811100007', 'name', 'No Tax',
      'ship_line1', '7 Tax', 'ship_city', 'Patna', 'ship_state', 'Bihar', 'ship_pincode', '800001',
      'lines', jsonb_build_array(jsonb_build_object('variant_id', (select id from product_variants where sku = 'CE-OD-NOTAX'), 'qty', 1))
    ))$$,
  '42501', 'That product has no GST or HSN',
  'a manual order refuses a variant without GST or HSN'
);
update shop_settings set manual_order_max_paise = 1000 where id = 1;
select throws_ok(
  $$select public.admin_create_manual_order('00000000-0000-0000-0000-000000000b02', jsonb_build_object(
      'mobile', '+919811100008', 'name', 'Too Big',
      'ship_line1', '8 Cap', 'ship_city', 'Patna', 'ship_state', 'Bihar', 'ship_pincode', '800001',
      'lines', jsonb_build_array(jsonb_build_object('variant_id', (select id from product_variants where sku = 'CE-BOX'), 'qty', 1))
    ))$$,
  '42501', 'Above the manual-order limit. Raise a quotation instead',
  'a manual order over the cap is refused'
);
update shop_settings set manual_order_max_paise = 100000000 where id = 1;

select is(
  (select count(*) from jsonb_array_elements(public.admin_order_list('00000000-0000-0000-0000-000000000b01', 'to_pack', null, 25, 0) -> 'rows') row
    where row->>'order_no' = (select order_no from orders where ship_line1 = '2 Phone Lane')),
  0::bigint,
  'a delivered order is not sitting in To pack'
);

insert into orders (
  contact_id, status, channel, dispatch_after, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, total_paise, amount_paid_paise
) values
  ('00000000-0000-0000-0000-000000000b11', 'part_paid', 'manual', 'advance', 'Desk Buyer', 'Advance Lane', 'Patna', 'Bihar', '800001', 1000, 1000, 500),
  ('00000000-0000-0000-0000-000000000b11', 'part_paid', 'manual', 'full_payment', 'Desk Buyer', 'Hold Lane', 'Patna', 'Bihar', '800001', 1000, 1000, 500),
  ('00000000-0000-0000-0000-000000000b11', 'paid', 'web', 'advance', 'Desk Buyer', 'Web Lane', 'Patna', 'Bihar', '800001', 1000, 1000, 1000),
  ('00000000-0000-0000-0000-000000000b11', 'part_paid', 'web', 'advance', 'Desk Buyer', 'Web Advance', 'Patna', 'Bihar', '800001', 1000, 1000, 500),
  ('00000000-0000-0000-0000-000000000b11', 'verifying', 'web', 'full_payment', 'Desk Buyer', 'Bank Lane', 'Patna', 'Bihar', '800001', 1000, 1000, 0);
select is(
  (select count(*) from jsonb_array_elements(public.admin_order_list('00000000-0000-0000-0000-000000000b01', 'to_pack', null, 100, 0) -> 'rows') row
    where row->>'order_no' = (select order_no from orders where ship_line1 = 'Advance Lane')),
  1::bigint,
  'an advance part-paid order is in To pack'
);
select is(
  (select count(*) from jsonb_array_elements(public.admin_order_list('00000000-0000-0000-0000-000000000b01', 'to_pay', null, 100, 0) -> 'rows') row
    where row->>'order_no' = (select order_no from orders where ship_line1 = 'Hold Lane')),
  1::bigint,
  'a full-payment part-paid order stays in To pay'
);
select is(
  (select (row->>'bank_wait')::boolean from jsonb_array_elements(public.admin_order_list('00000000-0000-0000-0000-000000000b01', 'to_pay', null, 100, 0) -> 'rows') row
    where row->>'order_no' = (select order_no from orders where ship_line1 = 'Bank Lane')),
  true,
  'a web order waiting on the bank is marked in To pay'
);
select throws_ok(
  $$select public.admin_mark_packed('00000000-0000-0000-0000-000000000b02', (select order_no from orders where ship_line1 = 'Bank Lane'))$$,
  '42501', 'Waiting for the bank',
  'staff cannot change a web order that is still with the bank'
);
select is(
  (select count(*) from jsonb_array_elements(public.admin_order_list('00000000-0000-0000-0000-000000000b01', 'to_pack', null, 100, 0) -> 'rows') row
    where row->>'order_no' = (select order_no from orders where ship_line1 = 'Web Advance')),
  0::bigint,
  'a web order does not pack on an advance'
);

select is(
  (public.order_public_view((select public_token from orders where ship_line1 = '2 Phone Lane')) ->> 'tracking_no'),
  'TRK-TWO',
  'the public order page shows the tracking number'
);
select is(
  (public.order_public_view((select public_token from orders where ship_line1 = '2 Phone Lane')) ? 'ship_line1'),
  false,
  'the public order page does not return the street address'
);

select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-0000-0000-000000000b01', 'role', 'authenticated', 'aal', 'aal2'
)::text, true);
set local role authenticated;
select is(
  ((public.admin_todo_counts() ->> 'refunds_requested') is not null),
  true,
  'the owner count includes refunds that are still requested'
);
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select public.admin_export_orders(
  '00000000-0000-0000-0000-000000000b02',
  now() - interval '1 day',
  now() + interval '1 day'
);
select is(
  (select count(*) from export_log where actor_id = '00000000-0000-0000-0000-000000000b02' and export_kind = 'orders'),
  1::bigint,
  'an orders export writes one log row'
);
select is(
  (select (filters ->> 'from') is not null and row_count >= 1 from export_log
    where actor_id = '00000000-0000-0000-0000-000000000b02' and export_kind = 'orders'),
  true,
  'the export log stores the row count'
);
select throws_ok(
  $$select public.admin_export_orders('00000000-0000-0000-0000-000000000b03', now() - interval '1 day', now() + interval '1 day')$$,
  '42501', null,
  'support cannot export orders'
);

select * from finish();
rollback;
