-- Staff list pages cannot pull more than 100 rows. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000c101', 'owner-c@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000c103', 'support-c@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-00000000c101', 'Owner C', 'owner'),
  ('00000000-0000-0000-0000-00000000c103', 'Support C', 'support');

insert into contacts (mobile_e164, name)
select '+9198001' || lpad(g::text, 5, '0'), 'Cap Buyer ' || g
from generate_series(1, 101) g;

create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.act_as(uuid) to authenticated, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000c103');
select ok(
  jsonb_array_length(public.admin_customer_list('{}'::jsonb, 5000, 0) -> 'rows') <= 100,
  'support asking for 5000 customer rows gets at most 100'
);
select ok(
  (public.admin_customer_list('{}'::jsonb, 50, 0) ->> 'total')::int > 100,
  'the customer list still reports the full matching total'
);

reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000c101');
select ok(
  jsonb_array_length(public.admin_customer_list('{}'::jsonb, 5000, 0) -> 'rows') <= 100,
  'owner asking for 5000 customer rows gets at most 100'
);

reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;
select ok(
  jsonb_array_length(public.admin_customer_list('{}'::jsonb, 5000, 0) -> 'rows') > 100,
  'the service role export path can still read more than 100 rows'
);

select * from finish();
rollback;
