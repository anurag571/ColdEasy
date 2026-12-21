-- Admin controls: archive, guards, lead desk, audit scope, exports, erasure, checkout availability.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(39);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'owner-b@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b2', 'ops-b@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b3', 'mkt-b@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b4', 'support-b@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'Owner B', 'owner'),
  ('00000000-0000-0000-0000-0000000000b2', 'Ops B', 'operations'),
  ('00000000-0000-0000-0000-0000000000b3', 'Marketing B', 'marketing'),
  ('00000000-0000-0000-0000-0000000000b4', 'Support B', 'support');

create function pg_temp.act_as(p_uid uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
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

-- CE-BOX may already have been sold. This unsold variant is what the SKU guard is checked against.
insert into product_variants (product_id, sku, variant_key, status)
select id, 'CE-GUARD-SKU', 'guard-sku', 'coming_soon'
from products where slug = 'coldeasy-box';

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select throws_ok(
  $$update products set is_published = false where slug = 'coldeasy-box'$$,
  '42501', 'Only the owner can publish or unpublish a product',
  'marketing cannot publish'
);
select throws_ok(
  $$update products set archived_at = now() where slug = 'coldeasy-box'$$,
  '42501', 'Only the owner can archive a product',
  'marketing cannot archive a product'
);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select throws_ok(
  $$update product_variants set gst_rate_bps = case when gst_rate_bps = 500 then 1800 else 500 end where sku = 'CE-BOX'$$,
  '42501', 'Only the owner can change MRP, GST, HSN or SKU',
  'operations cannot change GST'
);
select throws_ok(
  $$update product_variants set hsn_code = '84198990' where sku = 'CE-BOX'$$,
  '42501', 'Only the owner can change MRP, GST, HSN or SKU',
  'operations cannot change HSN'
);
select throws_ok(
  $$update product_variants set mrp_paise = 500000 where sku = 'CE-BOX'$$,
  '42501', 'Only the owner can change MRP, GST, HSN or SKU',
  'operations cannot change MRP'
);
select throws_ok(
  $$update product_variants set sku = 'CE-GUARD-SKU2' where sku = 'CE-GUARD-SKU'$$,
  '42501', 'Only the owner can change MRP, GST, HSN or SKU',
  'operations cannot change SKU'
);
select throws_ok(
  $$update product_variants set price_floor_paise = 100 where sku = 'CE-BOX'$$,
  '42501', 'Only the owner can change the price floor',
  'operations cannot change the price floor'
);
select throws_ok(
  $$update product_variants set archived_at = now() where sku = 'CE-BOX'$$,
  '42501', 'Only the owner can archive a variant',
  'operations cannot archive a variant'
);
select lives_ok(
  $$update product_variants set price_paise = 430920 where sku = 'CE-BOX'$$,
  'operations can change a price by 8 percent'
);
select throws_ok(
  $$update product_variants set price_paise = 495258 where sku = 'CE-BOX'$$,
  '42501', 'Price change over 10% needs the owner',
  'operations cannot change a price by 15 percent'
);
select pg_temp.reset_actor();
update product_variants set price_paise = 399000 where sku = 'CE-BOX';

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
update products set archived_at = now() where slug = 'coldeasy-box';
select is((select is_published from products where slug = 'coldeasy-box'), false, 'archiving unpublishes the product');
select pg_temp.act_as_anon();
select is(
  (select count(*) from products where slug = 'coldeasy-box'),
  0::bigint,
  'an archived product disappears from public reads'
);
select pg_temp.reset_actor();
select ok(
  (select id is not null from product_variants where sku = 'CE-BOX'),
  'an archived product variant row still exists for old orders'
);
update products set archived_at = null where slug = 'coldeasy-box';
update products set is_published = true where slug = 'coldeasy-box';

insert into contacts (mobile_e164, name) values ('+919812300111', 'Lead Person');
insert into leads (contact_id, type) values ((select id from contacts where mobile_e164 = '+919812300111'), 'contact');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$insert into lead_notes (lead_id, body, kind, actor_id)
    select l.id, 'Called about the box', 'call', '00000000-0000-0000-0000-0000000000b2'
    from leads l join contacts c on c.id = l.contact_id where c.mobile_e164 = '+919812300111'$$,
  'operations can log a call'
);
select is(
  (select status::text from leads l join contacts c on c.id = l.contact_id where c.mobile_e164 = '+919812300111'),
  'contacted',
  'a call moves a new lead to contacted'
);
select throws_ok(
  $$update lead_notes set body = 'changed'$$,
  'P0001', 'lead_notes is append-only',
  'lead notes cannot be edited'
);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b4');
select throws_ok(
  $$select public.admin_set_follow_up(
      (select l.id from leads l join contacts c on c.id = l.contact_id where c.mobile_e164 = '+919812300111'),
      now())$$,
  '42501', 'You cannot set a follow-up on this lead',
  'support cannot set a follow-up before they own the lead'
);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$select public.admin_assign_lead(
      (select l.id from leads l join contacts c on c.id = l.contact_id where c.mobile_e164 = '+919812300111'),
      '00000000-0000-0000-0000-0000000000b4')$$,
  'operations can assign a lead'
);
select pg_temp.reset_actor();
update leads set owner_id = '00000000-0000-0000-0000-0000000000b4'
where contact_id = (select id from contacts where mobile_e164 = '+919812300111');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b4');
select lives_ok(
  $$select public.admin_set_follow_up(
      (select l.id from leads l join contacts c on c.id = l.contact_id where c.mobile_e164 = '+919812300111'),
      now())$$,
  'the lead owner can set a follow-up'
);
select throws_ok(
  $$select * from public.admin_audit_search(null, null, null, null, null, 10, 0)$$,
  '42501', 'You cannot read the audit log',
  'support cannot search the audit log'
);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select throws_ok(
  $$select * from public.admin_audit_search('webhook_events', null, null, null, null, 10, 0)$$,
  '42501', 'You cannot read that audit table',
  'operations cannot read webhook audit rows'
);
select ok(
  (select count(*) > 0 from public.admin_audit_search('product_variants', '00000000-0000-0000-0000-0000000000b2', null, null, null, 20, 0)),
  'operations can find their own price change'
);

select pg_temp.act_as_service();
select is(
  jsonb_array_length(public.admin_export_leads('00000000-0000-0000-0000-0000000000b1', '{}'::jsonb) -> 'rows'),
  (select count(*)::int from leads),
  'the owner export returns every lead'
);
select is(
  (select row_count from export_log where export_kind = 'leads' order by id desc limit 1),
  (select count(*)::int from leads),
  'a lead export writes the row count'
);
select ok(
  (select (public.admin_export_leads('00000000-0000-0000-0000-0000000000b1', '{}'::jsonb) -> 'rows' -> 0 ->> 'mobile') ~ '^\+91'),
  'the owner export includes the full mobile'
);
select ok(
  (select (public.admin_export_leads('00000000-0000-0000-0000-0000000000b2', '{}'::jsonb) -> 'rows' -> 0 ->> 'mobile') like '%******%'),
  'operations see a masked mobile'
);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select throws_ok(
  $$select public.admin_export_contacts()$$,
  '42501', 'Only the owner can export contacts',
  'operations cannot export contacts'
);

select pg_temp.reset_actor();
insert into contacts (mobile_e164, name, email, pincode) values ('+919812300112', 'Keep Person', 'keep@example.com', '500001');
insert into leads (contact_id, type, message, organisation, district)
values ((select id from contacts where mobile_e164 = '+919812300112'), 'privacy', 'please erase', 'Shop', 'Hyderabad');
select ok(
  (select due_at = received_at + interval '30 days' from data_requests d
    join contacts c on c.id = d.contact_id where c.mobile_e164 = '+919812300112'),
  'a privacy lead opens a data request due in 30 days'
);
update data_requests set type = 'erasure', identity_verified_at = now(), verified_by = '00000000-0000-0000-0000-0000000000b1'
where contact_id = (select id from contacts where mobile_e164 = '+919812300112');
insert into orders (contact_id, status, ship_name, ship_line1, ship_city, ship_state, ship_pincode, subtotal_paise, shipping_paise, total_paise, courier, tracking_no)
values (
  (select id from contacts where mobile_e164 = '+919812300112'),
  'delivered', 'Keep Person', '1 Road', 'Hyderabad', 'Telangana', '500001', 100, 0, 100, 'Test Courier', 'TRK1'
);
insert into payments (order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, method)
values (
  (select id from orders where contact_id = (select id from contacts where mobile_e164 = '+919812300112')),
  'pay_keep', 'order_keep', 'captured', 100, 'upi'
);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select lives_ok(
  $$select public.admin_erase_contact(
      (select id from contacts where mobile_e164 = '+919812300112'),
      (select id from data_requests where contact_id = (select id from contacts where mobile_e164 = '+919812300112')))$$,
  'the owner can erase a contact with no open order'
);
select is((select name from contacts where email is null and erased_at is not null and name = 'Erased' order by erased_at desc limit 1), 'Erased', 'erasure renames the contact');
select is(
  (select count(*) from payments where razorpay_payment_id = 'pay_keep'),
  1::bigint,
  'erasure leaves the payment row'
);
select ok(
  (select outcome_note like '%orders, order_items, payments, payment_refunds, webhook_events%' from data_requests d
    join contacts c on c.id = d.contact_id where c.erased_at is not null and c.name = 'Erased'),
  'the outcome note lists the tax records that were kept'
);

select pg_temp.reset_actor();
insert into contacts (mobile_e164, name) values ('+919812300113', 'Open Order');
insert into leads (contact_id, type) values ((select id from contacts where mobile_e164 = '+919812300113'), 'privacy');
update data_requests set type = 'erasure', identity_verified_at = now()
where contact_id = (select id from contacts where mobile_e164 = '+919812300113');
insert into orders (contact_id, status, ship_name, ship_line1, ship_city, ship_state, ship_pincode, subtotal_paise, shipping_paise, total_paise)
values (
  (select id from contacts where mobile_e164 = '+919812300113'),
  'paid', 'Open Order', '2 Road', 'Hyderabad', 'Telangana', '500001', 100, 0, 100
);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok(
  $$select public.admin_erase_contact(
      (select id from contacts where mobile_e164 = '+919812300113'),
      (select id from data_requests where contact_id = (select id from contacts where mobile_e164 = '+919812300113')))$$,
  '42501', 'Finish or cancel open orders first',
  'a paid order blocks erasure'
);

select pg_temp.reset_actor();
select pg_temp.act_as_service();
select public.submit_lead($${
  "type": "contact",
  "mobile_e164": "+919812300112",
  "name": "Fresh Person",
  "notice_version": "2026-12-03-draft",
  "consents": [{"purpose": "lead_followup"}],
  "evidence": {"form": "contact", "ip_hash": "abc"}
}$$::jsonb);
select is(
  (select count(*) from contacts where mobile_e164 = '+919812300112' and erased_at is null),
  1::bigint,
  'a form after erasure creates a new contact'
);

select pg_temp.reset_actor();
update product_variants set gst_rate_bps = 1800, hsn_code = '84198990' where sku = 'CE-BOX';
select app.adjust_stock((select id from product_variants where sku = 'CE-BOX'), 5, 'received', null, 'admin controls stock');
update shop_settings set checkout_enabled = true where id = 1;
update products set is_published = false where slug = 'coldeasy-box';
select pg_temp.act_as_service();
select is(
  public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000221'),
    'address', jsonb_build_object('line1', '1 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )) ->> 'error',
  'unavailable',
  'an unpublished product cannot be bought'
);
select pg_temp.reset_actor();
update products set is_published = true where slug = 'coldeasy-box';
select pg_temp.act_as_service();
select ok(
  jsonb_exists(public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000222'),
    'address', jsonb_build_object('line1', '1 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )), 'order_id'),
  'a published product can be bought'
);
select pg_temp.reset_actor();
update orders set razorpay_order_id = 'order_price_lock'
where public_token = (
  select public_token from orders where contact_id = (select id from contacts where mobile_e164 = '+919000000222')
);
update product_variants set price_paise = 350000 where sku = 'CE-BOX';
select is(
  public.mark_order_paid('order_price_lock', jsonb_build_object('id', 'pay_price_lock', 'amount', (select total_paise from orders where razorpay_order_id = 'order_price_lock'), 'method', 'upi')) ->> 'ok',
  'true',
  'a later catalogue price does not change the order total'
);
update product_variants set archived_at = now() where sku = 'CE-BOX';
select pg_temp.act_as_service();
select is(
  public.create_checkout_order(jsonb_build_object(
    'items', jsonb_build_array(jsonb_build_object('sku', 'CE-BOX', 'qty', 1)),
    'contact', jsonb_build_object('name', 'Ada', 'mobile', '+919000000223'),
    'address', jsonb_build_object('line1', '1 Road', 'city', 'Hyderabad', 'state', 'Telangana', 'pincode', '500001')
  )) ->> 'error',
  'unavailable',
  'an archived variant cannot be bought'
);
select pg_temp.act_as_anon();
select is(
  (select count(*) from product_variants where sku = 'CE-BOX'),
  0::bigint,
  'an archived variant disappears from public reads'
);

select * from finish();
rollback;
