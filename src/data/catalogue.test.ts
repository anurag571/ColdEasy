import { describe, expect, it } from 'vitest';
import { PRODUCTS } from './mock';
import { mapCatalogueProduct, type CatalogueRow } from './catalogue';

const row = (slug: string, extra: Partial<CatalogueRow> = {}): CatalogueRow => ({
  slug,
  name: slug,
  range_group: 'main',
  short_description: 'A new cooler.',
  best_for: [],
  not_for: [],
  sort_order: 0,
  product_variants: [],
  product_specs: [],
  product_highlights: [],
  faqs: [],
  product_media: [],
  ...extra,
});

describe('mapCatalogueProduct', () => {
  it('gives an unknown slug no rating, SEEC copy or Box photos', () => {
    const product = mapCatalogueProduct(row('test-crate', { name: 'Test Crate' }), (path) => `https://cdn/${path}`);
    expect(product.rating).toBeUndefined();
    expect(product.seecSection).toBeUndefined();
    expect(product.omitMarketing).toBe(true);
    expect(product.images.main.url).toBeUndefined();
    expect(product.images.main.label).toBe('Photo coming soon');
    expect(product.images.main.url).not.toBe(PRODUCTS[0].images.main.url);
  });

  it('keeps mock images for a known slug that has no uploaded media', () => {
    const product = mapCatalogueProduct(row('coldeasy-box', { name: 'ColdEasy Box' }));
    expect(product.images.main.url).toBe(PRODUCTS[0].images.main.url);
    expect(product.omitMarketing).toBe(false);
    expect(product.rating).toBe(PRODUCTS[0].rating);
  });

  it('uses uploaded photos when a known slug has media', () => {
    const product = mapCatalogueProduct(
      row('coldeasy-box', {
        product_media: [{
          role: 'main',
          storage_path: 'products/box/main.webp',
          thumb_path: 'products/box/main-thumb.webp',
          alt: 'Box on a table',
          width: 1600,
          height: 1200,
          sort_order: 0,
          product_variants: null,
        }],
      }),
      (path) => `https://cdn/${path}`,
    );
    expect(product.images.main.url).toBe('https://cdn/products/box/main.webp');
    expect(product.images.main.width).toBe(1600);
    expect(product.rating).toBe(PRODUCTS[0].rating);
  });
});
