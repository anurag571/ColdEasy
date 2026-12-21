-- Customer types, suggestions, and consent export. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

select is(
  (select array_agg(e.enumlabel order by e.enumsortorder)
   from pg_enum e
   join pg_type t on t.oid = e.enumtypid
   where t.typname = 'customer_segment'),
  array['street_vendor', 'shop_owner', 'farmer', 'fpo', 'csr_ngo', 'business', 'other']::name[],
  'customer_segment has the seven staff types'
);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000d101', 'owner-d@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000d102', 'ops-d@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000d103', 'support-d@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000d104', 'marketing-d@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000d101', 'Owner D', 'owner'),
  ('00000000-0000-0000-0000-00000000d102', 'Ops D', 'operations'),
  ('00000000-0000-0000-0000-00000000d103', 'Support D', 'support'),
  ('00000000-0000-0000-0000-00000000d104', 'Marketing D', 'marketing');

insert into contacts (id, mobile_e164, name, persona) values
  ('00000000-0000-0000-0000-00000000d111', '+919811100201', 'Type Buyer', 'vendor');
insert into organisations (id, name, type, state, state_code) values
  ('00000000-0000-0000-0000-00000000d121', 'Type FPO Org', 'fpo', 'Bihar', '10');

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select throws_ok(
  $$select public.admin_set_contact_segment('00000000-0000-0000-0000-00000000d103', '00000000-0000-0000-0000-00000000d111', 'street_vendor')$$,
  '42501',
  null,
  'support cannot set a customer type'
);
select throws_ok(
  $$select public.admin_set_contact_segment('00000000-0000-0000-0000-00000000d104', '00000000-0000-0000-0000-00000000d111', 'street_vendor')$$,
  '42501',
  null,
  'marketing cannot set a customer type'
);
select lives_ok(
  $$select public.admin_set_contact_segment('00000000-0000-0000-0000-00000000d102', '00000000-0000-0000-0000-00000000d111', 'street_vendor')$$,
  'operations can set a customer type'
);
select is(
  (select persona from contacts where id = '00000000-0000-0000-0000-00000000d111'),
  'vendor',
  'setting the type leaves persona untouched'
);
select ok(
  exists (
    select 1 from audit_log
    where table_name = 'contacts'
      and row_id = '00000000-0000-0000-0000-00000000d111'
      and actor_id = '00000000-0000-0000-0000-00000000d102'
      and after ->> 'segment' = 'street_vendor'
  ),
  'setting a customer type writes an audit row'
);
select lives_ok(
  $$select public.admin_set_organisation_segment('00000000-0000-0000-0000-00000000d101', '00000000-0000-0000-0000-00000000d121', 'fpo')$$,
  'the owner can set an organisation type'
);
select ok(
  not exists (select 1 from dealer_profiles where organisation_id = '00000000-0000-0000-0000-00000000d121'),
  'an FPO type does not create a dealer profile'
);
select throws_ok(
  $$select public.admin_save_segment_suggestions('00000000-0000-0000-0000-00000000d102', 'shop_owner', array[(select id from products order by name limit 1)])$$,
  '42501',
  null,
  'operations cannot edit suggested products'
);
select lives_ok(
  $$select public.admin_save_segment_suggestions(
      '00000000-0000-0000-0000-00000000d101',
      'shop_owner',
      array[(select id from products order by name limit 1)]
    )$$,
  'the owner can save suggested products'
);

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000d103', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select ok(
  (select count(*) from segment_suggestions where segment = 'shop_owner') = 1,
  'support can read suggested products'
);
reset role;

create function pg_temp.try_segment_write() returns text language plpgsql as $$
begin
  update contacts set segment = 'farmer' where id = '00000000-0000-0000-0000-00000000d111';
  return 'wrote';
exception
  when insufficient_privilege then return '42501';
  when others then return SQLSTATE;
end $$;
grant execute on function pg_temp.try_segment_write() to authenticated;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000d102', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select is(pg_temp.try_segment_write(), '42501', 'the browser role cannot write a customer type directly');
reset role;
select is(
  (select segment::text from contacts where id = '00000000-0000-0000-0000-00000000d111'),
  'street_vendor',
  'a blocked browser write leaves the saved type unchanged'
);

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000d104', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select ok(
  (select count(*) from segment_suggestions) >= 1,
  'marketing can read suggested products'
);
reset role;

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
insert into consents (contact_id, purpose, granted, notice_version) values
  ('00000000-0000-0000-0000-00000000d111', 'marketing_whatsapp_sms', true, 'test');
insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-00000000d112', '+919811100202', 'No Consent Buyer');
select public.admin_set_contact_segment('00000000-0000-0000-0000-00000000d101', '00000000-0000-0000-0000-00000000d112', 'street_vendor');

select ok(
  (public.admin_customer_list('{"segment":"street_vendor","q":"Type Buyer"}'::jsonb, 50, 0) -> 'rows' -> 0 ->> 'can_message')::boolean,
  'can message is yes when the latest marketing consent is granted'
);
select is(
  (public.admin_export_customers(
    '00000000-0000-0000-0000-00000000d101',
    '{"segment":"street_vendor","q":"Buyer","marketing_only":"1"}'::jsonb
  ) ->> 'left_out')::int >= 1,
  true,
  'a marketing-only export reports how many people were left out'
);
select ok(
  exists (
    select 1 from export_log
    where actor_id = '00000000-0000-0000-0000-00000000d101'
      and export_kind = 'customers'
      and filters ->> 'marketing_only' = '1'
  ),
  'a cross-sell style customer export writes the export log'
);

select * from finish();
rollback;
