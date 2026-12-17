-- Not a migration. Every function below refuses to run unless
-- app.settings.environment is local or staging.
--
-- Local: npm run demo:seed -- --target local applies this file itself
-- when the functions are missing (including after db:reset).
-- Staging: open the SQL editor, run this file, then from your terminal:
--   SUPABASE_URL=https://<project-ref>.supabase.co \
--   SUPABASE_SERVICE_ROLE_KEY=... \
--   npm run demo:seed -- --target staging
-- The command prints the project ref and waits until you type it.
-- Do not point it at production.
--
-- Helpers for the demo seeder. They only touch rows already tagged
-- demo-seed. Stock still goes through app.adjust_stock.
-- admin_adjust_stock, admin_assign_lead, admin_set_lead_status and
-- admin_set_follow_up check the signed-in session (auth.uid and aal2), so a
-- service-role script cannot call them. These wrappers take p_actor the same
-- way the quote and order desks do.

create or replace function app.demo_environment_ok()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_env text;
begin
  select s.environment into v_env from app.settings s;
  if v_env not in ('local', 'staging') then
    raise exception 'Demo seed is refused in this environment' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.demo_environment_ok() from public, anon, authenticated;

create or replace function public.demo_ledger_adjust(
  p_actor uuid,
  p_sku text,
  p_delta int,
  p_reason text,
  p_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p_note is null or position('demo-seed' in p_note) = 0 then
    raise exception 'A demo stock note must say demo-seed' using errcode = '42501';
  end if;
  if p_sku is null or p_sku not like 'DEMO-%' then
    raise exception 'Demo stock only changes a DEMO- variant' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('received', 'manual_adjust', 'damage', 'correction', 'return') then
    raise exception 'That reason is not available on the inventory screen' using errcode = '42501';
  end if;
  select v.id into v_id from public.product_variants v where v.sku = p_sku;
  if v_id is null then
    raise exception 'No variant with that SKU' using errcode = '42501';
  end if;
  return app.adjust_stock(v_id, p_delta, p_reason, null, p_note);
end;
$$;
revoke all on function public.demo_ledger_adjust(uuid, text, int, text, text) from public, anon, authenticated;
grant execute on function public.demo_ledger_adjust(uuid, text, int, text, text) to service_role;

-- Staging's service role has no insert on the catalogue. This writes only
-- slug demo-cooler and SKU DEMO-COOLER, so a real product is never updated.
create or replace function public.demo_upsert_cooler(
  p_actor uuid,
  p_price int,
  p_mrp int,
  p_floor int,
  p_gst int,
  p_hsn text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product uuid;
  v_variant uuid;
  v_created boolean := false;
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p_price is null or p_price <= 0 or p_mrp is null or p_mrp < p_price
     or p_floor is null or p_floor <= 0 or p_floor > p_price
     or p_gst is null or p_gst not in (0, 500, 1800, 4000)
     or p_hsn is null or p_hsn !~ '^[0-9]{4,8}$' then
    raise exception 'Demo Cooler needs a price, GST and HSN' using errcode = '42501';
  end if;
  select id into v_product from public.products where slug = 'demo-cooler';
  if v_product is null then
    insert into public.products (slug, name, range_group, is_published, short_description)
    values ('demo-cooler', 'Demo Cooler', 'other', false, 'demo-seed')
    returning id into v_product;
    v_created := true;
  end if;
  select id into v_variant from public.product_variants where sku = 'DEMO-COOLER';
  if v_variant is null then
    insert into public.product_variants (
      product_id, sku, variant_key, variant_label, is_default,
      mrp_paise, price_paise, price_floor_paise, gst_rate_bps, hsn_code, status
    ) values (
      v_product, 'DEMO-COOLER', 'default', 'Demo', true,
      p_mrp, p_price, p_floor, p_gst, p_hsn, 'in_stock'
    ) returning id into v_variant;
  else
    update public.product_variants
    set mrp_paise = p_mrp,
        price_paise = p_price,
        price_floor_paise = p_floor,
        gst_rate_bps = p_gst,
        hsn_code = p_hsn,
        status = 'in_stock'
    where id = v_variant
      and sku = 'DEMO-COOLER';
  end if;
  return jsonb_build_object('variant_id', v_variant, 'created', v_created);
end;
$$;
revoke all on function public.demo_upsert_cooler(uuid, int, int, int, int, text) from public, anon, authenticated;
grant execute on function public.demo_upsert_cooler(uuid, int, int, int, int, text) to service_role;

-- Local grants these to service_role by default. Staging does not, so the
-- seeder could not see the rows it has to match. Select only.
grant select on public.product_variants to service_role;
grant select on public.organisations to service_role;
grant select on public.organisation_sites to service_role;
grant select on public.quotes to service_role;
grant select on public.dealer_profiles to service_role;
grant select on public.dealer_notes to service_role;
grant select on public.dealer_price_tiers to service_role;
grant select on public.dealer_documents to service_role;

create or replace function public.demo_set_low_stock(p_actor uuid, p_sku text, p_level int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous int;
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if p_level is null or p_level < 0 or p_level > 10000 then
    raise exception 'Low-stock level must be between 0 and 10000' using errcode = '42501';
  end if;
  if p_sku is null or p_sku not like 'DEMO-%' then
    raise exception 'Demo stock only changes a DEMO- variant' using errcode = '42501';
  end if;
  select low_stock_at into v_previous from public.product_variants where sku = p_sku;
  if v_previous is null then
    raise exception 'No variant with that SKU' using errcode = '42501';
  end if;
  update public.product_variants set low_stock_at = p_level where sku = p_sku;
  return v_previous;
end;
$$;
revoke all on function public.demo_set_low_stock(uuid, text, int) from public, anon, authenticated;
grant execute on function public.demo_set_low_stock(uuid, text, int) to service_role;

create or replace function app.demo_lead_or_refuse(p_lead uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.leads l
    where l.id = p_lead and coalesce(l.utm ->> 'source', '') = 'demo-seed'
  ) then
    raise exception 'That lead is not demo data' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.demo_lead_or_refuse(uuid) from public, anon, authenticated;

create or replace function public.demo_skip_lead_alerts(p_actor uuid, p_lead uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  update public.lead_alerts
  set status = 'skipped'
  where lead_id = p_lead and status in ('pending', 'sending');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.demo_skip_lead_alerts(uuid, uuid) from public, anon, authenticated;
grant execute on function public.demo_skip_lead_alerts(uuid, uuid) to service_role;

create or replace function public.demo_set_lead_status(p_actor uuid, p_lead uuid, p_status text, p_lost_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  if p_status is null or p_status not in ('new', 'contacted', 'qualified', 'won', 'lost', 'spam') then
    raise exception 'That lead status is not recognised' using errcode = '42501';
  end if;
  if p_status = 'lost' and char_length(btrim(coalesce(p_lost_reason, ''))) < 1 then
    raise exception 'A lost lead needs a reason' using errcode = '42501';
  end if;
  update public.leads
  set status = p_status::public.lead_status,
      lost_reason = case when p_status = 'lost' then btrim(p_lost_reason) else null end
  where id = p_lead;
end;
$$;
revoke all on function public.demo_set_lead_status(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.demo_set_lead_status(uuid, uuid, text, text) to service_role;

create or replace function public.demo_assign_lead(p_actor uuid, p_lead uuid, p_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  -- Local assigns to inactive Demo staff, who have no login. Staging skips
  -- those accounts and assigns to an active owner instead.
  if not exists (
    select 1 from public.admin_users a
    where a.id = p_owner
      and (
        (a.email like '%@example.com' and a.full_name like 'Demo %')
        or (a.is_active and a.role = 'owner')
      )
  ) then
    raise exception 'Demo leads can only be assigned to demo staff or an active owner' using errcode = '42501';
  end if;
  update public.leads set owner_id = p_owner where id = p_lead;
end;
$$;
revoke all on function public.demo_assign_lead(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.demo_assign_lead(uuid, uuid, uuid) to service_role;

create or replace function public.demo_set_follow_up(p_actor uuid, p_lead uuid, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  update public.leads set next_follow_up_at = p_at where id = p_lead;
end;
$$;
revoke all on function public.demo_set_follow_up(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.demo_set_follow_up(uuid, uuid, timestamptz) to service_role;

create or replace function public.demo_add_lead_note(p_actor uuid, p_lead uuid, p_body text, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  if p_kind not in ('note', 'call', 'whatsapp', 'email', 'visit') then
    raise exception 'That note kind is not recognised' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.lead_notes n
    where n.lead_id = p_lead and n.kind = p_kind and n.body = p_body
  ) then
    return;
  end if;
  insert into public.lead_notes (lead_id, body, kind, actor_id)
  values (p_lead, p_body, p_kind, p_actor);
end;
$$;
revoke all on function public.demo_add_lead_note(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.demo_add_lead_note(uuid, uuid, text, text) to service_role;

create or replace function public.demo_backdate_lead(p_actor uuid, p_lead uuid, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  update public.leads set created_at = p_at where id = p_lead;
end;
$$;
revoke all on function public.demo_backdate_lead(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.demo_backdate_lead(uuid, uuid, timestamptz) to service_role;

create or replace function public.demo_set_request_due(p_actor uuid, p_lead uuid, p_due timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  update public.data_requests set due_at = p_due where lead_id = p_lead;
end;
$$;
revoke all on function public.demo_set_request_due(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.demo_set_request_due(uuid, uuid, timestamptz) to service_role;

create or replace function public.demo_expire_quote(p_actor uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  update public.quotes
  set status = 'expired'
  where id = p_id
    and status = 'sent'
    and valid_until < (now() at time zone 'Asia/Kolkata')::date
    and coalesce(internal_notes, '') like '%demo-seed%';
  if not found then
    raise exception 'That demo quotation cannot be expired' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.demo_expire_quote(uuid, uuid) from public, anon, authenticated;
grant execute on function public.demo_expire_quote(uuid, uuid) to service_role;

create or replace function public.demo_link_quote_lead(p_actor uuid, p_quote uuid, p_lead uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  perform app.demo_lead_or_refuse(p_lead);
  update public.quotes
  set lead_id = p_lead
  where id = p_quote
    and coalesce(internal_notes, '') like '%demo-seed%'
    and (lead_id is null or lead_id = p_lead);
  if not found then
    raise exception 'That demo quotation cannot be linked' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.demo_link_quote_lead(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.demo_link_quote_lead(uuid, uuid, uuid) to service_role;

-- A verified agreement row, with no file in the dealer-docs bucket, lets the
-- real status RPC and its trigger run. demo_clear and demo_drop_seed_agreements
-- remove it, so the documents list stays empty.
create or replace function public.demo_seed_agreement(p_actor uuid, p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  if not exists (
    select 1 from public.organisations o
    where o.id = p_org and o.name like 'Demo %'
  ) then
    raise exception 'Only a demo dealer can take a seed agreement' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.dealer_documents
    where organisation_id = p_org and kind = 'agreement' and verified_at is not null
  ) then
    return;
  end if;
  insert into public.dealer_documents (
    organisation_id, kind, storage_path, verified_by, verified_at, uploaded_by
  ) values (
    p_org, 'agreement', 'demo-seed/' || p_org::text || '/agreement', p_actor, now(), p_actor
  );
end;
$$;
revoke all on function public.demo_seed_agreement(uuid, uuid) from public, anon, authenticated;
grant execute on function public.demo_seed_agreement(uuid, uuid) to service_role;

create or replace function public.demo_drop_seed_agreements(p_actor uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed int;
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  delete from public.dealer_documents d
  using public.organisations o
  where d.organisation_id = o.id
    and o.name like 'Demo %'
    and d.storage_path like 'demo-seed/%';
  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;
revoke all on function public.demo_drop_seed_agreements(uuid) from public, anon, authenticated;
grant execute on function public.demo_drop_seed_agreements(uuid) to service_role;

create or replace function public.demo_clear(p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_net int;
  v_removed jsonb := '{}'::jsonb;
  v_left int;
begin
  perform app.demo_environment_ok();
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);

  for v_row in
    select m.variant_id, sum(m.delta)::int as net
    from public.stock_movements m
    left join public.orders o on o.id = m.order_id
    where coalesce(m.note, '') like '%demo-seed%'
       or coalesce(o.ship_line2, '') = 'demo-seed'
    group by m.variant_id
  loop
    v_net := v_row.net;
    if v_net <> 0 then
      perform app.adjust_stock(v_row.variant_id, -v_net, 'correction', null, 'demo-seed clear');
    end if;
  end loop;

  -- Orders, payments, stock movements and order events cannot be deleted:
  -- the ledger and the event log are append-only, and they restrict the order.
  select count(*) into v_left from public.orders where ship_line2 = 'demo-seed';
  v_removed := v_removed || jsonb_build_object('demo_orders_left', v_left);

  -- A sent, expired or lost quotation is frozen, so its lines cannot be deleted
  -- until it is a draft again. The status change does not touch the money fields
  -- the freeze trigger protects. Accepted quotations stay, because the order does.
  update public.quotes q
  set status = 'draft'
  where coalesce(q.internal_notes, '') like '%demo-seed%'
    and q.order_id is null
    and not exists (select 1 from public.orders o where o.quote_id = q.id)
    and q.status not in ('draft', 'pending_approval', 'approved');

  delete from public.quote_lines ql
  using public.quotes q
  where ql.quote_id = q.id
    and coalesce(q.internal_notes, '') like '%demo-seed%'
    and q.order_id is null
    and not exists (select 1 from public.orders o where o.quote_id = q.id);
  delete from public.quotes q
  where coalesce(q.internal_notes, '') like '%demo-seed%'
    and q.order_id is null
    and not exists (select 1 from public.orders o where o.quote_id = q.id);

  delete from public.data_requests d
  using public.leads l
  where d.lead_id = l.id and coalesce(l.utm ->> 'source', '') = 'demo-seed';

  -- lead_notes is append-only, so a lead that has a note or a call cannot be removed.
  delete from public.leads l
  where coalesce(l.utm ->> 'source', '') = 'demo-seed'
    and not exists (select 1 from public.lead_notes n where n.lead_id = l.id)
    and not exists (select 1 from public.quotes q where q.lead_id = l.id)
    and not exists (select 1 from public.data_requests d where d.lead_id = l.id);

  -- dealer_notes is append-only. The trigger is off only for this delete of
  -- Demo organisations, then switched back on before the function returns.
  begin
    alter table public.dealer_notes disable trigger dealer_notes_append_only;
    delete from public.dealer_notes n
    using public.organisations o
    where n.organisation_id = o.id and o.name like 'Demo %';
    alter table public.dealer_notes enable trigger dealer_notes_append_only;
  exception when others then
    alter table public.dealer_notes enable trigger dealer_notes_append_only;
    raise;
  end;

  delete from public.dealer_documents d
  using public.organisations o
  where d.organisation_id = o.id and o.name like 'Demo %';

  delete from public.dealer_profiles p
  using public.organisations o
  where p.organisation_id = o.id and o.name like 'Demo %';

  delete from public.dealer_price_tiers t
  where t.name = 'Demo Dealer Standard'
    and not exists (
      select 1 from public.dealer_profiles p where p.price_tier_id = t.id
    );

  delete from public.organisation_contacts oc
  using public.organisations o
  where oc.organisation_id = o.id and o.name like 'Demo %';
  delete from public.organisation_sites s
  using public.organisations o
  where s.organisation_id = o.id
    and o.name like 'Demo %'
    and not exists (select 1 from public.quotes q where q.site_id = s.id)
    and not exists (select 1 from public.orders ord where ord.organisation_id = o.id);
  delete from public.organisations o
  where o.name like 'Demo %'
    and not exists (select 1 from public.quotes q where q.organisation_id = o.id)
    and not exists (select 1 from public.orders ord where ord.organisation_id = o.id);

  delete from public.product_variants v
  using public.products p
  where v.product_id = p.id and p.slug = 'demo-cooler'
    and not exists (select 1 from public.order_items i where i.variant_id = v.id)
    and not exists (select 1 from public.quote_lines ql where ql.variant_id = v.id)
    and not exists (select 1 from public.stock_movements m where m.variant_id = v.id);
  delete from public.products p
  where p.slug = 'demo-cooler'
    and not exists (select 1 from public.product_variants v where v.product_id = p.id);

  delete from public.admin_users a
  where a.email like '%@example.com'
    and a.full_name like 'Demo %'
    and not exists (select 1 from public.lead_notes n where n.actor_id = a.id)
    and not exists (select 1 from public.leads l where l.owner_id = a.id);

  select count(*) into v_left from public.leads where coalesce(utm ->> 'source', '') = 'demo-seed';
  return v_removed || jsonb_build_object(
    'ok', true,
    'demo_leads_left', v_left,
    'kept_orders', (select count(*) from public.orders where ship_line2 = 'demo-seed'),
    'kept_payments', (
      select count(*) from public.payments p
      where p.reference like 'DEMO-%'
         or p.order_id in (select id from public.orders where ship_line2 = 'demo-seed')
    ),
    'kept_stock_movements', (
      select count(*) from public.stock_movements m
      left join public.orders o on o.id = m.order_id
      where coalesce(m.note, '') like '%demo-seed%'
         or coalesce(o.ship_line2, '') = 'demo-seed'
    ),
    'kept_noted_leads', (
      select count(*) from public.leads l
      where coalesce(l.utm ->> 'source', '') = 'demo-seed'
        and exists (select 1 from public.lead_notes n where n.lead_id = l.id)
    ),
    'kept_accepted_quotes', (
      select count(*) from public.quotes q
      where coalesce(q.internal_notes, '') like '%demo-seed%'
        and q.status = 'accepted'
    )
  );
end;
$$;
revoke all on function public.demo_clear(uuid) from public, anon, authenticated;
grant execute on function public.demo_clear(uuid) to service_role;

notify pgrst, 'reload schema';
