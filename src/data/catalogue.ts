import type { Product, ProductSpec } from './mock';
import { PRODUCTS } from './mock';
import { supabase } from '../lib/supabase';

interface VariantRow {
  variant_key: string;
  mrp_paise: number | null;
  price_paise: number | null;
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

interface ProductRow {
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
}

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

const overlay = (base: Product, row: ProductRow): Product => {
  const variant = row.product_variants.find((item) => item.is_default) ?? row.product_variants[0];
  const inStock = variant
    ? variant.status !== 'sold_out' && variant.status !== 'coming_soon'
    : base.inStock;

  return {
    ...base,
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
        variant_key,
        mrp_paise,
        price_paise,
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
      )
    `,
    )
    .eq('is_published', true)
    .order('sort_order');
    if (result.error) {
      console.warn('[catalogue] Supabase read failed, using mock:', result.error.message);
      return null;
    }
    const data = (result.data ?? []) as ProductRow[];
    if (data.length === 0) {
      console.warn('[catalogue] 0 published products visible to anon: check is_published and RLS');
      return null;
    }

    const bySlug = new Map(data.map((row) => [row.slug, row]));
    return PRODUCTS.map((product) => {
      const row = bySlug.get(product.slug);
      return row ? overlay(product, row) : product;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.warn('[catalogue] Supabase read failed, using mock:', message);
    return null;
  }
}
