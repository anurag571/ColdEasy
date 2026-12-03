-- People and leads: contacts, consents, leads (signup, enquiries, notify-me).
-- Source: build-docs 05 §3, 06 §3 (/api/signup, /api/enquiry), 07 §7.
-- The public never reads or writes these tables. Forms post to a server
-- function (service role) that verifies Turnstile, validates, rate-limits,
-- then writes here.

create table public.contacts (
  id               uuid primary key default gen_random_uuid(),
  mobile_e164      text not null unique check (mobile_e164 ~ '^\+91[6-9][0-9]{9}$'),
  name             text check (name is null or length(btrim(name)) between 2 and 80),
  email            text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  persona          text check (persona in ('farmer', 'vendor', 'fpo', 'business', 'other')),
  pincode          text check (pincode ~ '^[1-9][0-9]{5}$'),
  gstin            text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  zoho_contact_id  text unique,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Proof of consent. Insert-only: a withdrawal is a new row with granted = false.
create table public.consents (
  id              uuid primary key default gen_random_uuid(),
  contact_id      uuid not null references public.contacts (id) on delete cascade,
  purpose         text not null check (purpose in ('marketing_whatsapp_sms', 'order_updates', 'lead_followup')),
  granted         boolean not null,
  notice_version  text not null,
  source_page     text,
  captured_at     timestamptz not null default now()
);
create index consents_contact_idx on public.consents (contact_id, purpose, captured_at desc);

create type public.lead_type as enum (
  'signup', 'product_enquiry', 'bulk', 'distributor', 'partner', 'affiliate', 'contact', 'notify_me',
  'privacy'  -- data requests (doc 07 §7)
);
create type public.lead_status as enum ('new', 'contacted', 'qualified', 'won', 'lost', 'spam');

create sequence app.lead_ref_seq;
grant usage on sequence app.lead_ref_seq to service_role;

-- Short reference shown to the person after they submit, e.g. L-26-00042.
create function app.next_lead_ref()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'L-' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '-' || lpad(nextval('app.lead_ref_seq')::text, 5, '0');
$$;
revoke all on function app.next_lead_ref() from public;
grant execute on function app.next_lead_ref() to authenticated, service_role;

create table public.leads (
  id           uuid primary key default gen_random_uuid(),
  ref_no       text not null unique default app.next_lead_ref(),
  contact_id   uuid not null references public.contacts (id) on delete cascade,
  type         public.lead_type not null,
  status       public.lead_status not null default 'new',
  owner_id     uuid references public.admin_users (id) on delete set null,
  product_id   uuid references public.products (id) on delete set null,
  organisation text check (organisation is null or length(organisation) <= 120),
  state        text,
  district     text,
  quantity     int check (quantity between 1 and 10000),
  answers      jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  message      text check (length(message) <= 2000),
  utm          jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object'),
  source_page  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index leads_type_status_idx on public.leads (type, status, created_at desc);
create index leads_owner_idx on public.leads (owner_id, status);
create index leads_contact_idx on public.leads (contact_id);

create trigger contacts_touch before update on public.contacts for each row execute function app.touch_updated_at();
create trigger leads_touch before update on public.leads for each row execute function app.touch_updated_at();

-- Audit only non-personal columns, so an erasure request leaves no copy behind.
create trigger leads_audit after insert or update or delete on public.leads
  for each row execute function app.audit_row('type', 'status', 'owner_id', 'product_id');
create trigger contacts_audit after insert or update or delete on public.contacts
  for each row execute function app.audit_row('persona', 'zoho_contact_id');

-- ---------------------------------------------------------------------------
-- RLS. No anon access at all.
-- ---------------------------------------------------------------------------
alter table public.contacts enable row level security;
alter table public.consents enable row level security;
alter table public.leads enable row level security;

revoke all on public.contacts, public.consents, public.leads from anon, authenticated;
grant select, insert, update, delete on public.contacts, public.leads to authenticated;
grant select, delete on public.consents to authenticated;

-- contacts: marketing gets no direct access (doc 05 allows "consented only";
-- that comes as a filtered export, not table access).
create policy "contacts: staff read" on public.contacts
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
create policy "contacts: owner and operations write" on public.contacts
  for insert to authenticated with check ((select app.has_role('owner', 'operations')));
create policy "contacts: owner and operations update" on public.contacts
  for update to authenticated
  using ((select app.has_role('owner', 'operations')))
  with check ((select app.has_role('owner', 'operations')));
create policy "contacts: owner erases" on public.contacts
  for delete to authenticated using ((select app.has_role('owner')));

-- consents: proof, so nobody edits them. Only the server function inserts.
create policy "consents: staff read" on public.consents
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
create policy "consents: owner erases" on public.consents
  for delete to authenticated using ((select app.has_role('owner')));

-- leads
create policy "leads: owner and operations read all" on public.leads
  for select to authenticated using ((select app.has_role('owner', 'operations')));
create policy "leads: support and marketing read own" on public.leads
  for select to authenticated
  using ((select app.has_role('support', 'marketing')) and owner_id = (select auth.uid()));
create policy "leads: owner and operations insert" on public.leads
  for insert to authenticated with check ((select app.has_role('owner', 'operations')));
create policy "leads: owner and operations update" on public.leads
  for update to authenticated
  using ((select app.has_role('owner', 'operations')))
  with check ((select app.has_role('owner', 'operations')));
create policy "leads: support and marketing update own" on public.leads
  for update to authenticated
  using ((select app.has_role('support', 'marketing')) and owner_id = (select auth.uid()))
  with check ((select app.has_role('support', 'marketing')) and owner_id = (select auth.uid()));
create policy "leads: owner deletes" on public.leads
  for delete to authenticated using ((select app.has_role('owner')));
