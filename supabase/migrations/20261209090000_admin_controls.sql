-- Admin controls: archive, lead desk, team columns, audit search, privacy desk, exports.
-- Checkout SQL already on main is not edited. create_checkout_order is replaced here
-- only to refuse unpublished or archived catalogue rows.

alter table public.products
  add column archived_at timestamptz,
  add column seo_title text check (seo_title is null or char_length(seo_title) <= 60),
  add column seo_description text check (seo_description is null or char_length(seo_description) <= 155),
  add column spec_sheet_path text;

alter table public.product_variants
  add column archived_at timestamptz,
  add column price_floor_paise int check (price_floor_paise is null or price_floor_paise > 0);

alter table public.shop_settings
  add column data_request_days int not null default 30 check (data_request_days between 1 and 90);

alter table public.leads
  add column next_follow_up_at timestamptz,
  add column last_contacted_at timestamptz,
  add column lost_reason text check (lost_reason is null or char_length(lost_reason) <= 300);

alter table public.admin_users
  add column email text,
  add column invited_at timestamptz,
  add column last_sign_in_at timestamptz,
  add column deactivated_at timestamptz,
  add column access_reason text check (access_reason is null or char_length(access_reason) <= 200);

alter table public.contacts
  alter column mobile_e164 drop not null,
  add column erased_at timestamptz;

-- ---------------------------------------------------------------------------
-- Publish and archive stay owner-only. Archiving also unpublishes.
-- ---------------------------------------------------------------------------
create or replace function app.guard_product_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archived_at is not null and (tg_op = 'INSERT' or old.archived_at is null) then
    if app.is_api_user() and not app.has_role('owner') then
      raise exception 'Only the owner can archive a product' using errcode = '42501';
    end if;
    new.is_published := false;
  end if;
  if app.is_api_user()
     and new.is_published is distinct from (case when tg_op = 'UPDATE' then old.is_published else false end)
     and not app.has_role('owner') then
    raise exception 'Only the owner can publish or unpublish a product' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function app.guard_variant_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not app.is_api_user() or app.has_role('owner') then
    return new;
  end if;
  if new.archived_at is distinct from old.archived_at then
    raise exception 'Only the owner can archive a variant' using errcode = '42501';
  end if;
  if new.price_floor_paise is distinct from old.price_floor_paise then
    raise exception 'Only the owner can change the price floor' using errcode = '42501';
  end if;
  if new.mrp_paise is distinct from old.mrp_paise
     or new.gst_rate_bps is distinct from old.gst_rate_bps
     or new.hsn_code is distinct from old.hsn_code
     or new.sku is distinct from old.sku
     or new.product_id is distinct from old.product_id then
    raise exception 'Only the owner can change MRP, GST, HSN or SKU' using errcode = '42501';
  end if;
  if new.price_paise is distinct from old.price_paise
     and (old.price_paise is null or new.price_paise is null
          or abs(new.price_paise - old.price_paise) * 10 > old.price_paise) then
    raise exception 'Price change over 10%% needs the owner' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function app.product_is_public(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.products
    where id = p_product_id and is_published and archived_at is null
  );
$$;

drop policy "products: public reads published" on public.products;
create policy "products: public reads published" on public.products
  for select to anon, authenticated
  using (is_published and archived_at is null);

drop policy "variants: public reads published" on public.product_variants;
create policy "variants: public reads published" on public.product_variants
  for select to anon, authenticated
  using (archived_at is null and app.product_is_public(product_id));

drop policy "specs: public reads published" on public.product_specs;
create policy "specs: public reads published" on public.product_specs
  for select to anon, authenticated
  using (
    app.product_is_public(product_id)
    and (
      variant_id is null
      or not exists (
        select 1 from public.product_variants v
        where v.id = product_specs.variant_id and v.archived_at is not null
      )
    )
  );

drop policy "highlights: public reads published" on public.product_highlights;
create policy "highlights: public reads published" on public.product_highlights
  for select to anon, authenticated
  using (
    app.product_is_public(product_id)
    and (
      variant_id is null
      or not exists (
        select 1 from public.product_variants v
        where v.id = product_highlights.variant_id and v.archived_at is not null
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Search listings are static. A published name, price, status or SEO change
-- asks for one rebuild. Open orders keep the price copied onto the line.
-- ---------------------------------------------------------------------------
create table public.site_rebuilds (
  id            bigint generated always as identity primary key,
  requested_at  timestamptz not null default now(),
  requested_by  uuid,
  reason        text,
  status        text not null default 'pending' check (status in ('pending', 'triggered', 'failed')),
  triggered_at  timestamptz
);

alter table public.site_rebuilds enable row level security;
revoke all on public.site_rebuilds from anon, authenticated;
grant select, insert on public.site_rebuilds to authenticated;
grant select, insert, update on public.site_rebuilds to service_role;

create policy "site_rebuilds: owner reads" on public.site_rebuilds
  for select to authenticated using ((select app.has_role('owner')));
create policy "site_rebuilds: owner requests" on public.site_rebuilds
  for insert to authenticated with check ((select app.has_role('owner')));

create function app.queue_site_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
  v_live boolean;
begin
  if tg_table_name = 'products' then
    if tg_op = 'UPDATE'
       and (new.is_published or old.is_published)
       and (
         new.name is distinct from old.name
         or new.seo_title is distinct from old.seo_title
         or new.seo_description is distinct from old.seo_description
         or new.is_published is distinct from old.is_published
       ) then
      v_reason := 'product ' || new.slug;
    end if;
  elsif tg_table_name = 'product_variants' then
    select p.is_published and p.archived_at is null into v_live
    from public.products p where p.id = new.product_id;
    if tg_op = 'UPDATE' and v_live and (
      new.price_paise is distinct from old.price_paise
      or new.mrp_paise is distinct from old.mrp_paise
      or new.status is distinct from old.status
    ) then
      v_reason := 'variant ' || new.sku;
    end if;
  end if;
  if v_reason is null then
    return coalesce(new, old);
  end if;
  insert into public.site_rebuilds (requested_by, reason)
  values (
    coalesce((select auth.uid()), nullif(current_setting('app.actor_id', true), '')::uuid),
    v_reason
  );
  return coalesce(new, old);
end;
$$;

create trigger products_queue_rebuild
  after update on public.products
  for each row execute function app.queue_site_rebuild();
create trigger variants_queue_rebuild
  after update on public.product_variants
  for each row execute function app.queue_site_rebuild();

-- ---------------------------------------------------------------------------
-- Lead notes and desk RPCs.
-- ---------------------------------------------------------------------------
create table public.lead_notes (
  id         bigint generated always as identity primary key,
  lead_id    uuid not null references public.leads (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  kind       text not null check (kind in ('note', 'call', 'whatsapp', 'email', 'visit')),
  actor_id   uuid not null references public.admin_users (id),
  created_at timestamptz not null default now()
);
create index lead_notes_lead_idx on public.lead_notes (lead_id, created_at);

create function app.guard_lead_notes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and current_setting('app.allow_note_erase', true) = 'on' then
    return new;
  end if;
  raise exception 'lead_notes is append-only';
end;
$$;
create trigger lead_notes_append_only
  before update or delete on public.lead_notes
  for each row execute function app.guard_lead_notes();

create function app.touch_lead_from_note()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('call', 'whatsapp', 'email', 'visit') then
    update public.leads
    set last_contacted_at = new.created_at,
        status = case when status = 'new' then 'contacted'::public.lead_status else status end
    where id = new.lead_id;
  end if;
  return new;
end;
$$;
create trigger lead_notes_touch_lead
  after insert on public.lead_notes
  for each row execute function app.touch_lead_from_note();

create trigger lead_notes_audit
  after insert or update or delete on public.lead_notes
  for each row execute function app.audit_row('kind', 'lead_id');

alter table public.lead_notes enable row level security;
revoke all on public.lead_notes from anon, authenticated;
grant select, insert, update on public.lead_notes to authenticated;
grant select, insert, update on public.lead_notes to service_role;
revoke all on sequence public.lead_notes_id_seq from public, anon, authenticated;
grant usage, select on sequence public.lead_notes_id_seq to authenticated, service_role;

create policy "lead_notes: staff read" on public.lead_notes
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'support')));
create policy "lead_notes: owner and operations insert" on public.lead_notes
  for insert to authenticated
  with check ((select app.has_role('owner', 'operations')));
create policy "lead_notes: staff update is refused by the trigger" on public.lead_notes
  for update to authenticated
  using ((select app.has_role('owner', 'operations', 'support')))
  with check ((select app.has_role('owner', 'operations', 'support')));
create policy "lead_notes: support inserts on own leads" on public.lead_notes
  for insert to authenticated
  with check (
    (select app.has_role('support'))
    and exists (
      select 1 from public.leads l
      where l.id = lead_id and l.owner_id = (select auth.uid())
    )
  );

create function public.admin_assign_lead(p_lead_id uuid, p_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.has_role('owner', 'operations') then
    raise exception 'Only the owner or operations can assign a lead' using errcode = '42501';
  end if;
  if not exists (select 1 from public.admin_users a where a.id = p_owner_id and a.is_active) then
    raise exception 'That person is not an active staff member' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  update public.leads set owner_id = p_owner_id where id = p_lead_id;
  if not found then
    raise exception 'Lead not found' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_set_follow_up(p_lead_id uuid, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
    app.has_role('owner', 'operations')
    or exists (select 1 from public.leads l where l.id = p_lead_id and l.owner_id = (select auth.uid()))
  ) then
    raise exception 'You cannot set a follow-up on this lead' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  update public.leads set next_follow_up_at = p_at where id = p_lead_id;
  if not found then
    raise exception 'Lead not found' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_set_lead_status(p_lead_id uuid, p_status text, p_lost_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('new', 'contacted', 'qualified', 'won', 'lost', 'spam') then
    raise exception 'That lead status is not recognised' using errcode = '42501';
  end if;
  if p_status = 'lost' and char_length(btrim(coalesce(p_lost_reason, ''))) < 1 then
    raise exception 'A lost lead needs a reason' using errcode = '42501';
  end if;
  if char_length(coalesce(p_lost_reason, '')) > 300 then
    raise exception 'The lost reason is too long' using errcode = '42501';
  end if;
  if not (
    app.has_role('owner', 'operations')
    or exists (select 1 from public.leads l where l.id = p_lead_id and l.owner_id = (select auth.uid()))
  ) then
    raise exception 'You cannot change this lead' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  update public.leads
  set status = p_status::public.lead_status,
      lost_reason = case when p_status = 'lost' then btrim(p_lost_reason) else null end
  where id = p_lead_id;
  if not found then
    raise exception 'Lead not found' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit search. Operations see catalogue, inventory, orders, payments, quotes
-- and leads. Webhook payloads stay with the owner.
-- ---------------------------------------------------------------------------
create function public.admin_audit_search(
  p_table text,
  p_actor uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_row_id text,
  p_limit int,
  p_offset int
)
returns table (
  actor_name text,
  actor_role text,
  table_name text,
  row_id text,
  action text,
  changed_columns text[],
  before jsonb,
  after jsonb,
  at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ops text[] := array[
    'products', 'product_variants', 'product_specs', 'product_highlights', 'faqs',
    'stock_movements', 'orders', 'order_items', 'order_events', 'payments',
    'quotes', 'leads', 'lead_notes'
  ];
begin
  if app.has_role('owner') then
    null;
  elsif app.has_role('operations') then
    if p_table is not null and not (p_table = any (v_ops)) then
      raise exception 'You cannot read that audit table' using errcode = '42501';
    end if;
  else
    raise exception 'You cannot read the audit log' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'Audit page size is out of range' using errcode = '42501';
  end if;
  return query
  select
    a.full_name,
    l.actor_role,
    l.table_name,
    l.row_id,
    l.action,
    coalesce((
      select array_agg(k order by k)
      from (
        select e.key as k
        from jsonb_each(coalesce(l.after, '{}'::jsonb)) e
        where l.before is null or (l.before -> e.key) is distinct from e.value
        union
        select e.key
        from jsonb_each(coalesce(l.before, '{}'::jsonb)) e
        where l.after is null or not (l.after ? e.key)
      ) changed
    ), '{}'::text[]),
    l.before,
    l.after,
    l.at
  from public.audit_log l
  left join public.admin_users a on a.id = l.actor_id
  where (p_table is null or l.table_name = p_table)
    and (not app.has_role('operations') or app.has_role('owner') or l.table_name = any (v_ops))
    and (p_actor is null or l.actor_id = p_actor)
    and (p_from is null or l.at >= p_from)
    and (p_to is null or l.at < p_to)
    and (p_row_id is null or l.row_id = p_row_id)
  order by l.at desc, l.id desc
  limit p_limit
  offset p_offset;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privacy desk.
-- ---------------------------------------------------------------------------
create type public.data_request_type as enum (
  'access', 'correction', 'erasure', 'withdraw_consent', 'grievance', 'other'
);
create type public.data_request_status as enum (
  'open', 'verifying_identity', 'in_progress', 'done', 'rejected'
);

create sequence app.data_request_ref_seq;
grant usage on sequence app.data_request_ref_seq to service_role;

create function app.next_data_request_ref()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'DR-' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '-' || lpad(nextval('app.data_request_ref_seq')::text, 4, '0');
$$;
revoke all on function app.next_data_request_ref() from public;
grant execute on function app.next_data_request_ref() to service_role;

create table public.data_requests (
  id                    uuid primary key default gen_random_uuid(),
  ref_no                text not null unique default app.next_data_request_ref(),
  lead_id               uuid not null unique references public.leads (id) on delete restrict,
  contact_id            uuid not null references public.contacts (id) on delete restrict,
  type                  public.data_request_type not null,
  status                public.data_request_status not null default 'open',
  received_at           timestamptz not null default now(),
  due_at                timestamptz not null,
  identity_verified_at  timestamptz,
  verified_by           uuid references public.admin_users (id),
  outcome_note          text check (outcome_note is null or char_length(outcome_note) <= 2000),
  closed_at             timestamptz,
  closed_by             uuid references public.admin_users (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create trigger data_requests_touch before update on public.data_requests
  for each row execute function app.touch_updated_at();
create trigger data_requests_audit after insert or update or delete on public.data_requests
  for each row execute function app.audit_row('type', 'status', 'due_at', 'closed_at');

create function app.open_data_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_days int;
begin
  if new.type <> 'privacy' then
    return new;
  end if;
  v_type := new.answers ->> 'request_type';
  if v_type is null or v_type not in ('access', 'correction', 'erasure', 'withdraw_consent', 'grievance', 'other') then
    v_type := 'other';
  end if;
  select s.data_request_days into v_days from public.shop_settings s where s.id = 1;
  insert into public.data_requests (lead_id, contact_id, type, received_at, due_at)
  values (
    new.id,
    new.contact_id,
    v_type::public.data_request_type,
    new.created_at,
    new.created_at + make_interval(days => coalesce(v_days, 30))
  );
  return new;
end;
$$;
create trigger leads_open_data_request
  after insert on public.leads
  for each row execute function app.open_data_request();

alter table public.data_requests enable row level security;
revoke all on public.data_requests from anon, authenticated;
grant select, update on public.data_requests to authenticated;
grant select, insert, update on public.data_requests to service_role;

create policy "data_requests: owner works the desk" on public.data_requests
  for select to authenticated using ((select app.has_role('owner')));
create policy "data_requests: owner updates" on public.data_requests
  for update to authenticated
  using ((select app.has_role('owner')))
  with check ((select app.has_role('owner')));

-- Tables a contact export may include. Later prompts add rows here.
create table app.contact_data_sources (
  source_name text primary key,
  via text not null check (via in ('contact', 'contact_id', 'lead_id', 'order_id')),
  columns text[],
  only_customer_visible boolean not null default false
);
insert into app.contact_data_sources (source_name, via, columns, only_customer_visible) values
  ('contacts', 'contact', null, false),
  ('consents', 'contact_id', null, false),
  ('leads', 'contact_id', null, false),
  ('lead_notes', 'lead_id', null, false),
  ('orders', 'contact_id', null, false),
  ('order_items', 'order_id', null, false),
  ('order_events', 'order_id', array['id', 'order_id', 'kind', 'from_status', 'to_status', 'body', 'visible_to_customer', 'created_at'], true),
  ('payments', 'order_id', array['order_id', 'method', 'amount_paise', 'status', 'created_at', 'updated_at'], false),
  ('data_requests', 'contact_id', null, false);
revoke all on app.contact_data_sources from public, anon, authenticated;

create table public.export_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  actor_role  text,
  export_kind text not null,
  filters     jsonb not null default '{}'::jsonb,
  row_count   int not null check (row_count >= 0),
  at          timestamptz not null default now()
);
create trigger export_log_append_only before update or delete on public.export_log
  for each row execute function app.block_change();

alter table public.export_log enable row level security;
revoke all on public.export_log from anon, authenticated;
grant select on public.export_log to authenticated;
grant select, insert on public.export_log to service_role;

create policy "export_log: owner reads all" on public.export_log
  for select to authenticated using ((select app.has_role('owner')));
create policy "export_log: staff read own" on public.export_log
  for select to authenticated using (actor_id = (select auth.uid()));

create function app.log_export(p_kind text, p_filters jsonb, p_rows int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values ((select auth.uid()), (select app.current_admin_role())::text, p_kind, coalesce(p_filters, '{}'::jsonb), p_rows);
end;
$$;
revoke all on function app.log_export(text, jsonb, int) from public, anon, authenticated;

create function public.admin_export_leads(p_from timestamptz, p_to timestamptz, p_type text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_owner boolean := app.has_role('owner');
begin
  if not app.has_role('owner', 'operations') then
    raise exception 'You cannot export leads' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'ref_no', l.ref_no,
    'type', l.type,
    'status', l.status,
    'created_at', l.created_at,
    'name', case when v_owner then c.name else null end,
    'mobile', case
      when v_owner then c.mobile_e164
      when c.mobile_e164 is null then null
      else left(c.mobile_e164, 3) || '******' || right(c.mobile_e164, 2)
    end
  ) order by l.created_at), '[]'::jsonb)
  into v_rows
  from public.leads l
  join public.contacts c on c.id = l.contact_id
  where (p_from is null or l.created_at >= p_from)
    and (p_to is null or l.created_at < p_to)
    and (p_type is null or l.type::text = p_type);
  perform app.log_export('leads', jsonb_build_object('from', p_from, 'to', p_to, 'type', p_type), jsonb_array_length(v_rows));
  return v_rows;
end;
$$;

create function public.admin_export_contacts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can export contacts' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]'::jsonb)
  into v_rows
  from public.contacts c;
  perform app.log_export('contacts', '{}'::jsonb, jsonb_array_length(v_rows));
  return v_rows;
end;
$$;

create function public.admin_export_contact_data(p_contact_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source record;
  v_rows jsonb;
  v_doc jsonb := '{}'::jsonb;
  v_sql text;
  v_where text;
  v_visible text;
  v_count int := 0;
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can export a person''s data' using errcode = '42501';
  end if;
  if not exists (select 1 from public.contacts where id = p_contact_id) then
    raise exception 'Contact not found' using errcode = '42501';
  end if;
  for v_source in select * from app.contact_data_sources order by source_name loop
    v_visible := case when v_source.only_customer_visible then ' and t.visible_to_customer' else '' end;
    v_where := case v_source.via
      when 'contact' then 't.id = $1'
      when 'contact_id' then 't.contact_id = $1'
      when 'lead_id' then 't.lead_id in (select id from public.leads where contact_id = $1)'
      else 't.order_id in (select id from public.orders where contact_id = $1)'
    end;
    v_sql := format(
      'select coalesce(jsonb_agg(case when $2::text[] is null then to_jsonb(t) else (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(t)) as e(key, value) where e.key = any ($2::text[])) end), ''[]''::jsonb) from public.%I t where %s %s',
      v_source.source_name,
      v_where,
      v_visible
    );
    execute v_sql into v_rows using p_contact_id, v_source.columns;
    v_doc := v_doc || jsonb_build_object(v_source.source_name, coalesce(v_rows, '[]'::jsonb));
    v_count := v_count + jsonb_array_length(coalesce(v_rows, '[]'::jsonb));
  end loop;
  perform app.log_export('contact_data', jsonb_build_object('contact_id', p_contact_id), v_count);
  return v_doc;
end;
$$;

create function public.admin_erase_contact(p_contact_id uuid, p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.data_requests%rowtype;
  v_kept text := 'Kept for tax law (CGST Act s.36): orders, order_items, payments, payment_refunds, webhook_events. Address fields on orders were kept because they are part of the tax invoice record.';
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can erase personal data' using errcode = '42501';
  end if;
  select * into v_req from public.data_requests where id = p_request_id and contact_id = p_contact_id;
  if not found or v_req.type <> 'erasure' or v_req.identity_verified_at is null then
    raise exception 'Erasure needs a verified erasure request' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.orders o
    where o.contact_id = p_contact_id
      and o.status in ('pending_payment', 'verifying', 'paid', 'packed', 'dispatched')
  ) then
    raise exception 'Finish or cancel open orders first' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  perform set_config('app.allow_note_erase', 'on', true);
  update public.contacts
  set name = 'Erased',
      mobile_e164 = null,
      email = null,
      pincode = null,
      persona = null,
      gstin = null,
      erased_at = now()
  where id = p_contact_id;
  update public.leads
  set message = null,
      answers = '{}'::jsonb,
      organisation = null,
      district = null
  where contact_id = p_contact_id;
  update public.lead_notes
  set body = '[erased]'
  where lead_id in (select id from public.leads where contact_id = p_contact_id);
  insert into public.consents (contact_id, purpose, granted, notice_version, source_page)
  select distinct k.contact_id, k.purpose, false, 'erasure', '/admin/privacy'
  from public.consents k
  where k.contact_id = p_contact_id
    and k.granted
    and not exists (
      select 1 from public.consents later
      where later.contact_id = k.contact_id
        and later.purpose = k.purpose
        and later.captured_at > k.captured_at
        and later.granted = false
    );
  update public.data_requests
  set status = 'done',
      closed_at = now(),
      closed_by = (select auth.uid()),
      outcome_note = v_kept
  where id = p_request_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Home counts.
-- ---------------------------------------------------------------------------
create or replace function public.admin_todo_counts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hours int;
  v_out jsonb := '{}'::jsonb;
begin
  if app.current_admin_role() is null then
    raise exception 'You cannot view the staff home' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  select s.lead_response_hours into v_hours from public.shop_settings s where s.id = 1;

  if app.has_role('owner', 'operations', 'marketing', 'support') then
    v_out := v_out || jsonb_build_object(
      'leads_new_overdue', (
        select count(*)::int from public.leads l
        where l.status = 'new'
          and l.created_at < now() - make_interval(hours => v_hours)
      ),
      'leads_privacy_open', (
        select count(*)::int from public.leads l
        where l.type = 'privacy' and l.status in ('new', 'contacted')
      ),
      'follow_ups_due', (
        select count(*)::int from public.leads l
        where l.next_follow_up_at <= now()
          and l.status not in ('won', 'lost', 'spam')
          and (app.has_role('owner') or l.owner_id = (select auth.uid()))
      )
    );
  end if;
  if app.has_role('owner', 'operations') then
    v_out := v_out || jsonb_build_object(
      'leads_unassigned', (
        select count(*)::int from public.leads l
        where l.status = 'new'
          and l.owner_id is null
          and l.created_at < now() - interval '2 hours'
      ),
      'alerts_failed_24h', (
        select count(*)::int from public.lead_alerts a
        where a.status in ('failed', 'throttled')
          and a.created_at > now() - interval '24 hours'
      )
    );
  end if;
  if app.has_role('owner', 'operations', 'support') then
    v_out := v_out || jsonb_build_object(
      'low_stock', (
        select count(*)::int from public.product_variants v
        where v.stock_qty <= v.low_stock_at
          and v.status not in ('coming_soon', 'enquire_only')
      ),
      'out_of_stock', (
        select count(*)::int from public.product_variants v
        where v.stock_qty = 0 and v.status in ('in_stock', 'low_stock')
      )
    );
  end if;
  if app.has_role('owner') then
    v_out := v_out || jsonb_build_object(
      'variants_missing_tax', (
        select count(*)::int from public.product_variants v
        where v.archived_at is null
          and (v.gst_rate_bps is null or v.hsn_code is null)
      ),
      'data_requests_open', (
        select count(*)::int from public.data_requests d
        where d.status in ('open', 'verifying_identity', 'in_progress')
      ),
      'data_requests_due_7d', (
        select count(*)::int from public.data_requests d
        where d.status in ('open', 'verifying_identity', 'in_progress')
          and d.due_at > now()
          and d.due_at <= now() + interval '7 days'
      ),
      'data_requests_overdue', (
        select count(*)::int from public.data_requests d
        where d.status in ('open', 'verifying_identity', 'in_progress')
          and d.due_at < now()
      )
    );
  end if;
  return v_out;
end;
$$;

create or replace function public.admin_update_shop_settings(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_low int;
  v_lead int;
  v_pack int;
  v_days int;
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can change shop settings' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Shop settings must be an object' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);

  if p ? 'low_stock_default' then
    v_low := (p ->> 'low_stock_default')::int;
    if v_low is null or v_low < 0 or v_low > 10000 then
      raise exception 'Default low-stock level must be between 0 and 10000' using errcode = '42501';
    end if;
  end if;
  if p ? 'lead_response_hours' then
    v_lead := (p ->> 'lead_response_hours')::int;
    if v_lead is null or v_lead < 1 or v_lead > 168 then
      raise exception 'Lead response time must be between 1 and 168 hours' using errcode = '42501';
    end if;
  end if;
  if p ? 'pack_sla_hours' then
    v_pack := (p ->> 'pack_sla_hours')::int;
    if v_pack is null or v_pack < 1 or v_pack > 168 then
      raise exception 'Pack time must be between 1 and 168 hours' using errcode = '42501';
    end if;
  end if;
  if p ? 'data_request_days' then
    v_days := (p ->> 'data_request_days')::int;
    if v_days is null or v_days < 1 or v_days > 90 then
      raise exception 'Data request days must be between 1 and 90' using errcode = '42501';
    end if;
  end if;
  if v_low is null and v_lead is null and v_pack is null and v_days is null then
    raise exception 'Nothing to update' using errcode = '42501';
  end if;

  update public.shop_settings
  set low_stock_default = coalesce(v_low, low_stock_default),
      lead_response_hours = coalesce(v_lead, lead_response_hours),
      pack_sla_hours = coalesce(v_pack, pack_sla_hours),
      data_request_days = coalesce(v_days, data_request_days)
  where id = 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- Checkout refuses a hidden or archived catalogue row. Grants stay service-only.
-- Body copied from 20261206150000_checkout.sql; only the variant lookup changed.
-- ---------------------------------------------------------------------------
create or replace function public.create_checkout_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.shop_settings%rowtype;
  v_item jsonb;
  v_sku text;
  v_qty int;
  v_variant public.product_variants%rowtype;
  v_subtotal int := 0;
  v_shipping int;
  v_contact uuid;
  v_order uuid;
  v_order_no text;
  v_token text;
  v_line_name text;
  v_line_id uuid;
  v_line_price int;
  v_line_gst int;
  v_line_hsn text;
  v_line_label text;
  v_not_sellable text[] := '{}';
  v_out text[] := '{}';
  v_changed jsonb := '[]'::jsonb;
  v_count int := 0;
begin
  select * into v_settings from public.shop_settings where id = 1;
  if not v_settings.checkout_enabled then
    return jsonb_build_object('error', 'checkout_closed');
  end if;

  if coalesce(p #>> '{address,pincode}', '') !~ '^[1-9][0-9]{5}$' then
    return jsonb_build_object('error', 'bad_pincode');
  end if;

  if jsonb_typeof(p -> 'items') <> 'array' then
    return jsonb_build_object('error', 'bad_items');
  end if;

  for v_item in select value from jsonb_array_elements(p -> 'items') loop
    v_count := v_count + 1;
    v_sku := v_item ->> 'sku';
    v_qty := (v_item ->> 'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > v_settings.max_qty_per_line then
      return jsonb_build_object('error', 'bad_qty', 'sku', v_sku);
    end if;
    select * into v_variant from public.product_variants where sku = v_sku for update;
    if not found then
      v_not_sellable := array_append(v_not_sellable, v_sku);
      continue;
    end if;
    if v_variant.archived_at is not null
       or exists (
         select 1 from public.products pr
         where pr.id = v_variant.product_id
           and (pr.archived_at is not null or pr.is_published is not true)
       ) then
      return jsonb_build_object('error', 'unavailable', 'sku', v_sku);
    end if;
    if v_variant.price_paise is null or v_variant.gst_rate_bps is null or v_variant.hsn_code is null
       or v_variant.status in ('coming_soon', 'enquire_only', 'sold_out') then
      v_not_sellable := array_append(v_not_sellable, v_sku);
      continue;
    end if;
    if v_variant.stock_qty < v_qty then
      v_out := array_append(v_out, v_sku);
    end if;
    if v_item ? 'shown_paise' and (v_item ->> 'shown_paise')::int is distinct from v_variant.price_paise then
      v_changed := v_changed || jsonb_build_array(jsonb_build_object('sku', v_sku, 'price_paise', v_variant.price_paise));
    end if;
    v_subtotal := v_subtotal + v_variant.price_paise * v_qty;
  end loop;

  if v_count < 1 or v_count > 10 then
    return jsonb_build_object('error', 'bad_items');
  end if;
  if cardinality(v_not_sellable) > 0 then
    return jsonb_build_object('error', 'not_sellable', 'skus', to_jsonb(v_not_sellable));
  end if;
  if cardinality(v_out) > 0 then
    return jsonb_build_object('error', 'out_of_stock', 'skus', to_jsonb(v_out));
  end if;
  if jsonb_array_length(v_changed) > 0 then
    return jsonb_build_object('error', 'price_changed', 'prices', v_changed);
  end if;

  v_shipping := case when v_subtotal >= v_settings.free_shipping_above_paise then 0 else v_settings.shipping_flat_paise end;

  insert into public.contacts (mobile_e164, name, email)
  values (p #>> '{contact,mobile}', nullif(p #>> '{contact,name}', ''), nullif(p #>> '{contact,email}', ''))
  on conflict (mobile_e164) do update set
    name = coalesce(public.contacts.name, excluded.name),
    email = coalesce(public.contacts.email, excluded.email)
  returning id into v_contact;

  insert into public.consents (contact_id, purpose, granted, notice_version, source_page)
  values (v_contact, 'order_updates', true, coalesce(p ->> 'notice_version', 'checkout-2026-12'), '/checkout');

  insert into public.orders (
    contact_id, status, channel,
    ship_name, ship_line1, ship_line2, ship_landmark, ship_city, ship_state, ship_pincode, gstin,
    subtotal_paise, shipping_paise, total_paise, utm, expires_at
  ) values (
    v_contact, 'pending_payment', 'web',
    p #>> '{contact,name}',
    p #>> '{address,line1}',
    nullif(p #>> '{address,line2}', ''),
    nullif(p #>> '{address,landmark}', ''),
    p #>> '{address,city}',
    p #>> '{address,state}',
    p #>> '{address,pincode}',
    nullif(p ->> 'gstin', ''),
    v_subtotal, v_shipping, v_subtotal + v_shipping,
    coalesce(p -> 'utm', '{}'::jsonb),
    now() + make_interval(mins => v_settings.payment_window_minutes)
  )
  returning id, order_no, public_token into v_order, v_order_no, v_token;

  for v_item in select value from jsonb_array_elements(p -> 'items') loop
    select v.id, v.price_paise, v.gst_rate_bps, v.hsn_code, v.variant_label, pr.name
      into v_line_id, v_line_price, v_line_gst, v_line_hsn, v_line_label, v_line_name
    from public.product_variants v
    join public.products pr on pr.id = v.product_id
    where v.sku = v_item ->> 'sku';
    v_qty := (v_item ->> 'qty')::int;
    insert into public.order_items (
      order_id, variant_id, sku, name, unit_price_paise, gst_rate_bps, hsn_code, qty, line_total_paise
    ) values (
      v_order, v_line_id, v_item ->> 'sku',
      v_line_name || coalesce(' ' || v_line_label, ''),
      v_line_price, v_line_gst, v_line_hsn,
      v_qty, v_line_price * v_qty
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order,
    'order_no', v_order_no,
    'public_token', v_token,
    'total_paise', v_subtotal + v_shipping,
    'expires_at', (select o.expires_at from public.orders o where o.id = v_order)
  );
end;
$$;

revoke all on function public.create_checkout_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_checkout_order(jsonb) to service_role;

revoke all on function public.admin_assign_lead(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_set_follow_up(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_set_lead_status(uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_audit_search(text, uuid, timestamptz, timestamptz, text, int, int) from public, anon, authenticated;
revoke all on function public.admin_export_leads(timestamptz, timestamptz, text) from public, anon, authenticated;
revoke all on function public.admin_export_contacts() from public, anon, authenticated;
revoke all on function public.admin_export_contact_data(uuid) from public, anon, authenticated;
revoke all on function public.admin_erase_contact(uuid, uuid) from public, anon, authenticated;

grant execute on function public.admin_assign_lead(uuid, uuid) to authenticated, service_role;
grant execute on function public.admin_set_follow_up(uuid, timestamptz) to authenticated, service_role;
grant execute on function public.admin_set_lead_status(uuid, text, text) to authenticated, service_role;
grant execute on function public.admin_audit_search(text, uuid, timestamptz, timestamptz, text, int, int) to authenticated, service_role;
grant execute on function public.admin_export_leads(timestamptz, timestamptz, text) to authenticated, service_role;
grant execute on function public.admin_export_contacts() to authenticated, service_role;
grant execute on function public.admin_export_contact_data(uuid) to authenticated, service_role;
grant execute on function public.admin_erase_contact(uuid, uuid) to authenticated, service_role;

grant select, insert, update on public.admin_users to service_role;

create function public.admin_environment()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.environment from app.settings s where s.id;
$$;

create function public.admin_record_team_audit(p_action text, p_row_id text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role'
     and not app.has_role('owner') then
    raise exception 'Only the owner can record a team change' using errcode = '42501';
  end if;
  insert into public.audit_log (actor_id, actor_role, table_name, row_id, action, reason)
  values (
    coalesce((select auth.uid()), nullif(current_setting('app.actor_id', true), '')::uuid),
    'owner',
    'admin_users',
    left(coalesce(p_row_id, ''), 200),
    'update',
    left(coalesce(p_action, 'team') || coalesce(': ' || nullif(p_reason, ''), ''), 500)
  );
end;
$$;

revoke all on function public.admin_environment() from public, anon, authenticated;
revoke all on function public.admin_record_team_audit(text, text, text) from public, anon, authenticated;
grant execute on function public.admin_environment() to service_role;
grant execute on function public.admin_record_team_audit(text, text, text) to service_role;
