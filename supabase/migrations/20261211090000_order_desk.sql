-- Order desk. Stock stays on the payment path. Dispatch moves none.
-- Cancel restocks catalogue lines that were sold. Refunds are a staff record.

alter table public.shop_settings
  add column eway_bill_threshold_paise int not null default 5000000 check (eway_bill_threshold_paise >= 0),
  add column ship_sla_hours int not null default 24 check (ship_sla_hours between 1 and 168),
  add column manual_order_max_paise int not null default 100000000 check (manual_order_max_paise >= 0);

create table public.cancel_reasons (
  id smallserial primary key,
  label text not null unique check (length(btrim(label)) between 1 and 60),
  is_active boolean not null default true,
  sort_order int not null default 0
);
create table public.refund_reasons (
  id smallserial primary key,
  label text not null unique check (length(btrim(label)) between 1 and 60),
  is_active boolean not null default true,
  sort_order int not null default 0
);
insert into public.cancel_reasons (label, sort_order) values
  ('Customer cancelled', 1),
  ('Duplicate order', 2),
  ('Not serviceable', 3),
  ('Payment not received', 4),
  ('Product unavailable', 5);
insert into public.refund_reasons (label, sort_order) values
  ('Customer cancelled before dispatch', 1),
  ('Damaged in transit', 2),
  ('Product defect', 3),
  ('Wrong item sent', 4),
  ('Duplicate payment', 5),
  ('Goodwill', 6);

alter table public.cancel_reasons enable row level security;
alter table public.refund_reasons enable row level security;
revoke all on public.cancel_reasons, public.refund_reasons from anon, authenticated;
grant select on public.cancel_reasons, public.refund_reasons to authenticated, service_role;
create policy "cancel_reasons: staff read" on public.cancel_reasons
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));
create policy "refund_reasons: staff read" on public.refund_reasons
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));

alter table public.orders
  add column eway_bill_no text check (eway_bill_no is null or eway_bill_no ~ '^[0-9]{12}$'),
  add column packed_at timestamptz,
  add column dispatched_at timestamptz,
  add column delivered_at timestamptz,
  add column cancelled_at timestamptz,
  add column cancel_reason_id smallint references public.cancel_reasons (id),
  add column cancel_note text check (cancel_note is null or length(cancel_note) <= 500),
  add column created_by uuid references public.admin_users (id);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  payment_id uuid not null references public.payments (id) on delete restrict,
  amount_paise int not null check (amount_paise > 0),
  source text not null,
  method text check (method is null or method in ('bank_transfer', 'upi_direct', 'cheque', 'demand_draft', 'cash', 'razorpay')),
  reference text check (reference is null or length(btrim(reference)) between 1 and 40),
  refunded_on date,
  reason_id smallint references public.refund_reasons (id),
  note text check (note is null or length(note) <= 500),
  proof_path text,
  razorpay_refund_id text unique,
  status text not null check (status in ('requested', 'processing', 'recorded', 'failed')),
  requested_by uuid references public.admin_users (id),
  recorded_by uuid references public.admin_users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index refunds_payment_idx on public.refunds (payment_id);
create trigger refunds_touch before update on public.refunds
  for each row execute function app.touch_updated_at();
alter table public.refunds enable row level security;
revoke all on public.refunds from anon, authenticated;
grant select on public.refunds to authenticated, service_role;
grant insert, update on public.refunds to service_role;
create policy "refunds: staff read" on public.refunds
  for select to authenticated using ((select app.has_role('owner', 'operations', 'support')));

-- A fully refunded payment is status refunded and counts as nothing still paid.
-- A partial refund keeps verified (offline) or captured (Razorpay) and subtracts refunded_paise.
alter table public.payments drop constraint payments_status_by_source;
alter table public.payments
  add constraint payments_status_by_source check (
    (source = 'razorpay' and status in ('authorized', 'captured', 'failed', 'refunded', 'partially_refunded'))
    or (source <> 'razorpay' and status in ('reported', 'pending_verification', 'verified', 'rejected', 'refunded'))
  );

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
      when p.source <> 'razorpay' and p.status = 'verified'
        then greatest(p.amount_paise - p.refunded_paise, 0)
      else 0
    end
  ), 0)::int
  from public.payments p
  where p.order_id = p_order;
$$;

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
  if new.status = 'packed' and new.packed_at is null then
    new.packed_at := now();
  end if;
  if new.status = 'dispatched' and new.dispatched_at is null then
    new.dispatched_at := now();
  end if;
  if new.status = 'delivered' and new.delivered_at is null then
    new.delivered_at := now();
  end if;
  if new.status = 'cancelled' and new.cancelled_at is null then
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;

create or replace function app.record_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;
  begin
    v_actor := nullif(current_setting('app.actor_id', true), '')::uuid;
  exception when others then
    v_actor := null;
  end;
  insert into public.order_events (order_id, kind, from_status, to_status, actor_id)
  values (new.id, 'status_change', old.status, new.status, coalesce((select auth.uid()), v_actor));
  return new;
end;
$$;

-- Staff no longer update orders from the browser. The desk RPCs run as service_role.
drop policy if exists "orders: owner and operations update" on public.orders;

create function app.payment_still_owed(p_payment uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    p.amount_paise
    - p.refunded_paise
    - coalesce((
      select sum(r.amount_paise)::int from public.refunds r
      where r.payment_id = p.id and r.status in ('requested', 'processing')
    ), 0),
    0
  )
  from public.payments p
  where p.id = p_payment
    and (
      (p.source <> 'razorpay' and p.status = 'verified')
      or (p.source = 'razorpay' and p.status in ('captured', 'partially_refunded'))
    );
$$;
revoke all on function app.payment_still_owed(uuid) from public, anon, authenticated;
grant execute on function app.payment_still_owed(uuid) to service_role;

create function app.restock_cancelled_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line record;
begin
  if not exists (
    select 1 from public.stock_movements m
    where m.order_id = p_order and m.reason = 'sale'
  ) then
    return;
  end if;
  for v_line in
    select i.id, i.variant_id, i.qty
    from public.order_items i
    where i.order_id = p_order and i.variant_id is not null
  loop
    if exists (
      select 1 from public.stock_movements m
      where m.order_id = p_order and m.reason = 'cancel_restock' and m.note = v_line.id::text
    ) then
      continue;
    end if;
    perform app.adjust_stock(v_line.variant_id, v_line.qty, 'cancel_restock', p_order, v_line.id::text);
  end loop;
end;
$$;
revoke all on function app.restock_cancelled_order(uuid) from public, anon, authenticated;
grant execute on function app.restock_cancelled_order(uuid) to service_role;

create function app.require_order(p_order_no text)
returns public.orders
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where order_no = p_order_no;
  if not found then
    raise exception 'That order was not found' using errcode = '42501';
  end if;
  return v_order;
end;
$$;
revoke all on function app.require_order(text) from public, anon, authenticated;
grant execute on function app.require_order(text) to service_role;

create function app.refuse_bank_wait(p_order public.orders)
returns void
language plpgsql
immutable
as $$
begin
  if p_order.channel = 'web' and p_order.status in ('verifying', 'payment_failed') then
    raise exception 'Waiting for the bank' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.refuse_bank_wait(public.orders) from public, anon, authenticated;

-- Support may pack only if a future shop setting says so. See build-docs 12 D-12-03.
create function public.admin_mark_packed(p_actor uuid, p_order_no text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found then
    raise exception 'That order was not found' using errcode = '42501';
  end if;
  perform app.refuse_bank_wait(v_order);
  if v_order.channel = 'web' then
    if v_order.status is distinct from 'paid' then
      raise exception 'This web order is not ready to pack' using errcode = '42501';
    end if;
  elsif not (
    v_order.status = 'paid'
    or (v_order.status = 'part_paid' and v_order.dispatch_after = 'advance')
  ) then
    raise exception 'This order is not ready to pack' using errcode = '42501';
  end if;
  update public.orders set status = 'packed', packed_at = coalesce(packed_at, now()) where id = v_order.id;
end;
$$;

create function public.admin_mark_dispatched(
  p_actor uuid,
  p_order_no text,
  p_courier text,
  p_tracking_no text,
  p_eway_bill_no text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_threshold int;
  v_eway text := nullif(btrim(p_eway_bill_no), '');
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found or v_order.status is distinct from 'packed' then
    raise exception 'Only a packed order can be dispatched' using errcode = '42501';
  end if;
  if p_courier is null or length(btrim(p_courier)) not between 2 and 40 then
    raise exception 'Enter the courier name' using errcode = '42501';
  end if;
  if p_tracking_no is null or btrim(p_tracking_no) !~ '^[A-Za-z0-9-]{4,40}$' then
    raise exception 'Enter a tracking number' using errcode = '42501';
  end if;
  select s.eway_bill_threshold_paise into v_threshold from public.shop_settings s where s.id = 1;
  if v_order.total_paise >= v_threshold and (v_eway is null or v_eway !~ '^[0-9]{12}$') then
    raise exception 'This order needs a 12-digit e-way bill number' using errcode = '42501';
  end if;
  if v_eway is not null and v_eway !~ '^[0-9]{12}$' then
    raise exception 'The e-way bill number must be 12 digits' using errcode = '42501';
  end if;
  update public.orders
  set status = 'dispatched',
      courier = btrim(p_courier),
      tracking_no = btrim(p_tracking_no),
      eway_bill_no = v_eway,
      dispatched_at = coalesce(dispatched_at, now())
  where id = v_order.id;
end;
$$;

create function public.admin_mark_delivered(p_actor uuid, p_order_no text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found or v_order.status is distinct from 'dispatched' then
    raise exception 'Only a dispatched order can be marked delivered' using errcode = '42501';
  end if;
  update public.orders
  set status = 'delivered', delivered_at = coalesce(delivered_at, now())
  where id = v_order.id;
end;
$$;

create function public.admin_cancel_order(p_actor uuid, p_order_no text, p_reason_id int, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_total int := 0;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if v_note is not null and length(v_note) > 500 then
    raise exception 'The note must be 500 characters or fewer' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cancel_reasons r where r.id = p_reason_id and r.is_active) then
    raise exception 'Choose a cancel reason' using errcode = '42501';
  end if;
  select * into v_order from public.orders where order_no = p_order_no for update;
  if not found then
    raise exception 'That order was not found' using errcode = '42501';
  end if;
  perform app.refuse_bank_wait(v_order);
  if v_order.status not in ('pending_payment', 'payment_failed', 'part_paid', 'paid', 'packed') then
    raise exception 'This order can no longer be cancelled' using errcode = '42501';
  end if;
  perform app.restock_cancelled_order(v_order.id);
  select coalesce(sum(app.payment_still_owed(p.id)), 0)::int into v_total
  from public.payments p where p.order_id = v_order.id;
  perform set_config('app.actor_id', p_actor::text, true);
  update public.orders
  set status = 'cancelled',
      cancel_reason_id = p_reason_id,
      cancel_note = v_note,
      cancelled_at = coalesce(cancelled_at, now())
  where id = v_order.id;
  return jsonb_build_object('refundable_paise', v_total);
end;
$$;

-- A direct status update and the desk RPC both land here, so a cancel cannot skip the refund request.
create function app.open_cancel_refunds()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay record;
  v_owed int;
  v_actor uuid;
begin
  if new.status is distinct from 'cancelled' or old.status is not distinct from 'cancelled' then
    return new;
  end if;
  begin
    v_actor := nullif(current_setting('app.actor_id', true), '')::uuid;
  exception when others then
    v_actor := null;
  end;
  for v_pay in
    select * from public.payments p where p.order_id = new.id
  loop
    v_owed := coalesce(app.payment_still_owed(v_pay.id), 0);
    if v_owed > 0 then
      insert into public.refunds (order_id, payment_id, amount_paise, source, status, requested_by, reason_id)
      values (new.id, v_pay.id, v_owed, v_pay.source, 'requested', v_actor, (
        select id from public.refund_reasons where label = 'Customer cancelled before dispatch'
      ));
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function app.open_cancel_refunds() from public, anon, authenticated;
create trigger orders_open_cancel_refunds
  after update of status on public.orders
  for each row execute function app.open_cancel_refunds();

create function public.admin_request_refund(
  p_actor uuid,
  p_order_no text,
  p_payment uuid,
  p_amount int,
  p_reason_id int,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_existing uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_order from public.orders where order_no = p_order_no for update;
  select * into v_payment from public.payments where id = p_payment and order_id = v_order.id for update;
  if v_order.id is null or v_payment.id is null then
    raise exception 'That payment is not on this order' using errcode = '42501';
  end if;
  if not exists (select 1 from public.refund_reasons r where r.id = p_reason_id and r.is_active) then
    raise exception 'Choose a refund reason' using errcode = '42501';
  end if;
  select r.id into v_existing
  from public.refunds r
  where r.payment_id = v_payment.id and r.status = 'requested' and r.amount_paise = p_amount
  limit 1;
  if v_existing is not null then
    return v_existing;
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > coalesce(app.payment_still_owed(v_payment.id), 0) then
    raise exception 'That refund is more than the payment' using errcode = '42501';
  end if;
  insert into public.refunds (order_id, payment_id, amount_paise, source, status, requested_by, reason_id, note)
  values (v_order.id, v_payment.id, p_amount, v_payment.source, 'requested', p_actor, p_reason_id, v_note)
  returning id into v_existing;
  return v_existing;
end;
$$;

create function public.admin_record_refund(p_actor uuid, p_refund uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_sum int;
  v_open int;
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  select * into v_refund from public.refunds where id = p_refund for update;
  if not found or v_refund.status is distinct from 'requested' then
    raise exception 'That refund is not waiting to be recorded' using errcode = '42501';
  end if;
  select * into v_payment from public.payments where id = v_refund.payment_id for update;
  select * into v_order from public.orders where id = v_refund.order_id for update;
  if v_payment.source = 'razorpay' then
    raise exception 'Online refunds are confirmed by the bank' using errcode = '42501';
  end if;
  if v_payment.status is distinct from 'verified' then
    raise exception 'Record a refund only against a verified payment' using errcode = '42501';
  end if;
  if nullif(btrim(p ->> 'method'), '') is null
     or (p ->> 'method') not in ('bank_transfer', 'upi_direct', 'cheque', 'demand_draft', 'cash') then
    raise exception 'Choose how the refund was paid' using errcode = '42501';
  end if;
  if nullif(btrim(p ->> 'reference'), '') is null or length(btrim(p ->> 'reference')) > 40 then
    raise exception 'Enter the refund reference' using errcode = '42501';
  end if;
  if (p ->> 'refunded_on') is null then
    raise exception 'Enter the refund date' using errcode = '42501';
  end if;
  update public.payments
  set refunded_paise = refunded_paise + v_refund.amount_paise
  where id = v_payment.id
  returning * into v_payment;
  if v_payment.refunded_paise > v_payment.amount_paise then
    raise exception 'That refund is more than the payment' using errcode = '42501';
  end if;
  update public.refunds
  set status = 'recorded',
      recorded_by = p_actor,
      method = p ->> 'method',
      reference = btrim(p ->> 'reference'),
      refunded_on = (p ->> 'refunded_on')::date,
      proof_path = nullif(p ->> 'proof_path', ''),
      note = coalesce(nullif(btrim(p ->> 'note'), ''), note)
  where id = v_refund.id;
  select coalesce(sum(amount_paise), 0)::int into v_sum
  from public.refunds
  where payment_id = v_payment.id and status <> 'failed';
  if v_sum > v_payment.amount_paise then
    raise exception 'That refund is more than the payment' using errcode = '42501';
  end if;
  if v_sum >= v_payment.amount_paise then
    update public.payments set status = 'refunded' where id = v_payment.id;
  end if;
  perform set_config('app.money_change', 'on', true);
  update public.orders
  set amount_paid_paise = app.order_paid_paise(v_order.id)
  where id = v_order.id;
  select coalesce(sum(app.payment_still_owed(p.id)), 0)::int into v_open
  from public.payments p where p.order_id = v_order.id;
  if v_order.status = 'cancelled' and v_open = 0 then
    update public.orders set status = 'refunded' where id = v_order.id;
  end if;
end;
$$;

create function public.admin_prepare_online_refund(p_actor uuid, p_refund uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  select * into v_refund from public.refunds where id = p_refund for update;
  if not found or v_refund.status not in ('requested', 'processing') then
    raise exception 'That refund is not waiting' using errcode = '42501';
  end if;
  select * into v_payment from public.payments where id = v_refund.payment_id;
  select * into v_order from public.orders where id = v_refund.order_id;
  if v_payment.source is distinct from 'razorpay' or v_payment.razorpay_payment_id is null then
    raise exception 'This payment was not taken online' using errcode = '42501';
  end if;
  update public.refunds set status = 'processing' where id = v_refund.id and status = 'requested';
  return jsonb_build_object(
    'id', v_refund.id,
    'amount_paise', v_refund.amount_paise,
    'razorpay_payment_id', v_payment.razorpay_payment_id,
    'order_no', v_order.order_no,
    'razorpay_refund_id', v_refund.razorpay_refund_id
  );
end;
$$;

create function public.admin_attach_razorpay_refund(p_actor uuid, p_refund uuid, p_razorpay_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  if nullif(btrim(p_razorpay_id), '') is null then
    raise exception 'The bank did not return a refund id' using errcode = '42501';
  end if;
  update public.refunds
  set razorpay_refund_id = btrim(p_razorpay_id), status = 'requested'
  where id = p_refund and status in ('requested', 'processing');
  if not found then
    raise exception 'That refund is not waiting' using errcode = '42501';
  end if;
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
      status = case when v_sum >= amount_paise then 'refunded' else status end
  where id = v_payment.id
  returning * into v_payment;

  update public.refunds
  set status = 'recorded'
  where razorpay_refund_id = v_refund_id and status in ('requested', 'processing');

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

create function public.admin_add_order_note(
  p_actor uuid,
  p_order_no text,
  p_body text,
  p_visible boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_role public.admin_role;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);
  if v_body is null or length(v_body) > 1000 then
    raise exception 'Write a note of 1000 characters or fewer' using errcode = '42501';
  end if;
  select role into v_role from public.admin_users where id = p_actor;
  if coalesce(p_visible, false) and v_role not in ('owner', 'operations') then
    raise exception 'Only the owner or operations can show a note to the customer' using errcode = '42501';
  end if;
  v_order := app.require_order(p_order_no);
  insert into public.order_events (order_id, kind, body, visible_to_customer, actor_id)
  values (
    v_order.id,
    case when coalesce(p_visible, false) then 'customer_note' else 'note' end,
    v_body,
    coalesce(p_visible, false),
    p_actor
  );
end;
$$;

create function public.admin_create_manual_order(p_actor uuid, p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact uuid;
  v_name text;
  v_mobile text;
  v_line jsonb;
  v_variant public.product_variants%rowtype;
  v_product_name text;
  v_product_archived timestamptz;
  v_qty int;
  v_subtotal int := 0;
  v_ship int;
  v_total int;
  v_cap int;
  v_order_no text;
  v_staff text;
  v_dispatch text;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_contact := nullif(p ->> 'contact_id', '')::uuid;
  if v_contact is null then
    v_mobile := nullif(btrim(p ->> 'mobile'), '');
    v_name := nullif(btrim(p ->> 'name'), '');
    if v_mobile is null or v_mobile !~ '^\+91[6-9][0-9]{9}$' then
      raise exception 'Enter an Indian mobile number' using errcode = '42501';
    end if;
    if v_name is null or length(v_name) not between 2 and 80 then
      raise exception 'Enter the customer name' using errcode = '42501';
    end if;
    select id into v_contact from public.contacts where mobile_e164 = v_mobile;
    if v_contact is null then
      insert into public.contacts (mobile_e164, name, email)
      values (v_mobile, v_name, nullif(btrim(p ->> 'email'), ''))
      returning id into v_contact;
    end if;
  end if;
  if not exists (select 1 from public.contacts where id = v_contact) then
    raise exception 'That contact was not found' using errcode = '42501';
  end if;
  select full_name into v_staff from public.admin_users where id = p_actor;
  insert into public.consents (contact_id, purpose, granted, notice_version, source_page)
  values (v_contact, 'order_updates', true, 'verbal, recorded by ' || coalesce(v_staff, 'staff'), '/admin/orders/new');

  if nullif(p ->> 'ship_line1', '') is null or nullif(p ->> 'ship_city', '') is null
     or nullif(p ->> 'ship_state', '') is null or coalesce(p ->> 'ship_pincode', '') !~ '^[1-9][0-9]{5}$' then
    raise exception 'Enter the ship-to address' using errcode = '42501';
  end if;
  v_dispatch := coalesce(nullif(p ->> 'dispatch_after', ''), 'full_payment');
  if v_dispatch not in ('full_payment', 'advance') then
    raise exception 'Choose when this order can ship' using errcode = '42501';
  end if;
  v_ship := coalesce((p ->> 'shipping_paise')::int, 0);
  if v_ship < 0 then
    raise exception 'Shipping cannot be negative' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' or jsonb_array_length(p -> 'lines') = 0 then
    raise exception 'Add at least one catalogue line' using errcode = '42501';
  end if;

  insert into public.orders (
    contact_id, status, channel, organisation_id, ship_name, ship_line1, ship_line2,
    ship_city, ship_state, ship_pincode, subtotal_paise, shipping_paise, total_paise,
    dispatch_after, created_by
  ) values (
    v_contact, 'pending_payment', 'manual', nullif(p ->> 'organisation_id', '')::uuid,
    coalesce(nullif(btrim(p ->> 'ship_name'), ''), (select name from public.contacts where id = v_contact)),
    p ->> 'ship_line1', nullif(p ->> 'ship_line2', ''),
    p ->> 'ship_city', p ->> 'ship_state', p ->> 'ship_pincode',
    0, v_ship, v_ship, v_dispatch, p_actor
  )
  returning order_no into v_order_no;

  for v_line in select jsonb_array_elements(p -> 'lines')
  loop
    v_qty := (v_line ->> 'qty')::int;
    select * into v_variant from public.product_variants where id = (v_line ->> 'variant_id')::uuid;
    if not found then
      raise exception 'That product is archived' using errcode = '42501';
    end if;
    select name, archived_at into v_product_name, v_product_archived
    from public.products where id = v_variant.product_id;
    if v_variant.archived_at is not null or v_product_archived is not null then
      raise exception 'That product is archived' using errcode = '42501';
    end if;
    if v_variant.gst_rate_bps is null or v_variant.hsn_code is null or v_variant.price_paise is null then
      raise exception 'That product has no GST or HSN' using errcode = '42501';
    end if;
    if v_qty is null or v_qty < 1 then
      raise exception 'Enter a quantity' using errcode = '42501';
    end if;
    insert into public.order_items (
      order_id, variant_id, sku, name, unit_price_paise, gst_rate_bps, hsn_code, qty, line_total_paise, kind
    ) values (
      (select id from public.orders where order_no = v_order_no),
      v_variant.id, v_variant.sku,
      v_product_name || ' ' || coalesce(v_variant.variant_label, ''),
      v_variant.price_paise, v_variant.gst_rate_bps, v_variant.hsn_code, v_qty,
      v_variant.price_paise * v_qty, 'catalogue'
    );
    v_subtotal := v_subtotal + v_variant.price_paise * v_qty;
  end loop;
  v_total := v_subtotal + v_ship;
  select manual_order_max_paise into v_cap from public.shop_settings where id = 1;
  if v_total > v_cap then
    raise exception 'Above the manual-order limit. Raise a quotation instead' using errcode = '42501';
  end if;
  update public.orders
  set subtotal_paise = v_subtotal, total_paise = v_total
  where order_no = v_order_no;
  return v_order_no;
end;
$$;

create function public.admin_order_list(
  p_actor uuid,
  p_tab text,
  p_search text,
  p_limit int,
  p_offset int
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);
  return (
    select coalesce(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb)
    from (
      select
        o.order_no,
        o.channel,
        o.created_at,
        o.status,
        o.total_paise as total,
        o.amount_paid_paise as paid,
        coalesce(org.name, c.name) as customer_name,
        o.ship_city as city,
        o.ship_state as state,
        (
          select string_agg(i.name || ' × ' || i.qty, ', ' order by i.sku)
          from public.order_items i where i.order_id = o.id
        ) as item_summary,
        floor(extract(epoch from (now() - o.created_at)) / 3600)::int as age_hours,
        (o.channel = 'web' and o.status in ('verifying', 'payment_failed')) as bank_wait,
        (o.status = 'cancelled' and exists (
          select 1 from public.refunds r where r.order_id = o.id and r.status in ('requested', 'processing')
        )) as refund_due
      from public.orders o
      join public.contacts c on c.id = o.contact_id
      left join public.organisations org on org.id = o.organisation_id
      left join public.quotes q on q.id = o.quote_id
      where (
        case coalesce(p_tab, 'all')
          when 'to_pay' then o.status in ('pending_payment', 'payment_failed', 'verifying')
            or (o.status = 'part_paid' and not (o.channel <> 'web' and o.dispatch_after = 'advance'))
          when 'to_pack' then o.status = 'paid'
            or (o.status = 'part_paid' and o.channel <> 'web' and o.dispatch_after = 'advance')
          when 'to_ship' then o.status = 'packed'
          when 'in_transit' then o.status = 'dispatched'
          when 'done' then o.status in ('delivered', 'cancelled', 'refunded')
          else true
        end
      )
      and (
        v_q is null
        or o.order_no ilike '%' || v_q || '%'
        or q.quote_no ilike '%' || v_q || '%'
        or org.name ilike '%' || v_q || '%'
        or right(regexp_replace(c.mobile_e164, '\D', '', 'g'), 10) = right(regexp_replace(v_q, '\D', '', 'g'), 10)
        or o.tracking_no ilike '%' || v_q || '%'
      )
      order by o.created_at desc
      limit v_limit offset v_offset
    ) x
  );
end;
$$;

create function public.admin_order_detail(p_actor uuid, p_order_no text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);
  select * into v_order from public.orders where order_no = p_order_no;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  return jsonb_build_object(
    'order_no', v_order.order_no,
    'channel', v_order.channel,
    'status', v_order.status,
    'created_at', v_order.created_at,
    'age_hours', floor(extract(epoch from (now() - v_order.created_at)) / 3600)::int,
    'total_paise', v_order.total_paise,
    'amount_paid_paise', v_order.amount_paid_paise,
    'balance_paise', greatest(v_order.total_paise - v_order.amount_paid_paise, 0),
    'dispatch_after', v_order.dispatch_after,
    'courier', v_order.courier,
    'tracking_no', v_order.tracking_no,
    'eway_bill_no', v_order.eway_bill_no,
    'eway_required', v_order.total_paise >= (select eway_bill_threshold_paise from public.shop_settings where id = 1),
    'ship_name', v_order.ship_name,
    'ship_line1', v_order.ship_line1,
    'ship_line2', v_order.ship_line2,
    'ship_city', v_order.ship_city,
    'ship_state', v_order.ship_state,
    'ship_pincode', v_order.ship_pincode,
    'public_token', v_order.public_token,
    'bank_wait', v_order.channel = 'web' and v_order.status in ('verifying', 'payment_failed'),
    'refund_due', v_order.status = 'cancelled' and exists (
      select 1 from public.refunds r where r.order_id = v_order.id and r.status in ('requested', 'processing')
    ),
    'quote_no', (select q.quote_no from public.quotes q where q.id = v_order.quote_id),
    'contact', (
      select jsonb_build_object('id', c.id, 'name', c.name, 'mobile', c.mobile_e164, 'email', c.email)
      from public.contacts c where c.id = v_order.contact_id
    ),
    'organisation', (
      select jsonb_build_object('id', o.id, 'name', o.name)
      from public.organisations o where o.id = v_order.organisation_id
    ),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'sku', i.sku, 'kind', i.kind, 'name', i.name, 'qty', i.qty,
        'unit_price_paise', i.unit_price_paise, 'gst_rate_bps', i.gst_rate_bps,
        'hsn_code', i.hsn_code, 'line_total_paise', i.line_total_paise
      ) order by i.sku), '[]'::jsonb)
      from public.order_items i where i.order_id = v_order.id
    ),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'source', p.source, 'status', p.status, 'amount_paise', p.amount_paise,
        'refunded_paise', p.refunded_paise, 'reference', p.reference, 'method', p.method,
        'proof_path', p.proof_path, 'razorpay_payment_id', p.razorpay_payment_id
      ) order by p.created_at), '[]'::jsonb)
      from public.payments p where p.order_id = v_order.id
    ),
    'refunds', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'payment_id', r.payment_id, 'amount_paise', r.amount_paise,
        'source', r.source, 'status', r.status, 'method', r.method, 'reference', r.reference,
        'razorpay_refund_id', r.razorpay_refund_id
      ) order by r.created_at), '[]'::jsonb)
      from public.refunds r where r.order_id = v_order.id
    ),
    'events', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'kind', e.kind, 'body', e.body, 'from_status', e.from_status, 'to_status', e.to_status,
        'visible_to_customer', e.visible_to_customer, 'created_at', e.created_at,
        'actor', a.full_name
      ) order by e.created_at), '[]'::jsonb)
      from public.order_events e
      left join public.admin_users a on a.id = e.actor_id
      where e.order_id = v_order.id
    ),
    'cancel_reasons', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label) order by sort_order), '[]'::jsonb) from public.cancel_reasons where is_active),
    'refund_reasons', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label) order by sort_order), '[]'::jsonb) from public.refund_reasons where is_active)
  );
end;
$$;

create function public.admin_export_orders(p_actor uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_count int;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select coalesce(jsonb_agg(jsonb_build_object(
    'order_no', o.order_no,
    'channel', o.channel,
    'status', o.status,
    'created_at', o.created_at,
    'city', o.ship_city,
    'state', o.ship_state,
    'pincode', o.ship_pincode,
    'total_paise', o.total_paise,
    'paid_paise', o.amount_paid_paise
  ) order by o.created_at), '[]'::jsonb), count(*)::int
  into v_rows, v_count
  from public.orders o
  where o.created_at >= p_from and o.created_at < p_to;
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (
    p_actor,
    (select role::text from public.admin_users where id = p_actor),
    'orders',
    jsonb_build_object('from', p_from, 'to', p_to),
    v_count
  );
  return jsonb_build_object('rows', v_rows, 'row_count', v_count);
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
  if app.has_role('owner') then
    v_out := v_out || jsonb_build_object(
      'variants_missing_tax', (
        select count(*)::int from public.product_variants v
        where v.archived_at is null and (v.gst_rate_bps is null or v.hsn_code is null)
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

revoke all on function public.admin_mark_packed(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_mark_dispatched(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_mark_delivered(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_cancel_order(uuid, text, int, text) from public, anon, authenticated;
revoke all on function public.admin_request_refund(uuid, text, uuid, int, int, text) from public, anon, authenticated;
revoke all on function public.admin_record_refund(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_prepare_online_refund(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_attach_razorpay_refund(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_add_order_note(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.admin_create_manual_order(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_order_list(uuid, text, text, int, int) from public, anon, authenticated;
revoke all on function public.admin_order_detail(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_export_orders(uuid, timestamptz, timestamptz) from public, anon, authenticated;

grant execute on function public.admin_mark_packed(uuid, text) to service_role;
grant execute on function public.admin_mark_dispatched(uuid, text, text, text, text) to service_role;
grant execute on function public.admin_mark_delivered(uuid, text) to service_role;
grant execute on function public.admin_cancel_order(uuid, text, int, text) to service_role;
grant execute on function public.admin_request_refund(uuid, text, uuid, int, int, text) to service_role;
grant execute on function public.admin_record_refund(uuid, uuid, jsonb) to service_role;
grant execute on function public.admin_prepare_online_refund(uuid, uuid) to service_role;
grant execute on function public.admin_attach_razorpay_refund(uuid, uuid, text) to service_role;
grant execute on function public.admin_add_order_note(uuid, text, text, boolean) to service_role;
grant execute on function public.admin_create_manual_order(uuid, jsonb) to service_role;
grant execute on function public.admin_order_list(uuid, text, text, int, int) to service_role;
grant execute on function public.admin_order_detail(uuid, text) to service_role;
grant execute on function public.admin_export_orders(uuid, timestamptz, timestamptz) to service_role;
