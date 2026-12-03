-- Catalogue: products, variants, specs, highlights, FAQs.
-- Source: build-docs 05 §3 with these deliberate changes:
--   * Prices are nullable, so enquiry-only products (Breezy, Mushroom Maker,
--     Onion Keeper) can exist without a fake price.
--   * gst_rate_bps is nullable. Null means "not confirmed by the accountant";
--     checkout must refuse to sell a variant with a null rate. A default of 0
--     would silently invoice at 0% GST.
--   * Specs, highlights and FAQs hang off the product, with an optional
--     variant. A null variant means "all variants", so shared AutoBox rows are
--     not duplicated for Solar and AC Grid.
--   * Highlights keep the site's one-line text. The value/label split in doc 05
--     comes with the claims register.
-- Media (product_media, storage buckets, provenance) and ratings come in a
-- later migration. Ratings are not seeded: there is no evidence source yet.

create type public.stock_status as enum ('in_stock', 'low_stock', 'sold_out', 'coming_soon', 'enquire_only');

create table public.products (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name              text not null check (length(btrim(name)) > 0),
  range_group       text not null check (range_group in ('main', 'other')),
  sort_order        int  not null default 0,
  short_description text,
  best_for          text[] not null default '{}',
  not_for           text[] not null default '{}',
  is_published      boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.product_variants (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id) on delete restrict,
  sku           text not null unique check (sku ~ '^[A-Z0-9-]+$'),
  variant_key   text not null default 'default' check (variant_key ~ '^[a-z0-9-]+$'),
  variant_label text,
  mrp_paise     int check (mrp_paise > 0),
  price_paise   int check (price_paise > 0),
  gst_rate_bps  int check (gst_rate_bps in (0, 500, 1200, 1800, 2800)),
  hsn_code      text check (hsn_code ~ '^[0-9]{4,8}$'),
  stock_qty     int  not null default 0 check (stock_qty >= 0),
  low_stock_at  int  not null default 0 check (low_stock_at >= 0),
  status        public.stock_status not null default 'coming_soon',
  emi_eligible  boolean not null default false,
  weight_g      int check (weight_g > 0),
  length_mm     int check (length_mm > 0),
  width_mm      int check (width_mm > 0),
  height_mm     int check (height_mm > 0),
  is_default    boolean not null default false,
  sort_order    int  not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (product_id, variant_key),
  unique (id, product_id),
  check ((mrp_paise is null) = (price_paise is null)),
  check (price_paise is null or price_paise <= mrp_paise),
  check (price_paise is not null or status in ('coming_soon', 'enquire_only'))
);
create index product_variants_product_idx on public.product_variants (product_id);
create unique index product_variants_one_default on public.product_variants (product_id) where is_default;

create table public.product_specs (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  variant_id  uuid,
  section     text not null check (section in ('measurements', 'features_specs', 'materials_care')),
  label       text not null check (length(btrim(label)) > 0),
  value       text not null check (length(btrim(value)) > 0),
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (variant_id, product_id) references public.product_variants (id, product_id) on delete cascade
);
create index product_specs_product_idx on public.product_specs (product_id, section, sort_order);

create table public.product_highlights (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  variant_id  uuid,
  text        text not null check (length(btrim(text)) > 0 and text !~ '\[(TBC|CONFIRM)\]'),
  claim_id    text,  -- must match an approved claim (doc 08) once the claims register is in the DB
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (variant_id, product_id) references public.product_variants (id, product_id) on delete cascade
);
create index product_highlights_product_idx on public.product_highlights (product_id, sort_order);

-- Site-wide FAQs (product_id null) and product FAQs.
create table public.faqs (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid references public.products (id) on delete cascade,
  question      text not null check (length(btrim(question)) > 0),
  answer        text not null check (length(btrim(answer)) > 0),
  claim_id      text,
  locale        text not null default 'en',
  is_published  boolean not null default false,
  sort_order    int  not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index faqs_product_idx on public.faqs (product_id, sort_order);

-- updated_at
create trigger products_touch before update on public.products for each row execute function app.touch_updated_at();
create trigger product_variants_touch before update on public.product_variants for each row execute function app.touch_updated_at();
create trigger product_specs_touch before update on public.product_specs for each row execute function app.touch_updated_at();
create trigger product_highlights_touch before update on public.product_highlights for each row execute function app.touch_updated_at();
create trigger faqs_touch before update on public.faqs for each row execute function app.touch_updated_at();

-- audit
create trigger products_audit after insert or update or delete on public.products for each row execute function app.audit_row();
create trigger product_variants_audit after insert or update or delete on public.product_variants for each row execute function app.audit_row();
create trigger product_specs_audit after insert or update or delete on public.product_specs for each row execute function app.audit_row();
create trigger product_highlights_audit after insert or update or delete on public.product_highlights for each row execute function app.audit_row();
create trigger faqs_audit after insert or update or delete on public.faqs for each row execute function app.audit_row();

-- ---------------------------------------------------------------------------
-- Guard rules that RLS cannot express (doc 12 §4 approval rules).
-- They apply to signed-in admins using the Data API. Server functions and the
-- SQL editor are trusted and skip them.
-- ---------------------------------------------------------------------------

-- Only the owner publishes or unpublishes a product.
create function app.guard_product_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_api_user()
     and new.is_published is distinct from (case when tg_op = 'UPDATE' then old.is_published else false end)
     and not app.has_role('owner') then
    raise exception 'Only the owner can publish or unpublish a product' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger products_guard_publish before insert or update on public.products
  for each row execute function app.guard_product_publish();

-- Operations may move price by at most 10% at a time and never touch MRP.
-- Bigger moves and MRP changes are owner-only.
create function app.guard_variant_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not app.is_api_user() or app.has_role('owner') then
    return new;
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
create trigger product_variants_guard_price before update on public.product_variants
  for each row execute function app.guard_variant_price();

-- ---------------------------------------------------------------------------
-- Grants and RLS. Public (anon) reads published rows only.
-- ---------------------------------------------------------------------------
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_specs enable row level security;
alter table public.product_highlights enable row level security;
alter table public.faqs enable row level security;

revoke all on public.products, public.product_variants, public.product_specs,
              public.product_highlights, public.faqs from anon, authenticated;
grant select on public.products, public.product_variants, public.product_specs,
                public.product_highlights, public.faqs to anon, authenticated;
grant insert, update, delete on public.products, public.product_variants, public.product_specs,
                                public.product_highlights, public.faqs to authenticated;

create function app.product_is_public(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.products where id = p_product_id and is_published);
$$;
revoke all on function app.product_is_public(uuid) from public;
grant execute on function app.product_is_public(uuid) to anon, authenticated, service_role;

-- products
create policy "products: public reads published" on public.products
  for select to anon, authenticated using (is_published);
create policy "products: admins read all" on public.products
  for select to authenticated using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "products: owner and marketing insert" on public.products
  for insert to authenticated with check ((select app.has_role('owner', 'marketing')));
create policy "products: owner and marketing update" on public.products
  for update to authenticated
  using ((select app.has_role('owner', 'marketing')))
  with check ((select app.has_role('owner', 'marketing')));
create policy "products: owner deletes" on public.products
  for delete to authenticated using ((select app.has_role('owner')));

-- product_variants: price and stock belong to operations, not marketing.
create policy "variants: public reads published" on public.product_variants
  for select to anon, authenticated using (app.product_is_public(product_id));
create policy "variants: admins read all" on public.product_variants
  for select to authenticated using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "variants: owner inserts" on public.product_variants
  for insert to authenticated with check ((select app.has_role('owner')));
create policy "variants: owner and operations update" on public.product_variants
  for update to authenticated
  using ((select app.has_role('owner', 'operations')))
  with check ((select app.has_role('owner', 'operations')));
create policy "variants: owner deletes" on public.product_variants
  for delete to authenticated using ((select app.has_role('owner')));

-- specs, highlights, FAQs: copy, owned by marketing.
create policy "specs: public reads published" on public.product_specs
  for select to anon, authenticated using (app.product_is_public(product_id));
create policy "specs: admins read all" on public.product_specs
  for select to authenticated using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "specs: owner and marketing write" on public.product_specs
  for all to authenticated
  using ((select app.has_role('owner', 'marketing')))
  with check ((select app.has_role('owner', 'marketing')));

create policy "highlights: public reads published" on public.product_highlights
  for select to anon, authenticated using (app.product_is_public(product_id));
create policy "highlights: admins read all" on public.product_highlights
  for select to authenticated using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "highlights: owner and marketing write" on public.product_highlights
  for all to authenticated
  using ((select app.has_role('owner', 'marketing')))
  with check ((select app.has_role('owner', 'marketing')));

create policy "faqs: public reads published" on public.faqs
  for select to anon, authenticated
  using (is_published and (product_id is null or app.product_is_public(product_id)));
create policy "faqs: admins read all" on public.faqs
  for select to authenticated using ((select app.has_role('owner', 'operations', 'marketing', 'support')));
create policy "faqs: owner and marketing write" on public.faqs
  for all to authenticated
  using ((select app.has_role('owner', 'marketing')))
  with check ((select app.has_role('owner', 'marketing')));
