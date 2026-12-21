-- Cap staff list pages at 100 rows. Service-role export calls may still ask for up to 5,000.
-- Existing list migrations are left unchanged.

create function app.list_row_limit(p_limit int, p_default int)
returns int
language sql
stable
as $$
  select least(
    greatest(coalesce(p_limit, p_default), 1),
    case when coalesce(auth.role(), '') = 'service_role' then 5000 else 100 end
  );
$$;

revoke all on function app.list_row_limit(int, int) from public, anon, authenticated;

create or replace function public.admin_order_list(
  p_actor uuid,
  p_tab text,
  p_search text,
  p_limit int,
  p_offset int,
  p_status text default null,
  p_channel text default null,
  p_payment text default null,
  p_state text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := app.list_row_limit(p_limit, 25);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_channel text := nullif(btrim(coalesce(p_channel, '')), '');
  v_payment text := nullif(btrim(coalesce(p_payment, '')), '');
  v_state text := nullif(btrim(coalesce(p_state, '')), '');
  v_rows jsonb;
  v_total int;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);

  select count(*)::int into v_total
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
  and (v_status is null or o.status::text = v_status)
  and (v_channel is null or o.channel = v_channel or (v_channel = 'web' and o.channel = 'whatsapp_link'))
  and (
    v_payment is null
    or (v_payment = 'unpaid' and o.amount_paid_paise = 0)
    or (v_payment = 'part_paid' and o.amount_paid_paise > 0 and o.amount_paid_paise < o.total_paise)
    or (v_payment = 'paid' and o.amount_paid_paise >= o.total_paise and o.total_paise > 0)
  )
  and (v_state is null or o.ship_state ilike v_state)
  and (p_from is null or o.created_at >= p_from)
  and (p_to is null or o.created_at < p_to)
  and (
    v_q is null
    or o.order_no ilike '%' || v_q || '%'
    or q.quote_no ilike '%' || v_q || '%'
    or org.name ilike '%' || v_q || '%'
    or c.name ilike '%' || v_q || '%'
    or right(regexp_replace(c.mobile_e164, '\D', '', 'g'), 10) = right(regexp_replace(v_q, '\D', '', 'g'), 10)
    or o.tracking_no ilike '%' || v_q || '%'
  );

  select coalesce(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb) into v_rows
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
    and (v_status is null or o.status::text = v_status)
    and (v_channel is null or o.channel = v_channel or (v_channel = 'web' and o.channel = 'whatsapp_link'))
    and (
      v_payment is null
      or (v_payment = 'unpaid' and o.amount_paid_paise = 0)
      or (v_payment = 'part_paid' and o.amount_paid_paise > 0 and o.amount_paid_paise < o.total_paise)
      or (v_payment = 'paid' and o.amount_paid_paise >= o.total_paise and o.total_paise > 0)
    )
    and (v_state is null or o.ship_state ilike v_state)
    and (p_from is null or o.created_at >= p_from)
    and (p_to is null or o.created_at < p_to)
    and (
      v_q is null
      or o.order_no ilike '%' || v_q || '%'
      or q.quote_no ilike '%' || v_q || '%'
      or org.name ilike '%' || v_q || '%'
      or c.name ilike '%' || v_q || '%'
      or right(regexp_replace(c.mobile_e164, '\D', '', 'g'), 10) = right(regexp_replace(v_q, '\D', '', 'g'), 10)
      or o.tracking_no ilike '%' || v_q || '%'
    )
    order by o.created_at desc
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create or replace function public.admin_quote_list(p_filters jsonb, p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := app.list_row_limit(p_limit, 25);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := app.filter_text(p_filters, 'q');
  v_status text := app.filter_text(p_filters, 'status');
  v_tab text := app.filter_text(p_filters, 'tab');
  v_owner text := app.filter_text(p_filters, 'owner');
  v_valid text := app.filter_text(p_filters, 'valid');
  v_amount text := app.filter_text(p_filters, 'amount');
  v_from date := app.filter_text(p_filters, 'from')::date;
  v_to date := app.filter_text(p_filters, 'to')::date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_mine boolean := coalesce((p_filters ->> 'mine') = '1', false);
  v_expiring3 boolean := coalesce((p_filters ->> 'expiring') = '1', false);
  v_rows jsonb;
  v_total int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view quotations' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.quotes q
  join public.organisations o on o.id = q.organisation_id
  join public.contacts c on c.id = q.contact_id
  where (v_status is null or q.status::text = v_status)
    and (
      v_tab is null or v_tab = 'all'
      or (v_tab = 'accepted' and q.status in ('accepted', 'ordered'))
      or (v_tab <> 'accepted' and q.status::text = v_tab)
    )
    and (v_owner is null or q.owner_id::text = v_owner)
    and (not v_mine or q.owner_id = (select auth.uid()))
    and (
      v_valid is null
      or (v_valid = 'expired' and q.valid_until < v_today)
      or (v_valid = 'expiring_7' and q.valid_until >= v_today and q.valid_until <= v_today + 7)
    )
    and (not v_expiring3 or (q.status = 'sent' and q.valid_until <= v_today + 3))
    and (
      v_amount is null
      or (v_amount = 'under_10000' and q.total_paise < 1000000)
      or (v_amount = '10000_50000' and q.total_paise >= 1000000 and q.total_paise < 5000000)
      or (v_amount = '50000_200000' and q.total_paise >= 5000000 and q.total_paise < 20000000)
      or (v_amount = 'over_200000' and q.total_paise >= 20000000)
    )
    and (v_from is null or q.created_at >= app.ist_day_start(v_from))
    and (v_to is null or q.created_at < app.ist_day_end(v_to))
    and (
      v_q is null
      or q.quote_no ilike '%' || v_q || '%'
      or o.name ilike '%' || v_q || '%'
      or c.name ilike '%' || v_q || '%'
      or o.gstin ilike '%' || v_q || '%'
    );

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) into v_rows
  from (
    select
      q.id, q.quote_no, q.version, q.status, q.total_paise, q.valid_until, q.owner_id, q.created_at,
      o.name as org_name, o.type as org_type, o.state as org_state, o.gstin as org_gstin,
      c.name as contact_name, a.full_name as owner_name
    from public.quotes q
    join public.organisations o on o.id = q.organisation_id
    join public.contacts c on c.id = q.contact_id
    left join public.admin_users a on a.id = q.owner_id
    where (v_status is null or q.status::text = v_status)
      and (
        v_tab is null or v_tab = 'all'
        or (v_tab = 'accepted' and q.status in ('accepted', 'ordered'))
        or (v_tab <> 'accepted' and q.status::text = v_tab)
      )
      and (v_owner is null or q.owner_id::text = v_owner)
      and (not v_mine or q.owner_id = (select auth.uid()))
      and (
        v_valid is null
        or (v_valid = 'expired' and q.valid_until < v_today)
        or (v_valid = 'expiring_7' and q.valid_until >= v_today and q.valid_until <= v_today + 7)
      )
      and (not v_expiring3 or (q.status = 'sent' and q.valid_until <= v_today + 3))
      and (
        v_amount is null
        or (v_amount = 'under_10000' and q.total_paise < 1000000)
        or (v_amount = '10000_50000' and q.total_paise >= 1000000 and q.total_paise < 5000000)
        or (v_amount = '50000_200000' and q.total_paise >= 5000000 and q.total_paise < 20000000)
        or (v_amount = 'over_200000' and q.total_paise >= 20000000)
      )
      and (v_from is null or q.created_at >= app.ist_day_start(v_from))
      and (v_to is null or q.created_at < app.ist_day_end(v_to))
      and (
        v_q is null
        or q.quote_no ilike '%' || v_q || '%'
        or o.name ilike '%' || v_q || '%'
        or c.name ilike '%' || v_q || '%'
        or o.gstin ilike '%' || v_q || '%'
      )
    order by q.created_at desc
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create or replace function public.admin_customer_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := app.list_row_limit(p_limit, 50);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := app.filter_text(p_filters, 'q');
  v_kind text := app.filter_text(p_filters, 'kind');
  v_state text := app.filter_text(p_filters, 'state');
  v_orders text := app.filter_text(p_filters, 'orders');
  v_from date := app.filter_text(p_filters, 'from')::date;
  v_to date := app.filter_text(p_filters, 'to')::date;
  v_rows jsonb;
  v_total int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view customers' using errcode = '42501';
  end if;

  select
    (select count(*)::int from (
      select 1
      from (
        select 'person'::text as kind, c.id, c.created_at,
          exists (select 1 from public.orders o where o.contact_id = c.id) as has_orders
        from public.contacts c
        where (v_kind is null or v_kind = 'person')
          and v_state is null
          and (v_from is null or c.created_at >= app.ist_day_start(v_from))
          and (v_to is null or c.created_at < app.ist_day_end(v_to))
          and (v_q is null or c.name ilike '%' || v_q || '%' or c.mobile_e164 ilike '%' || v_q || '%' or c.gstin ilike '%' || v_q || '%')
        union all
        select 'organisation'::text, o.id, o.created_at,
          exists (select 1 from public.orders ord where ord.organisation_id = o.id)
        from public.organisations o
        where not o.is_archived
          and (v_kind is null or v_kind = 'organisation')
          and (v_state is null or o.state ilike v_state)
          and (v_from is null or o.created_at >= app.ist_day_start(v_from))
          and (v_to is null or o.created_at < app.ist_day_end(v_to))
          and (v_q is null or o.name ilike '%' || v_q || '%' or o.gstin ilike '%' || v_q || '%')
      ) matched
      where (v_orders is null or (v_orders = 'yes' and has_orders) or (v_orders = 'no' and not has_orders))
    ) filtered),
    (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
      from (
        select * from (
          select
            'person'::text as kind, c.id, c.name, c.mobile_e164 as phone, c.gstin, null::text as state, c.created_at,
            exists (select 1 from public.orders o where o.contact_id = c.id) as has_orders
          from public.contacts c
          where (v_kind is null or v_kind = 'person')
            and v_state is null
            and (v_from is null or c.created_at >= app.ist_day_start(v_from))
            and (v_to is null or c.created_at < app.ist_day_end(v_to))
            and (v_q is null or c.name ilike '%' || v_q || '%' or c.mobile_e164 ilike '%' || v_q || '%' or c.gstin ilike '%' || v_q || '%')
          union all
          select
            'organisation'::text, o.id, o.name, null::text, o.gstin, o.state, o.created_at,
            exists (select 1 from public.orders ord where ord.organisation_id = o.id)
          from public.organisations o
          where not o.is_archived
            and (v_kind is null or v_kind = 'organisation')
            and (v_state is null or o.state ilike v_state)
            and (v_from is null or o.created_at >= app.ist_day_start(v_from))
            and (v_to is null or o.created_at < app.ist_day_end(v_to))
            and (v_q is null or o.name ilike '%' || v_q || '%' or o.gstin ilike '%' || v_q || '%')
        ) matched
        where (v_orders is null or (v_orders = 'yes' and has_orders) or (v_orders = 'no' and not has_orders))
        order by created_at desc
        limit v_limit offset v_offset
      ) x
    )
  into v_total, v_rows;

  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create or replace function public.admin_payment_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := app.list_row_limit(p_limit, 50);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := app.filter_text(p_filters, 'q');
  v_status text := app.filter_text(p_filters, 'status');
  v_source text := app.filter_text(p_filters, 'source');
  v_from date := app.filter_text(p_filters, 'from')::date;
  v_to date := app.filter_text(p_filters, 'to')::date;
  v_rows jsonb;
  v_total int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view payments' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.payments p
  join public.orders o on o.id = p.order_id
  where (v_status is null or p.status = v_status)
    and (
      v_source is null
      or p.source = v_source
      or (v_source = 'bank' and p.source = 'bank_transfer')
      or (v_source = 'upi' and p.source = 'upi_direct')
    )
    and (v_from is null or coalesce(p.received_on::timestamptz, p.created_at) >= app.ist_day_start(v_from))
    and (v_to is null or coalesce(p.received_on::timestamptz, p.created_at) < app.ist_day_end(v_to))
    and (v_q is null or o.order_no ilike '%' || v_q || '%' or p.reference ilike '%' || v_q || '%');

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) into v_rows
  from (
    select
      p.id, p.source, p.status, p.amount_paise, p.reference, p.proof_path, p.received_on,
      p.created_at, p.order_id, o.order_no, o.total_paise, o.amount_paid_paise
    from public.payments p
    join public.orders o on o.id = p.order_id
    where (v_status is null or p.status = v_status)
      and (
        v_source is null
        or p.source = v_source
        or (v_source = 'bank' and p.source = 'bank_transfer')
        or (v_source = 'upi' and p.source = 'upi_direct')
      )
      and (v_from is null or coalesce(p.received_on::timestamptz, p.created_at) >= app.ist_day_start(v_from))
      and (v_to is null or coalesce(p.received_on::timestamptz, p.created_at) < app.ist_day_end(v_to))
      and (v_q is null or o.order_no ilike '%' || v_q || '%' or p.reference ilike '%' || v_q || '%')
    order by p.created_at desc
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create or replace function public.admin_dealer_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := app.list_row_limit(p_limit, 50);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := app.filter_text(p_filters, 'q');
  v_status text := app.filter_text(p_filters, 'status');
  v_tier text := app.filter_text(p_filters, 'tier');
  v_manager text := app.filter_text(p_filters, 'manager');
  v_state text := app.filter_text(p_filters, 'state');
  v_ending text := app.filter_text(p_filters, 'ending');
  v_follow text := app.filter_text(p_filters, 'followup');
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_rows jsonb;
  v_total int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not app.has_role('owner', 'operations', 'marketing', 'support') then
    raise exception 'You cannot view dealers' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.dealer_profiles p
  join public.organisations o on o.id = p.organisation_id
  left join public.dealer_price_tiers t on t.id = p.price_tier_id
  where (v_status is null or p.status::text = v_status)
    and (v_tier is null or p.price_tier_id::text = v_tier or t.name = v_tier)
    and (v_manager is null or p.account_manager_id::text = v_manager)
    and (v_state is null or v_state = any (p.territory_state_codes))
    and (v_ending is null or (p.agreement_end is not null and p.agreement_end <= v_today + 30 and p.agreement_end >= v_today))
    and (v_follow is null or (p.next_follow_up_on is not null and p.next_follow_up_on <= v_today))
    and (
      v_q is null
      or o.name ilike '%' || v_q || '%'
      or o.gstin ilike '%' || v_q || '%'
      or exists (
        select 1 from unnest(coalesce(p.territory_districts, '{}'::text[])) district
        where district ilike '%' || v_q || '%'
      )
    );

  select coalesce(jsonb_agg(to_jsonb(x) order by x.name), '[]'::jsonb) into v_rows
  from (
    select
      p.organisation_id,
      o.name,
      o.type,
      o.gstin,
      p.status,
      p.territory_state_codes,
      p.territory_districts,
      p.price_tier_id,
      t.name as tier_name,
      p.account_manager_id,
      m.full_name as account_manager_name,
      p.agreement_end,
      p.next_follow_up_on,
      c.name as primary_contact_name,
      c.mobile_e164 as primary_contact_mobile,
      (
        select max(ord.created_at)::date from public.orders ord where ord.organisation_id = p.organisation_id
      ) as last_order_on
    from public.dealer_profiles p
    join public.organisations o on o.id = p.organisation_id
    left join public.dealer_price_tiers t on t.id = p.price_tier_id
    left join public.admin_users m on m.id = p.account_manager_id
    left join lateral (
      select ct.name, ct.mobile_e164
      from public.organisation_contacts oc
      join public.contacts ct on ct.id = oc.contact_id
      where oc.organisation_id = p.organisation_id and oc.is_primary
      order by ct.created_at
      limit 1
    ) c on true
    where (v_status is null or p.status::text = v_status)
      and (v_tier is null or p.price_tier_id::text = v_tier or t.name = v_tier)
      and (v_manager is null or p.account_manager_id::text = v_manager)
      and (v_state is null or v_state = any (p.territory_state_codes))
      and (v_ending is null or (p.agreement_end is not null and p.agreement_end <= v_today + 30 and p.agreement_end >= v_today))
      and (v_follow is null or (p.next_follow_up_on is not null and p.next_follow_up_on <= v_today))
      and (
        v_q is null
        or o.name ilike '%' || v_q || '%'
        or o.gstin ilike '%' || v_q || '%'
        or exists (
          select 1 from unnest(coalesce(p.territory_districts, '{}'::text[])) district
          where district ilike '%' || v_q || '%'
        )
      )
    order by o.name
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create or replace function public.admin_stock_history_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := app.list_row_limit(p_limit, 50);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := app.filter_text(p_filters, 'q');
  v_reason text := app.filter_text(p_filters, 'movement');
  v_from date := app.filter_text(p_filters, 'from')::date;
  v_to date := app.filter_text(p_filters, 'to')::date;
  v_rows jsonb;
  v_total int;
begin
  if not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view inventory' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.stock_movements sm
  join public.product_variants v on v.id = sm.variant_id
  join public.products p on p.id = v.product_id
  where (v_reason is null or sm.reason = v_reason)
    and (v_from is null or sm.created_at >= app.ist_day_start(v_from))
    and (v_to is null or sm.created_at < app.ist_day_end(v_to))
    and (v_q is null or p.name ilike '%' || v_q || '%' or v.sku ilike '%' || v_q || '%');

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) into v_rows
  from (
    select
      sm.id, sm.created_at, sm.delta, sm.reason, sm.note, a.full_name as actor_name,
      v.sku, p.name as product_name, o.order_no
    from public.stock_movements sm
    join public.product_variants v on v.id = sm.variant_id
    join public.products p on p.id = v.product_id
    left join public.admin_users a on a.id = sm.actor_id
    left join public.orders o on o.id = sm.order_id
    where (v_reason is null or sm.reason = v_reason)
      and (v_from is null or sm.created_at >= app.ist_day_start(v_from))
      and (v_to is null or sm.created_at < app.ist_day_end(v_to))
      and (v_q is null or p.name ilike '%' || v_q || '%' or v.sku ilike '%' || v_q || '%')
    order by sm.created_at desc
    limit v_limit offset v_offset
  ) x;
  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create or replace function public.admin_audit_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := app.list_row_limit(p_limit, 50);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := app.filter_text(p_filters, 'q');
  v_action text := app.filter_text(p_filters, 'action');
  v_table text := app.filter_text(p_filters, 'table');
  v_from date := app.filter_text(p_filters, 'from')::date;
  v_to date := app.filter_text(p_filters, 'to')::date;
  v_ops text[] := array[
    'products', 'product_variants', 'product_specs', 'product_highlights', 'faqs',
    'stock_movements', 'orders', 'order_items', 'order_events', 'payments',
    'quotes', 'leads', 'lead_notes'
  ];
  v_rows jsonb;
  v_total int;
begin
  if app.has_role('owner') then
    null;
  elsif app.has_role('operations') then
    if v_table is not null and not (v_table = any (v_ops)) then
      raise exception 'You cannot read that audit table' using errcode = '42501';
    end if;
  else
    raise exception 'You cannot read the audit log' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.audit_log l
  left join public.admin_users a on a.id = l.actor_id
  where (v_table is null or l.table_name = v_table)
    and (not app.has_role('operations') or app.has_role('owner') or l.table_name = any (v_ops))
    and (v_action is null or l.action = v_action)
    and (v_from is null or l.at >= app.ist_day_start(v_from))
    and (v_to is null or l.at < app.ist_day_end(v_to))
    and (v_q is null or a.full_name ilike '%' || v_q || '%' or l.row_id ilike '%' || v_q || '%');

  select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]'::jsonb) into v_rows
  from (
    select
      a.full_name as actor_name,
      l.actor_role,
      l.table_name,
      l.row_id,
      l.action,
      l.at
    from public.audit_log l
    left join public.admin_users a on a.id = l.actor_id
    where (v_table is null or l.table_name = v_table)
      and (not app.has_role('operations') or app.has_role('owner') or l.table_name = any (v_ops))
      and (v_action is null or l.action = v_action)
      and (v_from is null or l.at >= app.ist_day_start(v_from))
      and (v_to is null or l.at < app.ist_day_end(v_to))
      and (v_q is null or a.full_name ilike '%' || v_q || '%' or l.row_id ilike '%' || v_q || '%')
    order by l.at desc
    limit v_limit offset v_offset
  ) x;
  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

revoke all on function public.admin_order_list(uuid, text, text, int, int, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_order_list(uuid, text, text, int, int, text, text, text, text, timestamptz, timestamptz) to service_role;

revoke all on function public.admin_quote_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_customer_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_payment_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_dealer_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_stock_history_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_audit_list(jsonb, int, int) from public, anon;
grant execute on function public.admin_quote_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_customer_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_payment_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_dealer_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_stock_history_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_audit_list(jsonb, int, int) to authenticated, service_role;
