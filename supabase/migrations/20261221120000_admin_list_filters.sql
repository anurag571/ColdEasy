-- Admin list filters, logged personal-data exports, and list RPCs.
-- Old export signatures are dropped so a browser cannot skip the export log.

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------
create function app.ist_day_start(p_day date)
returns timestamptz
language sql
immutable
as $$
  select (p_day::timestamp at time zone 'Asia/Kolkata');
$$;

create function app.ist_day_end(p_day date)
returns timestamptz
language sql
immutable
as $$
  select ((p_day + 1)::timestamp at time zone 'Asia/Kolkata');
$$;

create function app.filter_text(p_filters jsonb, p_key text)
returns text
language sql
immutable
as $$
  select nullif(btrim(coalesce(p_filters ->> p_key, '')), '');
$$;

-- ---------------------------------------------------------------------------
-- Orders list keeps the old arguments and adds filters. Returns {rows,total}.
-- ---------------------------------------------------------------------------
drop function if exists public.admin_order_list(uuid, text, text, int, int);

create function public.admin_order_list(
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
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 5000);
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

-- ---------------------------------------------------------------------------
-- Quotes, customers, payments, dealers, products, inventory, coupons, audit
-- ---------------------------------------------------------------------------
create function public.admin_quote_list(p_filters jsonb, p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 5000);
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

create function public.admin_customer_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 5000);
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

create function public.admin_payment_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 5000);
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

create function public.admin_dealer_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 5000);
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

create function public.admin_product_list(p_filters jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := app.filter_text(p_filters, 'q');
  v_status text := app.filter_text(p_filters, 'status');
  v_rows jsonb;
  v_total int;
begin
  if not app.has_role('owner', 'operations', 'marketing', 'support', 'developer') then
    raise exception 'You cannot view products' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.products p
  where (
    (v_status is null and p.archived_at is null)
    or (v_status = 'published' and p.is_published and p.archived_at is null)
    or (v_status = 'hidden' and not p.is_published and p.archived_at is null)
    or (v_status = 'archived' and p.archived_at is not null)
  )
  and (
    v_q is null
    or p.name ilike '%' || v_q || '%'
    or exists (select 1 from public.product_variants v where v.product_id = p.id and v.sku ilike '%' || v_q || '%')
  );

  select coalesce(jsonb_agg(to_jsonb(x) order by x.name), '[]'::jsonb) into v_rows
  from (
    select
      p.slug, p.name, p.is_published, p.archived_at, p.updated_at,
      (
        select coalesce(jsonb_agg(jsonb_build_object(
          'price_paise', v.price_paise, 'stock_qty', v.stock_qty, 'archived_at', v.archived_at, 'sku', v.sku
        )), '[]'::jsonb)
        from public.product_variants v where v.product_id = p.id
      ) as product_variants
    from public.products p
    where (
      (v_status is null and p.archived_at is null)
      or (v_status = 'published' and p.is_published and p.archived_at is null)
      or (v_status = 'hidden' and not p.is_published and p.archived_at is null)
      or (v_status = 'archived' and p.archived_at is not null)
    )
    and (
      v_q is null
      or p.name ilike '%' || v_q || '%'
      or exists (select 1 from public.product_variants v where v.product_id = p.id and v.sku ilike '%' || v_q || '%')
    )
  ) x;
  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create function public.admin_inventory_list(p_filters jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := app.filter_text(p_filters, 'q');
  v_low text := app.filter_text(p_filters, 'low');
  v_filter text := app.filter_text(p_filters, 'filter');
  v_location text := app.filter_text(p_filters, 'location');
  v_rows jsonb;
  v_total int;
begin
  if not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view inventory' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);

  select coalesce(jsonb_agg(to_jsonb(x) order by x.product_name, x.sku), '[]'::jsonb), count(*)::int
  into v_rows, v_total
  from (
    select
      p.name as product_name,
      v.variant_label,
      v.sku,
      v.stock_qty,
      v.low_stock_at,
      v.status,
      m.created_at as last_at,
      m.reason as last_reason,
      a.full_name as last_actor,
      coalesce((select sum(sm.delta)::int from public.stock_movements sm where sm.variant_id = v.id), 0) as ledger_sum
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
    where v.archived_at is null
      and (v_location is null or v_location = 'main')
      and (v_q is null or p.name ilike '%' || v_q || '%' or v.sku ilike '%' || v_q || '%')
      and (
        coalesce(v_low, case when v_filter = 'low' then '1' end) is null
        or (v.stock_qty <= v.low_stock_at and v.status not in ('coming_soon', 'enquire_only'))
      )
      and (
        v_filter is distinct from 'wrong'
        or (v.stock_qty = 0 and v.status in ('in_stock', 'low_stock'))
      )
  ) x;
  return jsonb_build_object('rows', coalesce(v_rows, '[]'::jsonb), 'total', coalesce(v_total, 0));
end;
$$;

create function public.admin_stock_history_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 5000);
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

create function public.admin_coupon_list_filtered(p_filters jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := app.filter_text(p_filters, 'q');
  v_status text := app.filter_text(p_filters, 'status');
  v_kind text := app.filter_text(p_filters, 'kind');
  v_ending text := app.filter_text(p_filters, 'ending');
  v_rows jsonb;
  v_total int;
begin
  if not app.has_role('owner', 'operations', 'marketing', 'support') then
    raise exception 'You cannot view coupons' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.coupons c
  where (v_q is null or c.code ilike '%' || v_q || '%')
    and (v_status is null or c.status::text = v_status)
    and (v_kind is null or c.kind::text = v_kind)
    and (v_ending is null or (c.ends_at >= now() and c.ends_at < now() + interval '7 days'));

  select coalesce(jsonb_agg(to_jsonb(x) order by x.ends_at), '[]'::jsonb) into v_rows
  from (
    select
      c.id, c.code, c.campaign, c.status, c.kind, c.percent_bps, c.flat_paise,
      c.max_discount_paise, c.min_order_paise, c.starts_at, c.ends_at,
      c.max_redemptions, c.max_per_mobile, c.applies_to, c.first_order_only, c.notes,
      (select count(*)::int from public.coupon_redemptions r
        where r.coupon_id = c.id and r.status = 'redeemed') as redeemed,
      (select coalesce(sum(o.total_paise), 0)::int
        from public.coupon_redemptions r
        join public.orders o on o.id = r.order_id
        where r.coupon_id = c.id and r.status = 'redeemed') as revenue_paise,
      (select coalesce(sum(r.discount_paise), 0)::int
        from public.coupon_redemptions r
        where r.coupon_id = c.id and r.status = 'redeemed') as discount_given_paise,
      greatest(ceil(extract(epoch from (c.ends_at - now())) / 86400)::int, 0) as ends_in_days
    from public.coupons c
    where (v_q is null or c.code ilike '%' || v_q || '%')
      and (v_status is null or c.status::text = v_status)
      and (v_kind is null or c.kind::text = v_kind)
      and (v_ending is null or (c.ends_at >= now() and c.ends_at < now() + interval '7 days'))
  ) x;
  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create function public.admin_audit_list(p_filters jsonb, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 5000);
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

-- ---------------------------------------------------------------------------
-- Personal-data exports. Service role only. Each write goes to export_log.
-- ---------------------------------------------------------------------------
drop function if exists public.admin_export_leads(timestamptz, timestamptz, text);

create function public.admin_export_leads(p_actor uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_count int;
  v_owner boolean;
  v_q text := app.filter_text(p_filters, 'q');
  v_status text := app.filter_text(p_filters, 'status');
  v_type text := app.filter_text(p_filters, 'type');
  v_product text := app.filter_text(p_filters, 'product');
  v_state text := app.filter_text(p_filters, 'state');
  v_owner_id text := app.filter_text(p_filters, 'owner');
  v_follow text := app.filter_text(p_filters, 'follow');
  v_from date := app.filter_text(p_filters, 'from')::date;
  v_to date := app.filter_text(p_filters, 'to')::date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_owner := (select role = 'owner' from public.admin_users where id = p_actor);

  with matched as (
    select
      l.ref_no, l.type, l.status, l.created_at, l.state, l.district,
      case when v_owner then c.name else null end as name,
      case
        when v_owner then c.mobile_e164
        when c.mobile_e164 is null then null
        else left(c.mobile_e164, 3) || '******' || right(c.mobile_e164, 2)
      end as mobile,
      p.name as product_name
    from public.leads l
    join public.contacts c on c.id = l.contact_id
    left join public.products p on p.id = l.product_id
    where (v_status is null or l.status::text = v_status)
      and (v_type is null or l.type::text = v_type)
      and (v_product is null or l.product_id::text = v_product or p.slug = v_product)
      and (v_state is null or l.state ilike v_state)
      and (
        v_owner_id is null
        or (v_owner_id = 'unassigned' and l.owner_id is null)
        or l.owner_id::text = v_owner_id
      )
      and (
        v_follow is null
        or (v_follow = 'overdue' and l.next_follow_up_at < app.ist_day_start(v_today) and l.status not in ('won', 'lost', 'spam'))
        or (v_follow = 'today' and l.next_follow_up_at >= app.ist_day_start(v_today) and l.next_follow_up_at < app.ist_day_end(v_today))
        or (v_follow = 'week' and l.next_follow_up_at >= app.ist_day_start(v_today) and l.next_follow_up_at < app.ist_day_end(v_today + 6))
      )
      and (v_from is null or l.created_at >= app.ist_day_start(v_from))
      and (v_to is null or l.created_at < app.ist_day_end(v_to))
      and (
        v_q is null
        or l.ref_no ilike '%' || v_q || '%'
        or c.name ilike '%' || v_q || '%'
        or c.mobile_e164 ilike '%' || v_q || '%'
      )
    order by l.created_at
    limit 5000
  )
  select coalesce(jsonb_agg(to_jsonb(matched)), '[]'::jsonb), count(*)::int
  into v_rows, v_count
  from matched;

  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (p_actor, (select role::text from public.admin_users where id = p_actor), 'leads', coalesce(p_filters, '{}'::jsonb), v_count);
  return jsonb_build_object('rows', v_rows, 'row_count', v_count);
end;
$$;

drop function if exists public.admin_export_orders(uuid, timestamptz, timestamptz);

create function public.admin_export_orders(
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
  v_from timestamptz := coalesce(p_from, case when app.filter_text(p_filters, 'from') is null then null else app.ist_day_start(app.filter_text(p_filters, 'from')::date) end);
  v_to timestamptz := coalesce(p_to, case when app.filter_text(p_filters, 'to') is null then null else app.ist_day_end(app.filter_text(p_filters, 'to')::date) end);
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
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
  ) order by o.created_at), '[]'::jsonb), count(*)::int
  into v_rows, v_count
  from public.orders o
  join public.contacts c on c.id = o.contact_id
  left join public.organisations org on org.id = o.organisation_id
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
      v_q is null
      or o.order_no ilike '%' || v_q || '%'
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

drop function if exists public.admin_export_dealers(uuid);

create function public.admin_export_dealers(p_actor uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_count int;
  v_list jsonb;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_list := public.admin_dealer_list(p_filters, 5000, 0);
  v_rows := coalesce(v_list -> 'rows', '[]'::jsonb);
  v_count := coalesce((v_list ->> 'total')::int, 0);
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (p_actor, (select role::text from public.admin_users where id = p_actor), 'dealers', coalesce(p_filters, '{}'::jsonb), v_count);
  return jsonb_build_object('rows', v_rows, 'row_count', v_count);
end;
$$;

create function public.admin_export_quotes(p_actor uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list jsonb;
  v_count int;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_list := public.admin_quote_list(p_filters, 5000, 0);
  v_count := coalesce((v_list ->> 'total')::int, 0);
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (p_actor, (select role::text from public.admin_users where id = p_actor), 'quotes', coalesce(p_filters, '{}'::jsonb), v_count);
  return jsonb_build_object('rows', coalesce(v_list -> 'rows', '[]'::jsonb), 'row_count', v_count);
end;
$$;

create function public.admin_export_customers(p_actor uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list jsonb;
  v_count int;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_list := public.admin_customer_list(p_filters, 5000, 0);
  v_count := coalesce((v_list ->> 'total')::int, 0);
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (p_actor, (select role::text from public.admin_users where id = p_actor), 'customers', coalesce(p_filters, '{}'::jsonb), v_count);
  return jsonb_build_object('rows', coalesce(v_list -> 'rows', '[]'::jsonb), 'row_count', v_count);
end;
$$;

create function public.admin_export_payments(p_actor uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list jsonb;
  v_count int;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_list := public.admin_payment_list(p_filters, 5000, 0);
  v_count := coalesce((v_list ->> 'total')::int, 0);
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (p_actor, (select role::text from public.admin_users where id = p_actor), 'payments', coalesce(p_filters, '{}'::jsonb), v_count);
  return jsonb_build_object('rows', coalesce(v_list -> 'rows', '[]'::jsonb), 'row_count', v_count);
end;
$$;

revoke all on function app.ist_day_start(date) from public, anon, authenticated;
revoke all on function app.ist_day_end(date) from public, anon, authenticated;
revoke all on function app.filter_text(jsonb, text) from public, anon, authenticated;

revoke all on function public.admin_order_list(uuid, text, text, int, int, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_order_list(uuid, text, text, int, int, text, text, text, text, timestamptz, timestamptz) to service_role;

revoke all on function public.admin_quote_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_customer_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_payment_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_dealer_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_product_list(jsonb) from public, anon;
revoke all on function public.admin_inventory_list(jsonb) from public, anon;
revoke all on function public.admin_stock_history_list(jsonb, int, int) from public, anon;
revoke all on function public.admin_coupon_list_filtered(jsonb) from public, anon;
revoke all on function public.admin_audit_list(jsonb, int, int) from public, anon;
grant execute on function public.admin_quote_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_customer_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_payment_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_dealer_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_product_list(jsonb) to authenticated, service_role;
grant execute on function public.admin_inventory_list(jsonb) to authenticated, service_role;
grant execute on function public.admin_stock_history_list(jsonb, int, int) to authenticated, service_role;
grant execute on function public.admin_coupon_list_filtered(jsonb) to authenticated, service_role;
grant execute on function public.admin_audit_list(jsonb, int, int) to authenticated, service_role;

revoke all on function public.admin_export_leads(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_export_orders(uuid, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.admin_export_dealers(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_export_quotes(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_export_customers(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_export_payments(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_export_leads(uuid, jsonb) to service_role;
grant execute on function public.admin_export_orders(uuid, timestamptz, timestamptz, jsonb) to service_role;
grant execute on function public.admin_export_dealers(uuid, jsonb) to service_role;
grant execute on function public.admin_export_quotes(uuid, jsonb) to service_role;
grant execute on function public.admin_export_customers(uuid, jsonb) to service_role;
grant execute on function public.admin_export_payments(uuid, jsonb) to service_role;
