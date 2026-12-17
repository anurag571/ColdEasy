-- Product create, photos, publish checklist, GST 2.0, and SKU lock.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'owner-c@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'ops-c@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c3', 'mkt-c@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c4', 'support-c@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'Owner C', 'owner'),
  ('00000000-0000-0000-0000-0000000000c2', 'Ops C', 'operations'),
  ('00000000-0000-0000-0000-0000000000c3', 'Marketing C', 'marketing'),
  ('00000000-0000-0000-0000-0000000000c4', 'Support C', 'support');

create function pg_temp.act_as(p_uid uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.reset_actor() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select is(
  public.admin_create_product(jsonb_build_object(
    'name', 'Test Crate',
    'slug', 'test-crate',
    'range_group', 'other',
    'short_description', 'A crate for the desk test.',
    'variant', jsonb_build_object('sku', 'CE-CRATE', 'label', 'Standard', 'status', 'coming_soon')
  )),
  'test-crate',
  'operations can create a product'
);
select is(
  (select is_published from products where slug = 'test-crate'),
  false,
  'a new product stays unpublished'
);
select is(
  (select stock_qty from product_variants where sku = 'CE-CRATE'),
  0,
  'opening stock is zero'
);
select is(
  (select count(*) from stock_movements where variant_id = (select id from product_variants where sku = 'CE-CRATE')),
  0::bigint,
  'a zero opening does not write the stock ledger'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select is(
  public.admin_create_product(jsonb_build_object(
    'name', 'Draft Fan',
    'slug', 'draft-fan',
    'short_description', 'Marketing draft.',
    'variant', jsonb_build_object('sku', 'CE-FAN', 'status', 'coming_soon', 'mrp_paise', 500000, 'gst_rate_bps', 1800, 'hsn_code', '8418')
  )),
  'draft-fan',
  'marketing can create a draft'
);
select is(
  (select mrp_paise from product_variants where sku = 'CE-FAN'),
  null,
  'marketing cannot set MRP, GST or HSN on create'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select throws_ok(
  $$select public.admin_create_product(jsonb_build_object('name', 'Nope', 'slug', 'nope', 'variant', jsonb_build_object('sku', 'CE-NOPE')))$$,
  '42501', 'You cannot create a product',
  'support cannot create a product'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select throws_ok(
  $$select public.admin_create_product(jsonb_build_object('name', 'Again', 'slug', 'test-crate', 'variant', jsonb_build_object('sku', 'CE-AGAIN')))$$,
  '42501', 'That link is already used',
  'a duplicate slug is refused'
);
select throws_ok(
  $$select public.admin_create_product(jsonb_build_object('name', 'Cart', 'slug', 'cart', 'variant', jsonb_build_object('sku', 'CE-CART')))$$,
  '42501', 'That link is reserved',
  'a reserved slug is refused'
);

select throws_ok(
  $$update product_variants set gst_rate_bps = 1800 where sku = 'CE-CRATE'$$,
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
  $$update product_variants set sku = 'CE-CRATE2' where sku = 'CE-CRATE'$$,
  '42501', 'Only the owner can change MRP, GST, HSN or SKU',
  'operations cannot change SKU'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
update product_variants
set status = 'in_stock', price_paise = 100000, mrp_paise = 120000
where sku = 'CE-CRATE';
select throws_ok(
  $$update products set is_published = true where slug = 'test-crate'$$,
  '42501',
  'Cannot publish yet: a main photo, CE-CRATE needs GST, HSN',
  'publish lists what is missing'
);

update product_variants
set status = 'coming_soon', price_paise = null, mrp_paise = null
where sku = 'CE-CRATE';
insert into product_media (product_id, role, storage_path, thumb_path, alt, width, height)
select id, 'main',
  'products/' || id || '/11111111-1111-1111-1111-111111111111.webp',
  'products/' || id || '/22222222-2222-2222-2222-222222222222-thumb.webp',
  'Test crate front', 1600, 1200
from products where slug = 'test-crate';
update products set is_published = true where slug = 'test-crate';
select is((select is_published from products where slug = 'test-crate'), true, 'a complete coming-soon product publishes without a price');
select ok(slug_locked_at is not null, 'publishing locks the link') from products where slug = 'test-crate';
select ok(
  exists (select 1 from site_rebuilds where reason = 'product test-crate'),
  'publishing queues a site rebuild'
);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select throws_ok(
  $$update products set is_published = false where slug = 'test-crate'$$,
  '42501', 'Only the owner can publish or unpublish a product',
  'marketing cannot publish'
);
select lives_ok(
  $$insert into product_media (product_id, role, storage_path, thumb_path, alt, width, height)
    select id, 'gallery',
      'products/' || id || '/33333333-3333-3333-3333-333333333333.webp',
      'products/' || id || '/44444444-4444-4444-4444-444444444444-thumb.webp',
      'Draft fan side', 1000, 800
    from products where slug = 'draft-fan'$$,
  'marketing can add a photo'
);

select pg_temp.reset_actor();
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select is(
  (select count(*) from product_media where product_id = (select id from products where slug = 'test-crate')),
  1::bigint,
  'anon sees media for a published product'
);
select is(
  (select count(*) from product_media where product_id = (select id from products where slug = 'draft-fan')),
  0::bigint,
  'anon does not see media for an unpublished product'
);
select pg_temp.reset_actor();
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok(
  $$insert into product_media (product_id, role, storage_path, thumb_path, alt, width, height)
    select id, 'main',
      'products/' || id || '/55555555-5555-5555-5555-555555555555.webp',
      'products/' || id || '/66666666-6666-6666-6666-666666666666-thumb.webp',
      'Second main photo', 1600, 900
    from products where slug = 'test-crate'$$,
  '23505', null,
  'a second main photo is refused'
);
select throws_ok(
  $$delete from products where slug = 'draft-fan'$$,
  '42501', 'Archive a product instead of deleting it',
  'a product row cannot be deleted from the admin'
);
select throws_ok(
  $$update product_variants set gst_rate_bps = 1200 where sku = 'CE-BOX'$$,
  '23514', null,
  'GST 12 percent is refused'
);

select pg_temp.reset_actor();
insert into contacts (mobile_e164, name) values ('+919700000070', 'Crate Buyer');
insert into orders (contact_id, status, ship_name, ship_line1, ship_city, ship_state, ship_pincode, subtotal_paise, total_paise)
select id, 'pending_payment', 'Crate Buyer', '1 Lane', 'Pune', 'Maharashtra', '411001', 100000, 100000
from contacts where mobile_e164 = '+919700000070';
insert into order_items (order_id, variant_id, sku, name, unit_price_paise, gst_rate_bps, hsn_code, qty, line_total_paise)
select o.id, v.id, v.sku, 'Test Crate', 100000, 1800, '8418', 1, 100000
from orders o
join product_variants v on v.sku = 'CE-CRATE'
where o.ship_line1 = '1 Lane';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok(
  $$update product_variants set sku = 'CE-CRATE2' where sku = 'CE-CRATE'$$,
  '42501', 'SKU is locked after the first sale',
  'SKU is locked after an order line exists'
);

update product_variants set gst_rate_bps = 500 where sku = 'CE-BOX';
select ok(
  exists (
    select 1 from audit_log
    where table_name = 'product_variants'
      and action = 'update'
      and before->>'gst_rate_bps' is distinct from after->>'gst_rate_bps'
      and after->>'gst_rate_bps' = '500'
  ),
  'a GST change is written to the audit log'
);

select * from finish();
rollback;
