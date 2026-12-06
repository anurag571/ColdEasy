import type { Product, ProductImageItem, ProductSpec, SkuOffer } from './mock';
import { PRODUCTS } from './mock';
import { supabase } from '../lib/supabase';

interface VariantRow {
  sku: string;
  variant_key: string;
  variant_label: string | null;
  mrp_paise: number | null;
  price_paise: number | null;
  gst_rate_bps: number | null;
  hsn_code: string | null;
  status: 'in_stock' | 'low_stock' | 'sold_out' | 'coming_soon' | 'enquire_only';
  emi_eligible: boolean;
  is_default: boolean;
  sort_order: number;
}

interface SpecRow {
  section: string;
  label: string;
  value: string;
  sort_order: number;
  product_variants: { variant_key: string } | null;
}

interface HighlightRow {
  text: string;
  sort_order: number;
  product_variants: { variant_key: string } | null;
}

interface FaqRow {
  question: string;
  answer: string;
  is_published: boolean;
  sort_order: number;
}

interface MediaRow {
  role: 'main' | 'hover' | 'gallery';
  storage_path: string;
  thumb_path: string;
  alt: string;
  width: number;
  height: number;
  sort_order: number;
  product_variants: { variant_key: string } | null;
}

export interface CatalogueRow {
  slug: string;
  name: string;
  range_group: string;
  short_description: string | null;
  best_for: string[];
  not_for: string[];
  sort_order: number;
  product_variants: VariantRow[];
  product_specs: SpecRow[];
  product_highlights: HighlightRow[];
  faqs: FaqRow[];
  product_media?: MediaRow[];
}

type ProductRow = CatalogueRow;

const rupees = (paise: number | null | undefined): number | null =>
  paise == null ? null : paise / 100;

const specVariant = (key: string | null | undefined): ProductSpec['variant'] => {
  if (key === 'solar') return 'solar';
  if (key === 'ac-grid') return 'grid';
  return undefined;
};

const specsFor = (rows: SpecRow[], section: string): ProductSpec[] =>
  rows
    .filter((row) => row.section === section)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((row) => ({
      label: row.label,
      value: row.value,
      variant: specVariant(row.product_variants?.variant_key),
    }));

const highlightsFor = (row: ProductRow): string[] => {
  const defaultKey = row.product_variants.find((variant) => variant.is_default)?.variant_key;
  return row.product_highlights
    .filter((item) => {
      const key = item.product_variants?.variant_key;
      return !key || key === defaultKey;
    })
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((item) => item.text);
};

const offerFor = (variant: VariantRow): SkuOffer => {
  const buyable = variant.status === 'in_stock' || variant.status === 'low_stock';
  const sellable =
    buyable && variant.price_paise != null && variant.gst_rate_bps != null && variant.hsn_code != null;
  return {
    sku: variant.sku,
    key: variant.variant_key,
    label: variant.variant_label,
    price: rupees(variant.price_paise),
    pricePaise: variant.price_paise,
    inStock: buyable,
    sellable,
    status: variant.status,
  };
};

function neutralProduct(row: ProductRow): Product {
  const tile = { label: 'Photo coming soon', sublabel: row.name };
  return {
    id: row.slug,
    slug: row.slug,
    name: row.name,
    group: row.range_group === 'other' ? 'other' : 'main',
    mrp: null,
    price: null,
    inStock: false,
    images: { main: tile, hover: tile },
    shortDescription: row.short_description ?? '',
    bestFor: row.best_for ?? [],
    notFor: row.not_for ?? [],
    specs: [],
    faqs: [],
    omitMarketing: true,
  };
}

function photoFrom(row: MediaRow, urlFor: (path: string) => string): ProductImageItem & { id: string } {
  return {
    id: row.storage_path,
    url: urlFor(row.storage_path),
    thumbUrl: urlFor(row.thumb_path),
    label: row.alt,
    sublabel: '',
    width: row.width,
    height: row.height,
  };
}

function imagesFromMedia(rows: MediaRow[], urlFor: (path: string) => string, name: string): Product['images'] | null {
  if (rows.length === 0) return null;
  const ordered = [...rows].sort((a, b) => a.sort_order - b.sort_order);
  const productLevel = ordered.filter((row) => !row.product_variants?.variant_key);
  const mainRow = productLevel.find((row) => row.role === 'main');
  const hoverRow = productLevel.find((row) => row.role === 'hover');
  const placeholder = { label: 'Photo coming soon', sublabel: name };
  const main = mainRow ? photoFrom(mainRow, urlFor) : placeholder;
  const hover = hoverRow ? photoFrom(hoverRow, urlFor) : main;
  const gallery = productLevel
    .filter((row) => row.role === 'gallery')
    .map((row) => photoFrom(row, urlFor));
  const variantItems = (key: string) =>
    ordered
      .filter((row) => row.product_variants?.variant_key === key)
      .map((row) => photoFrom(row, urlFor));
  const solar = variantItems('solar');
  const grid = variantItems('ac-grid');
  return {
    main,
    hover,
    gallery: gallery.length ? gallery : undefined,
    variantGalleries: solar.length || grid.length ? { solar: solar.length ? solar : undefined, grid: grid.length ? grid : undefined } : undefined,
  };
}

/** Map one catalogue row. Unknown slugs never inherit the ColdEasy Box. */
export function mapCatalogueProduct(row: ProductRow, urlFor: (path: string) => string = (path) => path): Product {
  const known = PRODUCTS.find((product) => product.slug === row.slug);
  const base = known ?? neutralProduct(row);
  const images = imagesFromMedia(row.product_media ?? [], urlFor, row.name);
  return {
    ...overlay(base, row),
    id: row.slug,
    slug: row.slug,
    omitMarketing: !known,
    ...(images ? { images } : {}),
  };
}

const overlay = (base: Product, row: ProductRow): Product => {
  const variants = [...row.product_variants].sort((a, b) => a.sort_order - b.sort_order);
  const variant = variants.find((item) => item.is_default) ?? variants[0];
  const offers = variants.map(offerFor);
  const inStock = variant
    ? variant.status !== 'sold_out' && variant.status !== 'coming_soon'
    : base.inStock;

  return {
    ...base,
    sku: variant?.sku ?? base.sku,
    variantSkus: {
      solar: variants.find((item) => item.variant_key === 'solar')?.sku,
      grid: variants.find((item) => item.variant_key === 'ac-grid')?.sku,
    },
    offers,
    name: row.name,
    group: row.range_group === 'other' ? 'other' : 'main',
    shortDescription: row.short_description ?? base.shortDescription,
    bestFor: row.best_for,
    notFor: row.not_for,
    mrp: variant ? rupees(variant.mrp_paise) : base.mrp,
    price: variant ? rupees(variant.price_paise) : base.price,
    emiEligible: variant?.emi_eligible ?? base.emiEligible,
    inStock,
    measurements: specsFor(row.product_specs, 'measurements'),
    specs: specsFor(row.product_specs, 'features_specs'),
    materialsAndCare: specsFor(row.product_specs, 'materials_care'),
    highlights: highlightsFor(row),
    faqs: row.faqs
      .filter((faq) => faq.is_published)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((faq) => ({ question: faq.question, answer: faq.answer })),
  };
};

/** Published catalogue. Returns null when Supabase is not configured or the read fails. */
export async function loadCatalogue(): Promise<Product[] | null> {
  if (!supabase) return null;

  try {
    const result = await supabase
    .from('products')
    .select(
      `
      slug,
      name,
      range_group,
      short_description,
      best_for,
      not_for,
      sort_order,
      product_variants (
        sku,
        variant_key,
        variant_label,
        mrp_paise,
        price_paise,
        gst_rate_bps,
        hsn_code,
        status,
        emi_eligible,
        is_default,
        sort_order
      ),
      product_specs (
        section,
        label,
        value,
        sort_order,
        product_variants ( variant_key )
      ),
      product_highlights (
        text,
        sort_order,
        product_variants ( variant_key )
      ),
      faqs (
        question,
        answer,
        is_published,
        sort_order
      ),
      product_media (
        role,
        storage_path,
        thumb_path,
        alt,
        width,
        height,
        sort_order,
        product_variants ( variant_key )
      )
    `,
    )
    .eq('is_published', true)
    .is('archived_at', null)
    .order('sort_order');
    if (result.error) {
      console.warn('[catalogue] Supabase read failed, using mock:', result.error.message);
      return null;
    }
    const data = (result.data ?? []) as ProductRow[];
    const urlFor = (path: string) => supabase.storage.from('product-media').getPublicUrl(path).data.publicUrl;
    return data.map((row) => mapCatalogueProduct(row, urlFor));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.warn('[catalogue] Supabase read failed, using mock:', message);
    return null;
  }
}
