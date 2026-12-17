-- Web checkout coupons. Quotes and manual orders keep their own discount.
-- The browser sends a code only. Discount paise is calculated here.

create type public.coupon_kind as enum ('percent', 'flat');
create type public.coupon_status as enum ('draft', 'active', 'paused', 'ended');
create type public.redemption_status as enum ('reserved', 'redeemed', 'released');

create table public.coupons (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null check (code ~ '^[A-Z0-9]{4,20}$'),
  campaign            text not null check (length(btrim(campaign)) between 2 and 80),
  notes               text,
  kind                public.coupon_kind not null,
  percent_bps         int,
  flat_paise          int,
  max_discount_paise  int,
  min_order_paise     int not null default 0 check (min_order_paise >= 0),
  starts_at           timestamptz not null,
  ends_at             timestamptz not null,
  max_redemptions     int not null check (max_redemptions between 1 and 10000),
  max_per_mobile      int not null default 1 check (max_per_mobile between 1 and 100),
  applies_to          text not null default 'all' check (applies_to in ('all', 'products')),
  first_order_only    boolean not null default false,
  status              public.coupon_status not null default 'draft',
  created_by          uuid references public.admin_users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (ends_at > starts_at),
  check (ends_at <= starts_at + interval '90 days'),
  check (
    (kind = 'percent' and percent_bps between 100 and 5000 and max_discount_paise > 0 and flat_paise is null)
    or (kind = 'flat' and flat_paise > 0 and percent_bps is null)
  )
);
create unique index coupons_code_upper_idx on public.coupons (upper(code));

create table public.coupon_products (
  coupon_id   uuid not null references public.coupons (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete restrict,
  primary key (coupon_id, product_id)
);

create table public.coupon_redemptions (
  id              uuid primary key default gen_random_uuid(),
  coupon_id       uuid not null references public.coupons (id) on delete restrict,
  order_id        uuid not null unique references public.orders (id) on delete restrict,
  contact_id      uuid references public.contacts (id) on delete restrict,
  mobile_e164     text not null,
  discount_paise  int not null check (discount_paise >= 0),
  status          public.redemption_status not null default 'reserved',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index coupon_redemptions_coupon_idx on public.coupon_redemptions (coupon_id, status);
create index coupon_redemptions_mobile_idx on public.coupon_redemptions (coupon_id, mobile_e164, status);

alter table public.orders
  add column coupon_id uuid references public.coupons (id),
  add column coupon_code text,
  add column discount_paise int not null default 0;

alter table public.order_items
  add column discount_paise int not null default 0,
  add column tax_paise int not null default 0;

do $$
declare
  v_name text;
begin
  select c.conname into v_name
  from pg_constraint c
  where c.conrelid = 'public.orders'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%subtotal_paise + shipping_paise%';
  if v_name is not null then
    execute format('alter table public.orders drop constraint %I', v_name);
  end if;
end $$;

alter table public.orders add constraint orders_total_after_discount check (
  discount_paise >= 0
  and discount_paise <= subtotal_paise
  and total_paise = subtotal_paise - discount_paise + shipping_paise
);
alter table public.order_items add constraint order_items_discount_within_line check (
  discount_paise >= 0
  and discount_paise <= line_total_paise
  and tax_paise >= 0
);

create trigger coupons_touch before update on public.coupons
  for each row execute function app.touch_updated_at();
create trigger coupon_redemptions_touch before update on public.coupon_redemptions
  for each row execute function app.touch_updated_at();
create trigger coupons_audit after insert or update or delete on public.coupons
  for each row execute function app.audit_row();

-- Largest-remainder split so line discounts add up to the order discount.
create function app.allocate_paise(p_totals int[], p_discount int)
returns int[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_n int := coalesce(cardinality(p_totals), 0);
  v_sum bigint := 0;
  v_base int[] := '{}';
  v_frac bigint[] := '{}';
  v_i int;
  v_left int;
  v_given int := 0;
  v_pick int;
  v_best bigint;
begin
  if v_n = 0 then
    return '{}'::int[];
  end if;
  for v_i in 1..v_n loop
    v_sum := v_sum + greatest(coalesce(p_totals[v_i], 0), 0);
    v_base := v_base || 0;
    v_frac := v_frac || 0;
  end loop;
  v_left := least(greatest(coalesce(p_discount, 0), 0), v_sum::int);
  if v_sum = 0 or v_left = 0 then
    return v_base;
  end if;
  for v_i in 1..v_n loop
    if coalesce(p_totals[v_i], 0) > 0 then
      v_base[v_i] := ((v_left::bigint * p_totals[v_i]) / v_sum)::int;
      v_frac[v_i] := (v_left::bigint * p_totals[v_i]) % v_sum;
      v_given := v_given + v_base[v_i];
    end if;
  end loop;
  while v_given < v_left loop
    v_pick := 0;
    v_best := -1;
    for v_i in 1..v_n loop
      if coalesce(p_totals[v_i], 0) > 0 and v_base[v_i] < p_totals[v_i] and v_frac[v_i] > v_best then
        v_best := v_frac[v_i];
        v_pick := v_i;
      end if;
    end loop;
    exit when v_pick = 0;
    v_base[v_pick] := v_base[v_pick] + 1;
    v_frac[v_pick] := -1;
    v_given := v_given + 1;
  end loop;
  return v_base;
end;
$$;

revoke all on function app.allocate_paise(int[], int) from public;
grant execute on function app.allocate_paise(int[], int) to service_role;

create function app.coupon_message(p_error text, p_min int)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_error
    when 'expired' then 'This code has expired'
    when 'min_order' then 'This code needs an order of at least Rs ' || (p_min / 100)::text
    else 'This code can''t be used for this order'
  end;
$$;

-- One pricing path for preview and checkout. p_lock holds the coupon row
-- so two buyers cannot both take the last redemption.
create function app.coupon_quote(
  p_code text,
  p_mobile text,
  p_subtotal int,
  p_lines jsonb,
  p_lock boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.shop_settings%rowtype;
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_coupon public.coupons%rowtype;
  v_line jsonb;
  v_totals int[] := '{}';
  v_taxes int[] := '{}';
  v_alloc int[];
  v_eligible int := 0;
  v_discount int := 0;
  v_shipping int;
  v_uses int;
  v_mobile_uses int;
  v_i int := 0;
  v_net int;
  v_match boolean;
begin
  select * into v_settings from public.shop_settings where id = 1;
  if v_code = '' then
    for v_line in select value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
      v_totals := v_totals || 0;
      v_net := (v_line ->> 'line_total')::int;
      v_taxes := v_taxes || ((v_net::bigint * (v_line ->> 'gst_rate_bps')::int) / (10000 + (v_line ->> 'gst_rate_bps')::int))::int;
    end loop;
    v_shipping := case
      when p_subtotal >= v_settings.free_shipping_above_paise then 0
      else v_settings.shipping_flat_paise
    end;
    return jsonb_build_object(
      'ok', true,
      'discount_paise', 0,
      'shipping_paise', v_shipping,
      'new_total_paise', p_subtotal + v_shipping,
      'allocations', to_jsonb(v_totals),
      'taxes', to_jsonb(v_taxes)
    );
  end if;
  if v_code !~ '^[A-Z0-9]{4,20}$' then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;

  if p_lock then
    select * into v_coupon from public.coupons where code = v_code for update;
  else
    select * into v_coupon from public.coupons where code = v_code;
  end if;
  if not found or v_coupon.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;
  if now() >= v_coupon.ends_at then
    return jsonb_build_object('ok', false, 'error', 'expired', 'message', app.coupon_message('expired', 0));
  end if;
  if now() < v_coupon.starts_at then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;
  if p_subtotal < v_coupon.min_order_paise then
    return jsonb_build_object(
      'ok', false,
      'error', 'min_order',
      'message', app.coupon_message('min_order', v_coupon.min_order_paise),
      'min_order_paise', v_coupon.min_order_paise
    );
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_match := v_coupon.applies_to = 'all' or exists (
      select 1 from public.coupon_products cp
      where cp.coupon_id = v_coupon.id and cp.product_id = (v_line ->> 'product_id')::uuid
    );
    if v_match then
      v_totals := v_totals || (v_line ->> 'line_total')::int;
      v_eligible := v_eligible + (v_line ->> 'line_total')::int;
    else
      v_totals := v_totals || 0;
    end if;
  end loop;
  if v_eligible <= 0 then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;

  if v_coupon.first_order_only and coalesce(p_mobile, '') <> '' and exists (
    select 1
    from public.orders o
    join public.contacts c on c.id = o.contact_id
    where c.mobile_e164 = p_mobile
      and o.status in ('paid', 'packed', 'dispatched', 'delivered', 'part_paid', 'refunded')
  ) then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;

  select count(*) into v_uses
  from public.coupon_redemptions r
  where r.coupon_id = v_coupon.id and r.status in ('reserved', 'redeemed');
  if v_uses >= v_coupon.max_redemptions then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;
  if coalesce(p_mobile, '') <> '' then
    select count(*) into v_mobile_uses
    from public.coupon_redemptions r
    where r.coupon_id = v_coupon.id
      and r.mobile_e164 = p_mobile
      and r.status in ('reserved', 'redeemed');
    if v_mobile_uses >= v_coupon.max_per_mobile then
      return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
    end if;
  end if;

  if v_coupon.kind = 'percent' then
    v_discount := ((v_eligible::bigint * v_coupon.percent_bps) / 10000)::int;
    v_discount := least(v_discount, v_coupon.max_discount_paise, v_eligible);
  else
    v_discount := least(v_coupon.flat_paise, v_eligible);
  end if;

  v_alloc := app.allocate_paise(v_totals, v_discount);
  for v_line in select value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_i := v_i + 1;
    v_net := (v_line ->> 'line_total')::int - v_alloc[v_i];
    v_taxes := v_taxes || ((v_net::bigint * (v_line ->> 'gst_rate_bps')::int) / (10000 + (v_line ->> 'gst_rate_bps')::int))::int;
  end loop;

  v_shipping := case
    when (p_subtotal - v_discount) >= v_settings.free_shipping_above_paise then 0
    else v_settings.shipping_flat_paise
  end;

  return jsonb_build_object(
    'ok', true,
    'coupon_id', v_coupon.id,
    'code', v_coupon.code,
    'discount_paise', v_discount,
    'shipping_paise', v_shipping,
    'new_total_paise', p_subtotal - v_discount + v_shipping,
    'allocations', to_jsonb(v_alloc),
    'taxes', to_jsonb(v_taxes),
    'message', ''
  );
end;
$$;

revoke all on function app.coupon_quote(text, text, int, jsonb, boolean) from public;
grant execute on function app.coupon_quote(text, text, int, jsonb, boolean) to service_role;

create function app.release_coupon_use(p_order uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.coupon_redemptions
  set status = 'released'
  where order_id = p_order and status = 'reserved';
end;
$$;
revoke all on function app.release_coupon_use(uuid) from public;
grant execute on function app.release_coupon_use(uuid) to service_role;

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
  v_product_name text;
  v_subtotal int := 0;
  v_contact uuid;
  v_order uuid;
  v_order_no text;
  v_token text;
  v_not_sellable text[] := '{}';
  v_out text[] := '{}';
  v_changed jsonb := '[]'::jsonb;
  v_count int := 0;
  v_priced jsonb := '[]'::jsonb;
  v_quote jsonb;
  v_discount int := 0;
  v_shipping int := 0;
  v_i int := 0;
  v_line jsonb;
  v_alloc int;
  v_tax int;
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
    select pr.name into v_product_name from public.products pr where pr.id = v_variant.product_id;
    v_subtotal := v_subtotal + v_variant.price_paise * v_qty;
    v_priced := v_priced || jsonb_build_array(jsonb_build_object(
      'sku', v_sku,
      'qty', v_qty,
      'variant_id', v_variant.id,
      'product_id', v_variant.product_id,
      'line_total', v_variant.price_paise * v_qty,
      'gst_rate_bps', v_variant.gst_rate_bps,
      'hsn_code', v_variant.hsn_code,
      'unit_price_paise', v_variant.price_paise,
      'name', v_product_name || coalesce(' ' || v_variant.variant_label, '')
    ));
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

  -- A client-sent discount_paise is never read.
  v_quote := app.coupon_quote(
    p ->> 'coupon_code',
    p #>> '{contact,mobile}',
    v_subtotal,
    v_priced,
    true
  );
  if coalesce((v_quote ->> 'ok')::boolean, false) is not true then
    return v_quote;
  end if;
  v_discount := (v_quote ->> 'discount_paise')::int;
  v_shipping := (v_quote ->> 'shipping_paise')::int;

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
    subtotal_paise, discount_paise, shipping_paise, total_paise,
    coupon_id, coupon_code, utm, expires_at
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
    v_subtotal, v_discount, v_shipping, v_subtotal - v_discount + v_shipping,
    nullif(v_quote ->> 'coupon_id', '')::uuid,
    nullif(v_quote ->> 'code', ''),
    coalesce(p -> 'utm', '{}'::jsonb),
    now() + make_interval(mins => v_settings.payment_window_minutes)
  )
  returning id, order_no, public_token into v_order, v_order_no, v_token;

  for v_line in select value from jsonb_array_elements(v_priced) loop
    v_i := v_i + 1;
    v_alloc := coalesce((v_quote -> 'allocations' ->> (v_i - 1))::int, 0);
    v_tax := coalesce((v_quote -> 'taxes' ->> (v_i - 1))::int, 0);
    insert into public.order_items (
      order_id, variant_id, sku, name, unit_price_paise, gst_rate_bps, hsn_code, qty,
      line_total_paise, discount_paise, tax_paise
    ) values (
      v_order,
      (v_line ->> 'variant_id')::uuid,
      v_line ->> 'sku',
      v_line ->> 'name',
      (v_line ->> 'unit_price_paise')::int,
      (v_line ->> 'gst_rate_bps')::int,
      v_line ->> 'hsn_code',
      (v_line ->> 'qty')::int,
      (v_line ->> 'line_total')::int,
      v_alloc,
      v_tax
    );
  end loop;

  if v_quote ? 'coupon_id' then
    insert into public.coupon_redemptions (coupon_id, order_id, contact_id, mobile_e164, discount_paise, status)
    values (
      (v_quote ->> 'coupon_id')::uuid,
      v_order,
      v_contact,
      p #>> '{contact,mobile}',
      v_discount,
      'reserved'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order,
    'order_no', v_order_no,
    'public_token', v_token,
    'total_paise', v_subtotal - v_discount + v_shipping,
    'discount_paise', v_discount,
    'shipping_paise', v_shipping,
    'expires_at', (select o.expires_at from public.orders o where o.id = v_order)
  );
end;
$$;

create or replace function public.coupon_preview(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.shop_settings%rowtype;
  v_item jsonb;
  v_variant public.product_variants%rowtype;
  v_qty int;
  v_subtotal int := 0;
  v_lines jsonb := '[]'::jsonb;
  v_count int := 0;
begin
  select * into v_settings from public.shop_settings where id = 1;
  if jsonb_typeof(p -> 'items') <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;
  for v_item in select value from jsonb_array_elements(p -> 'items') loop
    v_count := v_count + 1;
    v_qty := (v_item ->> 'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > v_settings.max_qty_per_line or v_count > 10 then
      return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
    end if;
    select * into v_variant from public.product_variants where sku = v_item ->> 'sku';
    if not found
       or v_variant.archived_at is not null
       or v_variant.price_paise is null
       or v_variant.gst_rate_bps is null
       or v_variant.status in ('coming_soon', 'enquire_only', 'sold_out')
       or exists (
         select 1 from public.products pr
         where pr.id = v_variant.product_id
           and (pr.archived_at is not null or pr.is_published is not true)
       ) then
      return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
    end if;
    v_subtotal := v_subtotal + v_variant.price_paise * v_qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_variant.product_id,
      'line_total', v_variant.price_paise * v_qty,
      'gst_rate_bps', v_variant.gst_rate_bps
    ));
  end loop;
  if v_count < 1 then
    return jsonb_build_object('ok', false, 'error', 'unusable', 'message', app.coupon_message('unusable', 0));
  end if;
  return app.coupon_quote(p ->> 'coupon_code', p ->> 'mobile', v_subtotal, v_lines, false);
end;
$$;

revoke all on function public.coupon_preview(jsonb) from public, anon, authenticated;
grant execute on function public.coupon_preview(jsonb) to service_role;

create or replace function public.expire_unpaid_orders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  with gone as (
    update public.orders
    set status = 'expired'
    where status in ('pending_payment', 'payment_failed')
      and channel not in ('quote', 'manual')
      and expires_at is not null
      and expires_at < now()
    returning id
  ), released as (
    update public.coupon_redemptions r
    set status = 'released'
    from gone
    where r.order_id = gone.id and r.status = 'reserved'
    returning r.id
  )
  select count(*)::int into v_count from gone;
  return v_count;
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

  update public.coupon_redemptions
  set status = 'redeemed'
  where order_id = v_order.id and status = 'reserved';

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
  perform app.release_coupon_use(v_order.id);
  insert into public.order_events (order_id, kind, body, visible_to_customer)
  values (v_order.id, 'payment', 'failed', true);
  return jsonb_build_object('ok', true);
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
  if found then
    perform app.release_coupon_use(p_order);
  end if;
  insert into public.order_events (order_id, kind, body)
  values (p_order, 'system', left(coalesce(p_reason, 'cancelled'), 1000));
end;
$$;

create or replace function public.order_public_view(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  select * into v_order from public.orders where public_token = p_token;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'order_no', v_order.order_no,
    'status', v_order.status,
    'channel', v_order.channel,
    'created_at', v_order.created_at,
    'paid_at', v_order.paid_at,
    'packed_at', v_order.packed_at,
    'dispatched_at', v_order.dispatched_at,
    'delivered_at', v_order.delivered_at,
    'subtotal_paise', v_order.subtotal_paise,
    'discount_paise', v_order.discount_paise,
    'coupon_code', v_order.coupon_code,
    'shipping_paise', v_order.shipping_paise,
    'total_paise', v_order.total_paise,
    'paid_paise', v_order.amount_paid_paise,
    'balance_paise', greatest(v_order.total_paise - v_order.amount_paid_paise, 0),
    'courier', v_order.courier,
    'tracking_no', v_order.tracking_no,
    'ship_city', v_order.ship_city,
    'ship_pincode', v_order.ship_pincode,
    'quote_no', (select q.quote_no from public.quotes q where q.id = v_order.quote_id),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', i.name, 'qty', i.qty, 'line_total_paise', i.line_total_paise, 'discount_paise', i.discount_paise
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

-- Staff may read. Owner and marketing write drafts. A large code needs the owner to go live.
create function app.guard_coupon()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uses int;
begin
  new.code := upper(btrim(new.code));
  if tg_op = 'INSERT' and new.created_by is null then
    new.created_by := (select auth.uid());
  end if;

  if tg_op = 'UPDATE' and old.status <> 'draft' then
    if new.code is distinct from old.code
       or new.campaign is distinct from old.campaign
       or new.notes is distinct from old.notes
       or new.kind is distinct from old.kind
       or new.percent_bps is distinct from old.percent_bps
       or new.flat_paise is distinct from old.flat_paise
       or new.max_discount_paise is distinct from old.max_discount_paise
       or new.min_order_paise is distinct from old.min_order_paise
       or new.starts_at is distinct from old.starts_at
       or new.max_per_mobile is distinct from old.max_per_mobile
       or new.applies_to is distinct from old.applies_to
       or new.first_order_only is distinct from old.first_order_only
       or new.created_by is distinct from old.created_by
    then
      raise exception 'An active code can only change its end date or its use limit' using errcode = '23514';
    end if;
    select count(*) into v_uses
    from public.coupon_redemptions r
    where r.coupon_id = new.id and r.status in ('reserved', 'redeemed');
    if new.max_redemptions < v_uses then
      raise exception 'The use limit cannot go below the uses already taken' using errcode = '23514';
    end if;
  end if;

  if app.is_api_user()
     and new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active')
  then
    if not app.has_role('owner', 'marketing') then
      raise exception 'You cannot activate this code' using errcode = '42501';
    end if;
    if (
      (new.kind = 'percent' and new.percent_bps > 1500)
      or (new.kind = 'flat' and coalesce(new.flat_paise, 0) > 200000)
      or new.max_redemptions > 500
    ) and not app.has_role('owner') then
      raise exception 'The owner activates a discount this large' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger coupons_guard before insert or update on public.coupons
  for each row execute function app.guard_coupon();

alter table public.coupons enable row level security;
alter table public.coupon_products enable row level security;
alter table public.coupon_redemptions enable row level security;

revoke all on public.coupons, public.coupon_products, public.coupon_redemptions from anon, authenticated;
grant select, insert, update on public.coupons to authenticated;
grant select, insert, delete on public.coupon_products to authenticated;
grant select on public.coupon_redemptions to authenticated;
grant select, insert, update, delete on public.coupons, public.coupon_products, public.coupon_redemptions to service_role;

create policy "coupons: staff read" on public.coupons
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "coupons: marketing write" on public.coupons
  for insert to authenticated
  with check ((select app.has_role('owner', 'marketing')));
create policy "coupons: marketing update" on public.coupons
  for update to authenticated
  using ((select app.has_role('owner', 'marketing')))
  with check ((select app.has_role('owner', 'marketing')));

create policy "coupon products: staff read" on public.coupon_products
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "coupon products: marketing write" on public.coupon_products
  for insert to authenticated
  with check ((select app.has_role('owner', 'marketing')));
create policy "coupon products: marketing delete" on public.coupon_products
  for delete to authenticated
  using ((select app.has_role('owner', 'marketing')));

create policy "redemptions: staff read" on public.coupon_redemptions
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'marketing', 'support')));

create function public.admin_coupon_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.has_role('owner', 'operations', 'marketing', 'support') then
    raise exception 'You cannot view coupons' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.ends_at)
    from (
      select
        c.id, c.code, c.campaign, c.status, c.kind, c.percent_bps, c.flat_paise,
        c.max_discount_paise, c.min_order_paise, c.starts_at, c.ends_at,
        c.max_redemptions, c.max_per_mobile, c.applies_to, c.first_order_only, c.notes,
        (select count(*)::int from public.coupon_redemptions r
          where r.coupon_id = c.id and r.status = 'redeemed') as redeemed,
        (select count(*)::int from public.coupon_redemptions r
          where r.coupon_id = c.id and r.status in ('reserved', 'redeemed')) as taken,
        (select coalesce(sum(o.total_paise), 0)::int
          from public.coupon_redemptions r
          join public.orders o on o.id = r.order_id
          where r.coupon_id = c.id and r.status = 'redeemed') as revenue_paise,
        (select coalesce(sum(r.discount_paise), 0)::int
          from public.coupon_redemptions r
          where r.coupon_id = c.id and r.status = 'redeemed') as discount_given_paise,
        greatest(ceil(extract(epoch from (c.ends_at - now())) / 86400)::int, 0) as ends_in_days
      from public.coupons c
    ) x
  ), '[]'::jsonb);
end;
$$;

create function public.admin_coupon_detail(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_coupon public.coupons%rowtype;
begin
  if not app.has_role('owner', 'operations', 'marketing', 'support') then
    raise exception 'You cannot view coupons' using errcode = '42501';
  end if;
  select * into v_coupon from public.coupons where id = p_id;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'coupon', to_jsonb(v_coupon),
    'products', (
      select coalesce(jsonb_agg(cp.product_id), '[]'::jsonb)
      from public.coupon_products cp where cp.coupon_id = p_id
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'order_no', o.order_no,
        'created_at', o.created_at,
        'total_paise', o.total_paise,
        'discount_paise', o.discount_paise,
        'status', o.status
      ) order by o.created_at desc), '[]'::jsonb)
      from public.coupon_redemptions r
      join public.orders o on o.id = r.order_id
      where r.coupon_id = p_id and r.status in ('reserved', 'redeemed')
    ),
    'by_source', (
      select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'uses', s.uses) order by s.uses desc), '[]'::jsonb)
      from (
        select coalesce(nullif(o.utm ->> 'utm_source', ''), '(none)') as source, count(*)::int as uses
        from public.coupon_redemptions r
        join public.orders o on o.id = r.order_id
        where r.coupon_id = p_id and r.status = 'redeemed'
        group by 1
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_coupon_list() from public, anon;
revoke all on function public.admin_coupon_detail(uuid) from public, anon;
grant execute on function public.admin_coupon_list() to authenticated, service_role;
grant execute on function public.admin_coupon_detail(uuid) to authenticated, service_role;

create or replace function public.admin_todo_counts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hours int;
  v_pack int;
  v_ship int;
  v_out jsonb := '{}'::jsonb;
begin
  if app.current_admin_role() is null then
    raise exception 'You cannot view the staff home' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  select s.lead_response_hours, s.pack_sla_hours, s.ship_sla_hours
  into v_hours, v_pack, v_ship
  from public.shop_settings s where s.id = 1;

  if app.has_role('owner', 'operations', 'marketing', 'support') then
    v_out := v_out || jsonb_build_object(
      'leads_new_overdue', (
        select count(*)::int from public.leads l
        where l.status = 'new' and l.created_at < now() - make_interval(hours => v_hours)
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
        where l.status = 'new' and l.owner_id is null and l.created_at < now() - interval '2 hours'
      ),
      'alerts_failed_24h', (
        select count(*)::int from public.lead_alerts a
        where a.status in ('failed', 'throttled') and a.created_at > now() - interval '24 hours'
      ),
      'quotes_expiring_7d', (
        select count(*)::int from public.quotes q
        where q.status = 'sent' and q.valid_until <= (now() at time zone 'Asia/Kolkata')::date + 7
      ),
      'to_pack', (
        select count(*)::int from public.orders o
        where o.status = 'paid'
           or (o.status = 'part_paid' and o.channel <> 'web' and o.dispatch_after = 'advance')
      ),
      'pack_overdue', (
        select count(*)::int from public.orders o
        where (o.status = 'paid' or (o.status = 'part_paid' and o.channel <> 'web' and o.dispatch_after = 'advance'))
          and coalesce(o.paid_at, o.created_at) < now() - make_interval(hours => v_pack)
      ),
      'to_ship', (select count(*)::int from public.orders o where o.status = 'packed'),
      'ship_overdue', (
        select count(*)::int from public.orders o
        where o.status = 'packed' and o.packed_at < now() - make_interval(hours => v_ship)
      ),
      'dealer_followups_due', (
        select count(*)::int from public.dealer_profiles d
        where d.next_follow_up_on <= (now() at time zone 'Asia/Kolkata')::date
          and d.status <> 'terminated'
      ),
      'dealer_documents_expiring', (
        select count(*)::int from (
          select d.organisation_id from public.dealer_documents doc
          join public.dealer_profiles d on d.organisation_id = doc.organisation_id
          where doc.expires_on is not null
            and doc.expires_on <= (now() at time zone 'Asia/Kolkata')::date + 30
            and d.status <> 'terminated'
          union
          select d.organisation_id from public.dealer_profiles d
          where d.agreement_end is not null
            and d.agreement_end <= (now() at time zone 'Asia/Kolkata')::date + 30
            and d.status <> 'terminated'
        ) due
      )
    );
  end if;
  if app.has_role('owner', 'operations', 'support') then
    v_out := v_out || jsonb_build_object(
      'low_stock', (
        select count(*)::int from public.product_variants v
        where v.stock_qty <= v.low_stock_at and v.status not in ('coming_soon', 'enquire_only')
      ),
      'out_of_stock', (
        select count(*)::int from public.product_variants v
        where v.stock_qty = 0 and v.status in ('in_stock', 'low_stock')
      ),
      'oversold', (
        select count(distinct e.order_id)::int from public.order_events e
        where e.kind = 'system' and e.body = 'oversold'
          and not exists (
            select 1 from public.order_events n
            where n.order_id = e.order_id and n.kind = 'note' and n.created_at >= e.created_at
          )
      )
    );
  end if;
  if app.has_role('owner', 'operations', 'marketing') then
    v_out := v_out || jsonb_build_object(
      'products_missing_photos', (
        select count(*)::int from public.products p
        where p.archived_at is null
          and not exists (
            select 1 from public.product_media m
            where m.product_id = p.id and m.role = 'main' and m.variant_id is null
          )
      ),
      'distributor_leads_unconverted', (
        select count(*)::int from public.leads l
        where l.type in ('distributor', 'partner')
          and l.status not in ('qualified', 'won', 'lost', 'spam')
          and l.created_at < now() - interval '7 days'
          and not exists (select 1 from public.dealer_profiles d where d.source_lead_id = l.id)
      )
    );
  end if;
  if app.has_role('owner', 'marketing') then
    v_out := v_out || jsonb_build_object(
      'coupons_ending_2d', (
        select count(*)::int from public.coupons c
        where c.status = 'active'
          and c.ends_at > now()
          and c.ends_at <= now() + interval '2 days'
      ),
      'coupons_90_used', (
        select count(*)::int from public.coupons c
        where c.status in ('active', 'paused')
          and (
            select count(*) from public.coupon_redemptions r
            where r.coupon_id = c.id and r.status in ('reserved', 'redeemed')
          ) * 10 >= c.max_redemptions * 9
      )
    );
  end if;
  if app.has_role('owner') then
    v_out := v_out || jsonb_build_object(
      'variants_missing_tax', (
        select count(*)::int from public.product_variants v
        where v.archived_at is null and (v.gst_rate_bps is null or v.hsn_code is null)
      ),
      'products_draft_ready', (
        select count(*)::int from public.products p
        where p.is_published is not true
          and p.archived_at is null
          and app.product_publish_missing(p.id) is null
      ),
      'data_requests_open', (
        select count(*)::int from public.data_requests d
        where d.status in ('open', 'verifying_identity', 'in_progress')
      ),
      'data_requests_due_7d', (
        select count(*)::int from public.data_requests d
        where d.status in ('open', 'verifying_identity', 'in_progress')
          and d.due_at > now() and d.due_at <= now() + interval '7 days'
      ),
      'data_requests_overdue', (
        select count(*)::int from public.data_requests d
        where d.status in ('open', 'verifying_identity', 'in_progress') and d.due_at < now()
      ),
      'quotes_pending_approval', (select count(*)::int from public.quotes q where q.status = 'pending_approval'),
      'payments_to_verify', (
        select count(*)::int from public.payments p where p.status in ('reported', 'pending_verification')
      ),
      'refunds_requested', (
        select count(*)::int from public.refunds r where r.status = 'requested'
      )
    );
  end if;
  return v_out;
end;
$$;
