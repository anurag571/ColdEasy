import { COMPANY } from './content/company';
import { DEPLOYMENT_STORIES } from './content/deployment-stories';
import { PRODUCTS, TESTIMONIAL_STORIES } from './data/mock';

export const SITE_NAME = 'ColdEasy';
export const PRODUCTION_HOSTS = ['coldeasy.in', 'www.coldeasy.in'] as const;
export const PRODUCTION_ORIGIN = 'https://coldeasy.in';

const HOME_TITLE = 'ColdEasy - Let your harvest wait for the right price.';
const DEFAULT_IMAGE = '/assets/aistudio/coldeasy-symbol-color_b8d6e0a0.png';

export type StockStatus = 'in_stock' | 'low_stock' | 'sold_out' | 'coming_soon' | 'enquire_only';

export interface SeoProduct {
  slug: string;
  name: string;
  description: string;
  seoTitle?: string;
  seoDescription?: string;
  images: string[];
  sku?: string;
  priceRupees?: number | null;
  stock?: StockStatus;
  pricedFromSupabase: boolean;
}

export interface SeoStory {
  kind: 'customer' | 'deployment';
  slug: string;
  title: string;
  description: string;
  image: string;
  datePublished?: string;
}

export interface RouteMeta {
  title: string;
  description: string;
  canonicalPath: string;
  ogImage: string;
  ogType: 'website' | 'product';
  noindex: boolean;
  jsonLd?: unknown;
}

export interface MatchedRoute {
  key: string;
  params: Record<string, string>;
  meta: RouteMeta;
}

const PARTNER_CATEGORIES = ['all', 'deployment', 'funding', 'ecosystem', 'government', 'research', 'csr'];

const SHORT_HASH: Record<string, string> = {
  about: '/about',
  cart: '/cart',
  checkout: '/checkout',
  product: '/products/coldeasy-box',
  'coldeasy-box': '/products/coldeasy-box',
  bulk: '/enquiry/bulk',
  distributor: '/partner/distributor',
  partner: '/partner/partner',
  affiliate: '/partner/affiliate',
  terms: '/terms',
  privacy: '/privacy',
  'refund-policy': '/refund-policy',
  'shipping-policy': '/shipping-policy',
  impact: '/impact',
  science: '/science',
  contact: '/contact',
  track: '/track',
  products: '/products',
  calculator: '/calculator',
};

function clip(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const word = cut.replace(/\s+\S*$/, '').trim();
  return (word.length >= 40 ? word : cut.trim()).slice(0, max);
}

function pageTitle(name: string): string {
  const suffix = ` | ${SITE_NAME}`;
  const max = 60 - suffix.length;
  let base = name.replace(/\s+/g, ' ').trim();
  if (base.length > max) {
    const cut = base.slice(0, max).replace(/\s+\S*$/, '').trim();
    base = cut.length >= 12 ? cut : base.slice(0, max).trim();
  }
  return `${base}${suffix}`;
}

function abs(origin: string, path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

export function isProductionHost(hostname: string): boolean {
  return (PRODUCTION_HOSTS as readonly string[]).includes(hostname);
}

export function isProductionSite(siteUrl: string | undefined): boolean {
  if (!siteUrl) return false;
  try {
    return isProductionHost(new URL(siteUrl).hostname);
  } catch {
    return false;
  }
}

function productImages(product: (typeof PRODUCTS)[number]): string[] {
  const urls = [
    product.images.main.url,
    product.images.hover.url,
    ...(product.images.gallery ?? []).map((item) => item.url),
  ];
  return urls.filter((url): url is string => Boolean(url));
}

export function mockCatalogue(): { products: SeoProduct[]; stories: SeoStory[] } {
  return {
    products: PRODUCTS.map((product) => ({
      slug: product.slug,
      name: product.name,
      description: clip(product.shortDescription),
      images: productImages(product),
      pricedFromSupabase: false,
    })),
    stories: [
      ...TESTIMONIAL_STORIES.map((story) => ({
        kind: 'customer' as const,
        slug: story.id,
        title: story.customerName,
        description: clip(story.description),
        image: story.image || DEFAULT_IMAGE,
      })),
      ...DEPLOYMENT_STORIES.map((story) => ({
        kind: 'deployment' as const,
        slug: story.slug,
        title: story.title,
        description: clip(story.background[0] || story.title),
        image: story.heroImage || DEFAULT_IMAGE,
        datePublished: story.deployedOn,
      })),
    ],
  };
}

function meta(input: {
  title: string;
  description: string;
  canonicalPath: string;
  ogImage?: string;
  ogType?: 'website' | 'product';
  noindex?: boolean;
  jsonLd?: unknown;
}): RouteMeta {
  return {
    title: input.title,
    description: clip(input.description),
    canonicalPath: input.canonicalPath,
    ogImage: input.ogImage || DEFAULT_IMAGE,
    ogType: input.ogType ?? 'website',
    noindex: input.noindex ?? false,
    jsonLd: input.jsonLd,
  };
}

function organizationLd(origin: string) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: SITE_NAME,
        url: origin,
        logo: abs(origin, DEFAULT_IMAGE),
        email: COMPANY.emails.info,
        sameAs: ['https://www.instagram.com/coldeasyglobal'],
      },
      {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: origin,
      },
    ],
  };
}

function productLd(origin: string, product: SeoProduct) {
  const images = (product.images.length ? product.images : [DEFAULT_IMAGE]).map((image) => abs(origin, image));
  const productNode: Record<string, unknown> = {
    '@type': 'Product',
    name: product.name,
    description: product.description,
    image: images,
    sku: product.sku || product.slug,
    brand: { '@type': 'Brand', name: SITE_NAME },
  };
  if (product.pricedFromSupabase && product.priceRupees != null && product.stock !== 'enquire_only') {
    const availability =
      product.stock === 'sold_out'
        ? 'https://schema.org/OutOfStock'
        : product.stock === 'coming_soon'
          ? 'https://schema.org/PreOrder'
          : 'https://schema.org/InStock';
    productNode.offers = {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: product.priceRupees.toFixed(2),
      availability,
      url: abs(origin, `/products/${product.slug}`),
    };
  }
  return {
    '@context': 'https://schema.org',
    '@graph': [
      productNode,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Products', item: `${origin}/products` },
          { '@type': 'ListItem', position: 3, name: product.name, item: abs(origin, `/products/${product.slug}`) },
        ],
      },
    ],
  };
}

function articleLd(origin: string, path: string, story: SeoStory) {
  const node: Record<string, unknown> = {
    '@type': 'Article',
    headline: story.title,
    description: story.description,
    image: abs(origin, story.image || DEFAULT_IMAGE),
    mainEntityOfPage: abs(origin, path),
  };
  if (story.datePublished) node.datePublished = story.datePublished;
  return { '@context': 'https://schema.org', '@graph': [node] };
}

const STATIC_COPY: Record<string, { name: string; description: string; image?: string }> = {
  '/': {
    name: HOME_TITLE,
    description:
      'ColdEasy - Let your harvest wait for the right price. Affordable zero-electricity post-harvest evaporative cooling (SEEC) for farmers and vendors across India.',
  },
  '/products': {
    name: 'Products',
    description: 'Flagship passive crates and specialised crop solutions. Effortless cooling everyday.',
  },
  '/science': {
    name: 'Science',
    description:
      'Fresh fruits and vegetables are living organisms that respire, losing moisture and marketability rapidly after harvest. Without electricity or chemical refrigerants, ColdEasy arrests decay through natural thermodynamic airflow.',
  },
  '/impact': {
    name: 'Impact',
    description: 'Affordable cooling that helps people protect produce, strengthen incomes and build resilience.',
  },
  '/about': {
    name: 'About',
    description:
      'ColdEasy was founded to deliver natural, electricity-free cooling hardware directly into grower and vendor hands.',
  },
  '/contact': {
    name: 'Contact',
    description: 'Connect directly with our engineering and deployment support desks.',
  },
  '/partner/distributor': {
    name: 'Become a distributor',
    description: 'Build regional post-harvest cooling distribution across your rural market clusters.',
  },
  '/partner/partner': {
    name: 'Become a partner',
    description: 'Collaborate with ColdEasy for institutional deployments, CSR funding, and FPO pilots.',
  },
  '/partner/affiliate': {
    name: 'Become an affiliate',
    description: 'Recommend ColdEasy to your grower network.',
  },
  '/enquiry/bulk': {
    name: 'Bulk enquiry',
    description: 'Institutional pricing and multi-unit logistics planning for mandis and farmer collectives.',
  },
  '/terms': {
    name: 'Terms',
    description: 'Standard commercial and operational terms governing equipment sales and user interactions.',
  },
  '/privacy': {
    name: 'Privacy policy',
    description: 'How ColdEasy handles customer contact numbers, delivery addresses, and WhatsApp permissions.',
  },
  '/refund-policy': {
    name: 'Refund policy',
    description: 'Inspection, return conditions, and replacement protocols for agricultural cooling hardware.',
  },
  '/shipping-policy': {
    name: 'Shipping policy',
    description: 'Logistics routes, freight handling, and expected arrival schedules across Indian agricultural regions.',
  },
  // TODO(copy): cart, checkout and track have no marketing sentence in the page copy.
  '/cart': { name: 'Cart', description: 'Review the products in your cart.' },
  '/checkout': { name: 'Checkout', description: 'Delivery details for a ColdEasy order.' },
  '/track': { name: 'Track order', description: 'Look up a ColdEasy order.' },
  '/calculator': { name: 'Calculator', description: 'This page is not available.' }, // TODO(copy): calculator route has no page sentence.
};

function notFound(pathname: string): MatchedRoute {
  return {
    key: 'notfound',
    params: {},
    meta: meta({
      title: pageTitle('Page not found'),
      description: 'This ColdEasy page is not available.',
      canonicalPath: pathname || '/',
      noindex: true,
    }),
  };
}

export function matchRoute(
  pathname: string,
  catalogue: { products: SeoProduct[]; stories: SeoStory[] } = mockCatalogue(),
  origin = PRODUCTION_ORIGIN,
): MatchedRoute {
  const path = decodeURI(pathname).replace(/\/+$/, '') || '/';
  const productMatch = path.match(/^\/products\/([^/]+)$/);
  if (productMatch) {
    const slug = productMatch[1];
    const product = catalogue.products.find((item) => item.slug === slug);
    if (!product) return notFound(path);
    return {
      key: 'product',
      params: { slug },
      meta: meta({
        title: pageTitle(product.seoTitle || product.name),
        description: product.seoDescription || product.description,
        canonicalPath: `/products/${slug}`,
        ogImage: product.images[0] || DEFAULT_IMAGE,
        ogType: 'product',
        jsonLd: productLd(origin, product),
      }),
    };
  }
  const storyMatch = path.match(/^\/impact\/stories\/([^/]+)$/);
  if (storyMatch) {
    const slug = storyMatch[1];
    const story = catalogue.stories.find((item) => item.kind === 'customer' && item.slug === slug);
    if (!story) return notFound(path);
    return {
      key: 'customer-story',
      params: { id: slug },
      meta: meta({
        title: pageTitle(story.title),
        description: story.description,
        canonicalPath: path,
        ogImage: story.image,
        jsonLd: articleLd(origin, path, story),
      }),
    };
  }
  const deploymentMatch = path.match(/^\/deployment-story\/([^/]+)$/);
  if (deploymentMatch) {
    const slug = deploymentMatch[1];
    const story = catalogue.stories.find((item) => item.kind === 'deployment' && item.slug === slug);
    if (!story) return notFound(path);
    return {
      key: 'deployment-story',
      params: { slug },
      meta: meta({
        title: pageTitle(story.title),
        description: story.description,
        canonicalPath: path,
        ogImage: story.image,
        jsonLd: articleLd(origin, path, story),
      }),
    };
  }
  const partnerMatch = path.match(/^\/about\/partners-([^/]+)$/);
  if (partnerMatch && PARTNER_CATEGORIES.includes(partnerMatch[1])) {
    const about = STATIC_COPY['/about'];
    return {
      key: 'about',
      params: { category: partnerMatch[1] },
      meta: meta({
        title: pageTitle(about.name),
        description: about.description,
        canonicalPath: '/about',
        jsonLd: undefined,
      }),
    };
  }
  const orderMatch = path.match(/^\/order\/([^/]+)$/);
  if (orderMatch) {
    return {
      key: 'order',
      params: { id: orderMatch[1] },
      meta: meta({
        title: pageTitle('Order'),
        // TODO(copy): order confirmation has no page sentence.
        description: 'ColdEasy order confirmation.',
        canonicalPath: path,
        noindex: true,
      }),
    };
  }
  const quoteMatch = path.match(/^\/quote\/([^/]+)$/);
  if (quoteMatch) {
    return {
      key: 'quote',
      params: { token: quoteMatch[1] },
      meta: meta({
        title: pageTitle('Quotation'),
        description: 'A ColdEasy quotation. This is not a tax invoice.',
        canonicalPath: path,
        noindex: true,
      }),
    };
  }
  const copy = STATIC_COPY[path];
  if (!copy) return notFound(path);
  const noindex = path === '/cart' || path === '/checkout' || path === '/track' || path === '/calculator';
  const title = path === '/' ? HOME_TITLE : pageTitle(copy.name);
  return {
    key: path === '/' ? 'home' : path.slice(1).replace(/\//g, '-'),
    params: {},
    meta: meta({
      title,
      description: copy.description,
      canonicalPath: path,
      ogImage: copy.image,
      noindex,
      jsonLd: path === '/' ? organizationLd(origin) : undefined,
    }),
  };
}

export function legacyHashToPath(hash: string): string | null {
  if (!hash || hash === '#' || hash === '#/') return null;
  let raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  if (!raw.startsWith('/') && (raw.startsWith('access_token=') || raw.includes('access_token=') || raw.startsWith('error'))) {
    return null;
  }
  if (raw.startsWith('/admin') || raw === 'admin' || raw.startsWith('admin/') || raw.startsWith('admin?')) return null;

  const fragmentAt = raw.indexOf('#');
  let fragment = '';
  if (fragmentAt !== -1) {
    fragment = raw.slice(fragmentAt + 1);
    raw = raw.slice(0, fragmentAt);
  }
  const queryAt = raw.indexOf('?');
  const pathPart = queryAt === -1 ? raw : raw.slice(0, queryAt);
  let search = queryAt === -1 ? '' : raw.slice(queryAt);
  if (fragment && !search.includes('section=')) {
    search += `${search ? '&' : '?'}section=${encodeURIComponent(fragment)}`;
  }
  if (pathPart.startsWith('/admin')) return null;
  if (!pathPart.startsWith('/')) {
    if (pathPart.startsWith('partners-')) return `/about/${pathPart}${search}`;
    const mapped = SHORT_HASH[pathPart];
    return mapped ? `${mapped}${search}` : null;
  }
  if (pathPart === '/story' || pathPart.startsWith('/story/')) {
    return `/impact/stories/${pathPart.slice('/story/'.length)}${search}`;
  }
  return `${pathPart}${search}`;
}

export function indexablePaths(catalogue = mockCatalogue()): string[] {
  const paths = [
    '/',
    '/products',
    ...catalogue.products.map((product) => `/products/${product.slug}`),
    '/science',
    '/impact',
    ...catalogue.stories.filter((story) => story.kind === 'customer').map((story) => `/impact/stories/${story.slug}`),
    ...catalogue.stories.filter((story) => story.kind === 'deployment').map((story) => `/deployment-story/${story.slug}`),
    '/about',
    '/contact',
    '/partner/distributor',
    '/partner/partner',
    '/partner/affiliate',
    '/enquiry/bulk',
    '/terms',
    '/privacy',
    '/refund-policy',
    '/shipping-policy',
  ];
  return [...new Set(paths)];
}

export function prerenderPaths(catalogue = mockCatalogue()): string[] {
  const partners = PARTNER_CATEGORIES.map((category) => `/about/partners-${category}`);
  return [...new Set([...indexablePaths(catalogue), ...partners, '/cart', '/checkout', '/track'])];
}
