-- The team function records which owner acted.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(2);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'owner-e@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e2', 'support-e@test.local', 'authenticated', 'authenticated');

insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'Owner E', 'owner'),
  ('00000000-0000-0000-0000-0000000000e2', 'Support E', 'support');

select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

select public.admin_record_team_audit(
  '00000000-0000-0000-0000-0000000000e1',
  'change_role',
  '00000000-0000-0000-0000-0000000000e2',
  'moved to support'
);

select is(
  (select actor_id from audit_log where table_name = 'admin_users' and reason like 'change_role:%' order by id desc limit 1),
  '00000000-0000-0000-0000-0000000000e1'::uuid,
  'the team audit row records the caller'
);

select public.admin_team_update(
  '00000000-0000-0000-0000-0000000000e1',
  '00000000-0000-0000-0000-0000000000e2',
  jsonb_build_object('is_active', false, 'access_reason', 'left')
);

select is(
  (select actor_id from audit_log where table_name = 'admin_users' and action = 'update' and row_id = '00000000-0000-0000-0000-0000000000e2' order by id desc limit 1),
  '00000000-0000-0000-0000-0000000000e1'::uuid,
  'the staff update trigger records the caller'
);

select * from finish();
rollback;
