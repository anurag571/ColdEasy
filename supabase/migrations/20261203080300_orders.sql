-- Orders and order items. Source: build-docs 05 §3, 06 §3 (/api/checkout,
-- /api/razorpay/webhook), 12 §13 (Zoho Books is the financial record).
-- Changes from doc 05:
--   * 'verifying' added to order_status: doc 06 uses it between the browser
--     success callback and the webhook, but doc 05's enum missed it.
--   * order_items snapshots GST rate and HSN, which the Zoho invoice needs.
--   * Status moves are checked by a trigger, and only the server (webhook)
--     can set 'paid' or 'refunded'. An admin cannot mark an order paid.
-- payments and webhook_events arrive with the Razorpay function.

create type public.order_status as enum (
  'pending_payment', 'verifying', 'payment_failed', 'paid', 'packed',
  'dispatched', 'delivered', 'cancelled', 'refunded', 'expired'
);

create sequence app.order_no_seq;
grant usage on sequence app.order_no_seq to service_role;

-- Human-readable order number, e.g. CE-2026-000123. Gaps are normal; the
-- legal invoice number comes from Zoho Books (orders.zoho_invoice_no).
create function app.next_order_no()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'CE-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-' || lpad(nextval('app.order_no_seq')::text, 6, '0');
$$;
revoke all on function app.next_order_no() from public;
grant execute on function app.next_order_no() to service_role;
revoke all on function app.random_token() from public;
grant execute on function app.random_token() to service_role;

create table public.orders (
  id                uuid primary key default gen_random_uuid(),
  order_no          text not null unique default app.next_order_no(),
  public_token      text not null unique default app.random_token() check (length(public_token) >= 32),
  contact_id        uuid not null references public.contacts (id) on delete restrict,
  status            public.order_status not null default 'pending_payment',
  channel           text not null default 'web' check (channel in ('web', 'whatsapp_link')),
  ship_name         text not null check (length(btrim(ship_name)) between 2 and 80),
  ship_line1        text not null,
  ship_line2        text,
  ship_landmark     text,
  ship_city         text not null,
  ship_state        text not null,
  ship_pincode      text not null check (ship_pincode ~ '^[1-9][0-9]{5}$'),
  gstin             text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  subtotal_paise    int not null check (subtotal_paise >= 0),
  shipping_paise    int not null default 0 check (shipping_paise >= 0),
  total_paise       int not null check (total_paise >= 0),
  razorpay_order_id text unique,
  courier           text,
  tracking_no       text,
  utm               jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object'),
  zoho_invoice_id   text unique,
  zoho_invoice_no   text,
  zoho_payment_id   text unique,
  accounting_status text not null default 'not_due'
                    check (accounting_status in ('not_due', 'queued', 'synced', 'retrying', 'needs_attention')),
  expires_at        timestamptz,
  paid_at           timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (total_paise = subtotal_paise + shipping_paise),
  check (status not in ('dispatched', 'delivered') or (courier is not null and tracking_no is not null))
);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_contact_idx on public.orders (contact_id);

create table public.order_items (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders (id) on delete cascade,
  variant_id        uuid not null references public.product_variants (id) on delete restrict,
  sku               text not null,  -- snapshot
  name              text not null,  -- snapshot (product name + variant label)
  unit_price_paise  int not null check (unit_price_paise > 0),
  gst_rate_bps      int not null check (gst_rate_bps in (0, 500, 1200, 1800, 2800)),  -- snapshot
  hsn_code          text not null check (hsn_code ~ '^[0-9]{4,8}$'),                  -- snapshot
  qty               int not null check (qty between 1 and 20),
  line_total_paise  int not null,
  check (line_total_paise = unit_price_paise * qty)
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_variant_idx on public.order_items (variant_id);

create trigger orders_touch before update on public.orders for each row execute function app.touch_updated_at();

-- Legal status moves. Anything else is refused, for every caller.
create function app.guard_order_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  if new.status = old.status then
    return new;
  end if;

  v_ok := case old.status
    when 'pending_payment' then new.status in ('verifying', 'paid', 'payment_failed', 'expired', 'cancelled')
    when 'verifying'       then new.status in ('paid', 'payment_failed', 'expired')
    when 'payment_failed'  then new.status in ('pending_payment', 'verifying', 'paid', 'expired', 'cancelled')
    when 'paid'            then new.status in ('packed', 'cancelled', 'refunded')
    when 'packed'          then new.status in ('dispatched', 'cancelled', 'refunded')
    when 'dispatched'      then new.status in ('delivered')
    when 'delivered'       then new.status in ('refunded')
    when 'cancelled'       then new.status in ('refunded')
    else false  -- expired, refunded are final
  end;
  if not v_ok then
    raise exception 'Order % cannot move from % to %', old.order_no, old.status, new.status
      using errcode = '23514';
  end if;

  -- Money states are set only by the Razorpay webhook (service role).
  if app.is_api_user() and new.status in ('paid', 'refunded') then
    raise exception 'Only the payment webhook can set %', new.status using errcode = '42501';
  end if;

  if new.status = 'paid' and new.paid_at is null then
    new.paid_at := now();
  end if;
  return new;
end;
$$;
create trigger orders_guard_status before update on public.orders
  for each row execute function app.guard_order_status();

-- Admins may edit fulfilment fields only. Amounts, address and payment ids
-- are fixed once the order exists.
create function app.guard_order_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_api_user() and (
       new.contact_id, new.subtotal_paise, new.shipping_paise, new.total_paise,
       new.razorpay_order_id, new.public_token, new.order_no, new.gstin,
       new.zoho_invoice_id, new.zoho_invoice_no, new.zoho_payment_id, new.paid_at
     ) is distinct from (
       old.contact_id, old.subtotal_paise, old.shipping_paise, old.total_paise,
       old.razorpay_order_id, old.public_token, old.order_no, old.gstin,
       old.zoho_invoice_id, old.zoho_invoice_no, old.zoho_payment_id, old.paid_at
     ) then
    raise exception 'Amounts, payment and invoice fields are set by the server only' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger orders_guard_fields before update on public.orders
  for each row execute function app.guard_order_fields();

-- Audit status and fulfilment only, never the address.
create trigger orders_audit after insert or update or delete on public.orders
  for each row execute function app.audit_row(
    'order_no', 'status', 'courier', 'tracking_no', 'accounting_status',
    'zoho_invoice_no', 'total_paise'
  );

-- ---------------------------------------------------------------------------
-- RLS. The public never reads orders directly: the order page calls a server
-- function that looks one order up by its token and returns safe fields.
-- Orders are kept 8 years for GST, so nobody deletes them through the API.
-- ---------------------------------------------------------------------------
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

revoke all on public.orders, public.order_items from anon, authenticated;
grant select, update on public.orders to authenticated;
grant select on public.order_items to authenticated;

create policy "orders: staff read" on public.orders
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
create policy "orders: owner and operations update" on public.orders
  for update to authenticated
  using ((select app.has_role('owner', 'operations')))
  with check ((select app.has_role('owner', 'operations')));

create policy "order_items: staff read" on public.order_items
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
