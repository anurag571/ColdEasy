-- Quote desk review fixes. Do not edit 20261210090000_quote_desk.sql.

-- A reported payment must not reserve the balance. Only a payment waiting
-- for the owner does. The same UTR is one payment whichever method was typed.
alter table public.payments
  add column reference_norm text generated always as (
    nullif(upper(regexp_replace(coalesce(reference, ''), '[ -]', '', 'g')), '')
  ) stored;

drop index if exists public.payments_source_reference_uidx;

create unique index payments_reference_norm_uidx
  on public.payments (reference_norm)
  where reference_norm is not null and status <> 'rejected';

create or replace function app.insert_offline_payment(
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
    and status = 'pending_verification';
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

create or replace function public.report_payment(p_token text, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
  v_proof text;
  v_prefix text;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  v_quote := app.latest_public_quote(p_token);
  if v_quote.id is null or v_quote.order_id is null or v_quote.status not in ('accepted', 'ordered') then
    raise exception 'Accept the quotation before reporting a payment' using errcode = '42501';
  end if;
  v_proof := nullif(btrim(p ->> 'proof_path'), '');
  v_prefix := 'payment-proofs/' || v_quote.public_token || '/';
  if v_proof is not null and (position('..' in v_proof) > 0 or left(v_proof, length(v_prefix)) is distinct from v_prefix) then
    raise exception 'That proof is not for this quotation' using errcode = '42501';
  end if;
  return app.insert_offline_payment(
    v_quote.order_id,
    p ->> 'source',
    (p ->> 'amount_paise')::int,
    p ->> 'reference',
    (p ->> 'received_on')::date,
    p ->> 'payer_name',
    v_proof,
    'reported',
    'customer',
    null
  );
end;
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

  if old.status = 'part_paid' and new.status = 'cancelled' and coalesce(old.amount_paid_paise, 0) > 0 then
    raise exception 'Record the refund first' using errcode = '42501';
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

create or replace function public.quote_public_view(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes%rowtype;
  v_asked public.quotes%rowtype;
  v_org public.organisations%rowtype;
  v_shop public.shop_settings%rowtype;
  v_lines jsonb;
begin
  if coalesce((select auth.jwt()) ->> 'role', '') is distinct from 'service_role' then
    raise exception 'You cannot do that' using errcode = '42501';
  end if;
  select * into v_asked from public.quotes where public_token = p_token;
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
    'requested_version', v_asked.version,
    'requested_status', v_asked.status,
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
