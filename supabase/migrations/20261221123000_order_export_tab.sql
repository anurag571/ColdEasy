-- Order exports follow the same tab and filters as the list.
create or replace function public.admin_export_orders(
  p_actor uuid,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_filters jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_count int;
  v_q text := app.filter_text(p_filters, 'q');
  v_status text := app.filter_text(p_filters, 'status');
  v_channel text := app.filter_text(p_filters, 'channel');
  v_payment text := app.filter_text(p_filters, 'payment');
  v_state text := app.filter_text(p_filters, 'state');
  v_tab text := coalesce(app.filter_text(p_filters, 'tab'), 'all');
  v_from timestamptz := coalesce(p_from, case when app.filter_text(p_filters, 'from') is null then null else app.ist_day_start(app.filter_text(p_filters, 'from')::date) end);
  v_to timestamptz := coalesce(p_to, case when app.filter_text(p_filters, 'to') is null then null else app.ist_day_end(app.filter_text(p_filters, 'to')::date) end);
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select count(*)::int into v_count
  from public.orders o
  join public.contacts c on c.id = o.contact_id
  left join public.organisations org on org.id = o.organisation_id
  left join public.quotes q on q.id = o.quote_id
  where (v_from is null or o.created_at >= v_from)
    and (v_to is null or o.created_at < v_to)
    and (v_status is null or o.status::text = v_status)
    and (v_channel is null or o.channel = v_channel or (v_channel = 'web' and o.channel = 'whatsapp_link'))
    and (
      v_payment is null
      or (v_payment = 'unpaid' and o.amount_paid_paise = 0)
      or (v_payment = 'part_paid' and o.amount_paid_paise > 0 and o.amount_paid_paise < o.total_paise)
      or (v_payment = 'paid' and o.amount_paid_paise >= o.total_paise and o.total_paise > 0)
    )
    and (v_state is null or o.ship_state ilike v_state)
    and (
      case v_tab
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
      or c.name ilike '%' || v_q || '%'
      or c.mobile_e164 ilike '%' || v_q || '%'
      or o.tracking_no ilike '%' || v_q || '%'
    );

  if v_count > 5000 then
    raise exception 'Narrow the filters to under 5,000 rows' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'order_no', o.order_no,
    'channel', o.channel,
    'status', o.status,
    'created_at', o.created_at,
    'customer_name', coalesce(org.name, c.name),
    'mobile', c.mobile_e164,
    'city', o.ship_city,
    'state', o.ship_state,
    'pincode', o.ship_pincode,
    'tracking_no', o.tracking_no,
    'total_paise', o.total_paise,
    'paid_paise', o.amount_paid_paise
  ) order by o.created_at), '[]'::jsonb)
  into v_rows
  from public.orders o
  join public.contacts c on c.id = o.contact_id
  left join public.organisations org on org.id = o.organisation_id
  left join public.quotes q on q.id = o.quote_id
  where (v_from is null or o.created_at >= v_from)
    and (v_to is null or o.created_at < v_to)
    and (v_status is null or o.status::text = v_status)
    and (v_channel is null or o.channel = v_channel or (v_channel = 'web' and o.channel = 'whatsapp_link'))
    and (
      v_payment is null
      or (v_payment = 'unpaid' and o.amount_paid_paise = 0)
      or (v_payment = 'part_paid' and o.amount_paid_paise > 0 and o.amount_paid_paise < o.total_paise)
      or (v_payment = 'paid' and o.amount_paid_paise >= o.total_paise and o.total_paise > 0)
    )
    and (v_state is null or o.ship_state ilike v_state)
    and (
      case v_tab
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
      or c.name ilike '%' || v_q || '%'
      or c.mobile_e164 ilike '%' || v_q || '%'
      or o.tracking_no ilike '%' || v_q || '%'
    );

  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (
    p_actor,
    (select role::text from public.admin_users where id = p_actor),
    'orders',
    coalesce(p_filters, '{}'::jsonb) || jsonb_build_object('from', v_from, 'to', v_to),
    v_count
  );
  return jsonb_build_object('rows', v_rows, 'row_count', v_count);
end;
$$;

revoke all on function public.admin_export_orders(uuid, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.admin_export_orders(uuid, timestamptz, timestamptz, jsonb) to service_role;
