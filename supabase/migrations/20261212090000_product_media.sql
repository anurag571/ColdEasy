-- Product photos and creating a product from the admin.
-- Photos are public. The browser resizes them before upload. There is no
-- server image processor. GST 2.0 rates replace 12% and 28% on the catalogue.
-- Historical order and quotation lines keep 12% and 28%, and also allow 40%.

-- ---------------------------------------------------------------------------
-- GST 2.0 on the catalogue. Stop if a live variant still uses 12% or 28%.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from public.product_variants where gst_rate_bps in (1200, 2800)
  ) then
    raise exception 'Cannot apply GST 2.0: a variant still uses 12%% or 28%%';
  end if;
end $$;

do $$
declare
  v_name text;
  v_table text;
begin
  foreach v_table in array array['product_variants', 'order_items', 'quote_lines'] loop
    select con.conname into v_name
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = v_table
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%gst_rate_bps%';
    if v_name is null then
      raise exception 'Cannot apply GST 2.0: % has no GST check', v_table;
    end if;
    execute format('alter table public.%I drop constraint %I', v_table, v_name);
  end loop;
end $$;

alter table public.product_variants
  add constraint product_variants_gst_rate_bps_check
  check (gst_rate_bps is null or gst_rate_bps in (0, 500, 1800, 4000));

alter table public.order_items
  add constraint order_items_gst_rate_bps_check
  check (gst_rate_bps in (0, 500, 1200, 1800, 2800, 4000));

alter table public.quote_lines
  add constraint quote_lines_gst_rate_bps_check
  check (gst_rate_bps in (0, 500, 1200, 1800, 2800, 4000));

-- ---------------------------------------------------------------------------
-- Slug lock. A published link stays put, including products already on the site.
-- ---------------------------------------------------------------------------
alter table public.products
  add column slug_locked_at timestamptz;

update public.products
set slug_locked_at = created_at
where is_published and slug_locked_at is null;

create function app.reserved_product_slug(p_slug text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_slug = any (array[
    'new', 'admin', 'cart', 'checkout', 'products', 'science', 'impact', 'about',
    'contact', 'partner', 'enquiry', 'terms', 'privacy', 'refund-policy',
    'shipping-policy', 'track', 'calculator', 'order', 'account'
  ]);
$$;
revoke all on function app.reserved_product_slug(text) from public, anon;
grant execute on function app.reserved_product_slug(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- What is still missing before an unpublished product can go live.
-- Reads the stored row, so call it after the draft is saved.
-- ---------------------------------------------------------------------------
create function app.product_publish_missing(p_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_bits text[] := '{}';
  v_tax text;
begin
  select * into v_product from public.products where id = p_id;
  if not found then
    return 'product';
  end if;
  if not exists (
    select 1 from public.product_media m
    where m.product_id = p_id and m.role = 'main' and m.variant_id is null
  ) then
    v_bits := array_append(v_bits, 'a main photo');
  end if;
  if exists (
    select 1 from public.product_media m
    where m.product_id = p_id and char_length(btrim(m.alt)) not between 5 and 125
  ) then
    v_bits := array_append(v_bits, 'alt text on every photo');
  end if;
  if v_product.short_description is null or length(btrim(v_product.short_description)) = 0 then
    v_bits := array_append(v_bits, 'a short description');
  end if;
  if not exists (
    select 1 from public.product_variants v
    where v.product_id = p_id and v.archived_at is null
  ) then
    v_bits := array_append(v_bits, 'at least one variant');
  end if;
  select string_agg(
    v.sku || ' needs ' || array_to_string(array_remove(array[
      case when v.price_paise is null then 'price' end,
      case when v.mrp_paise is null then 'MRP' end,
      case when v.gst_rate_bps is null then 'GST' end,
      case when v.hsn_code is null then 'HSN' end
    ], null), ', '),
    '; ' order by v.sku
  )
  into v_tax
  from public.product_variants v
  where v.product_id = p_id
    and v.archived_at is null
    and v.status in ('in_stock', 'low_stock')
    and (v.price_paise is null or v.mrp_paise is null or v.gst_rate_bps is null or v.hsn_code is null);
  if v_tax is not null then
    v_bits := array_append(v_bits, v_tax);
  end if;
  return nullif(array_to_string(v_bits, ', '), '');
end;
$$;
revoke all on function app.product_publish_missing(uuid) from public, anon, authenticated;
grant execute on function app.product_publish_missing(uuid) to authenticated, service_role;

create or replace function app.guard_product_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_missing text;
  v_bits text[] := '{}';
  v_tax text;
begin
  if tg_op = 'UPDATE' and old.slug_locked_at is not null and new.slug is distinct from old.slug then
    raise exception 'This link cannot change after publishing' using errcode = '42501';
  end if;
  if (tg_op = 'INSERT' or new.slug is distinct from old.slug) and app.reserved_product_slug(new.slug) then
    raise exception 'That link is reserved' using errcode = '42501';
  end if;
  if new.archived_at is not null and (tg_op = 'INSERT' or old.archived_at is null) then
    if app.is_api_user() and not app.has_role('owner') then
      raise exception 'Only the owner can archive a product' using errcode = '42501';
    end if;
    new.is_published := false;
  end if;
  if app.is_api_user()
     and new.is_published is distinct from (case when tg_op = 'UPDATE' then old.is_published else false end)
     and not app.has_role('owner') then
    raise exception 'Only the owner can publish or unpublish a product' using errcode = '42501';
  end if;
  if app.is_api_user() and new.is_published and (tg_op = 'INSERT' or coalesce(old.is_published, false) is not true) then
    if not exists (
      select 1 from public.product_media m
      where m.product_id = new.id and m.role = 'main' and m.variant_id is null
    ) then
      v_bits := array_append(v_bits, 'a main photo');
    end if;
    if exists (
      select 1 from public.product_media m
      where m.product_id = new.id and char_length(btrim(m.alt)) not between 5 and 125
    ) then
      v_bits := array_append(v_bits, 'alt text on every photo');
    end if;
    if new.short_description is null or length(btrim(new.short_description)) = 0 then
      v_bits := array_append(v_bits, 'a short description');
    end if;
    if not exists (
      select 1 from public.product_variants v
      where v.product_id = new.id and v.archived_at is null
    ) then
      v_bits := array_append(v_bits, 'at least one variant');
    end if;
    select string_agg(
      v.sku || ' needs ' || array_to_string(array_remove(array[
        case when v.price_paise is null then 'price' end,
        case when v.mrp_paise is null then 'MRP' end,
        case when v.gst_rate_bps is null then 'GST' end,
        case when v.hsn_code is null then 'HSN' end
      ], null), ', '),
      '; ' order by v.sku
    )
    into v_tax
    from public.product_variants v
    where v.product_id = new.id
      and v.archived_at is null
      and v.status in ('in_stock', 'low_stock')
      and (v.price_paise is null or v.mrp_paise is null or v.gst_rate_bps is null or v.hsn_code is null);
    if v_tax is not null then
      v_bits := array_append(v_bits, v_tax);
    end if;
    v_missing := nullif(array_to_string(v_bits, ', '), '');
    if v_missing is not null then
      raise exception 'Cannot publish yet: %', v_missing using errcode = '42501';
    end if;
    new.slug_locked_at := coalesce(new.slug_locked_at, now());
  end if;
  return new;
end;
$$;

create or replace function app.guard_variant_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.sku is distinct from old.sku
     and exists (select 1 from public.order_items i where i.variant_id = new.id) then
    raise exception 'SKU is locked after the first sale' using errcode = '42501';
  end if;
  if not app.is_api_user() or app.has_role('owner') then
    return new;
  end if;
  if new.archived_at is distinct from old.archived_at then
    raise exception 'Only the owner can archive a variant' using errcode = '42501';
  end if;
  if new.price_floor_paise is distinct from old.price_floor_paise then
    raise exception 'Only the owner can change the price floor' using errcode = '42501';
  end if;
  if new.mrp_paise is distinct from old.mrp_paise
     or new.gst_rate_bps is distinct from old.gst_rate_bps
     or new.hsn_code is distinct from old.hsn_code
     or new.sku is distinct from old.sku
     or new.product_id is distinct from old.product_id then
    raise exception 'Only the owner can change MRP, GST, HSN or SKU' using errcode = '42501';
  end if;
  if new.price_paise is distinct from old.price_paise
     and (old.price_paise is null or new.price_paise is null
          or abs(new.price_paise - old.price_paise) * 10 > old.price_paise) then
    raise exception 'Price change over 10%% needs the owner' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Photos.
-- ---------------------------------------------------------------------------
create table public.product_media (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id) on delete cascade,
  variant_id    uuid,
  role          text not null check (role in ('main', 'hover', 'gallery')),
  storage_path  text not null unique check (storage_path ~ '^products/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  thumb_path    text not null check (thumb_path ~ '^products/[0-9a-f-]{36}/[0-9a-f-]{36}-thumb\.webp$'),
  alt           text not null check (char_length(btrim(alt)) between 5 and 125),
  width         int not null check (width > 0),
  height        int not null check (height > 0),
  sort_order    int not null default 0,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (variant_id, product_id) references public.product_variants (id, product_id) on delete cascade,
  check (split_part(storage_path, '/', 2) = product_id::text),
  check (split_part(thumb_path, '/', 2) = product_id::text)
);
create index product_media_product_idx on public.product_media (product_id, sort_order);
create unique index product_media_one_main on public.product_media (product_id) where role = 'main' and variant_id is null;
create unique index product_media_one_hover on public.product_media (product_id) where role = 'hover' and variant_id is null;

create trigger product_media_touch before update on public.product_media
  for each row execute function app.touch_updated_at();
create trigger product_media_audit after insert or update or delete on public.product_media
  for each row execute function app.audit_row();

create function app.guard_product_media()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := case when tg_op = 'DELETE' then old.product_id else new.product_id end;
  v_was_main boolean := tg_op <> 'INSERT' and old.role = 'main' and old.variant_id is null;
  v_still_main boolean := tg_op <> 'DELETE' and new.role = 'main' and new.variant_id is null;
begin
  if v_was_main and not v_still_main and exists (
    select 1 from public.products p
    where p.id = v_id and p.is_published and p.archived_at is null
  ) and not exists (
    select 1 from public.product_media m
    where m.product_id = v_id and m.role = 'main' and m.variant_id is null and m.id <> old.id
  ) then
    raise exception 'A published product needs a main photo' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger product_media_guard before update or delete on public.product_media
  for each row execute function app.guard_product_media();

alter table public.product_media enable row level security;
revoke all on public.product_media from anon, authenticated;
grant select on public.product_media to anon, authenticated;
grant select, insert, update, delete on public.product_media to authenticated;
grant select, insert, update, delete on public.product_media to service_role;

create policy "product_media: public reads published" on public.product_media
  for select to anon, authenticated
  using (app.product_is_public(product_id));
create policy "product_media: staff read all" on public.product_media
  for select to authenticated
  using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "product_media: catalogue staff write" on public.product_media
  for insert to authenticated
  with check ((select app.has_role('owner', 'operations', 'marketing')));
create policy "product_media: catalogue staff update" on public.product_media
  for update to authenticated
  using ((select app.has_role('owner', 'operations', 'marketing')))
  with check ((select app.has_role('owner', 'operations', 'marketing')));
create policy "product_media: catalogue staff delete" on public.product_media
  for delete to authenticated
  using ((select app.has_role('owner', 'operations', 'marketing')));

-- Operations can draft a product. Nobody deletes one from the admin; archive it.
drop policy "products: owner and marketing insert" on public.products;
create policy "products: owner operations marketing insert" on public.products
  for insert to authenticated
  with check ((select app.has_role('owner', 'operations', 'marketing')));
drop policy "products: owner and marketing update" on public.products;
create policy "products: owner operations marketing update" on public.products
  for update to authenticated
  using ((select app.has_role('owner', 'operations', 'marketing')))
  with check ((select app.has_role('owner', 'operations', 'marketing')));
drop policy "products: owner deletes" on public.products;
create policy "products: owner delete is refused by the trigger" on public.products
  for delete to authenticated
  using ((select app.has_role('owner')));

create function app.block_product_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_api_user() then
    raise exception 'Archive a product instead of deleting it' using errcode = '42501';
  end if;
  return old;
end;
$$;
create trigger products_no_api_delete before delete on public.products
  for each row execute function app.block_product_delete();

-- Public product photos. Writes stay under products/ and with catalogue staff.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-media', 'product-media', true, 4194304, array['image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = 4194304,
    allowed_mime_types = array['image/webp'];

create policy "product media files are public"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-media');
create policy "product media files: catalogue staff insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-media'
    and name like 'products/%'
    and (select app.has_role('owner', 'operations', 'marketing'))
  );
create policy "product media files: catalogue staff update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'product-media'
    and name like 'products/%'
    and (select app.has_role('owner', 'operations', 'marketing'))
  )
  with check (
    bucket_id = 'product-media'
    and name like 'products/%'
    and (select app.has_role('owner', 'operations', 'marketing'))
  );
create policy "product media files: catalogue staff delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'product-media'
    and name like 'products/%'
    and (select app.has_role('owner', 'operations', 'marketing'))
  );

-- A published product's visible fields, and a main-photo change, ask for a rebuild.
create or replace function app.queue_site_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
  v_live boolean;
begin
  if tg_table_name = 'products' then
    if tg_op = 'UPDATE'
       and (new.is_published or old.is_published)
       and (
         new.name is distinct from old.name
         or new.slug is distinct from old.slug
         or new.short_description is distinct from old.short_description
         or new.best_for is distinct from old.best_for
         or new.not_for is distinct from old.not_for
         or new.seo_title is distinct from old.seo_title
         or new.seo_description is distinct from old.seo_description
         or new.is_published is distinct from old.is_published
       ) then
      v_reason := 'product ' || new.slug;
    end if;
  elsif tg_table_name = 'product_variants' then
    select p.is_published and p.archived_at is null into v_live
    from public.products p where p.id = new.product_id;
    if tg_op = 'UPDATE' and v_live and (
      new.price_paise is distinct from old.price_paise
      or new.mrp_paise is distinct from old.mrp_paise
      or new.status is distinct from old.status
      or new.gst_rate_bps is distinct from old.gst_rate_bps
      or new.hsn_code is distinct from old.hsn_code
      or new.sku is distinct from old.sku
      or new.variant_label is distinct from old.variant_label
      or new.weight_g is distinct from old.weight_g
    ) then
      v_reason := 'variant ' || new.sku;
    end if;
  end if;
  if v_reason is null then
    return coalesce(new, old);
  end if;
  insert into public.site_rebuilds (requested_by, reason)
  values (
    coalesce((select auth.uid()), nullif(current_setting('app.actor_id', true), '')::uuid),
    v_reason
  );
  return coalesce(new, old);
end;
$$;

create function app.queue_media_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.product_media := case when tg_op = 'DELETE' then old else new end;
  v_main boolean;
  v_live boolean;
begin
  if tg_op = 'INSERT' then
    v_main := new.role = 'main' and new.variant_id is null;
  elsif tg_op = 'DELETE' then
    v_main := old.role = 'main' and old.variant_id is null;
  else
    v_main := old.variant_id is null and new.variant_id is null
      and (old.role = 'main' or new.role = 'main')
      and (
        old.role is distinct from new.role
        or old.storage_path is distinct from new.storage_path
      );
  end if;
  if not v_main then
    return coalesce(new, old);
  end if;
  select p.is_published and p.archived_at is null into v_live
  from public.products p where p.id = v_row.product_id;
  if coalesce(v_live, false) then
    insert into public.site_rebuilds (requested_by, reason)
    values (
      coalesce((select auth.uid()), nullif(current_setting('app.actor_id', true), '')::uuid),
      'main photo ' || (select slug from public.products where id = v_row.product_id)
    );
  end if;
  return coalesce(new, old);
end;
$$;
create trigger product_media_queue_rebuild
  after insert or update or delete on public.product_media
  for each row execute function app.queue_media_rebuild();

-- ---------------------------------------------------------------------------
-- Create a product and its first variant. Stock stays 0. A zero opening is
-- not a ledger row: app.adjust_stock refuses a zero change, and stock_qty
-- already defaults to 0. Nobody writes stock_qty here.
-- ---------------------------------------------------------------------------
create function public.admin_create_product(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner boolean := app.has_role('owner');
  v_price_role boolean := app.has_role('owner', 'operations');
  v_slug text := lower(btrim(p->>'slug'));
  v_name text := btrim(p->>'name');
  v_group text := coalesce(nullif(btrim(p->>'range_group'), ''), 'main');
  v_sku text := upper(btrim(p #>> '{variant,sku}'));
  v_status text := coalesce(nullif(btrim(p #>> '{variant,status}'), ''), 'coming_soon');
  v_label text := nullif(btrim(p #>> '{variant,label}'), '');
  v_mrp int;
  v_price int;
  v_gst int;
  v_hsn text;
  v_weight int;
  v_length int;
  v_width int;
  v_height int;
  v_id uuid;
  v_best text[];
  v_not text[];
begin
  if not app.has_role('owner', 'operations', 'marketing') then
    raise exception 'You cannot create a product' using errcode = '42501';
  end if;
  if v_name is null or length(v_name) = 0 then
    raise exception 'A product needs a name' using errcode = '42501';
  end if;
  if v_slug is null or v_slug !~ '^[a-z0-9-]+$' then
    raise exception 'Slug must use lowercase letters, numbers and hyphens' using errcode = '42501';
  end if;
  if app.reserved_product_slug(v_slug) then
    raise exception 'That link is reserved' using errcode = '42501';
  end if;
  if exists (select 1 from public.products where slug = v_slug) then
    raise exception 'That link is already used' using errcode = '42501';
  end if;
  if v_group not in ('main', 'other') then
    raise exception 'Range group must be main or other' using errcode = '42501';
  end if;
  if v_sku is null or v_sku !~ '^[A-Z0-9-]+$' then
    raise exception 'SKU must use capital letters, numbers and hyphens' using errcode = '42501';
  end if;
  if exists (select 1 from public.product_variants where sku = v_sku) then
    raise exception 'That SKU is already used' using errcode = '42501';
  end if;
  if v_status not in ('in_stock', 'low_stock', 'sold_out', 'coming_soon', 'enquire_only') then
    raise exception 'Unknown variant status' using errcode = '42501';
  end if;

  if v_owner then
    v_mrp := nullif(p #>> '{variant,mrp_paise}', '')::int;
    v_gst := nullif(p #>> '{variant,gst_rate_bps}', '')::int;
    v_hsn := nullif(btrim(p #>> '{variant,hsn_code}'), '');
  end if;
  if v_price_role then
    v_price := nullif(p #>> '{variant,price_paise}', '')::int;
  end if;
  if not v_owner then
    v_mrp := null;
    v_gst := null;
    v_hsn := null;
    if v_price is not null then
      raise exception 'A price needs an MRP. The owner fills this' using errcode = '42501';
    end if;
  end if;
  if v_status in ('in_stock', 'low_stock') and (v_price is null or v_mrp is null) then
    v_status := 'coming_soon';
  end if;
  if (v_mrp is null) <> (v_price is null) then
    raise exception 'MRP and price have to be set together' using errcode = '42501';
  end if;
  if v_hsn is not null and v_hsn !~ '^[0-9]{4,8}$' then
    raise exception 'HSN must be 4 to 8 digits' using errcode = '42501';
  end if;
  if v_gst is not null and v_gst not in (0, 500, 1800, 4000) then
    raise exception 'GST must be 0, 5, 18 or 40 percent' using errcode = '42501';
  end if;

  v_weight := nullif(p #>> '{variant,weight_g}', '')::int;
  v_length := nullif(p #>> '{variant,length_mm}', '')::int;
  v_width := nullif(p #>> '{variant,width_mm}', '')::int;
  v_height := nullif(p #>> '{variant,height_mm}', '')::int;
  select coalesce(array_agg(item), '{}') into v_best
  from jsonb_array_elements_text(coalesce(p->'best_for', '[]'::jsonb)) as item
  where length(btrim(item)) > 0;
  select coalesce(array_agg(item), '{}') into v_not
  from jsonb_array_elements_text(coalesce(p->'not_for', '[]'::jsonb)) as item
  where length(btrim(item)) > 0;

  insert into public.products (
    slug, name, range_group, short_description, best_for, not_for, is_published, sort_order
  ) values (
    v_slug,
    v_name,
    v_group,
    nullif(btrim(p->>'short_description'), ''),
    v_best,
    v_not,
    false,
    coalesce((select max(sort_order) + 10 from public.products), 0)
  )
  returning id into v_id;

  insert into public.product_variants (
    product_id, sku, variant_key, variant_label, mrp_paise, price_paise, gst_rate_bps, hsn_code,
    status, weight_g, length_mm, width_mm, height_mm, is_default, stock_qty
  ) values (
    v_id, v_sku, 'default', v_label, v_mrp, v_price, v_gst, v_hsn,
    v_status::public.stock_status, v_weight, v_length, v_width, v_height, true, 0
  );
  return v_slug;
end;
$$;
revoke all on function public.admin_create_product(jsonb) from public, anon, authenticated;
grant execute on function public.admin_create_product(jsonb) to authenticated, service_role;

create function public.admin_add_variant(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product uuid := nullif(p->>'product_id', '')::uuid;
  v_sku text := upper(btrim(p->>'sku'));
  v_label text := nullif(btrim(p->>'label'), '');
  v_key text;
  v_status text := coalesce(nullif(btrim(p->>'status'), ''), 'coming_soon');
  v_mrp int := nullif(p->>'mrp_paise', '')::int;
  v_price int := nullif(p->>'price_paise', '')::int;
  v_gst int := nullif(p->>'gst_rate_bps', '')::int;
  v_hsn text := nullif(btrim(p->>'hsn_code'), '');
  v_id uuid;
begin
  if not app.has_role('owner') then
    raise exception 'Only the owner can add a variant' using errcode = '42501';
  end if;
  if v_product is null or not exists (select 1 from public.products where id = v_product) then
    raise exception 'Unknown product' using errcode = '42501';
  end if;
  if v_sku is null or v_sku !~ '^[A-Z0-9-]+$' then
    raise exception 'SKU must use capital letters, numbers and hyphens' using errcode = '42501';
  end if;
  if exists (select 1 from public.product_variants where sku = v_sku) then
    raise exception 'That SKU is already used' using errcode = '42501';
  end if;
  if v_status not in ('in_stock', 'low_stock', 'sold_out', 'coming_soon', 'enquire_only') then
    raise exception 'Unknown variant status' using errcode = '42501';
  end if;
  if v_hsn is not null and v_hsn !~ '^[0-9]{4,8}$' then
    raise exception 'HSN must be 4 to 8 digits' using errcode = '42501';
  end if;
  if v_gst is not null and v_gst not in (0, 500, 1800, 4000) then
    raise exception 'GST must be 0, 5, 18 or 40 percent' using errcode = '42501';
  end if;
  if (v_mrp is null) <> (v_price is null) then
    raise exception 'MRP and price have to be set together' using errcode = '42501';
  end if;
  if v_status in ('in_stock', 'low_stock') and v_price is null then
    raise exception 'A buyable variant needs a price and MRP' using errcode = '42501';
  end if;
  v_key := lower(regexp_replace(coalesce(v_label, v_sku), '[^a-zA-Z0-9]+', '-', 'g'));
  v_key := trim(both '-' from v_key);
  if v_key is null or v_key = '' or v_key = 'default' then
    v_key := 'extra';
  end if;
  if exists (select 1 from public.product_variants where product_id = v_product and variant_key = v_key) then
    v_key := v_key || '-' || substr(gen_random_uuid()::text, 1, 8);
  end if;
  insert into public.product_variants (
    product_id, sku, variant_key, variant_label, mrp_paise, price_paise, gst_rate_bps, hsn_code,
    status, weight_g, length_mm, width_mm, height_mm, is_default, stock_qty
  ) values (
    v_product, v_sku, v_key, v_label, v_mrp, v_price, v_gst, v_hsn,
    v_status::public.stock_status,
    nullif(p->>'weight_g', '')::int,
    nullif(p->>'length_mm', '')::int,
    nullif(p->>'width_mm', '')::int,
    nullif(p->>'height_mm', '')::int,
    false,
    0
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.admin_add_variant(jsonb) from public, anon, authenticated;
grant execute on function public.admin_add_variant(jsonb) to authenticated, service_role;

-- Owner home: drafts that can be published, and products that still have no main photo.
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
  if app.has_role('owner', 'operations', 'marketing') then
    v_out := v_out || jsonb_build_object(
      'products_missing_photos', (
        select count(*)::int from public.products p
        where p.archived_at is null
          and not exists (
            select 1 from public.product_media m
            where m.product_id = p.id and m.role = 'main' and m.variant_id is null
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
      'products_draft_ready', (
        select count(*)::int from public.products p
        where p.is_published is not true
          and p.archived_at is null
          and app.product_publish_missing(p.id) is null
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
