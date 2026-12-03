-- Lead capture: rate limits, consent evidence, and one transactional entry point
-- for the signup / enquiry Edge Functions. Only the service role can call these.

-- Staging already had consents.evidence, so a plain ADD COLUMN failed the remote push
-- (42701) and rolled this file back. Keep that column, and add the object check
-- only when it is missing.
alter table public.consents
  add column if not exists evidence jsonb not null default '{}'::jsonb;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.consents'::regclass
      and pg_get_constraintdef(oid) ilike '%jsonb_typeof(evidence)%'
  ) then
    alter table public.consents
      add constraint consents_evidence_is_object
      check (jsonb_typeof(evidence) = 'object');
  end if;
end $$;
comment on column public.consents.evidence is
  'Proof of how consent was given: form id, hashed IP, notice text version. Never a raw IP.';

create table if not exists app.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (bucket, window_start)
);
revoke all on app.rate_limits from public, anon, authenticated;
grant select, insert, update, delete on app.rate_limits to service_role;

-- true = allowed, false = over the limit. Fixed windows.
create or replace function public.rate_limit_hit(p_bucket text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits  int;
begin
  insert into app.rate_limits (bucket, window_start, hits) values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = app.rate_limits.hits + 1
  returning hits into v_hits;
  if random() < 0.01 then
    delete from app.rate_limits where window_start < now() - interval '2 days';
  end if;
  return v_hits <= p_max;
end
$$;
revoke all on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;

-- One transaction: contact upsert, consents, lead. Input is already validated by the Edge Function.
-- Existing contact fields are never overwritten by a public form (anyone can type anyone's number).
create or replace function public.submit_lead(p jsonb)
returns table (lead_ref text, already_signed_up boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_contact  uuid;
  v_product  uuid;
  v_type     public.lead_type := (p ->> 'type')::public.lead_type;
  v_ref      text;
  c          jsonb;
begin
  insert into public.contacts (mobile_e164, name, email, persona, pincode)
  values (
    p ->> 'mobile_e164',
    nullif(p ->> 'name', ''),
    nullif(p ->> 'email', ''),
    nullif(p ->> 'persona', ''),
    nullif(p ->> 'pincode', '')
  )
  on conflict (mobile_e164) do update set
    name    = coalesce(public.contacts.name,    excluded.name),
    email   = coalesce(public.contacts.email,   excluded.email),
    persona = coalesce(public.contacts.persona, excluded.persona),
    pincode = coalesce(public.contacts.pincode, excluded.pincode)
  returning id into v_contact;

  -- Only granted consents are recorded from forms. An unticked box is NOT a withdrawal.
  for c in select value from jsonb_array_elements(coalesce(p -> 'consents', '[]'::jsonb)) loop
    insert into public.consents (contact_id, purpose, granted, notice_version, source_page, evidence)
    values (v_contact, c ->> 'purpose', true, p ->> 'notice_version', p ->> 'source_page',
            coalesce(p -> 'evidence', '{}'::jsonb));
  end loop;

  if v_type = 'signup' then
    select l.ref_no into v_ref from public.leads l
     where l.contact_id = v_contact and l.type = 'signup'
       and l.created_at > now() - interval '30 days'
     order by l.created_at desc limit 1;
    if v_ref is not null then
      return query select v_ref, true;
      return;
    end if;
  end if;

  if nullif(p ->> 'product_slug', '') is not null then
    select pr.id into v_product from public.products pr where pr.slug = p ->> 'product_slug';
  end if;

  insert into public.leads (contact_id, type, product_id, organisation, state, district,
                            quantity, answers, message, utm, source_page)
  values (v_contact, v_type, v_product,
          nullif(p ->> 'organisation', ''), nullif(p ->> 'state', ''), nullif(p ->> 'district', ''),
          (p ->> 'quantity')::int,
          coalesce(p -> 'answers', '{}'::jsonb), nullif(p ->> 'message', ''),
          coalesce(p -> 'utm', '{}'::jsonb), nullif(p ->> 'source_page', ''))
  returning ref_no into v_ref;

  return query select v_ref, false;
end
$$;
revoke all on function public.submit_lead(jsonb) from public, anon, authenticated;
grant execute on function public.submit_lead(jsonb) to service_role;
