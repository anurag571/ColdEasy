-- Dealer register. Each run builds its own fixtures and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000b01', 'dealer-owner@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000b02', 'dealer-ops@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000b03', 'dealer-mkt@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000b04', 'dealer-support@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-000000000b01', 'Dealer Owner', 'owner'),
  ('00000000-0000-0000-0000-000000000b02', 'Dealer Ops', 'operations'),
  ('00000000-0000-0000-0000-000000000b03', 'Dealer Marketing', 'marketing'),
  ('00000000-0000-0000-0000-000000000b04', 'Dealer Support', 'support');

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select ok(app.gstin_checksum_ok('36AAPFU0939F1ZW'), 'a real Telangana GSTIN passes the checksum');
select ok(not app.gstin_checksum_ok('36AAPFU0939F1ZV'), 'a GSTIN with the wrong check digit fails');

insert into organisations (id, name, type, state, state_code) values
  ('00000000-0000-0000-0000-000000000b11', 'First Dealer', 'distributor', 'Telangana', '36'),
  ('00000000-0000-0000-0000-000000000b12', 'Second Dealer', 'dealer', 'Telangana', '36'),
  ('00000000-0000-0000-0000-000000000b13', 'Third Dealer', 'dealer', 'Telangana', '36'),
  ('00000000-0000-0000-0000-000000000b14', 'Existing GSTIN Dealer', 'distributor', 'Telangana', '36');

update organisations set gstin = '36AAPFU0939FAZN' where id = '00000000-0000-0000-0000-000000000b14';

insert into dealer_profiles (organisation_id, territory_state_codes, territory_districts) values
  ('00000000-0000-0000-0000-000000000b11', array['36']::char(2)[], array['Hyderabad']),
  ('00000000-0000-0000-0000-000000000b12', array['36']::char(2)[], array['Hyderabad']),
  ('00000000-0000-0000-0000-000000000b13', array['36']::char(2)[], array['Hyderabad']);

select throws_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b11', 'active', null)$$,
  '42501', 'That status change is not allowed',
  'an applicant cannot jump straight to active'
);

select lives_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b11', 'onboarding', null)$$,
  'applicant can move to onboarding'
);
select lives_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b12', 'onboarding', null)$$,
  'second applicant can move to onboarding'
);
select lives_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b13', 'onboarding', null)$$,
  'third applicant can move to onboarding'
);

select throws_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b11', 'active', null)$$,
  '42501',
  'Cannot activate yet. Still needed: GSTIN, a primary contact, a site, a price tier, an agreement start date, a verified agreement.',
  'activation names every missing item in one message'
);

insert into dealer_price_tiers (id, name, discount_bps) values
  ('00000000-0000-0000-0000-000000000b21', 'pgTAP Dealer 1200', 1200);

update product_variants
set price_paise = 399000, price_floor_paise = 300000, mrp_paise = 450000
where sku = 'CE-BOX';

update organisations set gstin = '36AAPFU0939F7ZQ' where id = '00000000-0000-0000-0000-000000000b11';
update organisations set gstin = '36AAPFU0939F8ZP' where id = '00000000-0000-0000-0000-000000000b12';
update organisations set gstin = '36AAPFU0939F9ZO' where id = '00000000-0000-0000-0000-000000000b13';

insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-000000000b31', '+919811130001', 'First Contact'),
  ('00000000-0000-0000-0000-000000000b32', '+919811130002', 'Second Contact'),
  ('00000000-0000-0000-0000-000000000b33', '+919811130003', 'Third Contact'),
  ('00000000-0000-0000-0000-000000000b34', '+919811130004', 'Linked Contact');

update contacts set gstin = '36AAPFU0939FAZN' where id = '00000000-0000-0000-0000-000000000b34';

insert into organisation_contacts (organisation_id, contact_id, is_primary) values
  ('00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-000000000b31', true),
  ('00000000-0000-0000-0000-000000000b12', '00000000-0000-0000-0000-000000000b32', true),
  ('00000000-0000-0000-0000-000000000b13', '00000000-0000-0000-0000-000000000b33', true);

insert into organisation_sites (organisation_id, label, ship_line1, city, state, state_code, pincode) values
  ('00000000-0000-0000-0000-000000000b11', 'Shop', '1 Market Road', 'Hyderabad', 'Telangana', '36', '500001'),
  ('00000000-0000-0000-0000-000000000b12', 'Shop', '2 Market Road', 'Hyderabad', 'Telangana', '36', '500001'),
  ('00000000-0000-0000-0000-000000000b13', 'Shop', '3 Market Road', 'Hyderabad', 'Telangana', '36', '500001');

insert into dealer_documents (organisation_id, kind, storage_path, verified_by, verified_at, uploaded_by) values
  ('00000000-0000-0000-0000-000000000b11', 'agreement', 'b11/agreement.pdf', '00000000-0000-0000-0000-000000000b01', now(), '00000000-0000-0000-0000-000000000b01'),
  ('00000000-0000-0000-0000-000000000b12', 'agreement', 'b12/agreement.pdf', '00000000-0000-0000-0000-000000000b01', now(), '00000000-0000-0000-0000-000000000b01'),
  ('00000000-0000-0000-0000-000000000b13', 'agreement', 'b13/agreement.pdf', '00000000-0000-0000-0000-000000000b01', now(), '00000000-0000-0000-0000-000000000b01');

update dealer_profiles
set price_tier_id = '00000000-0000-0000-0000-000000000b21', agreement_start = current_date
where organisation_id in (
  '00000000-0000-0000-0000-000000000b11',
  '00000000-0000-0000-0000-000000000b12',
  '00000000-0000-0000-0000-000000000b13'
);

select lives_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b11', 'active', null)$$,
  'a complete dealer can be activated'
);

select is(
  (select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b12', 'active', null) ->> 'warning'),
  'Overlaps First Dealer. Neither dealer is exclusive.',
  'a non-exclusive overlap is a warning and names the other dealer'
);

update dealer_profiles set territory_districts = array['Warangal'] where organisation_id = '00000000-0000-0000-0000-000000000b12';
update dealer_profiles set is_exclusive = true where organisation_id = '00000000-0000-0000-0000-000000000b13';

select throws_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b13', 'active', null)$$,
  '42501', 'Territory overlaps First Dealer.',
  'an exclusive dealer cannot activate over an active dealer in the same district'
);

select is(
  app.dealer_unit_price('00000000-0000-0000-0000-000000000b11', (select id from product_variants where sku = 'CE-BOX')),
  351100,
  '12 percent off 399000 rounds to the rupee'
);

insert into dealer_tier_prices (tier_id, variant_id, price_paise)
select '00000000-0000-0000-0000-000000000b21', id, 360000 from product_variants where sku = 'CE-BOX';

select is(
  app.dealer_unit_price('00000000-0000-0000-0000-000000000b11', (select id from product_variants where sku = 'CE-BOX')),
  360000,
  'a variant override replaces the tier discount'
);

delete from dealer_tier_prices where tier_id = '00000000-0000-0000-0000-000000000b21';
update product_variants set price_floor_paise = 360000 where sku = 'CE-BOX';

select throws_ok(
  $$select app.dealer_unit_price('00000000-0000-0000-0000-000000000b11', (select id from product_variants where sku = 'CE-BOX'))$$,
  '42501', 'Dealer price for CE-BOX is below the floor',
  'a dealer price below the floor names the variant'
);

update product_variants set price_floor_paise = 300000 where sku = 'CE-BOX';
insert into dealer_tier_prices (tier_id, variant_id, price_paise)
select '00000000-0000-0000-0000-000000000b21', id, 460000 from product_variants where sku = 'CE-BOX';

select throws_ok(
  $$select app.dealer_unit_price('00000000-0000-0000-0000-000000000b11', (select id from product_variants where sku = 'CE-BOX'))$$,
  '42501', 'Dealer price for CE-BOX is above MRP',
  'a dealer price above MRP names the variant'
);

delete from dealer_tier_prices where tier_id = '00000000-0000-0000-0000-000000000b21';

select throws_ok(
  $$select public.admin_save_dealer('00000000-0000-0000-0000-000000000b02', '{"organisation_id":"00000000-0000-0000-0000-000000000b11","territory_state_codes":["36"],"price_tier_id":"00000000-0000-0000-0000-000000000b21"}'::jsonb)$$,
  '42501', 'Only the owner can change the tier, exclusive territory, or the deposit',
  'operations cannot set a price tier'
);

select throws_ok(
  $$select public.admin_set_dealer_status('00000000-0000-0000-0000-000000000b02', '00000000-0000-0000-0000-000000000b11', 'terminated', 'closed')$$,
  '42501', 'Only the owner can change the tier, exclusive territory, or terminate a dealer',
  'operations cannot terminate a dealer'
);

insert into dealer_notes (organisation_id, body, kind, created_by) values
  ('00000000-0000-0000-0000-000000000b11', 'Called the shop.', 'call', '00000000-0000-0000-0000-000000000b01');

select throws_ok(
  $$update dealer_notes set body = 'changed' where organisation_id = '00000000-0000-0000-0000-000000000b11'$$,
  '42501', 'dealer_notes is append-only',
  'notes cannot be edited'
);

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.act_as(uuid) to authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-000000000b03');
select is((select count(*) from dealer_documents), 0::bigint, 'marketing cannot read documents');
select is((select count(*) from dealer_profiles), 0::bigint, 'marketing cannot read the deposit on the profile table');
select is(
  (select security_deposit_paise from dealer_register where organisation_id = '00000000-0000-0000-0000-000000000b11'),
  null::int,
  'marketing deposit column is empty'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-000000000b04');
select is(
  (select name from dealer_register where organisation_id = '00000000-0000-0000-0000-000000000b11'),
  'First Dealer',
  'support can read the dealer name'
);
select is(
  (select gstin from dealer_register where organisation_id = '00000000-0000-0000-0000-000000000b11'),
  null::text,
  'support cannot read the GSTIN'
);
select is(
  (select price_tier_id from dealer_register where organisation_id = '00000000-0000-0000-0000-000000000b11'),
  null::uuid,
  'support cannot read the tier'
);
select is((select count(*) from dealer_notes), 0::bigint, 'support cannot read notes');

reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

insert into leads (id, contact_id, type, organisation, state, district) values
  ('00000000-0000-0000-0000-000000000b41', '00000000-0000-0000-0000-000000000b34', 'distributor', 'Existing GSTIN Dealer', 'Telangana', 'Hyderabad');

select is(
  public.admin_convert_lead_to_dealer('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b41'),
  '00000000-0000-0000-0000-000000000b14'::uuid,
  'converting a lead links the organisation that already has that GSTIN'
);
select is(
  public.admin_convert_lead_to_dealer('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b41'),
  '00000000-0000-0000-0000-000000000b14'::uuid,
  'converting the same lead again does not create another organisation'
);
select is((select status from leads where id = '00000000-0000-0000-0000-000000000b41'), 'qualified', 'the lead is qualified');
select is((select count(*) from organisations where gstin = '36AAPFU0939FAZN'), 1::bigint, 'the GSTIN still belongs to one organisation');

update product_variants
set archived_at = null, gst_rate_bps = 1800, hsn_code = '84186990', price_floor_paise = 350000
where sku = 'CE-BOX';

create temp table quote_ids (id uuid);
insert into quote_ids
select public.admin_save_quote(
  '00000000-0000-0000-0000-000000000b01',
  jsonb_build_object(
    'organisation_id', '00000000-0000-0000-0000-000000000b11',
    'contact_id', '00000000-0000-0000-0000-000000000b31',
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue',
      'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 1,
      'unit_price_incl_paise', 399000
    ))
  )
);
select is(
  (select list_unit_price_incl_paise from quote_lines where quote_id = (select id from quote_ids)),
  351100,
  'a new quote for an active dealer uses the dealer price'
);

update shop_settings set quote_discount_band_bps = 400 where id = 1;
delete from quote_ids;
insert into quote_ids
select public.admin_save_quote(
  '00000000-0000-0000-0000-000000000b01',
  jsonb_build_object(
    'organisation_id', '00000000-0000-0000-0000-000000000b11',
    'contact_id', '00000000-0000-0000-0000-000000000b31',
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue',
      'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 1,
      'unit_price_incl_paise', 333545
    ))
  )
);
select ok(
  (select 'discount' = any(approval_reasons) from quotes where id = (select id from quote_ids)),
  'five percent under the dealer price needs approval when it is outside the band'
);

update dealer_profiles set status = 'suspended' where organisation_id = '00000000-0000-0000-0000-000000000b11';
delete from quote_ids;
insert into quote_ids
select public.admin_save_quote(
  '00000000-0000-0000-0000-000000000b01',
  jsonb_build_object(
    'organisation_id', '00000000-0000-0000-0000-000000000b11',
    'contact_id', '00000000-0000-0000-0000-000000000b31',
    'lines', jsonb_build_array(jsonb_build_object(
      'kind', 'catalogue',
      'variant_id', (select id from product_variants where sku = 'CE-BOX'),
      'qty', 1,
      'unit_price_incl_paise', 399000
    ))
  )
);
select is(
  (select list_unit_price_incl_paise from quote_lines where quote_id = (select id from quote_ids)),
  399000,
  'a suspended dealer is quoted at the normal price'
);

select * from finish();
rollback;
