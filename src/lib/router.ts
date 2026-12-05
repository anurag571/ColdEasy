import { useEffect, useState } from 'react';
import { legacyHashToPath } from '../routes';

export interface AppLocation {
  pathname: string;
  search: string;
  hash: string;
}

export function readLocation(): AppLocation {
  return {
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
  };
}

export function getSearchParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name);
}

function isAdminTarget(to: string): boolean {
  return to.startsWith('/#/admin') || to.startsWith('#/admin') || to.startsWith('/#admin') || to.startsWith('#admin');
}

export function navigate(to: string, opts?: { replace?: boolean; scroll?: boolean }): void {
  if (isAdminTarget(to)) {
    const hash = to.slice(to.indexOf('#'));
    const next = `/${hash}`;
    if (opts?.replace) window.history.replaceState({ scroll: false }, '', next);
    else window.history.pushState({ scroll: false }, '', next);
    window.dispatchEvent(new CustomEvent('ce:navigate', { detail: { scroll: false } }));
    return;
  }
  const url = new URL(to, window.location.origin);
  const next = `${url.pathname}${url.search}${url.hash}`;
  const state = { scroll: opts?.scroll !== false };
  if (opts?.replace) window.history.replaceState(state, '', next);
  else window.history.pushState(state, '', next);
  window.dispatchEvent(new CustomEvent('ce:navigate', { detail: { scroll: state.scroll } }));
}

export function applyLegacyRedirect(): void {
  const { pathname, search, hash } = window.location;
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const suffix = pathname.slice('/admin'.length);
    const next = `/#/admin${suffix}${search}`;
    window.history.replaceState(null, '', next);
    window.dispatchEvent(new CustomEvent('ce:navigate', { detail: { scroll: false } }));
    return;
  }
  if (pathname !== '/') return;
  const next = legacyHashToPath(hash);
  if (!next) return;
  window.history.replaceState(null, '', next);
  window.dispatchEvent(new CustomEvent('ce:navigate', { detail: { scroll: false } }));
}

export function useLocation(): AppLocation {
  const [location, setLocation] = useState<AppLocation>(readLocation);
  useEffect(() => {
    const sync = () => setLocation(readLocation());
    window.addEventListener('popstate', sync);
    window.addEventListener('ce:navigate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('ce:navigate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);
  return location;
}

export function installLinkInterceptor(): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest?.('a');
    if (!anchor) return;
    if (anchor.target || anchor.hasAttribute('download')) return;
    if (anchor.rel.split(/\s+/).includes('external')) return;
    const href = anchor.getAttribute('href');
    if (!href || !href.startsWith('/')) return;
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    navigate(`${url.pathname}${url.search}${url.hash}`);
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
