import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { generateStaticRoutes } from './generate-static-routes.ts';

const fixture = `<!doctype html>
<html lang="en">
  <head>
    <title>Old title</title>
    <meta name="description" content="old" />
    <meta property="og:title" content="old" />
    <meta property="og:description" content="old" />
  </head>
  <body><div id="root"></div></body>
</html>
`;

const dir = await mkdtemp(path.join(tmpdir(), 'coldeasy-seo-'));
try {
  await generateStaticRoutes({ distDir: dir, indexHtml: fixture });
  const product = await readFile(path.join(dir, 'products/coldeasy-box/index.html'), 'utf8');
  const home = await readFile(path.join(dir, 'index.html'), 'utf8');
  const robots = await readFile(path.join(dir, 'robots.txt'), 'utf8');
  assert.equal((product.match(/<title>/g) ?? []).length, 1);
  assert.match(product, /<link rel="canonical" href="https:\/\/coldeasy\.in\/products\/coldeasy-box" \/>/);
  assert.match(product, /<meta name="robots" content="noindex" \/>/);
  assert.match(home, /<meta name="robots" content="noindex" \/>/);
  assert.match(robots, /Disallow: \//);
  const json = product.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(json);
  const data = JSON.parse(json[1]);
  assert.equal(JSON.stringify(data).includes('"offers"'), false);
  console.log('generate-static-routes fixture ok');
} finally {
  await rm(dir, { recursive: true, force: true });
}

const published = await mkdtemp(path.join(tmpdir(), 'coldeasy-seo-new-'));
try {
  await generateStaticRoutes({
    distDir: published,
    indexHtml: fixture,
    siteUrl: 'https://coldeasy.in',
    supabaseUrl: 'http://127.0.0.1:54321',
    supabaseKey: 'test-key',
    fetchImpl: async () => new Response(JSON.stringify([{
      slug: 'test-crate',
      name: 'Test Crate',
      short_description: 'A crate for produce.',
      seo_title: null,
      seo_description: null,
      product_variants: [{ sku: 'CE-CRATE', price_paise: 100000, status: 'in_stock', is_default: true }],
      product_media: [{ role: 'main', storage_path: 'products/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.webp', sort_order: 0, variant_id: null }],
    }]), { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  const page = await readFile(path.join(published, 'products/test-crate/index.html'), 'utf8');
  const image = 'http://127.0.0.1:54321/storage/v1/object/public/product-media/products/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.webp';
  assert.match(page, new RegExp(`property="og:image" content="${image.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  const json = page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(json);
  const data = JSON.parse(json[1]);
  const productNode = data['@graph'].find((node: { '@type'?: string }) => node['@type'] === 'Product');
  assert.equal(productNode.image[0], image);
  const sitemap = await readFile(path.join(published, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /https:\/\/coldeasy\.in\/products\/test-crate/);
  console.log('generate-static-routes new product ok');
} finally {
  await rm(published, { recursive: true, force: true });
}
