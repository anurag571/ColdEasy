import { describe, expect, it } from 'vitest';
import { PRODUCTS } from './mock';
import { resolveStorefrontProduct, storefrontRobots } from './useCatalogue';

describe('storefront catalogue', () => {
  it('sends an archived slug to the 404 page with noindex', () => {
    const published = PRODUCTS.filter((product) => product.slug !== 'coldeasy-box');
    expect(resolveStorefrontProduct('supabase', published, 'coldeasy-box')).toBe('missing');
    expect(storefrontRobots('supabase', published, 'coldeasy-box')).toBe('noindex');
  });

  it('keeps the built-in product when Supabase itself failed', () => {
    const product = resolveStorefrontProduct('mock', PRODUCTS, 'coldeasy-box');
    expect(product).toMatchObject({ slug: 'coldeasy-box' });
    expect(storefrontRobots('mock', PRODUCTS, 'coldeasy-box')).toBe('index');
  });
});
