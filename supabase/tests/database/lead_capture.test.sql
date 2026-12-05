-- Lead capture. Run with the other pgTAP files: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

create function pg_temp.act_as(p_uid uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end $$;
create function pg_temp.act_as_service() returns void language plpgsql as $$
begin
  execute 'set local role service_role';
end $$;
create function pg_temp.reset_actor() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'lead-owner@test.local', 'authenticated', 'authenticated');
insert into admin_users (id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'Lead Owner', 'owner');

select pg_temp.act_as_anon();
select throws_ok(
  $$select * from public.submit_lead('{"type":"contact"}'::jsonb)$$,
  '42501', null, 'anon cannot execute submit_lead');
select throws_ok(
  $$select public.rate_limit_hit('anon-bucket', 2, 3600)$$,
  '42501', null, 'anon cannot execute rate_limit_hit');
select pg_temp.reset_actor();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok(
  $$select * from public.submit_lead('{"type":"contact"}'::jsonb)$$,
  '42501', null, 'an owner with aal2 cannot execute submit_lead');
select pg_temp.reset_actor();

select pg_temp.act_as_service();

select is(
  (select already_signed_up from public.submit_lead($${
    "type": "signup",
    "mobile_e164": "+919812300001",
    "name": "First Person",
    "notice_version": "2026-12-03-draft",
    "source_page": "#/",
    "consents": [{"purpose": "marketing_whatsapp_sms"}],
    "evidence": {"form": "signup", "ip_hash": "abc123", "notice_version": "2026-12-03-draft"}
  }$$::jsonb)),
  false,
  'first signup creates a lead'
);
select ok(
  (select ref_no ~ '^L-\d{2}-\d{5}$' from leads l
    join contacts c on c.id = l.contact_id
    where c.mobile_e164 = '+919812300001' and l.type = 'signup'),
  'signup ref matches L-YY-NNNNN'
);
select is(
  (select count(*) from consents k
    join contacts c on c.id = k.contact_id
    where c.mobile_e164 = '+919812300001'),
  1::bigint,
  'one consent row for the granted purpose'
);

select is(
  (select already_signed_up from public.submit_lead($${
    "type": "signup",
    "mobile_e164": "+919812300001",
    "name": "Different Name",
    "notice_version": "2026-12-03-draft",
    "consents": [{"purpose": "marketing_whatsapp_sms"}],
    "evidence": {"form": "signup", "ip_hash": "abc123"}
  }$$::jsonb)),
  true,
  'a second signup within 30 days is already signed up'
);
select is(
  (select name from contacts where mobile_e164 = '+919812300001'),
  'First Person',
  'a later form does not overwrite the contact name'
);
select is(
  (select count(*) from leads l
    join contacts c on c.id = l.contact_id
    where c.mobile_e164 = '+919812300001' and l.type = 'signup'),
  1::bigint,
  'the second signup does not insert another lead'
);

create temporary table pg_temp.notify_me_result on commit drop as
select * from public.submit_lead($${
  "type": "notify_me",
  "mobile_e164": "+919812300002",
  "product_slug": "coldeasy-box",
  "notice_version": "2026-12-03-draft",
  "consents": [{"purpose": "lead_followup"}],
  "evidence": {"form": "enquiry:notify_me", "ip_hash": "def456"}
}$$::jsonb);

select ok(
  (select l.product_id is not null
     from pg_temp.notify_me_result s
     join leads l on l.ref_no = s.lead_ref),
  'notify_me stores the product id for coldeasy-box'
);

select is(public.rate_limit_hit('lead-capture-test', 2, 3600), true, 'first hit is allowed');
select is(public.rate_limit_hit('lead-capture-test', 2, 3600), true, 'second hit is allowed');
select is(public.rate_limit_hit('lead-capture-test', 2, 3600), false, 'third hit is over the limit');

select * from finish();
rollback;
