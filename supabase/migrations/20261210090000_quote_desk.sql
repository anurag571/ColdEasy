-- Quote desk and offline payments. Extends the Razorpay payments table.
-- A quote is not an invoice. Zoho Books issues the tax invoice later.

-- ---------------------------------------------------------------------------
-- Payments: Razorpay rows keep their statuses. Offline rows use the new ones.
-- ---------------------------------------------------------------------------
alter table public.payments alter column razorpay_payment_id drop not null;
alter table public.payments alter column razorpay_order_id drop not null;

alter table public.payments
  add column source text not null default 'razorpay',
  add column reference text check (reference is null or length(btrim(reference)) between 1 and 40),
  add column received_on date,
  add column payer_name text check (payer_name is null or length(btrim(payer_name)) between 2 and 80),
  add column proof_path text,
  add column reported_by text check (reported_by is null or reported_by in ('customer', 'staff')),
  add column recorded_by uuid references public.admin_users (id),
  add column verified_by uuid references public.admin_users (id),
  add column verified_at timestamptz,
  add column rejected_reason text check (rejected_reason is null or length(rejected_reason) <= 300);

alter table public.payments
  add constraint payments_source_check check (
    source in ('razorpay', 'bank_transfer', 'upi_direct', 'cheque', 'demand_draft', 'cash')
  );

do $$
declare
  v_name text;
begin
  select con.conname into v_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'payments'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%authorized%';
  if v_name is not null then
    execute format('alter table public.payments drop constraint %I', v_name);
  end if;
end $$;

alter table public.payments
  add constraint payments_status_by_source check (
    (source = 'razorpay' and status in ('authorized', 'captured', 'failed', 'refunded', 'partially_refunded'))
    or (source <> 'razorpay' and status in ('reported', 'pending_verification', 'verified', 'rejected'))
  );

alter table public.payments
  add constraint payments_offline_reference check (
    source = 'razorpay' or source = 'cash' or nullif(btrim(reference), '') is not null
  );

create unique index payments_source_reference_uidx
  on public.payments (source, reference)
  where reference is not null and status <> 'rejected';

create or replace function app.order_paid_paise(p_order uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(
    case
      when p.source = 'razorpay' and p.status in ('captured', 'partially_refunded')
        then greatest(p.amount_paise - p.refunded_paise, 0)
      when p.source <> 'razorpay' and p.status = 'verified' then p.amount_paise
      else 0
    end
  ), 0)::int
  from public.payments p
  where p.order_id = p_order;
$$;
revoke all on function app.order_paid_paise(uuid) from public, anon, authenticated;
grant execute on function app.order_paid_paise(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Orders and lines.
-- ---------------------------------------------------------------------------
alter table public.orders
  add column organisation_id uuid,
  add column quote_id uuid,
  add column amount_paid_paise int not null default 0 check (amount_paid_paise >= 0),
  add column dispatch_after text not null default 'full_payment' check (dispatch_after in ('full_payment', 'advance'));

do $$
declare
  v_name text;
begin
  select con.conname into v_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'orders'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%whatsapp_link%';
  if v_name is not null then
    execute format('alter table public.orders drop constraint %I', v_name);
  end if;
end $$;

alter table public.orders
  add constraint orders_channel_check check (channel in ('web', 'whatsapp_link', 'quote', 'manual'));

update public.orders
set amount_paid_paise = total_paise
where status in ('paid', 'packed', 'dispatched', 'delivered');

alter table public.order_items
  add column kind text not null default 'catalogue' check (kind in ('catalogue', 'custom_goods', 'service', 'transport'));

alter table public.order_items alter column variant_id drop not null;
alter table public.order_items
  add constraint order_items_variant_kind check ((kind = 'catalogue') = (variant_id is not null));

alter table public.order_items drop constraint order_items_hsn_code_check;
alter table public.order_items drop constraint order_items_qty_check;
alter table public.order_items
  add constraint order_items_hsn_by_kind check (
    (kind in ('catalogue', 'custom_goods') and hsn_code ~ '^[0-9]{4,8}$')
    or (kind = 'service' and hsn_code ~ '^99[0-9]{4}$')
    or (kind = 'transport' and (hsn_code ~ '^[0-9]{4,8}$' or hsn_code ~ '^99[0-9]{4}$'))
  );
alter table public.order_items
  add constraint order_items_qty_check check (qty between 1 and 100000);

create or replace function app.guard_order_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ok boolean;
  v_money boolean;
begin
  if new.status = old.status then
    return new;
  end if;

  v_ok := case old.status
    when 'pending_payment' then new.status in ('verifying', 'paid', 'part_paid', 'payment_failed', 'expired', 'cancelled')
    when 'verifying'       then new.status in ('paid', 'payment_failed', 'expired')
    when 'payment_failed'  then new.status in ('pending_payment', 'verifying', 'paid', 'part_paid', 'expired', 'cancelled')
    when 'part_paid'       then new.status in ('paid', 'cancelled')
      or (new.status = 'packed' and new.dispatch_after = 'advance')
    when 'paid'            then new.status in ('packed', 'cancelled', 'refunded')
    when 'packed'          then new.status in ('dispatched', 'cancelled', 'refunded')
    when 'dispatched'      then new.status in ('delivered')
    when 'delivered'       then new.status in ('refunded')
    when 'cancelled'       then new.status in ('refunded')
    when 'expired'         then new.status = 'paid' and not app.is_api_user()
    else false
  end;
  if not v_ok then
    raise exception 'Order % cannot move from % to %', old.order_no, old.status, new.status
      using errcode = '23514';
  end if;

  v_money := new.status in ('paid', 'part_paid', 'refunded');
  if v_money and app.is_api_user()
     and not (
       coalesce(current_setting('app.money_change', true), '') = 'on'
       and app.has_role('owner')
     ) then
    raise exception 'Only the payment webhook can set %', new.status using errcode = '42501';
  end if;

  if new.status = 'paid' and new.paid_at is null then
    new.paid_at := now();
  end if;
  return new;
end;
$$;

create or replace function app.guard_order_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_api_user()
     and current_setting('app.money_change', true) is distinct from 'on'
     and (
       new.contact_id, new.subtotal_paise, new.shipping_paise, new.total_paise, new.amount_paid_paise,
       new.razorpay_order_id, new.public_token, new.order_no, new.gstin,
       new.zoho_invoice_id, new.zoho_invoice_no, new.zoho_payment_id, new.paid_at
     ) is distinct from (
       old.contact_id, old.subtotal_paise, old.shipping_paise, old.total_paise, old.amount_paid_paise,
       old.razorpay_order_id, old.public_token, old.order_no, old.gstin,
       old.zoho_invoice_id, old.zoho_invoice_no, old.zoho_payment_id, old.paid_at
     ) then
    raise exception 'Amounts, payment and invoice fields are set by the server only' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Quote and manual orders are not part of the 30-minute Razorpay window.
create or replace function public.expire_unpaid_orders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.orders
  set status = 'expired'
  where status in ('pending_payment', 'payment_failed')
    and channel not in ('quote', 'manual')
    and expires_at is not null
    and expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.orders_needing_recheck()
returns table (order_id uuid, razorpay_order_id text, status public.order_status)
language sql
security definer
set search_path = ''
as $$
  select o.id, o.razorpay_order_id, o.status
  from public.orders o
  where o.channel not in ('quote', 'manual')
    and o.razorpay_order_id is not null
    and (
      (o.status = 'verifying' and o.updated_at < now() - interval '2 minutes')
      or (o.status = 'pending_payment' and o.created_at > now() - interval '24 hours')
    );
$$;

create or replace function public.mark_order_paid(p_razorpay_order_id text, p_payment jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_amount int;
  v_pay_id text;
  v_item record;
  v_ok boolean;
  v_was_expired boolean;
begin
  select * into v_order from public.orders where razorpay_order_id = p_razorpay_order_id for update;
  if not found then
    return jsonb_build_object('error', 'unknown_order');
  end if;
  v_pay_id := p_payment ->> 'id';
  v_amount := (p_payment ->> 'amount')::int;
  if v_order.status in ('paid', 'packed', 'dispatched', 'delivered', 'refunded') then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_amount is distinct from v_order.total_paise then
    insert into public.order_events (order_id, kind, body)
    values (v_order.id, 'system', 'amount_mismatch');
    return jsonb_build_object('error', 'amount_mismatch');
  end if;
  if v_order.status = 'cancelled' then
    insert into public.payments (order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, method)
    values (v_order.id, v_pay_id, p_razorpay_order_id, 'captured', v_amount, p_payment ->> 'method')
    on conflict (razorpay_payment_id) do update set status = 'captured', amount_paise = excluded.amount_paise;
    insert into public.order_events (order_id, kind, body)
    values (v_order.id, 'system', 'late_payment_on_cancelled');
    return jsonb_build_object('ok', true, 'late', true);
  end if;

  insert into public.payments (order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, method)
  values (v_order.id, v_pay_id, p_razorpay_order_id, 'captured', v_amount, p_payment ->> 'method')
  on conflict (razorpay_payment_id) do update set status = 'captured', amount_paise = excluded.amount_paise;

  v_was_expired := v_order.status = 'expired';
  update public.orders
  set status = 'paid', amount_paid_paise = total_paise
  where id = v_order.id;

  for v_item in select * from public.order_items where order_id = v_order.id and variant_id is not null loop
    v_ok := app.adjust_stock(v_item.variant_id, -v_item.qty, 'sale', v_order.id, v_item.sku);
    if not v_ok then
      insert into public.order_events (order_id, kind, body)
      values (v_order.id, 'system', 'oversold');
    end if;
  end loop;

  if v_was_expired then
    insert into public.order_events (order_id, kind, body)
    values (v_order.id, 'system', 'late_payment');
  end if;
  insert into public.order_events (order_id, kind, body, visible_to_customer)
  values (v_order.id, 'payment', 'captured', true);
  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'public_token', v_order.public_token);
end;
$$;

create or replace function public.mark_order_refunded(p_razorpay_payment_id text, p_refund jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_amount int;
  v_refund_id text;
  v_inserted int;
  v_sum int;
begin
  select * into v_payment from public.payments where razorpay_payment_id = p_razorpay_payment_id for update;
  if not found then
    return jsonb_build_object('error', 'unknown_payment');
  end if;
  v_refund_id := nullif(btrim(p_refund ->> 'id'), '');
  if v_refund_id is null then
    return jsonb_build_object('error', 'missing_refund_id');
  end if;
  v_amount := coalesce((p_refund ->> 'amount')::int, 0);
  insert into public.payment_refunds (razorpay_refund_id, payment_id, amount_paise)
  values (v_refund_id, v_payment.id, v_amount)
  on conflict (razorpay_refund_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  select coalesce(sum(amount_paise), 0)::int into v_sum
  from public.payment_refunds
  where payment_id = v_payment.id;

  update public.payments
  set refunded_paise = least(amount_paise, v_sum),
      status = case when v_sum >= amount_paise then 'refunded' else 'partially_refunded' end
  where id = v_payment.id
  returning * into v_payment;

  if v_payment.status = 'refunded' then
    update public.orders set status = 'refunded'
    where id = v_payment.order_id and status in ('paid', 'packed', 'cancelled', 'part_paid');
  end if;
  update public.orders
  set amount_paid_paise = app.order_paid_paise(v_payment.order_id)
  where id = v_payment.order_id;

  insert into public.order_events (order_id, kind, body)
  values (v_payment.order_id, 'payment', case when v_payment.status = 'refunded' then 'refunded' else 'partial_refund' end);
  return jsonb_build_object('ok', true, 'status', v_payment.status);
end;
$$;

-- Stock for a quote or manual order is taken once, on the first money state.
create or replace function app.take_order_stock_once(p_order uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
  v_ok boolean;
begin
  if exists (
    select 1 from public.stock_movements m
    where m.order_id = p_order and m.reason = 'sale'
  ) then
    return;
  end if;
  for v_item in
    select * from public.order_items where order_id = p_order and variant_id is not null
  loop
    v_ok := app.adjust_stock(v_item.variant_id, -v_item.qty, 'sale', p_order, v_item.sku);
    if not v_ok then
      insert into public.order_events (order_id, kind, body)
      values (p_order, 'system', 'oversold');
    end if;
  end loop;
end;
$$;
revoke all on function app.take_order_stock_once(uuid) from public, anon, authenticated;
grant execute on function app.take_order_stock_once(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Organisations.
-- ---------------------------------------------------------------------------
create type public.org_type as enum (
  'fpo', 'ngo', 'csr', 'company', 'government', 'distributor', 'dealer', 'institution', 'other'
);

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  type public.org_type not null,
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  pan text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  billing_line1 text,
  billing_line2 text,
  city text,
  state text not null,
  state_code char(2) not null check (state_code ~ '^[0-9]{2}$'),
  pincode text check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),
  website text,
  notes text check (notes is null or length(notes) <= 2000),
  owner_id uuid references public.admin_users (id),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (gstin is null or state_code = left(gstin, 2))
);
create unique index organisations_name_state_uidx
  on public.organisations (lower(name), lower(state))
  where not is_archived;
create unique index organisations_gstin_uidx
  on public.organisations (gstin)
  where gstin is not null;
create trigger organisations_touch before update on public.organisations
  for each row execute function app.touch_updated_at();

create table public.organisation_sites (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 80),
  ship_line1 text not null,
  ship_line2 text,
  landmark text,
  city text not null,
  district text,
  state text not null,
  state_code char(2) not null check (state_code ~ '^[0-9]{2}$'),
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  contact_name text,
  contact_mobile_e164 text,
  is_default boolean not null default false
);

create table public.organisation_contacts (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  designation text check (designation is null or length(designation) <= 80),
  is_primary boolean not null default false,
  primary key (organisation_id, contact_id)
);

alter table public.orders
  add constraint orders_organisation_fk foreign key (organisation_id) references public.organisations (id);
alter table public.leads add column organisation_id uuid references public.organisations (id);

alter table public.organisations enable row level security;
alter table public.organisation_sites enable row level security;
alter table public.organisation_contacts enable row level security;
revoke all on public.organisations, public.organisation_sites, public.organisation_contacts from public, anon, authenticated;
grant select on public.organisations, public.organisation_sites, public.organisation_contacts to authenticated;

create policy "organisations: staff read" on public.organisations
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
create policy "sites: staff read" on public.organisation_sites
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
create policy "org contacts: staff read" on public.organisation_contacts
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));

create trigger organisations_audit after insert or update or delete on public.organisations
  for each row execute function app.audit_row('type', 'state_code', 'is_archived', 'owner_id');

-- ---------------------------------------------------------------------------
-- Quotes.
-- ---------------------------------------------------------------------------
create type public.quote_status as enum (
  'draft', 'pending_approval', 'approved', 'sent', 'accepted', 'ordered',
  'superseded', 'expired', 'lost', 'cancelled'
);

create sequence app.quote_no_seq;
create function app.next_quote_no()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'Q-' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '-' || lpad(nextval('app.quote_no_seq')::text, 5, '0');
$$;
revoke all on function app.next_quote_no() from public, anon, authenticated;

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_no text not null default app.next_quote_no(),
  version int not null default 1 check (version >= 1),
  supersedes_id uuid references public.quotes (id),
  status public.quote_status not null default 'draft',
  organisation_id uuid not null references public.organisations (id),
  contact_id uuid not null references public.contacts (id),
  site_id uuid references public.organisation_sites (id),
  lead_id uuid references public.leads (id),
  owner_id uuid not null references public.admin_users (id),
  title text check (title is null or length(title) <= 120),
  buyer_ref text check (buyer_ref is null or length(buyer_ref) <= 60),
  place_of_supply_state_code char(2) not null check (place_of_supply_state_code ~ '^[0-9]{2}$'),
  place_of_supply_rule text not null default 'ship_to' check (place_of_supply_rule in ('ship_to', 'bill_to')),
  valid_until date not null,
  payment_terms text not null default 'advance_balance' check (payment_terms in ('full_advance', 'advance_balance', 'net')),
  advance_bps int not null default 5000 check (advance_bps between 0 and 10000),
  net_days int check (net_days is null or net_days in (7, 15, 30, 45, 60, 90)),
  dispatch_after text not null default 'full_payment' check (dispatch_after in ('full_payment', 'advance')),
  delivery_terms text check (delivery_terms is null or length(delivery_terms) <= 1000),
  terms text check (terms is null or length(terms) <= 4000),
  internal_notes text check (internal_notes is null or length(internal_notes) <= 2000),
  subtotal_paise int not null default 0 check (subtotal_paise >= 0),
  total_paise int not null default 0 check (total_paise >= 0),
  public_token text not null unique default app.random_token() check (length(public_token) >= 32),
  approval_reasons text[] not null default '{}',
  approved_by uuid references public.admin_users (id),
  approved_at timestamptz,
  sent_at timestamptz,
  accepted_at timestamptz,
  accepted_name text,
  accepted_designation text,
  accepted_po_no text,
  accepted_fingerprint text,
  lost_reason text check (lost_reason is null or length(lost_reason) <= 300),
  order_id uuid references public.orders (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (quote_no, version)
);
create trigger quotes_touch before update on public.quotes
  for each row execute function app.touch_updated_at();

alter table public.orders
  add constraint orders_quote_fk foreign key (quote_id) references public.quotes (id);

create table public.quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  position int not null check (position >= 1),
  kind text not null check (kind in ('catalogue', 'custom_goods', 'service', 'transport')),
  variant_id uuid references public.product_variants (id),
  sku text,
  description text not null check (length(btrim(description)) between 2 and 300),
  hsn_sac_code text not null,
  gst_rate_bps int not null check (gst_rate_bps in (0, 500, 1200, 1800, 2800)),
  qty int not null check (qty between 1 and 100000),
  list_unit_price_incl_paise int check (list_unit_price_incl_paise is null or list_unit_price_incl_paise > 0),
  unit_price_incl_paise int not null check (unit_price_incl_paise > 0),
  line_total_paise int not null,
  check (line_total_paise = unit_price_incl_paise * qty),
  check ((kind = 'catalogue') = (variant_id is not null)),
  check (
    (kind in ('catalogue', 'custom_goods') and hsn_sac_code ~ '^[0-9]{4,8}$')
    or (kind = 'service' and hsn_sac_code ~ '^99[0-9]{4}$')
    or (kind = 'transport' and (hsn_sac_code ~ '^[0-9]{4,8}$' or hsn_sac_code ~ '^99[0-9]{4}$'))
  ),
  unique (quote_id, position)
);

create function app.quote_is_open(p_status public.quote_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_status in ('draft', 'pending_approval', 'approved');
$$;

create function app.guard_quote_frozen()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status public.quote_status;
begin
  if tg_table_name = 'quote_lines' then
    select status into v_status from public.quotes where id = coalesce(new.quote_id, old.quote_id);
    if not app.quote_is_open(v_status) then
      raise exception 'This quotation is frozen' using errcode = '42501';
    end if;
    return coalesce(new, old);
  end if;
  if not app.quote_is_open(old.status)
     and (
       new.subtotal_paise, new.total_paise, new.advance_bps, new.payment_terms,
       new.place_of_supply_state_code, new.place_of_supply_rule, new.organisation_id, new.contact_id
     ) is distinct from (
       old.subtotal_paise, old.total_paise, old.advance_bps, old.payment_terms,
       old.place_of_supply_state_code, old.place_of_supply_rule, old.organisation_id, old.contact_id
     ) then
    raise exception 'This quotation is frozen' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger quote_lines_frozen before insert or update or delete on public.quote_lines
  for each row execute function app.guard_quote_frozen();
create trigger quotes_frozen before update on public.quotes
  for each row execute function app.guard_quote_frozen();

alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;
revoke all on public.quotes, public.quote_lines from public, anon, authenticated;
grant select on public.quotes, public.quote_lines to authenticated;
create policy "quotes: staff read" on public.quotes
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
create policy "quote lines: staff read" on public.quote_lines
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));

create trigger quotes_audit after insert or update or delete on public.quotes
  for each row execute function app.audit_row(
    'quote_no', 'version', 'status', 'total_paise', 'valid_until', 'owner_id', 'order_id'
  );

-- ---------------------------------------------------------------------------
-- Shop settings for quotations and the company bank account.
-- ---------------------------------------------------------------------------
alter table public.shop_settings
  add column quote_discount_band_bps int not null default 1000,
  add column quote_owner_review_above_paise int not null default 50000000,
  add column quote_validity_days int not null default 15,
  add column quote_default_advance_bps int not null default 5000 check (quote_default_advance_bps between 0 and 10000),
  add column quote_default_terms text,
  add column seller_state_code char(2) not null default '36',
  add column bank_account_name text,
  add column bank_name text,
  add column bank_account_no text,
  add column bank_ifsc text check (bank_ifsc is null or bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  add column upi_id text;

-- TODO(client): 10% discount band, owner review above ₹5,00,000, 15-day validity
-- and 50% advance are working defaults until ColdEasy confirms them.
-- TODO(client): bank account name, bank, account number, IFSC and UPI ID are blank
-- until ColdEasy sends them. The quote page then says the team will share details.
-- TODO(ca): GST on advances that mix goods and installation, and the SAC codes
-- for installation, transport and AMC, are not confirmed.

alter table app.contact_data_sources drop constraint contact_data_sources_via_check;
alter table app.contact_data_sources add constraint contact_data_sources_via_check
  check (via in ('contact', 'contact_id', 'lead_id', 'order_id', 'quote_id', 'organisation_member'));

insert into app.contact_data_sources (source_name, via, columns, only_customer_visible) values
  ('quotes', 'contact_id', array['id', 'quote_no', 'version', 'status', 'total_paise', 'valid_until', 'created_at'], false),
  ('quote_lines', 'quote_id', array['id', 'quote_id', 'kind', 'qty', 'unit_price_incl_paise', 'line_total_paise', 'hsn_sac_code', 'gst_rate_bps'], false),
  ('organisations', 'organisation_member', array['id', 'name', 'type', 'state', 'state_code', 'gstin'], false),
  ('organisation_contacts', 'contact_id', array['organisation_id', 'contact_id', 'designation', 'is_primary'], false);

-- Payments were registered in A2 before offline columns existed. Keep the
-- export free of bank references and payer names.
update app.contact_data_sources
set columns = array['order_id', 'source', 'amount_paise', 'status', 'created_at', 'updated_at']
where source_name = 'payments';

-- Private proof bucket. Staff read signed URLs only.
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

create policy "payment proofs: owner and operations read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (select app.has_role('owner', 'operations'))
  );
create policy "payment proofs: owner and operations write"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (select app.has_role('owner', 'operations'))
  );

update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf']
where id = 'payment-proofs';

drop trigger shop_settings_audit on public.shop_settings;
create trigger shop_settings_audit after insert or update or delete on public.shop_settings
  for each row execute function app.audit_row(
    'low_stock_default', 'lead_response_hours', 'pack_sla_hours', 'data_request_days',
    'quote_discount_band_bps', 'quote_owner_review_above_paise', 'quote_validity_days',
    'quote_default_advance_bps', 'seller_state_code'
  );

create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function app.audit_row('order_id', 'source', 'status', 'amount_paise');

create trigger quote_lines_audit after insert or update or delete on public.quote_lines
  for each row execute function app.audit_row('quote_id', 'kind', 'qty', 'line_total_paise', 'hsn_sac_code', 'gst_rate_bps');

-- ---------------------------------------------------------------------------
-- Shared helpers.
-- ---------------------------------------------------------------------------
create function app.line_taxable_paise(p_total int, p_rate int)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
    when p_rate is null or p_rate = 0 then p_total
    else round(p_total * 10000.0 / (10000 + p_rate))::int
  end;
$$;
revoke all on function app.line_taxable_paise(int, int) from public, anon, authenticated;
grant execute on function app.line_taxable_paise(int, int) to anon, authenticated, service_role;

create function app.state_code(p_name text)
returns char(2)
language sql
immutable
set search_path = ''
as $$
  select case lower(btrim(coalesce(p_name, '')))
    when 'jammu and kashmir' then '01' when 'jammu & kashmir' then '01'
    when 'himachal pradesh' then '02'
    when 'punjab' then '03'
    when 'chandigarh' then '04'
    when 'uttarakhand' then '05'
    when 'haryana' then '06'
    when 'delhi' then '07'
    when 'rajasthan' then '08'
    when 'uttar pradesh' then '09'
    when 'bihar' then '10'
    when 'sikkim' then '11'
    when 'arunachal pradesh' then '12'
    when 'nagaland' then '13'
    when 'manipur' then '14'
    when 'mizoram' then '15'
    when 'tripura' then '16'
    when 'meghalaya' then '17'
    when 'assam' then '18'
    when 'west bengal' then '19'
    when 'jharkhand' then '20'
    when 'odisha' then '21' when 'orissa' then '21'
    when 'chhattisgarh' then '22'
    when 'madhya pradesh' then '23'
    when 'gujarat' then '24'
    when 'maharashtra' then '27'
    when 'karnataka' then '29'
    when 'goa' then '30'
    when 'lakshadweep' then '31'
    when 'kerala' then '32'
    when 'tamil nadu' then '33'
    when 'puducherry' then '34'
    when 'telangana' then '36'
    when 'andhra pradesh' then '37'
    else null
  end;
$$;

create function app.assert_staff(p_actor uuid, p_roles public.admin_role[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  if p_actor is null or not exists (
    select 1 from public.admin_users a
    where a.id = p_actor
      and a.is_active
      and a.role = any (p_roles)
      and (a.access_expires_at is null or a.access_expires_at > now())
  ) then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', p_actor::text, true);
end;
$$;
revoke all on function app.assert_staff(uuid, public.admin_role[]) from public, anon, authenticated;

create function app.quote_approval_reasons(p_quote uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
  v_band int;
  v_above int;
  v_line record;
  v_reasons text[] := '{}';
  v_discount int;
begin
  select * into v_quote from public.quotes where id = p_quote;
  select quote_discount_band_bps, quote_owner_review_above_paise
    into v_band, v_above
  from public.shop_settings where id = 1;
  for v_line in
    select l.unit_price_incl_paise, l.list_unit_price_incl_paise, v.price_floor_paise
    from public.quote_lines l
    left join public.product_variants v on v.id = l.variant_id
    where l.quote_id = p_quote and l.kind = 'catalogue'
  loop
    if v_line.list_unit_price_incl_paise is not null
       and v_line.list_unit_price_incl_paise > 0
       and v_line.unit_price_incl_paise < v_line.list_unit_price_incl_paise then
      v_discount := ((v_line.list_unit_price_incl_paise - v_line.unit_price_incl_paise) * 10000)
        / v_line.list_unit_price_incl_paise;
      if v_discount > v_band then
        v_reasons := array_append(v_reasons, 'discount');
      end if;
    end if;
    if v_line.price_floor_paise is not null
       and v_line.unit_price_incl_paise < v_line.price_floor_paise then
      v_reasons := array_append(v_reasons, 'below_floor');
    end if;
  end loop;
  if v_quote.total_paise > v_above then
    v_reasons := array_append(v_reasons, 'amount');
  end if;
  return (select coalesce(array_agg(distinct r), '{}') from unnest(v_reasons) r);
end;
$$;
revoke all on function app.quote_approval_reasons(uuid) from public, anon, authenticated;

create function public.admin_upsert_organisation(p_actor uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_state text;
  v_code char(2);
  v_gstin text;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Organisation details are incomplete' using errcode = '42501';
  end if;
  v_state := btrim(p ->> 'state');
  v_code := coalesce(nullif(p ->> 'state_code', ''), app.state_code(v_state));
  if v_code is null or v_state is null or length(v_state) < 2 then
    raise exception 'Choose a state' using errcode = '42501';
  end if;
  v_gstin := nullif(upper(btrim(p ->> 'gstin')), '');
  if v_gstin is not null and left(v_gstin, 2) <> v_code then
    raise exception 'GSTIN does not match the state' using errcode = '42501';
  end if;
  v_id := nullif(p ->> 'id', '')::uuid;
  if v_id is null then
    insert into public.organisations (
      name, type, gstin, pan, billing_line1, billing_line2, city, state, state_code, pincode, website, notes, owner_id
    ) values (
      btrim(p ->> 'name'),
      (p ->> 'type')::public.org_type,
      v_gstin,
      nullif(upper(btrim(p ->> 'pan')), ''),
      nullif(btrim(p ->> 'billing_line1'), ''),
      nullif(btrim(p ->> 'billing_line2'), ''),
      nullif(btrim(p ->> 'city'), ''),
      v_state,
      v_code,
      nullif(p ->> 'pincode', ''),
      nullif(btrim(p ->> 'website'), ''),
      nullif(btrim(p ->> 'notes'), ''),
      p_actor
    ) returning id into v_id;
  else
    update public.organisations set
      name = btrim(p ->> 'name'),
      type = (p ->> 'type')::public.org_type,
      gstin = v_gstin,
      pan = nullif(upper(btrim(p ->> 'pan')), ''),
      billing_line1 = nullif(btrim(p ->> 'billing_line1'), ''),
      billing_line2 = nullif(btrim(p ->> 'billing_line2'), ''),
      city = nullif(btrim(p ->> 'city'), ''),
      state = v_state,
      state_code = v_code,
      pincode = nullif(p ->> 'pincode', ''),
      website = nullif(btrim(p ->> 'website'), ''),
      notes = nullif(btrim(p ->> 'notes'), '')
    where id = v_id and not is_archived;
    if not found then
      raise exception 'That organisation is not open' using errcode = '42501';
    end if;
  end if;
  return v_id;
end;
$$;

create function public.admin_upsert_site(p_actor uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_code char(2);
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_code := coalesce(nullif(p ->> 'state_code', ''), app.state_code(p ->> 'state'));
  if v_code is null then
    raise exception 'Choose a state' using errcode = '42501';
  end if;
  v_id := nullif(p ->> 'id', '')::uuid;
  if v_id is null then
    insert into public.organisation_sites (
      organisation_id, label, ship_line1, ship_line2, landmark, city, district, state, state_code, pincode, contact_name, contact_mobile_e164, is_default
    ) values (
      (p ->> 'organisation_id')::uuid,
      btrim(p ->> 'label'),
      btrim(p ->> 'ship_line1'),
      nullif(btrim(p ->> 'ship_line2'), ''),
      nullif(btrim(p ->> 'landmark'), ''),
      btrim(p ->> 'city'),
      nullif(btrim(p ->> 'district'), ''),
      btrim(p ->> 'state'),
      v_code,
      p ->> 'pincode',
      nullif(btrim(p ->> 'contact_name'), ''),
      nullif(p ->> 'contact_mobile_e164', ''),
      coalesce((p ->> 'is_default')::boolean, false)
    ) returning id into v_id;
  else
    update public.organisation_sites set
      label = btrim(p ->> 'label'),
      ship_line1 = btrim(p ->> 'ship_line1'),
      ship_line2 = nullif(btrim(p ->> 'ship_line2'), ''),
      landmark = nullif(btrim(p ->> 'landmark'), ''),
      city = btrim(p ->> 'city'),
      district = nullif(btrim(p ->> 'district'), ''),
      state = btrim(p ->> 'state'),
      state_code = v_code,
      pincode = p ->> 'pincode',
      contact_name = nullif(btrim(p ->> 'contact_name'), ''),
      contact_mobile_e164 = nullif(p ->> 'contact_mobile_e164', ''),
      is_default = coalesce((p ->> 'is_default')::boolean, is_default)
    where id = v_id;
  end if;
  return v_id;
end;
$$;

create function public.admin_link_contact(p_actor uuid, p_org uuid, p_contact uuid, p_designation text, p_primary boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  insert into public.organisation_contacts (organisation_id, contact_id, designation, is_primary)
  values (p_org, p_contact, nullif(btrim(p_designation), ''), coalesce(p_primary, false))
  on conflict (organisation_id, contact_id) do update
    set designation = excluded.designation,
        is_primary = excluded.is_primary;
end;
$$;

create function public.admin_archive_organisation(p_actor uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  update public.organisations set is_archived = true where id = p_id and not is_archived;
end;
$$;

create function app.resolve_place_of_supply(p_org uuid, p_site uuid, p_use_bill_to boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_bill char(2);
  v_ship char(2);
begin
  select state_code into v_bill from public.organisations where id = p_org;
  if v_bill is null then
    raise exception 'Choose an organisation' using errcode = '42501';
  end if;
  v_ship := v_bill;
  if p_site is not null then
    select state_code into v_ship
    from public.organisation_sites
    where id = p_site and organisation_id = p_org;
    if v_ship is null then
      raise exception 'Choose a delivery site for this organisation' using errcode = '42501';
    end if;
  end if;
  if coalesce(p_use_bill_to, false) and v_ship is distinct from v_bill then
    return jsonb_build_object('state_code', v_bill, 'rule', 'bill_to');
  end if;
  return jsonb_build_object('state_code', v_ship, 'rule', 'ship_to');
end;
$$;
revoke all on function app.resolve_place_of_supply(uuid, uuid, boolean) from public, anon, authenticated;

create function public.admin_save_quote(p_actor uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_quote public.quotes%rowtype;
  v_line jsonb;
  v_pos int := 0;
  v_kind text;
  v_variant public.product_variants%rowtype;
  v_product public.products%rowtype;
  v_goods boolean := false;
  v_service boolean := false;
  v_total int := 0;
  v_days int;
  v_place jsonb;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p is null or jsonb_typeof(p -> 'lines') <> 'array' or jsonb_array_length(p -> 'lines') < 1 then
    raise exception 'Add at least one line' using errcode = '42501';
  end if;
  select quote_validity_days into v_days from public.shop_settings where id = 1;
  v_place := app.resolve_place_of_supply(
    (p ->> 'organisation_id')::uuid,
    nullif(p ->> 'site_id', '')::uuid,
    coalesce((p ->> 'use_bill_to')::boolean, false)
  );
  v_id := nullif(p ->> 'id', '')::uuid;
  if v_id is null then
    insert into public.quotes (
      organisation_id, contact_id, site_id, lead_id, owner_id, title, buyer_ref,
      place_of_supply_state_code, place_of_supply_rule, valid_until, payment_terms, advance_bps, net_days,
      dispatch_after, delivery_terms, terms, internal_notes
    ) values (
      (p ->> 'organisation_id')::uuid,
      (p ->> 'contact_id')::uuid,
      nullif(p ->> 'site_id', '')::uuid,
      nullif(p ->> 'lead_id', '')::uuid,
      p_actor,
      nullif(btrim(p ->> 'title'), ''),
      nullif(btrim(p ->> 'buyer_ref'), ''),
      v_place ->> 'state_code',
      v_place ->> 'rule',
      coalesce((p ->> 'valid_until')::date, (now() at time zone 'Asia/Kolkata')::date + v_days),
      coalesce(nullif(p ->> 'payment_terms', ''), 'advance_balance'),
      coalesce((p ->> 'advance_bps')::int, (select quote_default_advance_bps from public.shop_settings where id = 1)),
      nullif(p ->> 'net_days', '')::int,
      coalesce(nullif(p ->> 'dispatch_after', ''), 'full_payment'),
      nullif(btrim(p ->> 'delivery_terms'), ''),
      nullif(btrim(p ->> 'terms'), ''),
      nullif(btrim(p ->> 'internal_notes'), '')
    ) returning id into v_id;
  else
    select * into v_quote from public.quotes where id = v_id for update;
    if not found or not app.quote_is_open(v_quote.status) then
      raise exception 'This quotation is frozen' using errcode = '42501';
    end if;
    update public.quotes set
      status = 'draft',
      organisation_id = (p ->> 'organisation_id')::uuid,
      contact_id = (p ->> 'contact_id')::uuid,
      site_id = nullif(p ->> 'site_id', '')::uuid,
      title = nullif(btrim(p ->> 'title'), ''),
      buyer_ref = nullif(btrim(p ->> 'buyer_ref'), ''),
      place_of_supply_state_code = v_place ->> 'state_code',
      place_of_supply_rule = v_place ->> 'rule',
      valid_until = coalesce((p ->> 'valid_until')::date, valid_until),
      payment_terms = coalesce(nullif(p ->> 'payment_terms', ''), payment_terms),
      advance_bps = coalesce((p ->> 'advance_bps')::int, advance_bps),
      net_days = nullif(p ->> 'net_days', '')::int,
      dispatch_after = coalesce(nullif(p ->> 'dispatch_after', ''), dispatch_after),
      delivery_terms = nullif(btrim(p ->> 'delivery_terms'), ''),
      terms = nullif(btrim(p ->> 'terms'), ''),
      internal_notes = nullif(btrim(p ->> 'internal_notes'), '')
    where id = v_id;
    delete from public.quote_lines where quote_id = v_id;
  end if;

  for v_line in select value from jsonb_array_elements(p -> 'lines') loop
    v_pos := v_pos + 1;
    v_kind := v_line ->> 'kind';
    if v_kind in ('catalogue', 'custom_goods') then
      v_goods := true;
    elsif v_kind = 'service' then
      v_service := true;
    end if;
    if v_goods and v_service then
      raise exception 'Keep goods and services on separate quotations' using errcode = '42501';
    end if;
    if v_kind = 'catalogue' then
      select * into v_variant from public.product_variants where id = (v_line ->> 'variant_id')::uuid;
      if not found then
        raise exception 'Choose a catalogue product' using errcode = '42501';
      end if;
      select * into v_product from public.products where id = v_variant.product_id;
      if v_variant.archived_at is not null or v_product.archived_at is not null then
        raise exception 'That product is archived' using errcode = '42501';
      end if;
      if v_variant.price_paise is null or v_variant.gst_rate_bps is null or v_variant.hsn_code is null then
        raise exception 'That product is not ready to quote' using errcode = '42501';
      end if;
      insert into public.quote_lines (
        quote_id, position, kind, variant_id, sku, description, hsn_sac_code, gst_rate_bps,
        qty, list_unit_price_incl_paise, unit_price_incl_paise, line_total_paise
      ) values (
        v_id, v_pos, 'catalogue', v_variant.id, v_variant.sku,
        coalesce(nullif(btrim(v_line ->> 'description'), ''), v_product.name),
        v_variant.hsn_code, v_variant.gst_rate_bps,
        (v_line ->> 'qty')::int,
        v_variant.price_paise,
        (v_line ->> 'unit_price_incl_paise')::int,
        (v_line ->> 'unit_price_incl_paise')::int * (v_line ->> 'qty')::int
      );
    else
      insert into public.quote_lines (
        quote_id, position, kind, description, hsn_sac_code, gst_rate_bps,
        qty, unit_price_incl_paise, line_total_paise
      ) values (
        v_id, v_pos, v_kind,
        btrim(v_line ->> 'description'),
        btrim(v_line ->> 'hsn_sac_code'),
        (v_line ->> 'gst_rate_bps')::int,
        (v_line ->> 'qty')::int,
        (v_line ->> 'unit_price_incl_paise')::int,
        (v_line ->> 'unit_price_incl_paise')::int * (v_line ->> 'qty')::int
      );
    end if;
    v_total := v_total + (v_line ->> 'unit_price_incl_paise')::int * (v_line ->> 'qty')::int;
  end loop;

  update public.quotes
  set subtotal_paise = v_total, total_paise = v_total
  where id = v_id;
  update public.quotes
  set approval_reasons = app.quote_approval_reasons(v_id)
  where id = v_id;
  return v_id;
end;
$$;

create function public.admin_quote_from_lead(p_actor uuid, p_lead uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead public.leads%rowtype;
  v_org uuid;
  v_variant public.product_variants%rowtype;
  v_code char(2);
  v_lines jsonb := '[]'::jsonb;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_lead from public.leads where id = p_lead;
  if not found then
    raise exception 'That enquiry was not found' using errcode = '42501';
  end if;
  v_org := v_lead.organisation_id;
  if v_org is null then
    v_code := app.state_code(v_lead.state);
    if nullif(btrim(v_lead.organisation), '') is null or v_code is null then
      raise exception 'Add the organisation and state before creating a quotation' using errcode = '42501';
    end if;
    v_org := public.admin_upsert_organisation(p_actor, jsonb_build_object(
      'name', v_lead.organisation,
      'type', 'other',
      'state', v_lead.state,
      'state_code', v_code
    ));
    update public.leads set organisation_id = v_org where id = v_lead.id;
    perform public.admin_link_contact(p_actor, v_org, v_lead.contact_id, null, true);
  else
    select state_code into v_code from public.organisations where id = v_org;
  end if;
  if v_lead.product_id is not null then
    select * into v_variant
    from public.product_variants
    where product_id = v_lead.product_id and is_default
    limit 1;
    if found and v_variant.price_paise is not null and v_variant.archived_at is null then
      v_lines := jsonb_build_array(jsonb_build_object(
        'kind', 'catalogue',
        'variant_id', v_variant.id,
        'qty', coalesce(v_lead.quantity, 1),
        'unit_price_incl_paise', v_variant.price_paise
      ));
    end if;
  end if;
  if jsonb_array_length(v_lines) = 0 then
    raise exception 'Add a priced product before creating a quotation' using errcode = '42501';
  end if;
  return public.admin_save_quote(p_actor, jsonb_build_object(
    'organisation_id', v_org,
    'contact_id', v_lead.contact_id,
    'lead_id', v_lead.id,
    'place_of_supply_state_code', v_code,
    'lines', v_lines
  ));
end;
$$;

create function public.admin_submit_quote(p_actor uuid, p_id uuid)
returns public.quote_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
  v_reasons text[];
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_quote from public.quotes where id = p_id for update;
  if not found or v_quote.status <> 'draft' then
    raise exception 'Only a draft can be submitted' using errcode = '42501';
  end if;
  v_reasons := app.quote_approval_reasons(p_id);
  update public.quotes set approval_reasons = v_reasons where id = p_id;
  if cardinality(v_reasons) = 0 then
    raise exception 'No owner approval is needed. Mark it sent.' using errcode = '42501';
  end if;
  update public.quotes set status = 'pending_approval' where id = p_id;
  return 'pending_approval';
end;
$$;

create function public.admin_approve_quote(p_actor uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  update public.quotes
  set status = 'approved', approved_by = p_actor, approved_at = now()
  where id = p_id and status = 'pending_approval';
  if not found then
    raise exception 'That quotation is not waiting for approval' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_reject_quote(p_actor uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  perform set_config('app.reason', left(coalesce(p_reason, 'rejected'), 300), true);
  update public.quotes set status = 'draft' where id = p_id and status = 'pending_approval';
  if not found then
    raise exception 'That quotation is not waiting for approval' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_mark_quote_sent(p_actor uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_quote from public.quotes where id = p_id for update;
  if not found then
    raise exception 'That quotation was not found' using errcode = '42501';
  end if;
  if v_quote.status = 'draft' and cardinality(v_quote.approval_reasons) > 0 then
    raise exception 'This quotation needs the owner before it can be sent' using errcode = '42501';
  end if;
  if v_quote.status not in ('draft', 'approved') then
    raise exception 'This quotation cannot be sent' using errcode = '42501';
  end if;
  update public.quotes set status = 'sent', sent_at = now() where id = p_id;
end;
$$;

create function public.admin_revise_quote(p_actor uuid, p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.quotes%rowtype;
  v_new uuid;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_old from public.quotes where id = p_id for update;
  if not found or v_old.status not in ('sent', 'expired') then
    raise exception 'Only a sent quotation can be revised' using errcode = '42501';
  end if;
  insert into public.quotes (
    quote_no, version, supersedes_id, status, organisation_id, contact_id, site_id, lead_id,
    owner_id, title, buyer_ref, place_of_supply_state_code, place_of_supply_rule, valid_until, payment_terms,
    advance_bps, net_days, dispatch_after, delivery_terms, terms, internal_notes,
    subtotal_paise, total_paise
  ) values (
    v_old.quote_no, v_old.version + 1, v_old.id, 'draft', v_old.organisation_id, v_old.contact_id,
    v_old.site_id, v_old.lead_id, p_actor, v_old.title, v_old.buyer_ref,
    v_old.place_of_supply_state_code, v_old.place_of_supply_rule, v_old.valid_until, v_old.payment_terms,
    v_old.advance_bps, v_old.net_days, v_old.dispatch_after, v_old.delivery_terms, v_old.terms,
    v_old.internal_notes, v_old.subtotal_paise, v_old.total_paise
  ) returning id into v_new;
  insert into public.quote_lines (
    quote_id, position, kind, variant_id, sku, description, hsn_sac_code, gst_rate_bps,
    qty, list_unit_price_incl_paise, unit_price_incl_paise, line_total_paise
  )
  select v_new, position, kind, variant_id, sku, description, hsn_sac_code, gst_rate_bps,
         qty, list_unit_price_incl_paise, unit_price_incl_paise, line_total_paise
  from public.quote_lines where quote_id = v_old.id;
  update public.quotes
  set approval_reasons = app.quote_approval_reasons(v_new)
  where id = v_new;
  update public.quotes set status = 'superseded' where id = v_old.id;
  return v_new;
end;
$$;

create function public.admin_mark_quote_lost(p_actor uuid, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  update public.quotes
  set status = 'lost', lost_reason = left(btrim(p_reason), 300)
  where id = p_id and status in ('draft', 'pending_approval', 'approved', 'sent');
  if not found then
    raise exception 'This quotation cannot be marked lost' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_cancel_quote(p_actor uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  update public.quotes
  set status = 'cancelled'
  where id = p_id and status in ('draft', 'pending_approval', 'approved', 'sent') and order_id is null;
  if not found then
    raise exception 'This quotation cannot be cancelled' using errcode = '42501';
  end if;
end;
$$;

create function app.latest_public_quote(p_token text)
returns public.quotes
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_no text;
  v_quote public.quotes%rowtype;
begin
  select quote_no into v_no from public.quotes where public_token = p_token;
  if v_no is null then
    return null;
  end if;
  select * into v_quote
  from public.quotes
  where quote_no = v_no
    and status in ('sent', 'accepted', 'ordered', 'expired')
  order by version desc
  limit 1;
  return v_quote;
end;
$$;
revoke all on function app.latest_public_quote(text) from public, anon, authenticated;

create function public.quote_public_view(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
  v_org public.organisations%rowtype;
  v_shop public.shop_settings%rowtype;
  v_lines jsonb;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  v_quote := app.latest_public_quote(p_token);
  if v_quote.id is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  select * into v_org from public.organisations where id = v_quote.organisation_id;
  select * into v_shop from public.shop_settings where id = 1;
  select coalesce(jsonb_agg(jsonb_build_object(
    'position', l.position,
    'kind', l.kind,
    'description', l.description,
    'hsn_sac_code', l.hsn_sac_code,
    'gst_rate_bps', l.gst_rate_bps,
    'qty', l.qty,
    'unit_price_incl_paise', l.unit_price_incl_paise,
    'line_total_paise', l.line_total_paise,
    'taxable_paise', app.line_taxable_paise(l.line_total_paise, l.gst_rate_bps),
    'gst_paise', l.line_total_paise - app.line_taxable_paise(l.line_total_paise, l.gst_rate_bps)
  ) order by l.position), '[]'::jsonb)
  into v_lines
  from public.quote_lines l
  where l.quote_id = v_quote.id;
  return jsonb_build_object(
    'quote_no', v_quote.quote_no,
    'version', v_quote.version,
    'status', v_quote.status,
    'public_token', v_quote.public_token,
    'valid_until', v_quote.valid_until,
    'place_of_supply_state_code', v_quote.place_of_supply_state_code,
    'place_of_supply_rule', v_quote.place_of_supply_rule,
    'payment_terms', v_quote.payment_terms,
    'advance_bps', v_quote.advance_bps,
    'dispatch_after', v_quote.dispatch_after,
    'delivery_terms', v_quote.delivery_terms,
    'terms', v_quote.terms,
    'subtotal_paise', v_quote.subtotal_paise,
    'total_paise', v_quote.total_paise,
    'organisation_name', v_org.name,
    'organisation_state_code', v_org.state_code,
    'gstin', v_org.gstin,
    'lines', v_lines,
    'seller', jsonb_build_object(
      'name', 'Temperate Technologies Private Limited',
      'gstin', '36AAGCT4809F1ZB',
      'state_code', '36'
    ),
    'bank', case when v_shop.bank_account_no is null then null else jsonb_build_object(
      'account_name', v_shop.bank_account_name,
      'bank_name', v_shop.bank_name,
      'account_no', v_shop.bank_account_no,
      'ifsc', v_shop.bank_ifsc,
      'upi_id', v_shop.upi_id
    ) end,
    'order_token', (select o.public_token from public.orders o where o.id = v_quote.order_id)
  );
end;
$$;

create function public.accept_quote(p_token text, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
  v_org public.organisations%rowtype;
  v_site public.organisation_sites%rowtype;
  v_order uuid;
  v_token text;
  v_line public.quote_lines%rowtype;
  v_name text;
  v_line1 text;
  v_city text;
  v_state text;
  v_pin text;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  v_quote := app.latest_public_quote(p_token);
  if v_quote.id is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  if v_quote.public_token <> p_token then
    return jsonb_build_object('error', 'not_current');
  end if;
  if v_quote.status <> 'sent' then
    return jsonb_build_object('error', 'not_acceptable');
  end if;
  if v_quote.valid_until < (now() at time zone 'Asia/Kolkata')::date then
    update public.quotes set status = 'expired' where id = v_quote.id and status = 'sent';
    return jsonb_build_object('error', 'expired');
  end if;
  v_name := btrim(p ->> 'name');
  if coalesce(p ->> 'authorised', '') is distinct from 'true'
     or v_name is null or length(v_name) < 2
     or nullif(btrim(p ->> 'designation'), '') is null
     or coalesce(p ->> 'fingerprint', '') !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('error', 'acceptance_incomplete');
  end if;
  select * into v_org from public.organisations where id = v_quote.organisation_id;
  if v_quote.site_id is not null then
    select * into v_site from public.organisation_sites where id = v_quote.site_id;
    v_line1 := v_site.ship_line1;
    v_city := v_site.city;
    v_state := v_site.state;
    v_pin := v_site.pincode;
  else
    v_line1 := v_org.billing_line1;
    v_city := v_org.city;
    v_state := v_org.state;
    v_pin := v_org.pincode;
  end if;
  if v_line1 is null or v_city is null or v_pin is null then
    return jsonb_build_object('error', 'address_missing');
  end if;

  insert into public.orders (
    contact_id, status, channel, ship_name, ship_line1, ship_line2, ship_city, ship_state, ship_pincode,
    gstin, subtotal_paise, shipping_paise, total_paise, organisation_id, quote_id, dispatch_after, expires_at
  ) values (
    v_quote.contact_id, 'pending_payment', 'quote', left(v_name, 80), v_line1, v_site.ship_line2,
    v_city, v_state, v_pin, v_org.gstin, v_quote.total_paise, 0, v_quote.total_paise,
    v_org.id, v_quote.id, v_quote.dispatch_after, null
  ) returning id, public_token into v_order, v_token;

  for v_line in select * from public.quote_lines where quote_id = v_quote.id order by position loop
    insert into public.order_items (
      order_id, variant_id, sku, name, unit_price_paise, gst_rate_bps, hsn_code, qty, line_total_paise, kind
    ) values (
      v_order, v_line.variant_id, coalesce(v_line.sku, upper(v_line.kind)), v_line.description,
      v_line.unit_price_incl_paise, v_line.gst_rate_bps, v_line.hsn_sac_code, v_line.qty,
      v_line.line_total_paise, v_line.kind
    );
  end loop;

  update public.quotes set
    status = 'accepted',
    accepted_at = now(),
    accepted_name = left(v_name, 80),
    accepted_designation = left(btrim(p ->> 'designation'), 80),
    accepted_po_no = nullif(left(btrim(p ->> 'po_no'), 60), ''),
    accepted_fingerprint = p ->> 'fingerprint',
    order_id = v_order
  where id = v_quote.id;

  return jsonb_build_object('ok', true, 'order_id', v_order, 'public_token', v_token, 'total_paise', v_quote.total_paise);
end;
$$;

create function app.insert_offline_payment(
  p_order uuid,
  p_source text,
  p_amount int,
  p_reference text,
  p_received date,
  p_payer text,
  p_proof text,
  p_status text,
  p_reported text,
  p_actor uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_id uuid;
  v_paid int;
  v_reserved int;
begin
  if p_source not in ('bank_transfer', 'upi_direct', 'cheque', 'demand_draft', 'cash') then
    raise exception 'Choose how the money arrived' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter the amount received' using errcode = '42501';
  end if;
  if p_source <> 'cash' and nullif(btrim(p_reference), '') is null then
    raise exception 'Enter the reference' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order for update;
  if not found or v_order.channel not in ('quote', 'manual') then
    raise exception 'That order cannot take an offline payment' using errcode = '42501';
  end if;
  if v_order.status not in ('pending_payment', 'part_paid', 'payment_failed') then
    raise exception 'This order is not waiting for a payment' using errcode = '42501';
  end if;
  v_paid := app.order_paid_paise(v_order.id);
  select coalesce(sum(amount_paise), 0)::int into v_reserved
  from public.payments
  where order_id = v_order.id
    and status in ('reported', 'pending_verification');
  if p_amount > v_order.total_paise - v_paid - v_reserved then
    raise exception 'That amount is more than the balance' using errcode = '42501';
  end if;
  begin
    insert into public.payments (
      order_id, source, status, amount_paise, reference, received_on, payer_name, proof_path,
      reported_by, recorded_by
    ) values (
      v_order.id, p_source, p_status, p_amount, nullif(btrim(p_reference), ''), p_received,
      nullif(btrim(p_payer), ''), p_proof, p_reported,
      case when p_reported = 'staff' then p_actor else null end
    ) returning id into v_id;
  exception
    when unique_violation then
      raise exception 'That reference is already used' using errcode = '23505';
  end;
  return v_id;
end;
$$;
revoke all on function app.insert_offline_payment(uuid, text, int, text, date, text, text, text, text, uuid) from public, anon, authenticated;

create function public.report_payment(p_token text, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  v_quote := app.latest_public_quote(p_token);
  if v_quote.id is null or v_quote.order_id is null or v_quote.status not in ('accepted', 'ordered') then
    raise exception 'Accept the quotation before reporting a payment' using errcode = '42501';
  end if;
  return app.insert_offline_payment(
    v_quote.order_id,
    p ->> 'source',
    (p ->> 'amount_paise')::int,
    p ->> 'reference',
    (p ->> 'received_on')::date,
    p ->> 'payer_name',
    nullif(p ->> 'proof_path', ''),
    'reported',
    'customer',
    null
  );
end;
$$;

create function public.admin_record_payment(p_actor uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  return app.insert_offline_payment(
    (p ->> 'order_id')::uuid,
    p ->> 'source',
    (p ->> 'amount_paise')::int,
    p ->> 'reference',
    coalesce((p ->> 'received_on')::date, (now() at time zone 'Asia/Kolkata')::date),
    p ->> 'payer_name',
    nullif(p ->> 'proof_path', ''),
    'pending_verification',
    'staff',
    p_actor
  );
end;
$$;

create function public.admin_verify_payment(p_actor uuid, p_payment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_paid int;
  v_next public.order_status;
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  select * into v_payment from public.payments where id = p_payment for update;
  if not found or v_payment.source = 'razorpay' or v_payment.status not in ('reported', 'pending_verification') then
    raise exception 'That payment cannot be verified' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = v_payment.order_id for update;
  update public.payments
  set status = 'verified', verified_by = p_actor, verified_at = now()
  where id = p_payment;
  v_paid := app.order_paid_paise(v_order.id);
  if v_paid > v_order.total_paise then
    raise exception 'That amount is more than the balance' using errcode = '42501';
  end if;
  v_next := case when v_paid >= v_order.total_paise then 'paid' else 'part_paid' end;
  perform set_config('app.money_change', 'on', true);
  update public.orders
  set amount_paid_paise = v_paid,
      status = v_next
  where id = v_order.id;
  perform app.take_order_stock_once(v_order.id);
end;
$$;

create function public.admin_reject_payment(p_actor uuid, p_payment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Say why this payment was rejected' using errcode = '42501';
  end if;
  update public.payments
  set status = 'rejected', rejected_reason = left(btrim(p_reason), 300), verified_by = p_actor, verified_at = now()
  where id = p_payment and status in ('reported', 'pending_verification') and source <> 'razorpay';
  if not found then
    raise exception 'That payment cannot be rejected' using errcode = '42501';
  end if;
end;
$$;

create function app.expire_quotes()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.quotes
  set status = 'expired'
  where status = 'sent'
    and valid_until < (now() at time zone 'Asia/Kolkata')::date;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function app.expire_quotes() from public, anon, authenticated;
grant execute on function app.expire_quotes() to service_role;

create function public.admin_customer_360(p_actor uuid, p_contact uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.admin_role;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);
  select role into v_role from public.admin_users where id = p_actor;
  return jsonb_build_object(
    'contact', (select to_jsonb(c) - 'zoho_contact_id' from public.contacts c where c.id = p_contact),
    'organisations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'type', o.type, 'state', o.state, 'gstin', o.gstin, 'designation', oc.designation
      )), '[]'::jsonb)
      from public.organisation_contacts oc
      join public.organisations o on o.id = oc.organisation_id
      where oc.contact_id = p_contact
    ),
    'leads', (
      select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'ref_no', l.ref_no, 'type', l.type, 'status', l.status)), '[]'::jsonb)
      from public.leads l where l.contact_id = p_contact
    ),
    'quotes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', q.id, 'quote_no', q.quote_no, 'version', q.version, 'status', q.status, 'total_paise', q.total_paise
      ) order by q.created_at desc), '[]'::jsonb)
      from public.quotes q where q.contact_id = p_contact
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'status', o.status, 'total_paise', o.total_paise, 'amount_paid_paise', o.amount_paid_paise
      ) order by o.created_at desc), '[]'::jsonb)
      from public.orders o where o.contact_id = p_contact
    ),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'source', p.source, 'status', p.status, 'amount_paise', p.amount_paise,
        'reference', case when v_role = 'support' then null else p.reference end
      )), '[]'::jsonb)
      from public.payments p
      join public.orders o on o.id = p.order_id
      where o.contact_id = p_contact
    )
  );
end;
$$;

create function public.admin_organisation_360(p_actor uuid, p_org uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);
  return jsonb_build_object(
    'organisation', (
      select to_jsonb(o) - 'notes' from public.organisations o where o.id = p_org
    ),
    'sites', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.organisation_sites s where s.organisation_id = p_org),
    'contacts', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'mobile_e164', c.mobile_e164, 'designation', oc.designation)), '[]'::jsonb)
      from public.organisation_contacts oc
      join public.contacts c on c.id = oc.contact_id
      where oc.organisation_id = p_org
    ),
    'quotes', (
      select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'quote_no', q.quote_no, 'version', q.version, 'status', q.status, 'total_paise', q.total_paise)), '[]'::jsonb)
      from public.quotes q where q.organisation_id = p_org
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'total_paise', o.total_paise, 'amount_paid_paise', o.amount_paid_paise)), '[]'::jsonb)
      from public.orders o where o.organisation_id = p_org
    )
  );
end;
$$;

create or replace function public.admin_erase_contact(p_contact_id uuid, p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.data_requests%rowtype;
  v_kept text := 'Kept for tax law (CGST Act s.36): orders, order_items, payments, payment_refunds, webhook_events, and quotations that became orders. Address fields on orders were kept because they are part of the tax invoice record.';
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
      and o.status in ('pending_payment', 'verifying', 'part_paid', 'paid', 'packed', 'dispatched')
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
  update public.quotes
  set accepted_name = null,
      accepted_designation = null,
      accepted_po_no = null,
      buyer_ref = null,
      title = null,
      internal_notes = null,
      delivery_terms = null
  where contact_id = p_contact_id
    and order_id is null;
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
      ),
      'quotes_expiring_7d', (
        select count(*)::int from public.quotes q
        where q.status = 'sent'
          and q.valid_until <= (now() at time zone 'Asia/Kolkata')::date + 7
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
      ),
      'quotes_pending_approval', (
        select count(*)::int from public.quotes q where q.status = 'pending_approval'
      ),
      'payments_to_verify', (
        select count(*)::int from public.payments p
        where p.status in ('reported', 'pending_verification')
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
  v_band int;
  v_above int;
  v_valid int;
  v_advance int;
  v_seen boolean := false;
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
    v_seen := true;
  end if;
  if p ? 'lead_response_hours' then
    v_lead := (p ->> 'lead_response_hours')::int;
    if v_lead is null or v_lead < 1 or v_lead > 168 then
      raise exception 'Lead response time must be between 1 and 168 hours' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'pack_sla_hours' then
    v_pack := (p ->> 'pack_sla_hours')::int;
    if v_pack is null or v_pack < 1 or v_pack > 168 then
      raise exception 'Pack time must be between 1 and 168 hours' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'data_request_days' then
    v_days := (p ->> 'data_request_days')::int;
    if v_days is null or v_days < 1 or v_days > 90 then
      raise exception 'Data request days must be between 1 and 90' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_discount_band_bps' then
    v_band := (p ->> 'quote_discount_band_bps')::int;
    if v_band is null or v_band < 0 or v_band > 10000 then
      raise exception 'The discount band must be between 0 and 10000' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_owner_review_above_paise' then
    v_above := (p ->> 'quote_owner_review_above_paise')::int;
    if v_above is null or v_above < 0 then
      raise exception 'The owner review amount is not valid' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_validity_days' then
    v_valid := (p ->> 'quote_validity_days')::int;
    if v_valid is null or v_valid < 1 or v_valid > 90 then
      raise exception 'Quotation validity must be between 1 and 90 days' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'quote_default_advance_bps' then
    v_advance := (p ->> 'quote_default_advance_bps')::int;
    if v_advance is null or v_advance < 0 or v_advance > 10000 then
      raise exception 'The advance must be between 0 and 10000' using errcode = '42501';
    end if;
    v_seen := true;
  end if;
  if p ? 'bank_ifsc' and nullif(p ->> 'bank_ifsc', '') is not null
     and (p ->> 'bank_ifsc') !~ '^[A-Z]{4}0[A-Z0-9]{6}$' then
    raise exception 'IFSC is not valid' using errcode = '42501';
  end if;
  if p ? 'quote_default_terms' or p ? 'bank_account_name' or p ? 'bank_name'
     or p ? 'bank_account_no' or p ? 'bank_ifsc' or p ? 'upi_id' or p ? 'seller_state_code' then
    v_seen := true;
  end if;
  if not v_seen then
    raise exception 'Nothing to update' using errcode = '42501';
  end if;

  update public.shop_settings
  set low_stock_default = coalesce(v_low, low_stock_default),
      lead_response_hours = coalesce(v_lead, lead_response_hours),
      pack_sla_hours = coalesce(v_pack, pack_sla_hours),
      data_request_days = coalesce(v_days, data_request_days),
      quote_discount_band_bps = coalesce(v_band, quote_discount_band_bps),
      quote_owner_review_above_paise = coalesce(v_above, quote_owner_review_above_paise),
      quote_validity_days = coalesce(v_valid, quote_validity_days),
      quote_default_advance_bps = coalesce(v_advance, quote_default_advance_bps),
      quote_default_terms = case when p ? 'quote_default_terms' then nullif(p ->> 'quote_default_terms', '') else quote_default_terms end,
      seller_state_code = case when p ? 'seller_state_code' then p ->> 'seller_state_code' else seller_state_code end,
      bank_account_name = case when p ? 'bank_account_name' then nullif(p ->> 'bank_account_name', '') else bank_account_name end,
      bank_name = case when p ? 'bank_name' then nullif(p ->> 'bank_name', '') else bank_name end,
      bank_account_no = case when p ? 'bank_account_no' then nullif(p ->> 'bank_account_no', '') else bank_account_no end,
      bank_ifsc = case when p ? 'bank_ifsc' then nullif(p ->> 'bank_ifsc', '') else bank_ifsc end,
      upi_id = case when p ? 'upi_id' then nullif(p ->> 'upi_id', '') else upi_id end
  where id = 1;
end;
$$;

create or replace function public.admin_export_contact_data(p_contact_id uuid)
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
      when 'quote_id' then 't.quote_id in (select id from public.quotes where contact_id = $1)'
      when 'organisation_member' then 't.id in (select organisation_id from public.organisation_contacts where contact_id = $1)'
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

revoke all on function public.admin_upsert_organisation(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_upsert_site(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_link_contact(uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.admin_archive_organisation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_save_quote(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_quote_from_lead(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_submit_quote(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_approve_quote(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_reject_quote(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_mark_quote_sent(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_revise_quote(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_mark_quote_lost(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_cancel_quote(uuid, uuid) from public, anon, authenticated;
revoke all on function public.quote_public_view(text) from public, anon, authenticated;
revoke all on function public.accept_quote(text, jsonb) from public, anon, authenticated;
revoke all on function public.report_payment(text, jsonb) from public, anon, authenticated;
revoke all on function public.admin_record_payment(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_verify_payment(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_reject_payment(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_customer_360(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_organisation_360(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_upsert_organisation(uuid, jsonb) to service_role;
grant execute on function public.admin_upsert_site(uuid, jsonb) to service_role;
grant execute on function public.admin_link_contact(uuid, uuid, uuid, text, boolean) to service_role;
grant execute on function public.admin_archive_organisation(uuid, uuid) to service_role;
grant execute on function public.admin_save_quote(uuid, jsonb) to service_role;
grant execute on function public.admin_quote_from_lead(uuid, uuid) to service_role;
grant execute on function public.admin_submit_quote(uuid, uuid) to service_role;
grant execute on function public.admin_approve_quote(uuid, uuid) to service_role;
grant execute on function public.admin_reject_quote(uuid, uuid, text) to service_role;
grant execute on function public.admin_mark_quote_sent(uuid, uuid) to service_role;
grant execute on function public.admin_revise_quote(uuid, uuid) to service_role;
grant execute on function public.admin_mark_quote_lost(uuid, uuid, text) to service_role;
grant execute on function public.admin_cancel_quote(uuid, uuid) to service_role;
grant execute on function public.quote_public_view(text) to service_role;
grant execute on function public.accept_quote(text, jsonb) to service_role;
grant execute on function public.report_payment(text, jsonb) to service_role;
grant execute on function public.admin_record_payment(uuid, jsonb) to service_role;
grant execute on function public.admin_verify_payment(uuid, uuid) to service_role;
grant execute on function public.admin_reject_payment(uuid, uuid, text) to service_role;
grant execute on function public.admin_customer_360(uuid, uuid) to service_role;
grant execute on function public.admin_organisation_360(uuid, uuid) to service_role;
