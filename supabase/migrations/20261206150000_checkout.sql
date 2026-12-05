-- Checkout payments. shop_settings, stock_movements, order_events and
-- app.adjust_stock already exist from 20261206090000_admin_shell.sql, so this
-- migration adds the payment columns and the order functions.
-- TODO(pincodes): every well-formed Indian pincode is accepted here until a
-- serviceable-pincode table exists. That check is the only plug-in point.

alter table public.shop_settings
  add column shipping_flat_paise int not null default 25000 check (shipping_flat_paise >= 0),
  add column free_shipping_above_paise int not null default 500000 check (free_shipping_above_paise >= 0),
  add column checkout_enabled boolean not null default false,
  add column max_qty_per_line int not null default 5 check (max_qty_per_line between 1 and 20),
  add column payment_window_minutes int not null default 30 check (payment_window_minutes between 5 and 1440);

-- TODO(client): flat ₹250 and free above ₹5,000 are the current site numbers, not a confirmed courier rate.

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  razorpay_payment_id text unique not null,
  razorpay_order_id text not null,
  status text not null check (status in ('authorized', 'captured', 'failed', 'refunded', 'partially_refunded')),
  amount_paise int not null check (amount_paise >= 0),
  method text,
  error_code text,
  error_description text check (error_description is null or length(error_description) <= 200),
  refunded_paise int not null default 0 check (refunded_paise >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id);
create trigger payments_touch before update on public.payments
  for each row execute function app.touch_updated_at();

alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
grant select on public.payments to authenticated;
grant select, insert, update on public.payments to service_role;

create policy "payments: owner operations support read" on public.payments
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'support')));

create table public.webhook_events (
  id text primary key,
  event text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  outcome text,
  error text
);

alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from public, anon, authenticated;
grant select on public.webhook_events to authenticated;
grant select, insert, update on public.webhook_events to service_role;

create policy "webhook_events: owner and operations read" on public.webhook_events
  for select to authenticated
  using ((select app.has_role('owner', 'operations')));

grant insert on public.order_events to authenticated;
grant usage, select on sequence public.order_events_id_seq to authenticated;
grant select, insert on public.order_events to service_role;
grant select, insert, update on public.orders to service_role;
grant select, insert on public.order_items to service_role;
grant select, insert, update on public.contacts to service_role;
grant select, insert on public.consents to service_role;

create policy "order_events: owner and operations add notes" on public.order_events
  for insert to authenticated
  with check (
    kind in ('note', 'customer_note')
    and actor_id = (select auth.uid())
    and (select app.has_role('owner', 'operations'))
  );

-- A late captured payment on an expired order is still money received.
create or replace function app.guard_order_status()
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
    when 'expired'         then new.status = 'paid' and not app.is_api_user()
    else false
  end;
  if not v_ok then
    raise exception 'Order % cannot move from % to %', old.order_no, old.status, new.status
      using errcode = '23514';
  end if;

  if app.is_api_user() and new.status in ('paid', 'refunded') then
    raise exception 'Only the payment webhook can set %', new.status using errcode = '42501';
  end if;

  if new.status = 'paid' and new.paid_at is null then
    new.paid_at := now();
  end if;
  return new;
end;
$$;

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

  -- TODO(pincodes): format only. A serviceable-pincode table plugs in here.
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

create or replace function public.attach_razorpay_order(p_order uuid, p_razorpay_order_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders set razorpay_order_id = p_razorpay_order_id where id = p_order;
end;
$$;

create or replace function public.cancel_checkout_order(p_order uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders set status = 'cancelled' where id = p_order and status = 'pending_payment';
  insert into public.order_events (order_id, kind, body)
  values (p_order, 'system', left(coalesce(p_reason, 'cancelled'), 1000));
end;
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
  if v_order.status = 'paid' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_amount is distinct from v_order.total_paise then
    insert into public.order_events (order_id, kind, body)
    values (v_order.id, 'system', 'amount_mismatch');
    return jsonb_build_object('error', 'amount_mismatch');
  end if;

  insert into public.payments (order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, method)
  values (v_order.id, v_pay_id, p_razorpay_order_id, 'captured', v_amount, p_payment ->> 'method')
  on conflict (razorpay_payment_id) do update set status = 'captured', amount_paise = excluded.amount_paise;

  v_was_expired := v_order.status = 'expired';
  update public.orders set status = 'paid' where id = v_order.id;

  for v_item in select * from public.order_items where order_id = v_order.id loop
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

create or replace function public.mark_payment_failed(p_razorpay_order_id text, p_payment jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where razorpay_order_id = p_razorpay_order_id for update;
  if not found then
    return jsonb_build_object('error', 'unknown_order');
  end if;
  if v_order.status = 'paid' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  insert into public.payments (
    order_id, razorpay_payment_id, razorpay_order_id, status, amount_paise, method, error_code, error_description
  ) values (
    v_order.id,
    coalesce(p_payment ->> 'id', p_razorpay_order_id || ':failed'),
    p_razorpay_order_id,
    'failed',
    coalesce((p_payment ->> 'amount')::int, v_order.total_paise),
    p_payment ->> 'method',
    left(p_payment ->> 'error_code', 80),
    left(p_payment ->> 'error_description', 200)
  )
  on conflict (razorpay_payment_id) do update set status = 'failed';
  if v_order.status in ('pending_payment', 'verifying') then
    update public.orders set status = 'payment_failed' where id = v_order.id;
  end if;
  insert into public.order_events (order_id, kind, body, visible_to_customer)
  values (v_order.id, 'payment', 'failed', true);
  return jsonb_build_object('ok', true);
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
begin
  select * into v_payment from public.payments where razorpay_payment_id = p_razorpay_payment_id for update;
  if not found then
    return jsonb_build_object('error', 'unknown_payment');
  end if;
  v_amount := coalesce((p_refund ->> 'amount')::int, 0);
  update public.payments
  set refunded_paise = least(amount_paise, refunded_paise + v_amount),
      status = case when refunded_paise + v_amount >= amount_paise then 'refunded' else 'partially_refunded' end
  where id = v_payment.id
  returning * into v_payment;
  if v_payment.status = 'refunded' then
    update public.orders set status = 'refunded' where id = v_payment.order_id and status in ('paid', 'packed', 'cancelled');
  end if;
  insert into public.order_events (order_id, kind, body)
  values (v_payment.order_id, 'payment', case when v_payment.status = 'refunded' then 'refunded' else 'partial_refund' end);
  return jsonb_build_object('ok', true, 'status', v_payment.status);
end;
$$;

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
  where o.razorpay_order_id is not null
    and (
      (o.status = 'verifying' and o.updated_at < now() - interval '2 minutes')
      or (o.status = 'pending_payment' and o.created_at > now() - interval '24 hours')
    );
$$;

create or replace function public.order_public_view(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where public_token = p_token;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'order_no', v_order.order_no,
    'status', v_order.status,
    'created_at', v_order.created_at,
    'paid_at', v_order.paid_at,
    'subtotal_paise', v_order.subtotal_paise,
    'shipping_paise', v_order.shipping_paise,
    'total_paise', v_order.total_paise,
    'courier', v_order.courier,
    'tracking_no', v_order.tracking_no,
    'ship_city', v_order.ship_city,
    'ship_pincode', v_order.ship_pincode,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', i.name, 'qty', i.qty, 'line_total_paise', i.line_total_paise
      ) order by i.sku), '[]'::jsonb)
      from public.order_items i where i.order_id = v_order.id
    ),
    'events', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'kind', e.kind, 'body', e.body, 'from_status', e.from_status, 'to_status', e.to_status, 'created_at', e.created_at
      ) order by e.created_at), '[]'::jsonb)
      from public.order_events e
      where e.order_id = v_order.id
        and (e.visible_to_customer or e.kind = 'status_change')
    )
  );
end;
$$;

create or replace function public.find_order_token(p_order_no text, p_mobile_e164 text)
returns text
language sql
security definer
set search_path = ''
as $$
  select o.public_token
  from public.orders o
  join public.contacts c on c.id = o.contact_id
  where o.order_no = p_order_no
    and c.mobile_e164 = p_mobile_e164
  limit 1;
$$;

create or replace function public.mark_order_verifying(p_token text, p_razorpay_order_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders
  where public_token = p_token and razorpay_order_id = p_razorpay_order_id
  for update;
  if not found then
    return false;
  end if;
  if v_order.status in ('pending_payment', 'payment_failed') then
    update public.orders set status = 'verifying' where id = v_order.id;
  end if;
  return true;
end;
$$;

revoke all on function public.create_checkout_order(jsonb) from public, anon, authenticated;
revoke all on function public.attach_razorpay_order(uuid, text) from public, anon, authenticated;
revoke all on function public.cancel_checkout_order(uuid, text) from public, anon, authenticated;
revoke all on function public.mark_order_paid(text, jsonb) from public, anon, authenticated;
revoke all on function public.mark_payment_failed(text, jsonb) from public, anon, authenticated;
revoke all on function public.mark_order_refunded(text, jsonb) from public, anon, authenticated;
revoke all on function public.expire_unpaid_orders() from public, anon, authenticated;
revoke all on function public.orders_needing_recheck() from public, anon, authenticated;
revoke all on function public.order_public_view(text) from public, anon, authenticated;
revoke all on function public.find_order_token(text, text) from public, anon, authenticated;
revoke all on function public.mark_order_verifying(text, text) from public, anon, authenticated;

grant execute on function public.create_checkout_order(jsonb) to service_role;
grant execute on function public.attach_razorpay_order(uuid, text) to service_role;
grant execute on function public.cancel_checkout_order(uuid, text) to service_role;
grant execute on function public.mark_order_paid(text, jsonb) to service_role;
grant execute on function public.mark_payment_failed(text, jsonb) to service_role;
grant execute on function public.mark_order_refunded(text, jsonb) to service_role;
grant execute on function public.expire_unpaid_orders() to service_role;
grant execute on function public.orders_needing_recheck() to service_role;
grant execute on function public.order_public_view(text) to service_role;
grant execute on function public.find_order_token(text, text) to service_role;
grant execute on function public.mark_order_verifying(text, text) to service_role;
