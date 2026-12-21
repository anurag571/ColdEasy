-- List filters and logged exports. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000f01', 'owner-f@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000f02', 'ops-f@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000f03', 'support-f@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-000000000f01', 'Owner F', 'owner'),
  ('00000000-0000-0000-0000-000000000f02', 'Ops F', 'operations'),
  ('00000000-0000-0000-0000-000000000f03', 'Support F', 'support');

insert into contacts (id, mobile_e164, name) values
  ('00000000-0000-0000-0000-000000000f11', '+919811100099', 'Filter Buyer');
insert into leads (contact_id, type, status, state, next_follow_up_at)
values (
  '00000000-0000-0000-0000-000000000f11',
  'contact',
  'new',
  'Bihar',
  (now() at time zone 'Asia/Kolkata')::date - 2
);

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select ok(
  (public.admin_order_list('00000000-0000-0000-0000-000000000f01', 'all', null, 25, 0) ? 'rows'),
  'the order list returns rows and a total'
);

select ok(
  (public.admin_quote_list('{"q":"no-such-quote"}'::jsonb, 25, 0) ->> 'total')::int = 0,
  'quote search runs in the database'
);

select throws_ok(
  $$select public.admin_export_leads('00000000-0000-0000-0000-000000000f03', '{}'::jsonb)$$,
  '42501',
  null,
  'support cannot export leads'
);

select ok(
  (public.admin_export_leads('00000000-0000-0000-0000-000000000f01', '{"follow":"overdue"}'::jsonb) ->> 'row_count')::int >= 1,
  'an overdue follow-up export includes the matching lead'
);

select is(
  (select count(*) from export_log where actor_id = '00000000-0000-0000-0000-000000000f01' and export_kind = 'leads'),
  1::bigint,
  'a filtered lead export writes the log'
);

select lives_ok(
  $$select public.admin_export_quotes('00000000-0000-0000-0000-000000000f02', '{}'::jsonb)$$,
  'operations can export quotes'
);
select lives_ok(
  $$select public.admin_export_customers('00000000-0000-0000-0000-000000000f02', '{}'::jsonb)$$,
  'operations can export customers'
);
select lives_ok(
  $$select public.admin_export_payments('00000000-0000-0000-0000-000000000f02', '{}'::jsonb)$$,
  'operations can export payments'
);

select ok(
  not has_function_privilege('authenticated', 'public.admin_export_leads(uuid, jsonb)', 'execute'),
  'the browser role cannot call the lead export'
);
select ok(
  not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'admin_export_leads' and pg_get_function_identity_arguments(p.oid) = 'timestamp with time zone, timestamp with time zone, text'
  ),
  'the old unlogged lead export is gone'
);

select * from finish();
rollback;
