import { describe, expect, it } from 'vitest';
import { legacyHashToPath, matchRoute } from './routes';

const rows: Array<[string, string]> = [
  ['/', 'home'],
  ['/products', 'products'],
  ['/products/coldeasy-box', 'product'],
  ['/science', 'science'],
  ['/impact', 'impact'],
  ['/impact/stories/gunja-devi', 'customer-story'],
  ['/deployment-story/improving-livelihood-resilience', 'deployment-story'],
  ['/about', 'about'],
  ['/about/partners-funding', 'about'],
  ['/contact', 'contact'],
  ['/partner/distributor', 'partner-distributor'],
  ['/partner/partner', 'partner-partner'],
  ['/partner/affiliate', 'partner-affiliate'],
  ['/enquiry/bulk', 'enquiry-bulk'],
  ['/terms', 'terms'],
  ['/privacy', 'privacy'],
  ['/refund-policy', 'refund-policy'],
  ['/shipping-policy', 'shipping-policy'],
  ['/cart', 'cart'],
  ['/checkout', 'checkout'],
  ['/order/CE-1', 'order'],
  ['/quote/sample-token', 'quote'],
  ['/track', 'track'],
  ['/calculator', 'calculator'],
];

describe('matchRoute', () => {
  it.each(rows)('%s is %s', (pathname, key) => {
    expect(matchRoute(pathname).key).toBe(key);
  });

  it('ignores a trailing slash', () => {
    expect(matchRoute('/products/').key).toBe('products');
    expect(matchRoute('/products/coldeasy-box/').params.slug).toBe('coldeasy-box');
  });

  it('sends an unknown path to NotFound', () => {
    expect(matchRoute('/missing').key).toBe('notfound');
    expect(matchRoute('/products/not-a-product').key).toBe('notfound');
    expect(matchRoute('/missing').meta.noindex).toBe(true);
  });

  it('keeps commerce and the calculator out of the index', () => {
    for (const pathname of ['/cart', '/checkout', '/track', '/calculator', '/order/CE-1', '/quote/sample-token']) {
      expect(matchRoute(pathname).meta.noindex).toBe(true);
    }
  });

  it('canonicalises partner category views to /about', () => {
    expect(matchRoute('/about/partners-csr').meta.canonicalPath).toBe('/about');
  });

  it('keeps the home title and marks product pages as products', () => {
    expect(matchRoute('/').meta.title).toBe('ColdEasy - Let your harvest wait for the right price.');
    expect(matchRoute('/products/coldeasy-box').meta.ogType).toBe('product');
    expect(JSON.stringify(matchRoute('/products/coldeasy-box').meta.jsonLd)).not.toContain('offers');
  });
});

describe('legacyHashToPath', () => {
  const shorts: Array<[string, string]> = [
    ['#about', '/about'],
    ['#cart', '/cart'],
    ['#checkout', '/checkout'],
    ['#product', '/products/coldeasy-box'],
    ['#coldeasy-box', '/products/coldeasy-box'],
    ['#bulk', '/enquiry/bulk'],
    ['#partners-funding', '/about/partners-funding'],
    ['#distributor', '/partner/distributor'],
    ['#partner', '/partner/partner'],
    ['#affiliate', '/partner/affiliate'],
    ['#terms', '/terms'],
    ['#privacy', '/privacy'],
    ['#refund-policy', '/refund-policy'],
    ['#shipping-policy', '/shipping-policy'],
    ['#impact', '/impact'],
    ['#science', '/science'],
    ['#contact', '/contact'],
    ['#track', '/track'],
    ['#/products/coldeasy-box', '/products/coldeasy-box'],
    ['#/impact?section=deployment-stories', '/impact?section=deployment-stories'],
    ['#/enquiry/bulk?product=x&quantity=5', '/enquiry/bulk?product=x&quantity=5'],
    ['#about?x=1', '/about?x=1'],
    ['#/impact#resources', '/impact?section=resources'],
    ['#/story/lathabhai-jadhav', '/impact/stories/lathabhai-jadhav'],
  ];

  it.each(shorts)('%s -> %s', (hash, path) => {
    expect(legacyHashToPath(hash)).toBe(path);
  });

  it('leaves admin and auth hashes alone', () => {
    expect(legacyHashToPath('#/admin')).toBeNull();
    expect(legacyHashToPath('#/admin/leads?ref=L-26-00001')).toBeNull();
    expect(legacyHashToPath('#/admin/settings/alerts')).toBeNull();
    expect(legacyHashToPath('#access_token=abc&type=invite')).toBeNull();
    expect(legacyHashToPath('#error=access_denied')).toBeNull();
    expect(legacyHashToPath('#error_code=otp_expired')).toBeNull();
    expect(legacyHashToPath('#')).toBeNull();
    expect(legacyHashToPath('#/')).toBeNull();
  });
});
