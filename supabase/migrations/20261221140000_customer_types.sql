-- Customer type is who the buyer is. A dealer profile is a separate commercial relationship.
-- Persona stays what the person said on the website. Staff confirm the type. Nothing is backfilled.

create type public.customer_segment as enum (
  'street_vendor', 'shop_owner', 'farmer', 'fpo', 'csr_ngo', 'business', 'other'
);

alter table public.contacts
  add column segment public.customer_segment,
  add column segment_set_by uuid references public.admin_users (id),
  add column segment_set_at timestamptz;

alter table public.organisations
  add column segment public.customer_segment,
  add column segment_set_by uuid references public.admin_users (id),
  add column segment_set_at timestamptz;

create table public.segment_suggestions (
  segment public.customer_segment not null,
  product_id uuid not null references public.products (id) on delete cascade,
  sort_order int not null default 0,
  primary key (segment, product_id)
);

alter table public.segment_suggestions enable row level security;
revoke all on public.segment_suggestions from public, anon, authenticated;
grant select on public.segment_suggestions to authenticated;
grant select, insert, update, delete on public.segment_suggestions to service_role;

create policy "segment suggestions: staff read" on public.segment_suggestions
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'support', 'marketing')));

revoke update (segment, segment_set_by, segment_set_at) on public.contacts from authenticated;
revoke update (segment, segment_set_by, segment_set_at) on public.organisations from authenticated;

create function app.can_message_contact(p_contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select c.granted
    from public.consents c
    where c.contact_id = p_contact
      and c.purpose = 'marketing_whatsapp_sms'
    order by c.captured_at desc, c.id desc
    limit 1
  ), false);
$$;

create function app.org_message_contact(p_org uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select oc.contact_id
  from public.organisation_contacts oc
  where oc.organisation_id = p_org
  order by oc.is_primary desc, oc.contact_id
  limit 1;
$$;

create function app.contact_org_segment(p_contact uuid)
returns public.customer_segment
language sql
stable
security definer
set search_path = ''
as $$
  select o.segment
  from public.organisation_contacts oc
  join public.organisations o on o.id = oc.organisation_id
  where oc.contact_id = p_contact
    and o.segment is not null
    and not o.is_archived
  order by oc.is_primary desc, o.created_at
  limit 1;
$$;

create function app.effective_contact_segment(p_contact uuid)
returns public.customer_segment
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(c.segment, app.contact_org_segment(c.id))
  from public.contacts c
  where c.id = p_contact;
$$;

create function app.order_bought_product(p_contact uuid, p_org uuid, p_product uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders o
    join public.order_items i on i.order_id = o.id
    join public.product_variants v on v.id = i.variant_id
    where v.product_id = p_product
      and o.status in ('part_paid', 'paid', 'packed', 'dispatched', 'delivered')
      and (
        (p_contact is not null and o.contact_id = p_contact)
        or (p_org is not null and o.organisation_id = p_org)
      )
  );
$$;

create function app.quote_has_product(p_contact uuid, p_org uuid, p_product uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.quotes q
    join public.quote_lines l on l.quote_id = q.id
    join public.product_variants v on v.id = l.variant_id
    where v.product_id = p_product
      and q.status in ('draft', 'pending_approval', 'approved', 'sent')
      and (
        (p_contact is not null and q.contact_id = p_contact)
        or (p_org is not null and q.organisation_id = p_org)
      )
  );
$$;

create function app.suggested_products(p_segment public.customer_segment, p_contact uuid, p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id', p.id,
    'name', p.name,
    'slug', p.slug,
    'sort_order', s.sort_order
  ) order by s.sort_order, p.name), '[]'::jsonb)
  from public.segment_suggestions s
  join public.products p on p.id = s.product_id
  where s.segment = p_segment
    and not app.order_bought_product(p_contact, p_org, p.id)
    and not app.quote_has_product(p_contact, p_org, p.id);
$$;

revoke all on function app.can_message_contact(uuid) from public, anon, authenticated;
revoke all on function app.org_message_contact(uuid) from public, anon, authenticated;
revoke all on function app.contact_org_segment(uuid) from public, anon, authenticated;
revoke all on function app.effective_contact_segment(uuid) from public, anon, authenticated;
revoke all on function app.order_bought_product(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function app.quote_has_product(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function app.suggested_products(public.customer_segment, uuid, uuid) from public, anon, authenticated;

create function app.write_segment_audit(p_actor uuid, p_table text, p_row uuid, p_before public.customer_segment, p_after public.customer_segment)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, actor_role, table_name, row_id, action, before, after)
  values (
    p_actor,
    (select role::text from public.admin_users where id = p_actor),
    p_table,
    p_row::text,
    'update',
    jsonb_build_object('segment', p_before),
    jsonb_build_object('segment', p_after)
  );
end;
$$;
revoke all on function app.write_segment_audit(uuid, text, uuid, public.customer_segment, public.customer_segment) from public, anon, authenticated;

create function public.admin_set_contact_segment(p_actor uuid, p_contact uuid, p_segment public.customer_segment)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.customer_segment;
  v_persona text;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p_segment is null then
    raise exception 'Choose a customer type' using errcode = '42501';
  end if;
  select segment, persona into v_before, v_persona from public.contacts where id = p_contact;
  if not found then
    raise exception 'That customer was not found' using errcode = '42501';
  end if;
  update public.contacts
    set segment = p_segment, segment_set_by = p_actor, segment_set_at = now()
    where id = p_contact;
  perform app.write_segment_audit(p_actor, 'contacts', p_contact, v_before, p_segment);
  return jsonb_build_object('segment', p_segment, 'persona', v_persona);
end;
$$;

create function public.admin_set_organisation_segment(p_actor uuid, p_org uuid, p_segment public.customer_segment)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.customer_segment;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p_segment is null then
    raise exception 'Choose a customer type' using errcode = '42501';
  end if;
  select segment into v_before from public.organisations where id = p_org and not is_archived;
  if not found then
    raise exception 'That organisation was not found' using errcode = '42501';
  end if;
  update public.organisations
    set segment = p_segment, segment_set_by = p_actor, segment_set_at = now()
    where id = p_org;
  perform app.write_segment_audit(p_actor, 'organisations', p_org, v_before, p_segment);
  return jsonb_build_object('segment', p_segment);
end;
$$;

create function public.admin_save_segment_suggestions(p_actor uuid, p_segment public.customer_segment, p_product_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_order int := 0;
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  if p_segment is null then
    raise exception 'Choose a customer type' using errcode = '42501';
  end if;
  delete from public.segment_suggestions where segment = p_segment;
  if p_product_ids is not null then
    foreach v_id in array p_product_ids loop
      if not exists (select 1 from public.products where id = v_id) then
        raise exception 'That product was not found' using errcode = '42501';
      end if;
      insert into public.segment_suggestions (segment, product_id, sort_order)
      values (p_segment, v_id, v_order)
      on conflict (segment, product_id) do update set sort_order = excluded.sort_order;
      v_order := v_order + 1;
    end loop;
  end if;
  insert into public.audit_log (actor_id, actor_role, table_name, row_id, action, before, after)
  values (
    p_actor,
    (select role::text from public.admin_users where id = p_actor),
    'segment_suggestions',
    p_segment::text,
    'update',
    null,
    jsonb_build_object('product_ids', to_jsonb(coalesce(p_product_ids, '{}'::uuid[])))
  );
  return jsonb_build_object('segment', p_segment, 'count', v_order);
end;
$$;

revoke all on function public.admin_set_contact_segment(uuid, uuid, public.customer_segment) from public, anon, authenticated;
revoke all on function public.admin_set_organisation_segment(uuid, uuid, public.customer_segment) from public, anon, authenticated;
revoke all on function public.admin_save_segment_suggestions(uuid, public.customer_segment, uuid[]) from public, anon, authenticated;
grant execute on function public.admin_set_contact_segment(uuid, uuid, public.customer_segment) to service_role;
grant execute on function public.admin_set_organisation_segment(uuid, uuid, public.customer_segment) to service_role;
grant execute on function public.admin_save_segment_suggestions(uuid, public.customer_segment, uuid[]) to service_role;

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
  v_segment text := app.filter_text(p_filters, 'segment');
  v_product text := app.filter_text(p_filters, 'product');
  v_bought text := app.filter_text(p_filters, 'bought');
  v_marketing boolean := coalesce(app.filter_text(p_filters, 'marketing_only') = '1', false);
  v_from date := app.filter_text(p_filters, 'from')::date;
  v_to date := app.filter_text(p_filters, 'to')::date;
  v_rows jsonb;
  v_total int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not app.has_role('owner', 'operations', 'support') then
    raise exception 'You cannot view customers' using errcode = '42501';
  end if;

  with matched as (
    select
      'person'::text as kind,
      c.id,
      c.name,
      c.mobile_e164 as phone,
      c.gstin,
      null::text as state,
      c.created_at,
      exists (select 1 from public.orders o where o.contact_id = c.id) as has_orders,
      app.effective_contact_segment(c.id)::text as segment,
      app.can_message_contact(c.id) as can_message,
      case when v_product is null then false else app.order_bought_product(c.id, null, v_product::uuid) end as bought_product
    from public.contacts c
    where (v_kind is null or v_kind = 'person')
      and v_state is null
      and (v_from is null or c.created_at >= app.ist_day_start(v_from))
      and (v_to is null or c.created_at < app.ist_day_end(v_to))
      and (v_q is null or c.name ilike '%' || v_q || '%' or c.mobile_e164 ilike '%' || v_q || '%' or c.gstin ilike '%' || v_q || '%')
    union all
    select
      'organisation'::text,
      o.id,
      o.name,
      null::text,
      o.gstin,
      o.state,
      o.created_at,
      exists (select 1 from public.orders ord where ord.organisation_id = o.id),
      o.segment::text,
      app.can_message_contact(app.org_message_contact(o.id)),
      case when v_product is null then false else app.order_bought_product(null, o.id, v_product::uuid) end
    from public.organisations o
    where not o.is_archived
      and (v_kind is null or v_kind = 'organisation')
      and (v_state is null or o.state ilike v_state)
      and (v_from is null or o.created_at >= app.ist_day_start(v_from))
      and (v_to is null or o.created_at < app.ist_day_end(v_to))
      and (v_q is null or o.name ilike '%' || v_q || '%' or o.gstin ilike '%' || v_q || '%')
  ),
  filtered as (
    select * from matched
    where (v_orders is null or (v_orders = 'yes' and has_orders) or (v_orders = 'no' and not has_orders))
      and (v_segment is null or segment = v_segment)
      and (
        v_product is null or v_bought is null
        or (v_bought = 'no' and not bought_product)
        or (v_bought = 'yes' and bought_product)
      )
      and (not v_marketing or can_message)
  )
  select
    (select count(*)::int from filtered),
    (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
      from (
        select kind, id, name, phone, gstin, state, created_at, has_orders, segment, can_message
        from filtered
        order by created_at desc
        limit v_limit offset v_offset
      ) x
    )
  into v_total, v_rows;

  return jsonb_build_object('rows', v_rows, 'total', v_total);
end;
$$;

create or replace function public.admin_export_customers(p_actor uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_filters jsonb := coalesce(p_filters, '{}'::jsonb);
  v_base jsonb;
  v_all jsonb;
  v_list jsonb;
  v_count int;
  v_left int := 0;
  v_marketing boolean := coalesce(v_filters ->> 'marketing_only', '') = '1';
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_base := v_filters - 'marketing_only';
  v_all := public.admin_customer_list(v_base, 5000, 0);
  if v_marketing then
    v_list := public.admin_customer_list(v_base || jsonb_build_object('marketing_only', '1'), 5000, 0);
    v_left := greatest(coalesce((v_all ->> 'total')::int, 0) - coalesce((v_list ->> 'total')::int, 0), 0);
  else
    v_list := v_all;
  end if;
  v_count := coalesce((v_list ->> 'total')::int, 0);
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (p_actor, (select role::text from public.admin_users where id = p_actor), 'customers', v_filters, v_count);
  return jsonb_build_object(
    'rows', coalesce(v_list -> 'rows', '[]'::jsonb),
    'row_count', v_count,
    'left_out', v_left,
    'marketing_only', v_marketing
  );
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
      c.name as contact_name, a.full_name as owner_name,
      coalesce(c.segment, o.segment)::text as customer_segment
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
      coalesce(c.segment, org.segment)::text as customer_segment,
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

create or replace function public.admin_customer_360(p_actor uuid, p_contact uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.admin_role;
  v_segment public.customer_segment;
  v_own public.customer_segment;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);
  select role into v_role from public.admin_users where id = p_actor;
  select segment into v_own from public.contacts where id = p_contact;
  v_segment := app.effective_contact_segment(p_contact);
  return jsonb_build_object(
    'contact', (select to_jsonb(c) - 'zoho_contact_id' from public.contacts c where c.id = p_contact),
    'segment', v_segment,
    'segment_own', v_own,
    'segment_from_organisation', v_own is null and v_segment is not null,
    'segment_set_by_name', (
      select a.full_name from public.contacts c join public.admin_users a on a.id = c.segment_set_by where c.id = p_contact
    ),
    'suggested_products', app.suggested_products(v_segment, p_contact, null),
    'organisations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'type', o.type, 'state', o.state, 'gstin', o.gstin, 'designation', oc.designation, 'segment', o.segment
      )), '[]'::jsonb)
      from public.organisation_contacts oc
      join public.organisations o on o.id = oc.organisation_id
      where oc.contact_id = p_contact
    ),
    'leads', (
      select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'ref_no', l.ref_no, 'type', l.type, 'status', l.status)), '[]'::jsonb)
      from public.leads l where l.contact_id = p_contact
    ),
    'quotes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', q.id, 'quote_no', q.quote_no, 'version', q.version, 'status', q.status, 'total_paise', q.total_paise
      ) order by q.created_at desc), '[]'::jsonb)
      from public.quotes q where q.contact_id = p_contact
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'status', o.status, 'total_paise', o.total_paise, 'amount_paid_paise', o.amount_paid_paise
      ) order by o.created_at desc), '[]'::jsonb)
      from public.orders o where o.contact_id = p_contact
    ),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'source', p.source, 'status', p.status, 'amount_paise', p.amount_paise,
        'reference', case when v_role = 'support' then null else p.reference end
      )), '[]'::jsonb)
      from public.payments p
      join public.orders o on o.id = p.order_id
      where o.contact_id = p_contact
    )
  );
end;
$$;

create or replace function public.admin_organisation_360(p_actor uuid, p_org uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_segment public.customer_segment;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations', 'support']::public.admin_role[]);
  select segment into v_segment from public.organisations where id = p_org;
  return jsonb_build_object(
    'organisation', (
      select to_jsonb(o) - 'notes' from public.organisations o where o.id = p_org
    ),
    'segment', v_segment,
    'segment_set_by_name', (
      select a.full_name from public.organisations o join public.admin_users a on a.id = o.segment_set_by where o.id = p_org
    ),
    'suggested_products', app.suggested_products(v_segment, null, p_org),
    'sites', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.organisation_sites s where s.organisation_id = p_org),
    'contacts', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'mobile_e164', c.mobile_e164, 'designation', oc.designation)), '[]'::jsonb)
      from public.organisation_contacts oc
      join public.contacts c on c.id = oc.contact_id
      where oc.organisation_id = p_org
    ),
    'quotes', (
      select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'quote_no', q.quote_no, 'version', q.version, 'status', q.status, 'total_paise', q.total_paise)), '[]'::jsonb)
      from public.quotes q where q.organisation_id = p_org
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'total_paise', o.total_paise, 'amount_paid_paise', o.amount_paid_paise)), '[]'::jsonb)
      from public.orders o where o.organisation_id = p_org
    )
  );
end;
$$;

create or replace function public.admin_order_detail(p_actor uuid, p_order_no text)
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
      select jsonb_build_object(
        'id', c.id, 'name', c.name, 'mobile', c.mobile_e164, 'email', c.email,
        'segment', coalesce(c.segment, (select o.segment from public.organisations o where o.id = v_order.organisation_id))
      )
      from public.contacts c where c.id = v_order.contact_id
    ),
    'organisation', (
      select jsonb_build_object('id', o.id, 'name', o.name, 'segment', o.segment)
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

revoke all on function public.admin_customer_list(jsonb, int, int) from public, anon;
grant execute on function public.admin_customer_list(jsonb, int, int) to authenticated, service_role;
revoke all on function public.admin_quote_list(jsonb, int, int) from public, anon;
grant execute on function public.admin_quote_list(jsonb, int, int) to authenticated, service_role;
revoke all on function public.admin_order_list(uuid, text, text, int, int, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_order_list(uuid, text, text, int, int, text, text, text, text, timestamptz, timestamptz) to service_role;
revoke all on function public.admin_export_customers(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_export_customers(uuid, jsonb) to service_role;
revoke all on function public.admin_customer_360(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_customer_360(uuid, uuid) to service_role;
revoke all on function public.admin_organisation_360(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_organisation_360(uuid, uuid) to service_role;
revoke all on function public.admin_order_detail(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_order_detail(uuid, text) to service_role;
