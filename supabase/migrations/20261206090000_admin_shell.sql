-- Admin shell: shop settings, stock ledger, order timeline, and the
-- staff RPCs the home and inventory screens call.
-- Later prompts add columns and todo keys. They should not invent a second ledger.

-- ---------------------------------------------------------------------------
-- Shop settings: one row, so business rules do not need a developer.
-- ---------------------------------------------------------------------------
create table public.shop_settings (
  id                   int primary key default 1 check (id = 1),
  low_stock_default    int not null default 2 check (low_stock_default between 0 and 10000),
  lead_response_hours  int not null default 24 check (lead_response_hours between 1 and 168),
  pack_sla_hours       int not null default 24 check (pack_sla_hours between 1 and 168),
  updated_at           timestamptz not null default now()
);

create trigger shop_settings_touch before update on public.shop_settings
  for each row execute function app.touch_updated_at();

insert into public.shop_settings (id) values (1);

create trigger shop_settings_audit after insert or update or delete on public.shop_settings
  for each row execute function app.audit_row();

alter table public.shop_settings enable row level security;
revoke all on public.shop_settings from public, anon, authenticated;
grant select, update on public.shop_settings to authenticated;
grant select, update on public.shop_settings to service_role;

create policy "shop_settings: owner and operations and support read" on public.shop_settings
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'support')));

create policy "shop_settings: owner updates" on public.shop_settings
  for update to authenticated
  using ((select app.has_role('owner')))
  with check ((select app.has_role('owner')));

-- ---------------------------------------------------------------------------
-- Stock ledger. product_variants.stock_qty moves only inside app.adjust_stock.
-- ---------------------------------------------------------------------------
create table public.stock_movements (
  id         bigserial primary key,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  delta      int not null check (delta <> 0),
  reason     text not null check (reason in (
    'opening', 'manual_adjust', 'received', 'sale', 'cancel_restock', 'return', 'damage', 'correction'
  )),
  order_id   uuid references public.orders (id) on delete restrict,
  note       text check (note is null or length(note) <= 500),
  actor_id   uuid references public.admin_users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_movements_variant_idx on public.stock_movements (variant_id, created_at desc);

create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function app.block_change();
create trigger stock_movements_no_truncate before truncate on public.stock_movements
  for each statement execute function app.block_change();

alter table public.stock_movements enable row level security;
revoke all on public.stock_movements from public, anon, authenticated;
grant select on public.stock_movements to authenticated;
grant select on public.stock_movements to service_role;
revoke all on sequence public.stock_movements_id_seq from public, anon, authenticated;
grant usage, select on sequence public.stock_movements_id_seq to service_role;

create policy "stock_movements: owner operations support read" on public.stock_movements
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'support')));

-- Column grant so a direct stock write is stopped by the trigger, not by a missing privilege.
grant update (stock_qty) on public.product_variants to service_role;

create function app.guard_stock_qty()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.stock_qty is distinct from old.stock_qty
     and coalesce(current_setting('app.stock_change', true), '') is distinct from 'on' then
    raise exception 'Stock changes go through the inventory screen' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.guard_stock_qty() from public, anon, authenticated;
grant execute on function app.guard_stock_qty() to service_role;

create trigger product_variants_guard_stock before update on public.product_variants
  for each row execute function app.guard_stock_qty();

create function app.adjust_stock(
  p_variant uuid,
  p_delta int,
  p_reason text,
  p_order uuid,
  p_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qty     int;
  v_next    int;
  v_applied int;
  v_ok      boolean := true;
begin
  if p_delta is null or p_delta = 0 then
    raise exception 'Stock change cannot be zero' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in (
    'opening', 'manual_adjust', 'received', 'sale', 'cancel_restock', 'return', 'damage', 'correction'
  ) then
    raise exception 'Unknown stock reason' using errcode = '42501';
  end if;
  if p_note is not null and length(p_note) > 500 then
    raise exception 'Stock note must be 500 characters or fewer' using errcode = '42501';
  end if;

  select v.stock_qty into v_qty
  from public.product_variants v
  where v.id = p_variant
  for update;
  if not found then
    raise exception 'Unknown variant' using errcode = '42501';
  end if;

  v_next := v_qty + p_delta;
  v_applied := p_delta;
  if v_next < 0 then
    if p_reason = 'sale' then
      if v_qty = 0 then
        return false;
      end if;
      v_applied := -v_qty;
      v_next := 0;
      v_ok := false;
    else
      raise exception 'Not enough stock for that change' using errcode = '42501';
    end if;
  end if;

  perform set_config('app.stock_change', 'on', true);
  update public.product_variants
  set stock_qty = v_next
  where id = p_variant;
  perform set_config('app.stock_change', 'off', true);

  insert into public.stock_movements (variant_id, delta, reason, order_id, note, actor_id)
  values (p_variant, v_applied, p_reason, p_order, nullif(btrim(p_note), ''), (select auth.uid()));

  return v_ok;
end;
$$;
revoke all on function app.adjust_stock(uuid, int, text, uuid, text) from public, anon, authenticated;
grant execute on function app.adjust_stock(uuid, int, text, uuid, text) to service_role;

-- Opening balances so the ledger matches stock from day one.
insert into public.stock_movements (variant_id, delta, reason, note)
select id, stock_qty, 'opening', 'Opening balance at ledger start'
from public.product_variants
where stock_qty > 0;

-- ---------------------------------------------------------------------------
-- Order timeline. Empty until later prompts create orders through the desk.
-- ---------------------------------------------------------------------------
create table public.order_events (
  id                  bigserial primary key,
  order_id            uuid not null references public.orders (id) on delete restrict,
  kind                text not null check (kind in (
    'status_change', 'note', 'customer_note', 'system', 'payment', 'accounting'
  )),
  from_status         public.order_status,
  to_status           public.order_status,
  body                text check (body is null or length(body) <= 1000),
  visible_to_customer boolean not null default false,
  actor_id            uuid references public.admin_users (id) on delete set null,
  created_at          timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);

create trigger order_events_append_only before update or delete on public.order_events
  for each row execute function app.block_change();
create trigger order_events_no_truncate before truncate on public.order_events
  for each statement execute function app.block_change();

alter table public.order_events enable row level security;
revoke all on public.order_events from public, anon, authenticated;
grant select on public.order_events to authenticated;
grant select on public.order_events to service_role;
revoke all on sequence public.order_events_id_seq from public, anon, authenticated;
grant usage, select on sequence public.order_events_id_seq to service_role;

create policy "order_events: owner operations support read" on public.order_events
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'support')));

create function app.record_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is not distinct from new.status then
    return new;
  end if;
  insert into public.order_events (order_id, kind, from_status, to_status, actor_id)
  values (new.id, 'status_change', old.status, new.status, (select auth.uid()));
  return new;
end;
$$;
revoke all on function app.record_order_status() from public, anon, authenticated;
grant execute on function app.record_order_status() to service_role;

create trigger orders_record_status after update of status on public.orders
  for each row execute function app.record_order_status();

-- ---------------------------------------------------------------------------
-- Staff RPCs. Each checks the role and stamps app.actor_id for the audit log.
-- ---------------------------------------------------------------------------
create function public.admin_adjust_stock(p_sku text, p_delta int, p_reason text, p_note text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not app.has_role('owner', 'operations') then
    raise exception 'Only the owner or operations can change stock' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('received', 'manual_adjust', 'damage', 'correction', 'return') then
    raise exception 'That reason is not available on the inventory screen' using errcode = '42501';
  end if;
  if p_reason in ('manual_adjust', 'damage', 'correction') and nullif(btrim(p_note), '') is null then
    raise exception 'A note is required for this stock reason' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  select v.id into v_id from public.product_variants v where v.sku = p_sku;
  if v_id is null then
    raise exception 'No variant with that SKU' using errcode = '42501';
  end if;
  return app.adjust_stock(v_id, p_delta, p_reason, null, p_note);
end;
$$;

create function public.admin_set_low_stock(p_sku text, p_level int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.has_role('owner', 'operations') then
    raise exception 'Only the owner or operations can set the low-stock level' using errcode = '42501';
  end if;
  if p_level is null or p_level < 0 or p_level > 10000 then
    raise exception 'Low-stock level must be between 0 and 10000' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  update public.product_variants
  set low_stock_at = p_level
  where sku = p_sku;
  if not found then
    raise exception 'No variant with that SKU' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_inventory()
returns table (
  product_name  text,
  variant_label text,
  sku           text,
  stock_qty     int,
  low_stock_at  int,
  status        public.stock_status,
  last_at       timestamptz,
  last_reason   text,
  last_actor    text,
  ledger_sum    int
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view inventory' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  return query
  select
    p.name,
    v.variant_label,
    v.sku,
    v.stock_qty,
    v.low_stock_at,
    v.status,
    m.created_at,
    m.reason,
    a.full_name,
    coalesce((select sum(sm.delta)::int from public.stock_movements sm where sm.variant_id = v.id), 0)
  from public.product_variants v
  join public.products p on p.id = v.product_id
  left join lateral (
    select sm.created_at, sm.reason, sm.actor_id
    from public.stock_movements sm
    where sm.variant_id = v.id
    order by sm.created_at desc
    limit 1
  ) m on true
  left join public.admin_users a on a.id = m.actor_id
  order by p.sort_order, v.sort_order, v.sku;
end;
$$;

create function public.admin_stock_history(p_sku text, p_limit int default 50, p_offset int default 0)
returns table (
  id         bigint,
  created_at timestamptz,
  delta      int,
  reason     text,
  note       text,
  actor_name text,
  order_no   text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view stock history' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 or p_offset is null or p_offset < 0 then
    raise exception 'History page size is out of range' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  return query
  select m.id, m.created_at, m.delta, m.reason, m.note, a.full_name, o.order_no
  from public.stock_movements m
  join public.product_variants v on v.id = m.variant_id
  left join public.admin_users a on a.id = m.actor_id
  left join public.orders o on o.id = m.order_id
  where v.sku = p_sku
  order by m.created_at desc, m.id desc
  limit p_limit
  offset p_offset;
end;
$$;

create function public.admin_todo_counts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hours  int;
  v_leads  jsonb;
  v_stock  jsonb;
  v_alerts jsonb;
  v_out    jsonb := '{}'::jsonb;
begin
  if app.current_admin_role() is null then
    raise exception 'You cannot view the staff home' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  select s.lead_response_hours into v_hours from public.shop_settings s where s.id = 1;

  v_leads := jsonb_build_object(
    'leads_new_overdue', (
      select count(*)::int
      from public.leads l
      where l.status = 'new'
        and l.status <> 'spam'
        and l.created_at < now() - make_interval(hours => v_hours)
    ),
    'leads_privacy_open', (
      select count(*)::int
      from public.leads l
      where l.type = 'privacy'
        and l.status in ('new', 'contacted')
    )
  );

  v_stock := jsonb_build_object(
    'low_stock', (
      select count(*)::int
      from public.product_variants v
      where v.stock_qty <= v.low_stock_at
        and v.status not in ('coming_soon', 'enquire_only')
    ),
    'out_of_stock', (
      select count(*)::int
      from public.product_variants v
      where v.stock_qty = 0
        and v.status in ('in_stock', 'low_stock')
    )
  );

  v_alerts := jsonb_build_object(
    'alerts_failed_24h', (
      select count(*)::int
      from public.lead_alerts a
      where a.status in ('failed', 'throttled')
        and a.created_at > now() - interval '24 hours'
    )
  );

  if app.has_role('owner', 'operations', 'marketing', 'support') then
    v_out := v_out || v_leads;
  end if;
  if app.has_role('owner', 'operations', 'support') then
    v_out := v_out || v_stock;
  end if;
  if app.has_role('owner', 'operations') then
    v_out := v_out || v_alerts;
  end if;
  return v_out;
end;
$$;

create function public.admin_update_shop_settings(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_low  int;
  v_lead int;
  v_pack int;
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
  if v_low is null and v_lead is null and v_pack is null then
    raise exception 'Nothing to update' using errcode = '42501';
  end if;

  update public.shop_settings
  set low_stock_default = coalesce(v_low, low_stock_default),
      lead_response_hours = coalesce(v_lead, lead_response_hours),
      pack_sla_hours = coalesce(v_pack, pack_sla_hours)
  where id = 1;
end;
$$;

revoke all on function public.admin_adjust_stock(text, int, text, text) from public, anon, authenticated;
revoke all on function public.admin_set_low_stock(text, int) from public, anon, authenticated;
revoke all on function public.admin_inventory() from public, anon, authenticated;
revoke all on function public.admin_stock_history(text, int, int) from public, anon, authenticated;
revoke all on function public.admin_todo_counts() from public, anon, authenticated;
revoke all on function public.admin_update_shop_settings(jsonb) from public, anon, authenticated;

grant execute on function public.admin_adjust_stock(text, int, text, text) to authenticated, service_role;
grant execute on function public.admin_set_low_stock(text, int) to authenticated, service_role;
grant execute on function public.admin_inventory() to authenticated, service_role;
grant execute on function public.admin_stock_history(text, int, int) to authenticated, service_role;
grant execute on function public.admin_todo_counts() to authenticated, service_role;
grant execute on function public.admin_update_shop_settings(jsonb) to authenticated, service_role;
