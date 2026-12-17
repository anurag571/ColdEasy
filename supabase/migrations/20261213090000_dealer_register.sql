-- Internal dealer register. A dealer is an organisation of type dealer or distributor.
-- Writes are service-role RPCs. Staff read through RLS and dealer_register.

create type public.dealer_status as enum (
  'applicant', 'onboarding', 'active', 'suspended', 'terminated'
);

create table public.dealer_price_tiers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  discount_bps int not null check (discount_bps between 0 and 4000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name)
);
create trigger dealer_price_tiers_touch before update on public.dealer_price_tiers
  for each row execute function app.touch_updated_at();

create table public.dealer_tier_prices (
  tier_id uuid not null references public.dealer_price_tiers (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id),
  price_paise int not null check (price_paise > 0),
  primary key (tier_id, variant_id)
);

create table public.dealer_profiles (
  organisation_id uuid primary key references public.organisations (id),
  status public.dealer_status not null default 'applicant',
  territory_state_codes char(2)[] not null check (cardinality(territory_state_codes) >= 1),
  territory_districts text[] not null default '{}',
  is_exclusive boolean not null default false,
  price_tier_id uuid references public.dealer_price_tiers (id),
  agreement_start date,
  agreement_end date,
  credit_days int not null default 0 check (credit_days between 0 and 90),
  security_deposit_paise int not null default 0 check (security_deposit_paise >= 0),
  account_manager_id uuid references public.admin_users (id),
  source_lead_id uuid references public.leads (id),
  next_follow_up_on date,
  onboarded_on date,
  terminated_on date,
  termination_reason text check (termination_reason is null or length(termination_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (agreement_end is null or agreement_start is null or agreement_end > agreement_start)
);
create trigger dealer_profiles_touch before update on public.dealer_profiles
  for each row execute function app.touch_updated_at();

create table public.dealer_documents (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id),
  kind text not null check (kind in ('agreement', 'gst_certificate', 'pan', 'cancelled_cheque', 'shop_photo', 'trade_licence', 'other')),
  storage_path text not null,
  expires_on date,
  verified_by uuid references public.admin_users (id),
  verified_at timestamptz,
  uploaded_by uuid references public.admin_users (id),
  created_at timestamptz not null default now()
);

create table public.dealer_notes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id),
  body text not null check (length(btrim(body)) between 1 and 2000),
  kind text not null check (kind in ('note', 'call', 'visit', 'whatsapp')),
  created_by uuid references public.admin_users (id),
  created_at timestamptz not null default now()
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dealer-docs', 'dealer-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];

-- ---------------------------------------------------------------------------
-- GSTIN checksum (mod 36) and dealer organisation type.
-- ---------------------------------------------------------------------------
create function app.gstin_checksum_ok(p_gstin text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_chars constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  v_body text;
  v_sum int := 0;
  v_i int;
  v_code int;
  v_product int;
  v_check int;
begin
  if p_gstin is null or p_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    return false;
  end if;
  v_body := left(p_gstin, 14);
  for v_i in 1..14 loop
    v_code := position(substr(v_body, v_i, 1) in v_chars) - 1;
    v_product := v_code * (case when v_i % 2 = 1 then 1 else 2 end);
    v_sum := v_sum + (v_product / 36) + (v_product % 36);
  end loop;
  v_check := (36 - (v_sum % 36)) % 36;
  return substr(p_gstin, 15, 1) = substr(v_chars, v_check + 1, 1);
end;
$$;
revoke all on function app.gstin_checksum_ok(text) from public, anon, authenticated;
grant execute on function app.gstin_checksum_ok(text) to service_role;

create function app.guard_dealer_gstin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.type in ('dealer', 'distributor') and new.gstin is not null and not app.gstin_checksum_ok(new.gstin) then
    raise exception 'GSTIN checksum is not valid' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger organisations_dealer_gstin before insert or update of type, gstin on public.organisations
  for each row execute function app.guard_dealer_gstin();

create function app.guard_dealer_profile_org()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_type public.org_type;
begin
  select type into v_type from public.organisations where id = new.organisation_id;
  if v_type is null or v_type not in ('dealer', 'distributor') then
    raise exception 'A dealer profile needs an organisation of type dealer or distributor' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger dealer_profiles_org before insert or update of organisation_id on public.dealer_profiles
  for each row execute function app.guard_dealer_profile_org();

-- ---------------------------------------------------------------------------
-- Price and territory.
-- ---------------------------------------------------------------------------
create function app.dealer_unit_price(p_org uuid, p_variant uuid)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status public.dealer_status;
  v_tier uuid;
  v_discount int;
  v_active boolean;
  v_sku text;
  v_price int;
  v_floor int;
  v_mrp int;
  v_override int;
  v_raw numeric;
  v_result int;
begin
  select status, price_tier_id into v_status, v_tier
  from public.dealer_profiles where organisation_id = p_org;
  if v_status is distinct from 'active' or v_tier is null then
    return null;
  end if;
  select discount_bps, is_active into v_discount, v_active
  from public.dealer_price_tiers where id = v_tier;
  if not found or not v_active then
    return null;
  end if;
  select sku, price_paise, price_floor_paise, mrp_paise
  into v_sku, v_price, v_floor, v_mrp
  from public.product_variants where id = p_variant;
  if v_price is null then
    return null;
  end if;
  select price_paise into v_override
  from public.dealer_tier_prices where tier_id = v_tier and variant_id = p_variant;
  if v_override is not null then
    v_result := v_override;
  else
    v_raw := v_price::numeric * (10000 - v_discount) / 10000.0;
    v_result := (round(v_raw / 100.0) * 100)::int;
  end if;
  if v_floor is not null and v_result < v_floor then
    raise exception 'Dealer price for % is below the floor', v_sku using errcode = '42501';
  end if;
  if v_mrp is not null and v_result > v_mrp then
    raise exception 'Dealer price for % is above MRP', v_sku using errcode = '42501';
  end if;
  return v_result;
end;
$$;
revoke all on function app.dealer_unit_price(uuid, uuid) from public, anon, authenticated;

create function app.dealer_territories_overlap(
  a_states char(2)[], a_districts text[], b_states char(2)[], b_districts text[]
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1
    from unnest(coalesce(a_states, '{}'::char(2)[])) sa
    join unnest(coalesce(b_states, '{}'::char(2)[])) sb on sa = sb
  ) and (
    cardinality(coalesce(a_districts, '{}'::text[])) = 0
    or cardinality(coalesce(b_districts, '{}'::text[])) = 0
    or exists (
      select 1
      from unnest(coalesce(a_districts, '{}'::text[])) da
      join unnest(coalesce(b_districts, '{}'::text[])) db
        on lower(btrim(da)) = lower(btrim(db))
        and btrim(da) <> ''
    )
  );
$$;
revoke all on function app.dealer_territories_overlap(char(2)[], text[], char(2)[], text[]) from public, anon, authenticated;

create function app.dealer_activation_missing(p_org uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.dealer_profiles%rowtype;
  v_org public.organisations%rowtype;
  v_missing text[] := '{}';
begin
  select * into v_profile from public.dealer_profiles where organisation_id = p_org;
  select * into v_org from public.organisations where id = p_org;
  if v_org.gstin is null or not app.gstin_checksum_ok(v_org.gstin) then
    v_missing := array_append(v_missing, 'GSTIN');
  end if;
  if not exists (
    select 1 from public.organisation_contacts
    where organisation_id = p_org and is_primary
  ) then
    v_missing := array_append(v_missing, 'a primary contact');
  end if;
  if not exists (select 1 from public.organisation_sites where organisation_id = p_org) then
    v_missing := array_append(v_missing, 'a site');
  end if;
  if v_profile.price_tier_id is null then
    v_missing := array_append(v_missing, 'a price tier');
  end if;
  if v_profile.agreement_start is null then
    v_missing := array_append(v_missing, 'an agreement start date');
  end if;
  if not exists (
    select 1 from public.dealer_documents
    where organisation_id = p_org and kind = 'agreement' and verified_at is not null
  ) then
    v_missing := array_append(v_missing, 'a verified agreement');
  end if;
  if cardinality(v_missing) = 0 then
    return null;
  end if;
  return 'Cannot activate yet. Still needed: ' || array_to_string(v_missing, ', ') || '.';
end;
$$;
revoke all on function app.dealer_activation_missing(uuid) from public, anon, authenticated;

create function app.actor_role()
returns public.admin_role
language sql
stable
security definer
set search_path = ''
as $$
  select case when a.role = 'developer' then 'owner'::public.admin_role else a.role end
  from public.admin_users a
  where a.id = nullif(current_setting('app.actor_id', true), '')::uuid
    and a.is_active;
$$;
revoke all on function app.actor_role() from public, anon, authenticated;

create function app.dealer_exclusive_conflict(p_org uuid, p_states char(2)[], p_districts text[], p_exclusive boolean)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from public.dealer_profiles p
  join public.organisations o on o.id = p.organisation_id
  where p.status = 'active'
    and p.organisation_id <> p_org
    and (p.is_exclusive or p_exclusive)
    and app.dealer_territories_overlap(p_states, p_districts, p.territory_state_codes, p.territory_districts)
  limit 1;
$$;
revoke all on function app.dealer_exclusive_conflict(uuid, char(2)[], text[], boolean) from public, anon, authenticated;

create function app.guard_dealer_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.admin_role;
  v_missing text;
  v_other text;
  v_allowed boolean;
begin
  v_role := app.actor_role();
  if tg_op = 'UPDATE' and old.status = 'terminated' and new.status is distinct from old.status then
    raise exception 'A terminated dealer cannot change status' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    v_allowed := (old.status = 'applicant' and new.status in ('onboarding', 'terminated'))
      or (old.status = 'onboarding' and new.status in ('active', 'terminated'))
      or (old.status = 'active' and new.status in ('suspended', 'terminated'))
      or (old.status = 'suspended' and new.status in ('active', 'terminated'));
    if not v_allowed then
      raise exception 'That status change is not allowed' using errcode = '42501';
    end if;
  end if;
  if v_role = 'operations' and (
    (tg_op = 'INSERT' and (new.price_tier_id is not null or new.is_exclusive))
    or (tg_op = 'UPDATE' and (
      new.price_tier_id is distinct from old.price_tier_id
      or new.is_exclusive is distinct from old.is_exclusive
      or new.status = 'terminated'
    ))
  ) then
    raise exception 'Only the owner can change the tier, exclusive territory, or terminate a dealer' using errcode = '42501';
  end if;
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    v_missing := app.dealer_activation_missing(new.organisation_id);
    if v_missing is not null then
      raise exception '%', v_missing using errcode = '42501';
    end if;
    new.onboarded_on := coalesce(new.onboarded_on, (now() at time zone 'Asia/Kolkata')::date);
  end if;
  if new.status = 'active' and (
    tg_op = 'INSERT'
    or old.status is distinct from 'active'
    or new.is_exclusive is distinct from old.is_exclusive
    or new.territory_state_codes is distinct from old.territory_state_codes
    or new.territory_districts is distinct from old.territory_districts
  ) then
    v_other := app.dealer_exclusive_conflict(new.organisation_id, new.territory_state_codes, new.territory_districts, new.is_exclusive);
    if v_other is not null then
      raise exception 'Territory overlaps %.', v_other using errcode = '42501';
    end if;
  end if;
  if new.status = 'terminated' and (tg_op = 'INSERT' or old.status is distinct from 'terminated') then
    new.terminated_on := coalesce(new.terminated_on, (now() at time zone 'Asia/Kolkata')::date);
  end if;
  return new;
end;
$$;
create trigger dealer_profiles_guard before insert or update on public.dealer_profiles
  for each row execute function app.guard_dealer_profile();

create function app.audit_dealer_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_old jsonb;
  v_new jsonb;
  v_keys text[] := array['status', 'price_tier_id', 'is_exclusive', 'territory_state_codes', 'account_manager_id'];
begin
  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  if tg_op = 'UPDATE' and (
    select jsonb_object_agg(e.key, e.value) from jsonb_each(v_old) e where e.key = any (v_keys)
  ) is not distinct from (
    select jsonb_object_agg(e.key, e.value) from jsonb_each(v_new) e where e.key = any (v_keys)
  ) then
    return new;
  end if;
  v_actor := nullif(current_setting('app.actor_id', true), '')::uuid;
  insert into public.audit_log (actor_id, actor_role, table_name, row_id, action, before, after)
  values (
    v_actor,
    (select role::text from public.admin_users where id = v_actor),
    'dealer_profiles',
    coalesce(new.organisation_id, old.organisation_id)::text,
    lower(tg_op),
    (select jsonb_object_agg(e.key, e.value) from jsonb_each(v_old) e where e.key = any (v_keys)),
    (select jsonb_object_agg(e.key, e.value) from jsonb_each(v_new) e where e.key = any (v_keys))
  );
  return coalesce(new, old);
end;
$$;
create trigger dealer_profiles_audit after insert or update or delete on public.dealer_profiles
  for each row execute function app.audit_dealer_profile();

create function app.block_dealer_note_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'dealer_notes is append-only' using errcode = '42501';
end;
$$;
create trigger dealer_notes_append_only before update or delete on public.dealer_notes
  for each row execute function app.block_dealer_note_change();

-- New quotations for an active dealer use the dealer price as the list price.
-- Older quotations keep the prices already stored.
create function app.quote_lines_apply_dealer_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_created timestamptz;
  v_catalogue int;
  v_dealer int;
begin
  if new.kind <> 'catalogue' or new.variant_id is null then
    return new;
  end if;
  select organisation_id, created_at into v_org, v_created from public.quotes where id = new.quote_id;
  if v_created is distinct from transaction_timestamp() then
    return new;
  end if;
  v_dealer := app.dealer_unit_price(v_org, new.variant_id);
  if v_dealer is null then
    return new;
  end if;
  select price_paise into v_catalogue from public.product_variants where id = new.variant_id;
  if new.unit_price_incl_paise = v_catalogue then
    new.unit_price_incl_paise := v_dealer;
    new.line_total_paise := v_dealer * new.qty;
  end if;
  new.list_unit_price_incl_paise := v_dealer;
  return new;
end;
$$;
create trigger quote_lines_dealer_price before insert on public.quote_lines
  for each row execute function app.quote_lines_apply_dealer_price();

create function app.quote_finish_new_totals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total int;
begin
  if (select created_at from public.quotes where id = new.quote_id) is distinct from transaction_timestamp() then
    return null;
  end if;
  select coalesce(sum(line_total_paise), 0) into v_total
  from public.quote_lines where quote_id = new.quote_id;
  update public.quotes
  set subtotal_paise = v_total,
      total_paise = v_total,
      approval_reasons = app.quote_approval_reasons(id)
  where id = new.quote_id;
  return null;
end;
$$;
create constraint trigger quote_lines_dealer_totals
after insert on public.quote_lines
deferrable initially deferred
for each row execute function app.quote_finish_new_totals();

-- ---------------------------------------------------------------------------
-- Reads.
-- ---------------------------------------------------------------------------
alter table public.dealer_profiles enable row level security;
alter table public.dealer_documents enable row level security;
alter table public.dealer_notes enable row level security;
alter table public.dealer_price_tiers enable row level security;
alter table public.dealer_tier_prices enable row level security;
revoke all on public.dealer_profiles, public.dealer_documents, public.dealer_notes, public.dealer_price_tiers, public.dealer_tier_prices from public, anon, authenticated;
grant select on public.dealer_profiles, public.dealer_documents, public.dealer_notes, public.dealer_price_tiers, public.dealer_tier_prices to authenticated;

create policy "dealer profiles: owner and operations" on public.dealer_profiles
  for select to authenticated using ((select app.has_role('owner', 'operations')));
create policy "dealer documents: owner and operations" on public.dealer_documents
  for select to authenticated using ((select app.has_role('owner', 'operations')));
create policy "dealer notes: desk" on public.dealer_notes
  for select to authenticated using ((select app.has_role('owner', 'operations', 'marketing')));
create policy "dealer tiers: owner and operations" on public.dealer_price_tiers
  for select to authenticated using ((select app.has_role('owner', 'operations')));
create policy "dealer tier prices: owner and operations" on public.dealer_tier_prices
  for select to authenticated using ((select app.has_role('owner', 'operations')));

create view public.dealer_register with (security_invoker = false) as
select
  p.organisation_id,
  o.name,
  o.type,
  case when app.has_role('owner', 'operations', 'marketing') then o.gstin end as gstin,
  p.status,
  p.territory_state_codes,
  p.territory_districts,
  case when app.has_role('owner', 'operations', 'marketing') then p.is_exclusive end as is_exclusive,
  case when app.has_role('owner', 'operations') then p.price_tier_id end as price_tier_id,
  case when app.has_role('owner', 'operations') then t.name end as tier_name,
  case when app.has_role('owner', 'operations', 'marketing') then p.account_manager_id end as account_manager_id,
  case when app.has_role('owner', 'operations', 'marketing') then m.full_name end as account_manager_name,
  case when app.has_role('owner', 'operations') then p.security_deposit_paise end as security_deposit_paise,
  case when app.has_role('owner', 'operations', 'marketing') then p.agreement_start end as agreement_start,
  case when app.has_role('owner', 'operations', 'marketing') then p.agreement_end end as agreement_end,
  case when app.has_role('owner', 'operations', 'marketing') then p.credit_days end as credit_days,
  case when app.has_role('owner', 'operations', 'marketing') then p.next_follow_up_on end as next_follow_up_on,
  case when app.has_role('owner', 'operations', 'marketing') then p.onboarded_on end as onboarded_on,
  p.source_lead_id,
  c.name as primary_contact_name,
  c.mobile_e164 as primary_contact_mobile,
  case when app.has_role('owner', 'operations', 'marketing') then (
    select max(ord.created_at)::date from public.orders ord where ord.organisation_id = p.organisation_id
  ) end as last_order_on,
  case when app.has_role('owner', 'operations') then (
    select coalesce(sum(ord.total_paise), 0)::int
    from public.orders ord
    where ord.organisation_id = p.organisation_id
      and ord.status in ('paid', 'packed', 'dispatched', 'delivered')
      and ord.created_at >= (
        case when extract(month from (now() at time zone 'Asia/Kolkata')) >= 4
          then make_date(extract(year from (now() at time zone 'Asia/Kolkata'))::int, 4, 1)
          else make_date(extract(year from (now() at time zone 'Asia/Kolkata'))::int - 1, 4, 1)
        end
      )
  ) + (
    select coalesce(sum(q.total_paise), 0)::int
    from public.quotes q
    where q.organisation_id = p.organisation_id
      and q.status = 'accepted'
      and q.order_id is null
      and q.accepted_at >= (
        case when extract(month from (now() at time zone 'Asia/Kolkata')) >= 4
          then make_date(extract(year from (now() at time zone 'Asia/Kolkata'))::int, 4, 1)
          else make_date(extract(year from (now() at time zone 'Asia/Kolkata'))::int - 1, 4, 1)
        end
      )
  ) end as fy_sales_paise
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
where app.has_role('owner', 'operations', 'marketing', 'support');

grant select on public.dealer_register to authenticated;

create function public.dealer_quote_prices(p_org uuid)
returns table (variant_id uuid, sku text, price_paise int, tier_name text, price_error text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_variant record;
  v_tier text;
  v_price int;
begin
  if not app.has_role('owner', 'operations', 'support') then
    return;
  end if;
  select t.name into v_tier
  from public.dealer_profiles p
  join public.dealer_price_tiers t on t.id = p.price_tier_id
  where p.organisation_id = p_org and p.status = 'active' and t.is_active;
  if v_tier is null then
    return;
  end if;
  for v_variant in
    select v.id, v.sku
    from public.product_variants v
    join public.products pr on pr.id = v.product_id
    where v.archived_at is null
      and pr.archived_at is null
      and v.price_paise is not null
      and v.gst_rate_bps is not null
      and v.hsn_code is not null
  loop
    variant_id := v_variant.id;
    sku := v_variant.sku;
    tier_name := v_tier;
    price_paise := null;
    price_error := null;
    begin
      v_price := app.dealer_unit_price(p_org, v_variant.id);
      price_paise := v_price;
    exception when others then
      price_error := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;
revoke all on function public.dealer_quote_prices(uuid) from public, anon;
grant execute on function public.dealer_quote_prices(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Writes. service_role only.
-- ---------------------------------------------------------------------------
create function public.admin_save_dealer(p_actor uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_role public.admin_role;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  v_role := (select case when role = 'developer' then 'owner'::public.admin_role else role end from public.admin_users where id = p_actor);
  v_org := (p ->> 'organisation_id')::uuid;
  if v_org is null then
    raise exception 'Choose a dealer' using errcode = '42501';
  end if;
  if v_role <> 'owner' and (p ? 'price_tier_id' or p ? 'is_exclusive' or p ? 'security_deposit_paise') then
    raise exception 'Only the owner can change the tier, exclusive territory, or the deposit' using errcode = '42501';
  end if;
  insert into public.dealer_profiles (
    organisation_id, territory_state_codes, territory_districts, is_exclusive, price_tier_id,
    agreement_start, agreement_end, credit_days, security_deposit_paise, account_manager_id,
    source_lead_id, next_follow_up_on
  ) values (
    v_org,
    coalesce((select array_agg(value::char(2)) from jsonb_array_elements_text(coalesce(p -> 'territory_state_codes', '[]'::jsonb))), '{}'::char(2)[]),
    coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(p -> 'territory_districts', '[]'::jsonb))), '{}'::text[]),
    coalesce((p ->> 'is_exclusive')::boolean, false),
    nullif(p ->> 'price_tier_id', '')::uuid,
    nullif(p ->> 'agreement_start', '')::date,
    nullif(p ->> 'agreement_end', '')::date,
    coalesce((p ->> 'credit_days')::int, 0),
    coalesce((p ->> 'security_deposit_paise')::int, 0),
    nullif(p ->> 'account_manager_id', '')::uuid,
    nullif(p ->> 'source_lead_id', '')::uuid,
    nullif(p ->> 'next_follow_up_on', '')::date
  )
  on conflict (organisation_id) do update set
    territory_state_codes = excluded.territory_state_codes,
    territory_districts = excluded.territory_districts,
    agreement_start = excluded.agreement_start,
    agreement_end = excluded.agreement_end,
    credit_days = excluded.credit_days,
    account_manager_id = excluded.account_manager_id,
    next_follow_up_on = excluded.next_follow_up_on,
    is_exclusive = case when v_role = 'owner' then excluded.is_exclusive else public.dealer_profiles.is_exclusive end,
    price_tier_id = case when v_role = 'owner' then excluded.price_tier_id else public.dealer_profiles.price_tier_id end,
    security_deposit_paise = case when v_role = 'owner' then excluded.security_deposit_paise else public.dealer_profiles.security_deposit_paise end;
  return v_org;
end;
$$;

create function public.admin_set_dealer_status(p_actor uuid, p_org uuid, p_status text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_names text;
  v_profile public.dealer_profiles%rowtype;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_profile from public.dealer_profiles where organisation_id = p_org for update;
  if not found then
    raise exception 'That dealer was not found' using errcode = '42501';
  end if;
  update public.dealer_profiles
  set status = p_status::public.dealer_status,
      termination_reason = case when p_status = 'terminated' then nullif(btrim(p_reason), '') else termination_reason end
  where organisation_id = p_org;
  select string_agg(o.name, ', ') into v_names
  from public.dealer_profiles other
  join public.organisations o on o.id = other.organisation_id
  join public.dealer_profiles mine on mine.organisation_id = p_org
  where other.status = 'active'
    and other.organisation_id <> p_org
    and not other.is_exclusive
    and not mine.is_exclusive
    and app.dealer_territories_overlap(mine.territory_state_codes, mine.territory_districts, other.territory_state_codes, other.territory_districts);
  return jsonb_build_object('organisation_id', p_org, 'warning', case when v_names is null then null else 'Overlaps ' || v_names || '. Neither dealer is exclusive.' end);
end;
$$;

create function public.admin_convert_lead_to_dealer(p_actor uuid, p_lead uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead public.leads%rowtype;
  v_contact public.contacts%rowtype;
  v_org uuid;
  v_code char(2);
  v_type public.org_type;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  select * into v_lead from public.leads where id = p_lead;
  if not found or v_lead.type not in ('distributor', 'partner') then
    raise exception 'Only a distributor or partner lead can become a dealer' using errcode = '42501';
  end if;
  select * into v_contact from public.contacts where id = v_lead.contact_id;
  if nullif(btrim(v_lead.organisation), '') is null then
    v_lead.organisation := nullif(btrim(v_contact.name), '');
  end if;
  v_code := coalesce(app.state_code(v_lead.state), (select state_code from public.organisations where id = v_lead.organisation_id));
  if v_contact.gstin is not null then
    select id into v_org from public.organisations where gstin = upper(v_contact.gstin) and not is_archived limit 1;
  end if;
  if v_org is null and nullif(btrim(v_lead.organisation), '') is not null and v_lead.state is not null then
    select id into v_org
    from public.organisations
    where lower(name) = lower(btrim(v_lead.organisation))
      and lower(state) = lower(btrim(v_lead.state))
      and not is_archived
    limit 1;
  end if;
  if v_org is null then
    v_org := v_lead.organisation_id;
  end if;
  v_type := case when v_lead.type = 'distributor' then 'distributor'::public.org_type else 'dealer'::public.org_type end;
  if v_org is null then
    if nullif(btrim(v_lead.organisation), '') is null or v_code is null then
      raise exception 'Add the organisation and state before converting' using errcode = '42501';
    end if;
    v_org := public.admin_upsert_organisation(p_actor, jsonb_build_object(
      'name', btrim(v_lead.organisation),
      'type', v_type,
      'state', v_lead.state,
      'state_code', v_code,
      'gstin', v_contact.gstin
    ));
  else
    update public.organisations
    set type = case when type in ('dealer', 'distributor') then type else v_type end
    where id = v_org;
  end if;
  perform public.admin_link_contact(p_actor, v_org, v_lead.contact_id, null, true);
  insert into public.dealer_profiles (organisation_id, territory_state_codes, territory_districts, source_lead_id)
  values (
    v_org,
    array[coalesce(v_code, (select state_code from public.organisations where id = v_org))]::char(2)[],
    case when nullif(btrim(v_lead.district), '') is null then '{}'::text[] else array[btrim(v_lead.district)] end,
    p_lead
  )
  on conflict (organisation_id) do update
  set source_lead_id = coalesce(public.dealer_profiles.source_lead_id, excluded.source_lead_id);
  update public.leads
  set status = 'qualified', organisation_id = v_org
  where id = p_lead;
  return v_org;
end;
$$;

create function public.admin_add_dealer_note(p_actor uuid, p_org uuid, p_body text, p_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  insert into public.dealer_notes (organisation_id, body, kind, created_by)
  values (p_org, btrim(p_body), coalesce(nullif(p_kind, ''), 'note'), p_actor)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.admin_save_dealer_tier(p_actor uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
  v_discount int;
  v_price int;
  v_variant record;
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  v_id := nullif(p ->> 'id', '')::uuid;
  v_name := btrim(p ->> 'name');
  v_discount := (p ->> 'discount_bps')::int;
  if v_name is null or v_discount is null then
    raise exception 'A tier needs a name and a discount' using errcode = '42501';
  end if;
  if v_id is null then
    insert into public.dealer_price_tiers (name, discount_bps, is_active)
    values (v_name, v_discount, coalesce((p ->> 'is_active')::boolean, true))
    returning id into v_id;
  else
    update public.dealer_price_tiers
    set name = v_name,
        discount_bps = v_discount,
        is_active = coalesce((p ->> 'is_active')::boolean, is_active)
    where id = v_id;
  end if;
  if p ? 'overrides' and jsonb_typeof(p -> 'overrides') = 'array' then
    delete from public.dealer_tier_prices where tier_id = v_id;
    insert into public.dealer_tier_prices (tier_id, variant_id, price_paise)
    select v_id, (item ->> 'variant_id')::uuid, (item ->> 'price_paise')::int
    from jsonb_array_elements(p -> 'overrides') item;
  end if;
  for v_variant in
    select v.id
    from public.product_variants v
    where v.archived_at is null and v.price_paise is not null
  loop
    v_price := null;
    select price_paise into v_price from public.dealer_tier_prices where tier_id = v_id and variant_id = v_variant.id;
    if v_price is null then
      select (round((v.price_paise::numeric * (10000 - t.discount_bps) / 10000.0) / 100.0) * 100)::int
      into v_price
      from public.product_variants v
      join public.dealer_price_tiers t on t.id = v_id
      where v.id = v_variant.id;
    end if;
    perform 1 from public.product_variants v
    where v.id = v_variant.id
      and (v.price_floor_paise is null or v_price >= v.price_floor_paise)
      and (v.mrp_paise is null or v_price <= v.mrp_paise);
    if not found then
      raise exception 'Dealer price for % is below the floor or above MRP', (select sku from public.product_variants where id = v_variant.id) using errcode = '42501';
    end if;
  end loop;
  return v_id;
end;
$$;

create function public.admin_register_dealer_document(p_actor uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  insert into public.dealer_documents (organisation_id, kind, storage_path, expires_on, uploaded_by)
  values (
    (p ->> 'organisation_id')::uuid,
    p ->> 'kind',
    p ->> 'storage_path',
    nullif(p ->> 'expires_on', '')::date,
    p_actor
  )
  returning id into v_id;
  return v_id;
end;
$$;

create function public.admin_verify_dealer_document(p_actor uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_staff(p_actor, array['owner']::public.admin_role[]);
  update public.dealer_documents
  set verified_by = p_actor, verified_at = now()
  where id = p_id;
  if not found then
    raise exception 'That document was not found' using errcode = '42501';
  end if;
end;
$$;

create function public.admin_export_dealers(p_actor uuid)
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
    'name', name,
    'type', type,
    'gstin', gstin,
    'status', status,
    'territory_state_codes', territory_state_codes,
    'territory_districts', territory_districts,
    'tier_name', tier_name,
    'account_manager_name', account_manager_name,
    'last_order_on', last_order_on,
    'fy_sales_paise', fy_sales_paise,
    'next_follow_up_on', next_follow_up_on,
    'primary_contact_name', primary_contact_name,
    'primary_contact_mobile', primary_contact_mobile
  )), '[]'::jsonb), count(*)::int
  into v_rows, v_count
  from public.dealer_register;
  insert into public.export_log (actor_id, actor_role, export_kind, filters, row_count)
  values (p_actor, (select role::text from public.admin_users where id = p_actor), 'dealers', '{}'::jsonb, v_count);
  return jsonb_build_object('rows', v_rows, 'row_count', v_count);
end;
$$;

create function public.admin_ensure_dealer_contact(p_actor uuid, p_org uuid, p_name text, p_mobile text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact uuid;
  v_mobile text;
  v_name text;
begin
  perform app.assert_staff(p_actor, array['owner', 'operations']::public.admin_role[]);
  if not exists (select 1 from public.dealer_profiles where organisation_id = p_org) then
    raise exception 'That dealer was not found' using errcode = '42501';
  end if;
  v_mobile := nullif(btrim(p_mobile), '');
  v_name := nullif(btrim(p_name), '');
  if v_mobile is null or v_mobile !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'Enter an Indian mobile number' using errcode = '42501';
  end if;
  if v_name is null or length(v_name) not between 2 and 80 then
    raise exception 'Enter the contact name' using errcode = '42501';
  end if;
  select id into v_contact from public.contacts where mobile_e164 = v_mobile;
  if v_contact is null then
    insert into public.contacts (mobile_e164, name) values (v_mobile, v_name) returning id into v_contact;
  end if;
  perform public.admin_link_contact(p_actor, p_org, v_contact, null, true);
  return v_contact;
end;
$$;

revoke all on function public.admin_save_dealer(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_set_dealer_status(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_convert_lead_to_dealer(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_add_dealer_note(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_save_dealer_tier(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_register_dealer_document(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_verify_dealer_document(uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_export_dealers(uuid) from public, anon, authenticated;
revoke all on function public.admin_ensure_dealer_contact(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_save_dealer(uuid, jsonb) to service_role;
grant execute on function public.admin_set_dealer_status(uuid, uuid, text, text) to service_role;
grant execute on function public.admin_convert_lead_to_dealer(uuid, uuid) to service_role;
grant execute on function public.admin_add_dealer_note(uuid, uuid, text, text) to service_role;
grant execute on function public.admin_save_dealer_tier(uuid, jsonb) to service_role;
grant execute on function public.admin_register_dealer_document(uuid, jsonb) to service_role;
grant execute on function public.admin_verify_dealer_document(uuid, uuid) to service_role;
grant execute on function public.admin_export_dealers(uuid) to service_role;
grant execute on function public.admin_ensure_dealer_contact(uuid, uuid, text, text) to service_role;

-- Privacy: dealer notes that belong to this person's organisation, and a block
-- on erasing a contact of an active dealer.
alter table app.contact_data_sources drop constraint contact_data_sources_via_check;
alter table app.contact_data_sources add constraint contact_data_sources_via_check
  check (via in ('contact', 'contact_id', 'lead_id', 'order_id', 'quote_id', 'organisation_member', 'dealer_notes'));

insert into app.contact_data_sources (source_name, via, columns, only_customer_visible) values
  ('dealer_notes', 'dealer_notes', array['id', 'organisation_id', 'body', 'kind', 'created_at'], false);

create or replace function public.admin_export_contact_data(p_contact_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source record;
  v_rows jsonb;
  v_doc jsonb := '{}'::jsonb;
  v_sql text;
  v_where text;
  v_visible text;
  v_count int := 0;
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can export a person''s data' using errcode = '42501';
  end if;
  if not exists (select 1 from public.contacts where id = p_contact_id) then
    raise exception 'Contact not found' using errcode = '42501';
  end if;
  for v_source in select * from app.contact_data_sources order by source_name loop
    v_visible := case when v_source.only_customer_visible then ' and t.visible_to_customer' else '' end;
    v_where := case v_source.via
      when 'contact' then 't.id = $1'
      when 'contact_id' then 't.contact_id = $1'
      when 'lead_id' then 't.lead_id in (select id from public.leads where contact_id = $1)'
      when 'quote_id' then 't.quote_id in (select id from public.quotes where contact_id = $1)'
      when 'organisation_member' then 't.id in (select organisation_id from public.organisation_contacts where contact_id = $1)'
      when 'dealer_notes' then 't.organisation_id in (select organisation_id from public.organisation_contacts where contact_id = $1)'
      else 't.order_id in (select id from public.orders where contact_id = $1)'
    end;
    v_sql := format(
      'select coalesce(jsonb_agg(case when $2::text[] is null then to_jsonb(t) else (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(t)) as e(key, value) where e.key = any ($2::text[])) end), ''[]''::jsonb) from public.%I t where %s %s',
      v_source.source_name,
      v_where,
      v_visible
    );
    execute v_sql into v_rows using p_contact_id, v_source.columns;
    v_doc := v_doc || jsonb_build_object(v_source.source_name, coalesce(v_rows, '[]'::jsonb));
    v_count := v_count + jsonb_array_length(coalesce(v_rows, '[]'::jsonb));
  end loop;
  perform app.log_export('contact_data', jsonb_build_object('contact_id', p_contact_id), v_count);
  return v_doc;
end;
$$;

create or replace function public.admin_erase_contact(p_contact_id uuid, p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.data_requests%rowtype;
  v_kept text := 'Kept for tax law (CGST Act s.36): orders, order_items, payments, payment_refunds, webhook_events, quotations that became orders, and the dealer business record (GSTIN and invoices). Address fields on orders were kept because they are part of the tax invoice record.';
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can erase personal data' using errcode = '42501';
  end if;
  select * into v_req from public.data_requests where id = p_request_id and contact_id = p_contact_id;
  if not found or v_req.type <> 'erasure' or v_req.identity_verified_at is null then
    raise exception 'Erasure needs a verified erasure request' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.orders o
    where o.contact_id = p_contact_id
      and o.status in ('pending_payment', 'verifying', 'part_paid', 'paid', 'packed', 'dispatched')
  ) then
    raise exception 'Finish or cancel open orders first' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.organisation_contacts oc
    join public.dealer_profiles d on d.organisation_id = oc.organisation_id
    where oc.contact_id = p_contact_id and d.status = 'active'
  ) then
    raise exception 'This person is a contact of an active dealer' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', (select auth.uid())::text, true);
  perform set_config('app.allow_note_erase', 'on', true);
  update public.contacts
  set name = 'Erased', mobile_e164 = null, email = null, pincode = null, persona = null, gstin = null, erased_at = now()
  where id = p_contact_id;
  update public.leads
  set message = null, answers = '{}'::jsonb, organisation = null, district = null
  where contact_id = p_contact_id;
  update public.lead_notes
  set body = '[erased]'
  where lead_id in (select id from public.leads where contact_id = p_contact_id);
  update public.quotes
  set accepted_name = null, accepted_designation = null, accepted_po_no = null, buyer_ref = null, title = null, internal_notes = null, delivery_terms = null
  where contact_id = p_contact_id and order_id is null;
  insert into public.consents (contact_id, purpose, granted, notice_version, source_page)
  select distinct k.contact_id, k.purpose, false, 'erasure', '/admin/privacy'
  from public.consents k
  where k.contact_id = p_contact_id and k.granted
    and not exists (
      select 1 from public.consents later
      where later.contact_id = k.contact_id and later.purpose = k.purpose and later.captured_at > k.captured_at and later.granted = false
    );
  update public.data_requests
  set status = 'done', closed_at = now(), closed_by = (select auth.uid()), outcome_note = v_kept
  where id = p_request_id;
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
      'leads_new_overdue', (select count(*)::int from public.leads l where l.status = 'new' and l.created_at < now() - make_interval(hours => v_hours)),
      'leads_privacy_open', (select count(*)::int from public.leads l where l.type = 'privacy' and l.status in ('new', 'contacted')),
      'follow_ups_due', (
        select count(*)::int from public.leads l
        where l.next_follow_up_at <= now() and l.status not in ('won', 'lost', 'spam')
          and (app.has_role('owner') or l.owner_id = (select auth.uid()))
      )
    );
  end if;
  if app.has_role('owner', 'operations') then
    v_out := v_out || jsonb_build_object(
      'leads_unassigned', (select count(*)::int from public.leads l where l.status = 'new' and l.owner_id is null and l.created_at < now() - interval '2 hours'),
      'alerts_failed_24h', (select count(*)::int from public.lead_alerts a where a.status in ('failed', 'throttled') and a.created_at > now() - interval '24 hours'),
      'quotes_expiring_7d', (select count(*)::int from public.quotes q where q.status = 'sent' and q.valid_until <= (now() at time zone 'Asia/Kolkata')::date + 7),
      'to_pack', (select count(*)::int from public.orders o where o.status = 'paid' or (o.status = 'part_paid' and o.channel <> 'web' and o.dispatch_after = 'advance')),
      'pack_overdue', (
        select count(*)::int from public.orders o
        where (o.status = 'paid' or (o.status = 'part_paid' and o.channel <> 'web' and o.dispatch_after = 'advance'))
          and coalesce(o.paid_at, o.created_at) < now() - make_interval(hours => v_pack)
      ),
      'to_ship', (select count(*)::int from public.orders o where o.status = 'packed'),
      'ship_overdue', (select count(*)::int from public.orders o where o.status = 'packed' and o.packed_at < now() - make_interval(hours => v_ship)),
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
  if app.has_role('owner', 'operations', 'support') then
    v_out := v_out || jsonb_build_object(
      'low_stock', (select count(*)::int from public.product_variants v where v.stock_qty <= v.low_stock_at and v.status not in ('coming_soon', 'enquire_only')),
      'out_of_stock', (select count(*)::int from public.product_variants v where v.stock_qty = 0 and v.status in ('in_stock', 'low_stock')),
      'oversold', (
        select count(distinct e.order_id)::int from public.order_events e
        where e.kind = 'system' and e.body = 'oversold'
          and not exists (select 1 from public.order_events n where n.order_id = e.order_id and n.kind = 'note' and n.created_at >= e.created_at)
      )
    );
  end if;
  if app.has_role('owner') then
    v_out := v_out || jsonb_build_object(
      'variants_missing_tax', (select count(*)::int from public.product_variants v where v.archived_at is null and (v.gst_rate_bps is null or v.hsn_code is null)),
      'products_draft_ready', (select count(*)::int from public.products p where p.is_published is not true and p.archived_at is null and app.product_publish_missing(p.id) is null),
      'data_requests_open', (select count(*)::int from public.data_requests d where d.status in ('open', 'verifying_identity', 'in_progress')),
      'data_requests_due_7d', (select count(*)::int from public.data_requests d where d.status in ('open', 'verifying_identity', 'in_progress') and d.due_at > now() and d.due_at <= now() + interval '7 days'),
      'data_requests_overdue', (select count(*)::int from public.data_requests d where d.status in ('open', 'verifying_identity', 'in_progress') and d.due_at < now()),
      'quotes_pending_approval', (select count(*)::int from public.quotes q where q.status = 'pending_approval'),
      'payments_to_verify', (select count(*)::int from public.payments p where p.status in ('reported', 'pending_verification')),
      'refunds_requested', (select count(*)::int from public.refunds r where r.status = 'requested')
    );
  end if;
  return v_out;
end;
$$;
