-- Quote desk: totals, approval, freeze, accept, and offline payments.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(51);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a3', 'owner-q@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'ops-q@test.local', 'authenticated', 'authenticated');
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a5', 'support-q@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000a3', 'Owner Q', 'owner'),
  ('00000000-0000-0000-0000-0000000000a4', 'Ops Q', 'operations'),
  ('00000000-0000-0000-0000-0000000000a5', 'Support Q', 'support');

update products
set archived_at = null, is_published = true
where id = (select product_id from product_variants where sku = 'CE-BOX');
update product_variants
set archived_at = null, gst_rate_bps = 1800, hsn_code = '84186990', price_floor_paise = 350000
where sku = 'CE-BOX';
select app.adjust_stock((select id from product_variants where sku = 'CE-BOX'), 10, 'received', null, 'quote desk');

insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-0000000000c3', '+919800000003', 'Buyer Q');

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select is(
  app.line_taxable_paise(11800, 1800),
  10000,
  'GST-inclusive 118.00 at 18% has taxable value 100.00'
);

create function pg_temp.quote_body(p_unit int) returns jsonb language sql as $$
  select jsonb_build_object(
    'id', (select id from quotes order by created_at desc limit 1),
    'organisation_id', (select id from organisations where name = 'Nalanda FPO'),
    'contact_id', '00000000-0000-0000-0000-0000000000c3',
    'place_of_supply_state_code', '10',
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue',
      'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 1,
      'unit_price_incl_paise', p_unit
    ))
  );
$$;

select public.admin_save_quote(
  '00000000-0000-0000-0000-0000000000a4',
  jsonb_build_object(
    'organisation_id', public.admin_upsert_organisation(
      '00000000-0000-0000-0000-0000000000a4',
      jsonb_build_object(
        'name', 'Nalanda FPO', 'type', 'fpo', 'state', 'Bihar',
        'billing_line1', '1 Market Road', 'city', 'Bihar Sharif', 'pincode', '803101'
      )
    ),
    'contact_id', '00000000-0000-0000-0000-0000000000c3',
    'place_of_supply_state_code', '10',
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue',
      'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 1,
      'unit_price_incl_paise', 399000
    ))
  )
);

select is(
  (select total_paise from quotes order by created_at desc limit 1),
  399000,
  'the quotation total is the GST-inclusive line total'
);
select is(
  (select cardinality(approval_reasons) = 0 from quotes order by created_at desc limit 1),
  true,
  'a list-price line needs no owner approval'
);

select public.admin_save_quote('00000000-0000-0000-0000-0000000000a4', pg_temp.quote_body(300000));
select is(
  (select 'below_floor' = any (approval_reasons) from quotes order by created_at desc limit 1),
  true,
  'a unit price under the floor needs the owner'
);
select throws_ok(
  $$select public.admin_mark_quote_sent(
      '00000000-0000-0000-0000-0000000000a4',
      (select id from quotes order by created_at desc limit 1)
    )$$,
  '42501', null,
  'a quotation under the floor cannot be sent'
);

select public.admin_save_quote('00000000-0000-0000-0000-0000000000a4', pg_temp.quote_body(399000));
select public.admin_mark_quote_sent(
  '00000000-0000-0000-0000-0000000000a4',
  (select id from quotes where status = 'draft' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1)
);
select throws_ok(
  $$select public.admin_save_quote(
      '00000000-0000-0000-0000-0000000000a4',
      pg_temp.quote_body(399000)
    )$$,
  '42501', null,
  'a sent quotation is frozen'
);

select public.admin_revise_quote(
  '00000000-0000-0000-0000-0000000000a4',
  (select id from quotes where status = 'sent' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1)
);
select is(
  (select status::text from quotes where version = 1 and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'superseded',
  'revising a quotation supersedes the sent version'
);
select public.admin_mark_quote_sent(
  '00000000-0000-0000-0000-0000000000a4',
  (select id from quotes where status = 'draft' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1)
);

select public.accept_quote(
  (select public_token from quotes where status = 'sent' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
  jsonb_build_object(
    'name', 'Meera Devi',
    'designation', 'Secretary',
    'authorised', 'true',
    'fingerprint', repeat('ab', 32)
  )
);
select is(
  (select count(*) from orders o join quotes q on q.order_id = o.id
    where o.channel = 'quote'
      and o.organisation_id = (select id from organisations where name = 'Nalanda FPO')
      and o.total_paise = q.total_paise and o.expires_at is null),
  1::bigint,
  'acceptance creates one order for the quotation total and does not start the checkout timer'
);

select public.report_payment(
  (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
  jsonb_build_object(
    'source', 'upi_direct', 'amount_paise', 200000, 'reference', 'UTR-QUOTE-1',
    'received_on', '2026-12-06', 'payer_name', 'Nalanda FPO'
  )
);
select is(
  (select status::text from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'pending_payment',
  'a customer report does not change the order status'
);
select throws_ok(
  $$select public.admin_verify_payment(
      '00000000-0000-0000-0000-0000000000a4',
      (select id from payments where reference = 'UTR-QUOTE-1')
    )$$,
  '42501', null,
  'operations cannot verify a payment'
);
select throws_ok(
  $$select public.admin_verify_payment(
      '00000000-0000-0000-0000-0000000000a5',
      (select id from payments where reference = 'UTR-QUOTE-1')
    )$$,
  '42501', null,
  'support cannot verify a payment'
);
select public.admin_verify_payment(
  '00000000-0000-0000-0000-0000000000a3',
  (select id from payments where reference = 'UTR-QUOTE-1')
);
select is(
  (select status::text from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'part_paid',
  'the owner verification moves the order to part paid'
);
select is(
  (select count(*) from stock_movements where order_id = (select id from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')) and reason = 'sale'),
  1::bigint,
  'stock is taken once when the order is first part paid'
);

select throws_ok(
  $$select public.report_payment(
      (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
      jsonb_build_object('source', 'upi_direct', 'amount_paise', 200000, 'reference', 'UTR-OVER', 'received_on', '2026-12-06')
    )$$,
  '42501', null,
  'an offline payment above the balance is refused'
);
select throws_ok(
  $$select public.report_payment(
      (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
      jsonb_build_object('source', 'upi_direct', 'amount_paise', 1, 'reference', 'UTR-QUOTE-1', 'received_on', '2026-12-06')
    )$$,
  '23505', null,
  'the same UTR cannot be used twice'
);
select throws_ok(
  $$select public.report_payment(
      (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
      jsonb_build_object('source', 'bank_transfer', 'amount_paise', 1, 'reference', 'utr-quote-1', 'received_on', '2026-12-06')
    )$$,
  '23505', null,
  'the same UTR cannot be recorded as a bank transfer'
);
select throws_ok(
  $$select public.report_payment(
      (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
      jsonb_build_object('source', 'upi_direct', 'amount_paise', 1, 'reference', 'UTR QUOTE-1', 'received_on', '2026-12-06')
    )$$,
  '23505', null,
  'spaces and dashes do not make a new UTR'
);
select throws_ok(
  $$select public.report_payment(
      (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
      jsonb_build_object(
        'source', 'upi_direct', 'amount_paise', 1, 'reference', 'UTR-PROOF-BAD',
        'received_on', '2026-12-06', 'proof_path', 'payment-proofs/someone-else/slip.pdf'
      )
    )$$,
  '42501', null,
  'a customer cannot attach another quotation proof'
);
select public.report_payment(
  (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
  jsonb_build_object(
    'source', 'upi_direct', 'amount_paise', 1, 'reference', 'UTR-PROOF-OK',
    'received_on', '2026-12-06',
    'proof_path', 'payment-proofs/' || (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1) || '/slip.pdf'
  )
);
select is(
  (select proof_path from payments where reference = 'UTR-PROOF-OK'),
  'payment-proofs/' || (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1) || '/slip.pdf',
  'a proof stored under this quotation token is kept'
);
savepoint part_paid_cancel;
update orders set status = 'cancelled' where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO') and status = 'part_paid';
select is(
  (select status::text from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'cancelled',
  'a part-paid order with money can be cancelled; the desk opens the refund'
);
select is(
  (select amount_paise from refunds where order_id = (select id from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')) and status = 'requested'),
  (select amount_paid_paise from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'the cancel opens a refund request for the paid total'
);
select is(
  (select status from refunds where order_id = (select id from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO'))),
  'requested',
  'the opened refund is requested'
);
rollback to savepoint part_paid_cancel;
select throws_ok(
  $$update orders set status = 'packed' where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')$$,
  '23514', null,
  'part paid cannot be packed until dispatch is allowed on an advance'
);

create function pg_temp.act(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.act(uuid) to authenticated;
select pg_temp.act('00000000-0000-0000-0000-0000000000a4');
update orders set status = 'paid' where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO');
select is(
  (select status::text from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'part_paid',
  'operations cannot set a money status from the browser'
);
select set_config('app.money_change', 'on', true);
update orders set status = 'paid' where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO');
select is(
  (select status::text from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'part_paid',
  'operations cannot set a money status even with the money flag'
);
select pg_temp.act('00000000-0000-0000-0000-0000000000a5');
update orders set status = 'paid' where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO');
select is(
  (select status::text from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'part_paid',
  'support cannot move an order to paid'
);
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select public.report_payment(
  (select public_token from quotes where status = 'accepted' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1),
  jsonb_build_object(
    'source', 'upi_direct', 'amount_paise', 199000, 'reference', 'FAKE-FULL',
    'received_on', '2026-12-06'
  )
);
select lives_ok(
  $$select public.admin_record_payment(
      '00000000-0000-0000-0000-0000000000a4',
      jsonb_build_object(
        'order_id', (select id from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO') and status = 'part_paid'),
        'source', 'bank_transfer',
        'amount_paise', 199000,
        'reference', 'NEFT-QUOTE-1',
        'received_on', '2026-12-06'
      )
    )$$,
  'a reported full amount does not stop staff recording a payment'
);
select public.admin_verify_payment(
  '00000000-0000-0000-0000-0000000000a3',
  (select id from payments where reference = 'NEFT-QUOTE-1')
);
select is(
  (select status::text from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'paid',
  'the remaining verified amount marks the order paid'
);
select is(
  (select count(*) from stock_movements where order_id = (select id from orders where channel = 'quote' and organisation_id = (select id from organisations where name = 'Nalanda FPO')) and reason = 'sale'),
  1::bigint,
  'paying the balance does not take stock again'
);

insert into orders (
  contact_id, status, channel, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, shipping_paise, total_paise, razorpay_order_id
) values (
  '00000000-0000-0000-0000-0000000000c3', 'pending_payment', 'web', 'Ada', '1 Road', 'Hyderabad', 'Telangana', '500001',
  100, 0, 100, 'order_paid_paise'
);
select public.mark_order_paid('order_paid_paise', jsonb_build_object('id', 'pay_paid_paise', 'amount', 100, 'method', 'upi'));
select is(
  (select amount_paid_paise from orders where razorpay_order_id = 'order_paid_paise'),
  100,
  'a captured Razorpay payment stores the paid amount on the order'
);

insert into orders (
  contact_id, status, channel, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, shipping_paise, total_paise, expires_at
) values
  ('00000000-0000-0000-0000-0000000000c3', 'pending_payment', 'quote', 'Ada', '1 Road', 'Hyderabad', 'Telangana', '500001', 100, 0, 100, now() - interval '1 hour'),
  ('00000000-0000-0000-0000-0000000000c3', 'pending_payment', 'manual', 'Ada', '1 Road', 'Hyderabad', 'Telangana', '500001', 100, 0, 100, now() - interval '1 hour'),
  ('00000000-0000-0000-0000-0000000000c3', 'pending_payment', 'web', 'Ada', '1 Road', 'Hyderabad', 'Telangana', '500001', 100, 0, 100, now() - interval '1 hour');
update orders set razorpay_order_id = 'order_expire_web'
where channel = 'web' and contact_id = '00000000-0000-0000-0000-0000000000c3' and expires_at < now() and razorpay_order_id is null;
select public.expire_unpaid_orders();
select is((select status::text from orders where channel = 'quote' and contact_id = '00000000-0000-0000-0000-0000000000c3' and expires_at < now()), 'pending_payment', 'a quote order is not expired by the checkout window');
select is((select status::text from orders where channel = 'manual' and contact_id = '00000000-0000-0000-0000-0000000000c3' and expires_at < now()), 'pending_payment', 'a manual order is not expired by the checkout window');
select is((select status::text from orders where razorpay_order_id = 'order_expire_web'), 'expired', 'a web order past its window does expire');

insert into orders (
  contact_id, status, channel, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, shipping_paise, total_paise, razorpay_order_id
) values
  ('00000000-0000-0000-0000-0000000000c3', 'pending_payment', 'web', 'Ada', '1 Road', 'Hyderabad', 'Telangana', '500001', 100, 0, 100, 'order_recheck_web'),
  ('00000000-0000-0000-0000-0000000000c3', 'pending_payment', 'quote', 'Ada', '1 Road', 'Hyderabad', 'Telangana', '500001', 100, 0, 100, 'order_recheck_quote');
select is(
  (select count(*) from public.orders_needing_recheck() r where r.razorpay_order_id = 'order_recheck_web'),
  1::bigint,
  'a recent web order is offered for a payment recheck'
);
select is(
  (select count(*) from public.orders_needing_recheck() r where r.razorpay_order_id = 'order_recheck_quote'),
  0::bigint,
  'a quote order is not offered for a payment recheck'
);

insert into orders (
  contact_id, status, channel, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, shipping_paise, total_paise, dispatch_after
) values (
  '00000000-0000-0000-0000-0000000000c3', 'pending_payment', 'manual', 'Ada', '1 Road', 'Hyderabad', 'Telangana', '500001',
  100, 0, 100, 'advance'
);
update orders set status = 'part_paid', amount_paid_paise = 50
where dispatch_after = 'advance' and status = 'pending_payment' and contact_id = '00000000-0000-0000-0000-0000000000c3';
update orders set status = 'packed'
where dispatch_after = 'advance' and status = 'part_paid' and contact_id = '00000000-0000-0000-0000-0000000000c3';
select is(
  (select status::text from orders where dispatch_after = 'advance' and contact_id = '00000000-0000-0000-0000-0000000000c3'),
  'packed',
  'part paid can be packed when dispatch is allowed after the advance'
);

select public.admin_save_quote(
  '00000000-0000-0000-0000-0000000000a4',
  jsonb_build_object(
    'organisation_id', (select id from organisations where name = 'Nalanda FPO'),
    'contact_id', '00000000-0000-0000-0000-0000000000c3',
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue',
      'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 126,
      'unit_price_incl_paise', 399000
    ))
  )
);
select is(
  (select 'amount' = any (approval_reasons) from quotes where status = 'draft' order by created_at desc limit 1),
  true,
  'a quotation above the owner review amount needs approval'
);
select throws_ok(
  $$select public.admin_mark_quote_sent(
      '00000000-0000-0000-0000-0000000000a4',
      (select id from quotes where status = 'draft' order by created_at desc limit 1)
    )$$,
  '42501', null,
  'that quotation cannot be sent before the owner approves it'
);
select public.admin_submit_quote(
  '00000000-0000-0000-0000-0000000000a4',
  (select id from quotes where status = 'draft' order by created_at desc limit 1)
);
select throws_ok(
  $$select public.admin_mark_quote_sent(
      '00000000-0000-0000-0000-0000000000a4',
      (select id from quotes where status = 'pending_approval' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1)
    )$$,
  '42501', null,
  'a quotation waiting for the owner cannot be sent'
);
select throws_ok(
  $$select public.admin_approve_quote(
      '00000000-0000-0000-0000-0000000000a4',
      (select id from quotes where status = 'pending_approval' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1)
    )$$,
  '42501', null,
  'operations cannot approve a quotation'
);
select public.admin_approve_quote(
  '00000000-0000-0000-0000-0000000000a3',
  (select id from quotes where status = 'pending_approval' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1)
);
select public.admin_mark_quote_sent(
  '00000000-0000-0000-0000-0000000000a4',
  (select id from quotes where status = 'approved' and organisation_id = (select id from organisations where name = 'Nalanda FPO') order by created_at desc limit 1)
);
select is(
  (select status::text from quotes where total_paise > 50000000 and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'sent',
  'the owner approval lets the large quotation be sent'
);

insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-0000000000c9', '+919800000009', 'Erase Q');
insert into quotes (
  quote_no, organisation_id, contact_id, owner_id, place_of_supply_state_code, valid_until,
  status, accepted_name, title, buyer_ref, subtotal_paise, total_paise
) values (
  'Q-TEST-KEEP', (select id from organisations where name = 'Nalanda FPO'),
  '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000a3', '10', current_date + 15,
  'accepted', 'Meera Devi', 'Kept quote', 'PO-KEEP', 100, 100
);
insert into orders (
  contact_id, status, channel, ship_name, ship_line1, ship_city, ship_state, ship_pincode,
  subtotal_paise, shipping_paise, total_paise, quote_id, organisation_id, courier, tracking_no
) values (
  '00000000-0000-0000-0000-0000000000c9', 'delivered', 'quote', 'Meera Devi', '1 Road', 'Hyderabad', 'Telangana', '500001',
  100, 0, 100, (select id from quotes where quote_no = 'Q-TEST-KEEP'), (select id from organisations where name = 'Nalanda FPO'),
  'Test Courier', 'TRK-Q'
);
update quotes set order_id = (select id from orders where tracking_no = 'TRK-Q') where quote_no = 'Q-TEST-KEEP';
insert into quotes (
  quote_no, organisation_id, contact_id, owner_id, place_of_supply_state_code, valid_until,
  status, title, buyer_ref, subtotal_paise, total_paise
) values (
  'Q-TEST-DROP', (select id from organisations where name = 'Nalanda FPO'),
  '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000a3', '10', current_date + 15,
  'draft', 'Private title', 'PO-DROP', 100, 100
);
insert into payments (order_id, source, status, amount_paise, reference)
values (
  (select id from orders where tracking_no = 'TRK-Q'),
  'bank_transfer', 'verified', 100, 'KEEP-REF'
);
select public.admin_link_contact(
  '00000000-0000-0000-0000-0000000000a3',
  (select id from organisations where name = 'Nalanda FPO'),
  '00000000-0000-0000-0000-0000000000c9',
  null, true
);
insert into leads (contact_id, type, answers) values (
  '00000000-0000-0000-0000-0000000000c9', 'privacy', '{"request_type":"erasure"}'::jsonb
);
update data_requests set identity_verified_at = now(), verified_by = '00000000-0000-0000-0000-0000000000a3'
where contact_id = '00000000-0000-0000-0000-0000000000c9';
select pg_temp.act('00000000-0000-0000-0000-0000000000a3');
select public.admin_erase_contact(
  '00000000-0000-0000-0000-0000000000c9',
  (select id from data_requests where contact_id = '00000000-0000-0000-0000-0000000000c9')
);
select is((select accepted_name from quotes where quote_no = 'Q-TEST-KEEP'), 'Meera Devi', 'erasure keeps a quotation that became an order');
select ok((select title is null from quotes where quote_no = 'Q-TEST-DROP'), 'erasure anonymises a quotation that never became an order');
select is(
  (select admin_export_contact_data('00000000-0000-0000-0000-0000000000c9') -> 'quotes' -> 0 ->> 'quote_no' is not null),
  true,
  'the contact export includes quotations'
);
select is(
  (select admin_export_contact_data('00000000-0000-0000-0000-0000000000c9') -> 'organisations' -> 0 ->> 'name'),
  'Nalanda FPO',
  'the contact export includes organisations'
);
select is(
  (select admin_export_contact_data('00000000-0000-0000-0000-0000000000c9') -> 'payments' -> 0 ->> 'source'),
  'bank_transfer',
  'the contact export includes an offline payment'
);
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select public.admin_upsert_site(
  '00000000-0000-0000-0000-0000000000a4',
  jsonb_build_object(
    'organisation_id', (select id from organisations where name = 'Nalanda FPO'),
    'label', 'Cold store', 'ship_line1', '9 Farm Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001'
  )
);
select public.admin_save_quote(
  '00000000-0000-0000-0000-0000000000a4',
  jsonb_build_object(
    'organisation_id', (select id from organisations where name = 'Nalanda FPO'),
    'contact_id', '00000000-0000-0000-0000-0000000000c3',
    'site_id', (select id from organisation_sites where label = 'Cold store'),
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue', 'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 1, 'unit_price_incl_paise', 399000
    ))
  )
);
select is(
  (select place_of_supply_state_code::text from quotes where site_id is not null and status = 'draft' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  '36',
  'place of supply defaults to the ship-to site'
);
select is(
  (select place_of_supply_rule from quotes where site_id is not null and status = 'draft' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'ship_to',
  'the ship-to rule is stored'
);
select public.admin_save_quote(
  '00000000-0000-0000-0000-0000000000a4',
  jsonb_build_object(
    'id', (select id from quotes where site_id is not null and status = 'draft' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
    'organisation_id', (select id from organisations where name = 'Nalanda FPO'),
    'contact_id', '00000000-0000-0000-0000-0000000000c3',
    'site_id', (select id from organisation_sites where label = 'Cold store'),
    'use_bill_to', true,
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue', 'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 1, 'unit_price_incl_paise', 399000
    ))
  )
);
select is(
  (select place_of_supply_state_code::text from quotes where site_id is not null and status = 'draft' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  '10',
  'a bill-to tick uses the organisation state when it differs from the site'
);
select is(
  (select place_of_supply_rule from quotes where site_id is not null and status = 'draft' and organisation_id = (select id from organisations where name = 'Nalanda FPO')),
  'bill_to',
  'the bill-to rule is stored'
);

select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok('select * from quotes', '42501', null, 'the public cannot read quotations');
reset role;

select * from finish();
rollback;
