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
