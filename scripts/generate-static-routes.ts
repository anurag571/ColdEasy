import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { mediaPublicUrl } from '../src/lib/productPhoto.ts';
import {
  indexablePaths,
  isProductionSite,
  matchRoute,
  mockCatalogue,
  prerenderPaths,
  PRODUCTION_ORIGIN,
  type SeoProduct,
  type SeoStory,
  type StockStatus,
} from '../src/routes.ts';

export interface GenerateOptions {
  distDir: string;
  indexHtml?: string;
  siteUrl?: string;
  supabaseUrl?: string;
  supabaseKey?: string;
  catalogue?: { products: SeoProduct[]; stories: SeoStory[] };
  fetchImpl?: typeof fetch;
  now?: Date;
}

export interface RouteRow {
  path: string;
  title: string;
  titleLength: number;
  descriptionLength: number;
  noindex: boolean;
  jsonLd: boolean;
}

const STOCK: StockStatus[] = ['in_stock', 'low_stock', 'sold_out', 'coming_soon', 'enquire_only'];

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function jsonScript(value: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`;
}

function outputFile(distDir: string, routePath: string): string {
  if (routePath === '/') return path.join(distDir, 'index.html');
  return path.join(distDir, routePath.replace(/^\//, ''), 'index.html');
}

function stripHead(html: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\s[^>]*name=["']description["'][^>]*>/gi, '')
    .replace(/<meta\s[^>]*property=["']og:(?:title|description|url|image|type)["'][^>]*>/gi, '')
    .replace(/<meta\s[^>]*name=["']twitter:(?:title|description|image)["'][^>]*>/gi, '')
    .replace(/<link\s[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace(/<meta\s[^>]*name=["']robots["'][^>]*>/gi, '')
    .replace(/<script\s[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');
}

export function applyRouteHtml(
  html: string,
  routePath: string,
  catalogue: { products: SeoProduct[]; stories: SeoStory[] },
  production: boolean,
): string {
  const matched = matchRoute(routePath, catalogue);
  const meta = matched.meta;
  const canonical = `${PRODUCTION_ORIGIN}${meta.canonicalPath === '/' ? '/' : meta.canonicalPath}`;
  const image = meta.ogImage.startsWith('http') ? meta.ogImage : `${PRODUCTION_ORIGIN}${meta.ogImage}`;
  const robots = meta.noindex || !production;
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<link rel="canonical" href="${esc(canonical)}" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:type" content="${esc(meta.ogType)}" />`,
    `<meta name="twitter:title" content="${esc(meta.title)}" />`,
    `<meta name="twitter:description" content="${esc(meta.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    robots ? `<meta name="robots" content="noindex" />` : '',
    meta.jsonLd ? jsonScript(meta.jsonLd) : '',
  ]
    .filter(Boolean)
    .join('\n    ');
  const next = stripHead(html).replace('</head>', `    ${tags}\n  </head>`);
  const problems: string[] = [];
  const titles = next.match(/<title>/gi) ?? [];
  if (titles.length !== 1) problems.push(`${routePath} has ${titles.length} title tags`);
  if (meta.title.length > 70) problems.push(`${routePath} title is ${meta.title.length} chars`);
  if (!meta.description.trim()) problems.push(`${routePath} description is empty`);
  if (next.includes('[CONFIRM') || next.includes('[TBC]')) problems.push(`${routePath} still contains a placeholder`);
  if (problems.length) throw new Error(problems.join('\n'));
  return next;
}

async function catalogueFromSupabase(
  supabaseUrl: string,
  supabaseKey: string,
  fetchImpl: typeof fetch,
  fallback: { products: SeoProduct[]; stories: SeoStory[] },
): Promise<{ products: SeoProduct[]; stories: SeoStory[] }> {
  const endpoint = new URL('/rest/v1/products', supabaseUrl);
  endpoint.searchParams.set('is_published', 'eq.true');
  endpoint.searchParams.set('archived_at', 'is.null');
  endpoint.searchParams.set('select', 'slug,name,short_description,seo_title,seo_description,product_variants(sku,price_paise,status,is_default),product_media(role,storage_path,sort_order,variant_id)');
  endpoint.searchParams.set('order', 'sort_order.asc');
  const response = await fetchImpl(endpoint, {
    headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
  });
  if (!response.ok) throw new Error(`Supabase products ${response.status}`);
  const rows = (await response.json()) as Array<{
    slug: string;
    name: string;
    short_description: string | null;
    seo_title: string | null;
    seo_description: string | null;
    product_variants: Array<{ sku: string; price_paise: number | null; status: string; is_default: boolean }> | null;
    product_media: Array<{ role: string; storage_path: string; sort_order: number; variant_id: string | null }> | null;
  }>;
  const images = new Map(fallback.products.map((product) => [product.slug, product.images]));
  const products: SeoProduct[] = rows.map((row) => {
    const variant = row.product_variants?.find((item) => item.is_default) ?? row.product_variants?.[0];
    const stock = variant && STOCK.includes(variant.status as StockStatus) ? (variant.status as StockStatus) : undefined;
    const priced = typeof variant?.price_paise === 'number';
    const main = (row.product_media ?? [])
      .filter((item) => item.role === 'main' && item.variant_id == null)
      .sort((a, b) => a.sort_order - b.sort_order)[0];
    // TODO(copy): published products with no short_description get a neutral line.
    const description = row.seo_description?.trim() || row.short_description?.trim() || `${row.name} from ColdEasy.`;
    return {
      slug: row.slug,
      name: row.name,
      seoTitle: row.seo_title?.trim() || undefined,
      seoDescription: row.seo_description?.trim() || undefined,
      description,
      images: main ? [mediaPublicUrl(supabaseUrl, main.storage_path)] : images.get(row.slug) ?? [],
      sku: variant?.sku,
      priceRupees: priced ? variant!.price_paise! / 100 : null,
      stock,
      pricedFromSupabase: priced,
    };
  });
  return { products, stories: fallback.stories };
}

export async function generateStaticRoutes(options: GenerateOptions): Promise<RouteRow[]> {
  const fallback = options.catalogue ?? mockCatalogue();
  let catalogue = fallback;
  if (!options.catalogue && options.supabaseUrl && options.supabaseKey) {
    try {
      catalogue = await catalogueFromSupabase(
        options.supabaseUrl,
        options.supabaseKey,
        options.fetchImpl ?? fetch,
        fallback,
      );
    } catch (error) {
      console.warn(`[seo] Supabase product fetch failed, using mock catalogue: ${(error as Error).message}`);
    }
  } else if (!options.catalogue) {
    console.warn('[seo] VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY missing; product pages use mock copy and omit offers.');
  }
  if (!options.siteUrl) console.warn('[seo] VITE_SITE_URL missing; treating this build as non-production.');
  const production = isProductionSite(options.siteUrl);
  const html = options.indexHtml ?? (await readFile(path.join(options.distDir, 'index.html'), 'utf8'));
  const paths = prerenderPaths(catalogue);
  const files = new Map<string, string>();
  for (const routePath of paths) {
    const file = outputFile(options.distDir, routePath);
    const previous = files.get(file);
    if (previous) throw new Error(`${routePath} and ${previous} write the same file`);
    files.set(file, routePath);
  }
  for (const [file, routePath] of files) {
    if (routePath === '/') continue;
    try {
      await readFile(file);
      throw new Error(`${file} already exists and was not created by this script`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  const rows: RouteRow[] = [];
  for (const [file, routePath] of files) {
    const next = applyRouteHtml(html, routePath, catalogue, production);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, next);
    const meta = matchRoute(routePath, catalogue).meta;
    rows.push({
      path: routePath,
      title: meta.title,
      titleLength: meta.title.length,
      descriptionLength: meta.description.length,
      noindex: meta.noindex || !production,
      jsonLd: Boolean(meta.jsonLd),
    });
  }
  const origin = PRODUCTION_ORIGIN;
  const lastmod = (options.now ?? new Date()).toISOString().slice(0, 10);
  const urls = indexablePaths(catalogue)
    .map((routePath) => `  <url><loc>${esc(`${origin}${routePath === '/' ? '/' : routePath}`)}</loc><lastmod>${lastmod}</lastmod></url>`)
    .join('\n');
  await writeFile(path.join(options.distDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  const robots = production
    ? `User-agent: *\nAllow: /\nDisallow: /cart\nDisallow: /checkout\nDisallow: /order/\nDisallow: /track\nSitemap: ${origin}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n';
  await writeFile(path.join(options.distDir, 'robots.txt'), robots);
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}

function printTable(rows: RouteRow[]) {
  const header = ['path', 'title', 'description', 'noindex', 'json-ld'];
  const body = rows.map((row) => [row.path, String(row.titleLength), String(row.descriptionLength), row.noindex ? 'yes' : 'no', row.jsonLd ? 'yes' : 'no']);
  const widths = header.map((label, index) => Math.max(label.length, ...body.map((line) => line[index].length)));
  const line = (cells: string[]) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ');
  console.log(line(header));
  console.log(widths.map((width) => '-'.repeat(width)).join('  '));
  for (const cells of body) console.log(line(cells));
}

const isDirectRun = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const fileEnv = loadEnv(process.env.NODE_ENV || 'production', process.cwd(), 'VITE_');
  const pick = (name: string) => (process.env[name] !== undefined ? process.env[name] : fileEnv[name]);
  const siteUrl = pick('VITE_SITE_URL')?.replace(/\/$/, '');
  generateStaticRoutes({
    distDir: path.resolve('dist'),
    siteUrl: siteUrl || undefined,
    supabaseUrl: pick('VITE_SUPABASE_URL'),
    supabaseKey: pick('VITE_SUPABASE_PUBLISHABLE_KEY'),
  })
    .then(printTable)
    .catch((error: Error) => {
      console.error(error.message);
      process.exit(1);
    });
}
