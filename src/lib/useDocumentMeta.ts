import { useEffect } from 'react';
import { isProductionHost, PRODUCTION_ORIGIN, type RouteMeta } from '../routes';

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function useDocumentMeta(meta: RouteMeta): void {
  useEffect(() => {
    document.title = meta.title;
    upsertMeta('name', 'description', meta.description);
    upsertMeta('property', 'og:title', meta.title);
    upsertMeta('property', 'og:description', meta.description);
    upsertMeta('property', 'og:type', meta.ogType);
    const canonicalUrl = `${PRODUCTION_ORIGIN}${meta.canonicalPath === '/' ? '/' : meta.canonicalPath}`;
    const image = meta.ogImage.startsWith('http') ? meta.ogImage : `${PRODUCTION_ORIGIN}${meta.ogImage}`;
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', image);
    upsertMeta('name', 'twitter:title', meta.title);
    upsertMeta('name', 'twitter:description', meta.description);
    upsertMeta('name', 'twitter:image', image);
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
    const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const hide = meta.noindex || !isProductionHost(window.location.hostname);
    if (hide) {
      upsertMeta('name', 'robots', 'noindex');
    } else if (robots) {
      robots.remove();
    }
  }, [meta.canonicalPath, meta.description, meta.noindex, meta.ogImage, meta.ogType, meta.title]);
}
