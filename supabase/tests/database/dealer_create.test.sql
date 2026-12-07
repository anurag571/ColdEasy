-- Creating a dealer links an existing GSTIN instead of inserting a second organisation.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000c01', 'create-owner@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000c02', 'create-ops@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000c03', 'create-mkt@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000c04', 'create-support@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-000000000c01', 'Create Owner', 'owner'),
  ('00000000-0000-0000-0000-000000000c02', 'Create Ops', 'operations'),
  ('00000000-0000-0000-0000-000000000c03', 'Create Marketing', 'marketing'),
  ('00000000-0000-0000-0000-000000000c04', 'Create Support', 'support');

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

insert into organisations (id, name, type, state, state_code, city, gstin) values
  ('00000000-0000-0000-0000-000000000c11', 'pgTAP Existing Customer', 'company', 'Telangana', '36', 'Nalgonda', '36AAPFU0939F5ZS');

select is(
  public.admin_create_dealer('00000000-0000-0000-0000-000000000c02', jsonb_build_object(
    'name', 'pgTAP Existing Customer',
    'type', 'dealer',
    'state', 'Telangana',
    'city', 'Nalgonda',
    'gstin', '36AAPFU0939F5ZS',
    'contact_name', 'Existing Person',
    'mobile', '+919811139931',
    'territory_state_codes', jsonb_build_array('36')
  )) ->> 'existing',
  'true',
  'duplicate GSTIN does not create a second organisation'
);

select is(
  (select count(*)::int from organisations where gstin = '36AAPFU0939F5ZS'),
  1,
  'the GSTIN still belongs to one organisation'
);

select is(
  (select count(*)::int from dealer_profiles where organisation_id = '00000000-0000-0000-0000-000000000c11'),
  0,
  'the duplicate check does not attach a dealer profile'
);

select is(
  public.admin_create_dealer('00000000-0000-0000-0000-000000000c02', jsonb_build_object(
    'organisation_id', '00000000-0000-0000-0000-000000000c11',
    'contact_name', 'Existing Person',
    'mobile', '+919811139931',
    'territory_state_codes', jsonb_build_array('36'),
    'account_manager_id', '00000000-0000-0000-0000-000000000c02'
  )) ->> 'organisation_id',
  '00000000-0000-0000-0000-000000000c11',
  'make dealer uses the existing organisation'
);

select is(
  (select status::text from dealer_profiles where organisation_id = '00000000-0000-0000-0000-000000000c11'),
  'applicant',
  'the linked dealer starts as an applicant'
);

select is(
  (select type::text from organisations where id = '00000000-0000-0000-0000-000000000c11'),
  'dealer',
  'an existing customer becomes a dealer organisation'
);

select is(
  (select count(*)::int from organisations where gstin = '36AAPFU0939F5ZS'),
  1,
  'linking still leaves a single organisation'
);

select is(
  public.admin_create_dealer('00000000-0000-0000-0000-000000000c02', jsonb_build_object(
    'name', 'pgTAP Ops Dealer',
    'type', 'distributor',
    'state', 'Telangana',
    'city', 'Hyderabad',
    'gstin', '36AAPFU0939FDZK',
    'contact_name', 'Ops Person',
    'mobile', '+919811139932',
    'email', 'ops-dealer@example.com',
    'territory_state_codes', jsonb_build_array('36'),
    'account_manager_id', '00000000-0000-0000-0000-000000000c02'
  )) ->> 'existing',
  'false',
  'operations can create a dealer'
);

select is(
  (select p.status::text from dealer_profiles p
    join organisations o on o.id = p.organisation_id
    where o.name = 'pgTAP Ops Dealer'),
  'applicant',
  'a new dealer starts as an applicant'
);

select is(
  (select c.mobile_e164 from contacts c
    join organisation_contacts oc on oc.contact_id = c.id and oc.is_primary
    join organisations o on o.id = oc.organisation_id
    where o.name = 'pgTAP Ops Dealer'),
  '+919811139932',
  'the primary contact is saved with the new dealer'
);

select throws_ok(
  $$select public.admin_create_dealer('00000000-0000-0000-0000-000000000c03', '{"name":"Nope"}'::jsonb)$$,
  '42501',
  'You cannot do that',
  'marketing cannot create a dealer'
);

select throws_ok(
  $$select public.admin_create_dealer('00000000-0000-0000-0000-000000000c04', '{"name":"Nope"}'::jsonb)$$,
  '42501',
  'You cannot do that',
  'support cannot create a dealer'
);

insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-000000000c41', '+919811139935', 'Kept Name');

select is(
  public.admin_create_dealer('00000000-0000-0000-0000-000000000c02', jsonb_build_object(
    'name', 'pgTAP Linked Dealer',
    'type', 'dealer',
    'state', 'Telangana',
    'city', 'Warangal',
    'gstin', '36AAPFU0939F3ZU',
    'contact_name', 'A Different Name',
    'mobile', '+919811139935',
    'email', 'kept@example.com',
    'territory_state_codes', jsonb_build_array('36')
  )) ->> 'contact_existing',
  'true',
  'an existing mobile is linked instead of renamed'
);

select is(
  (select name from contacts where id = '00000000-0000-0000-0000-000000000c41'),
  'Kept Name',
  'the existing contact name is unchanged'
);

select is(
  (select email from contacts where id = '00000000-0000-0000-0000-000000000c41'),
  'kept@example.com',
  'a blank email is filled when the contact is linked'
);

select is(
  (select count(*)::int from organisation_contacts oc
    join organisations o on o.id = oc.organisation_id
    where oc.contact_id = '00000000-0000-0000-0000-000000000c41'
      and o.name = 'pgTAP Linked Dealer'
      and oc.is_primary),
  1,
  'the existing contact is linked to the new dealer'
);

select ok(app.state_code('26') = '26', 'Dadra and Nagar Haveli is a known state code');
select ok(app.state_code('35') = '35', 'Andaman and Nicobar is a known state code');
select ok(app.state_code('38') = '38', 'Ladakh is a known state code');

select is(
  public.admin_create_dealer('00000000-0000-0000-0000-000000000c02', jsonb_build_object(
    'name', 'pgTAP Ladakh Territory',
    'type', 'dealer',
    'state', 'Telangana',
    'city', 'Hyderabad',
    'contact_name', 'Territory Person',
    'mobile', '+919811139936',
    'territory_state_codes', jsonb_build_array('38')
  )) ->> 'existing',
  'false',
  'territory 38 is accepted'
);

select is(
  (select '38' = any (p.territory_state_codes)
    from dealer_profiles p
    join organisations o on o.id = p.organisation_id
    where o.name = 'pgTAP Ladakh Territory'),
  true,
  'territory 38 is stored on the dealer'
);

insert into organisations (id, name, type, state, state_code, city, gstin, is_archived) values
  ('00000000-0000-0000-0000-000000000c12', 'pgTAP Archived Customer', 'company', 'Telangana', '36', 'Nalgonda', '36AAPFU0939F4ZT', true);

select throws_ok(
  $$select public.admin_create_dealer('00000000-0000-0000-0000-000000000c02', jsonb_build_object(
    'name', 'pgTAP Archived Customer',
    'type', 'dealer',
    'state', 'Telangana',
    'city', 'Nalgonda',
    'gstin', '36AAPFU0939F4ZT',
    'contact_name', 'Archived Person',
    'mobile', '+919811139937',
    'territory_state_codes', jsonb_build_array('36')
  ))$$,
  '42501',
  'This GSTIN belongs to archived customer pgTAP Archived Customer. Restore it in Customers first.',
  'an archived GSTIN tells staff to restore the customer'
);

select finish();
rollback;
