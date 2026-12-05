-- Webhook money fixes. A fulfilled order stays fulfilled on replay, a capture
-- on a cancelled order is recorded without reopening it, and each Razorpay
-- refund id is counted once.

create table public.payment_refunds (
  razorpay_refund_id text primary key,
  payment_id uuid not null references public.payments (id),
  amount_paise int not null check (amount_paise > 0),
  created_at timestamptz not null default now()
);

alter table public.payment_refunds enable row level security;
revoke all on public.payment_refunds from public, anon, authenticated;
grant select, insert on public.payment_refunds to service_role;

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
    where id = v_payment.order_id and status in ('paid', 'packed', 'cancelled');
  end if;
  insert into public.order_events (order_id, kind, body)
  values (v_payment.order_id, 'payment', case when v_payment.status = 'refunded' then 'refunded' else 'partial_refund' end);
  return jsonb_build_object('ok', true, 'status', v_payment.status);
end;
$$;

revoke all on function public.mark_order_paid(text, jsonb) from public, anon, authenticated;
revoke all on function public.mark_order_refunded(text, jsonb) from public, anon, authenticated;
grant execute on function public.mark_order_paid(text, jsonb) to service_role;
grant execute on function public.mark_order_refunded(text, jsonb) to service_role;
