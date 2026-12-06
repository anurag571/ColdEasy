/** Shared rules for a new product slug, HSN, GST and the publish checklist. */

export const GST_RATE_OPTIONS = [
  { bps: 0, label: '0%' },
  { bps: 500, label: '5%' },
  { bps: 1800, label: '18%' },
  { bps: 4000, label: '40%' },
] as const;

const RESERVED_SLUGS = new Set([
  'new',
  'admin',
  'cart',
  'checkout',
  'products',
  'science',
  'impact',
  'about',
  'contact',
  'partner',
  'enquiry',
  'terms',
  'privacy',
  'refund-policy',
  'shipping-policy',
  'track',
  'calculator',
  'order',
  'account',
]);

export function slugFromName(name: string): string {
  const ascii = name.normalize('NFKD').replace(/\p{M}/gu, '');
  return ascii
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function slugProblem(slug: string): string | null {
  if (!slug) return 'Add a link.';
  if (!/^[a-z0-9-]+$/.test(slug)) return 'Use lowercase letters, numbers and hyphens.';
  if (RESERVED_SLUGS.has(slug)) return 'That link is reserved.';
  return null;
}

export function hsnProblem(value: string): string | null {
  const text = value.trim();
  if (!text) return 'HSN is required for a product that can be bought.';
  if (!/^[0-9]{4,8}$/.test(text)) return 'HSN must be 4 to 8 digits.';
  return null;
}

export interface PublishPhoto {
  role: string;
  alt: string;
  variantId: string | null;
}

export interface PublishVariant {
  sku: string;
  status: string;
  pricePaise: number | null;
  mrpPaise: number | null;
  gstRateBps: number | null;
  hsnCode: string | null;
  archived: boolean;
}

export interface PublishGap {
  id: string;
  label: string;
  ok: boolean;
  tab: 'photos' | 'details' | 'variants';
}

export function publishGaps(input: {
  shortDescription: string;
  photos: PublishPhoto[];
  variants: PublishVariant[];
}): PublishGap[] {
  const live = input.variants.filter((variant) => !variant.archived);
  const productPhotos = input.photos.filter((photo) => photo.variantId == null);
  const main = productPhotos.some((photo) => photo.role === 'main');
  const altOk = input.photos.every((photo) => photo.alt.trim().length >= 5 && photo.alt.trim().length <= 125);
  const buyableGaps = live
    .filter((variant) => variant.status === 'in_stock' || variant.status === 'low_stock')
    .flatMap((variant) => {
      const missing: string[] = [];
      if (variant.pricePaise == null) missing.push('price');
      if (variant.mrpPaise == null) missing.push('MRP');
      if (variant.gstRateBps == null) missing.push('GST');
      if (!variant.hsnCode) missing.push('HSN');
      return missing.length ? [`${variant.sku} needs ${missing.join(', ')}`] : [];
    });
  return [
    { id: 'main', label: 'A main photo', ok: main, tab: 'photos' },
    { id: 'alt', label: 'Alt text on every photo', ok: altOk, tab: 'photos' },
    { id: 'description', label: 'A short description', ok: input.shortDescription.trim().length > 0, tab: 'details' },
    { id: 'variant', label: 'At least one variant', ok: live.length > 0, tab: 'variants' },
    { id: 'buyable', label: buyableGaps[0] ?? 'Price, MRP, GST and HSN on buyable variants', ok: buyableGaps.length === 0, tab: 'variants' },
  ];
}
