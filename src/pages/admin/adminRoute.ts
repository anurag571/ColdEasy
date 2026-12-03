import { useEffect } from 'react';
import { useAdminAuth } from '../../context/AdminAuth';

export function useNoIndex() {
  useEffect(() => {
    const existing = document.querySelector('meta[name="robots"]');
    const meta = existing ?? document.createElement('meta');
    const previous = existing?.getAttribute('content') ?? null;
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow');
    if (!existing) document.head.appendChild(meta);
    return () => {
      if (previous) meta.setAttribute('content', previous);
      else meta.remove();
    };
  }, []);
}

/** Send the visitor to the one admin screen their session allows. */
export function useAdminScreen(screen: 'login' | 'mfa' | 'home') {
  const { loading, session, aal, admin } = useAdminAuth();

  useEffect(() => {
    if (loading) return;
    let next: 'login' | 'mfa' | 'home' = 'login';
    if (session && admin && aal !== 'aal2') next = 'mfa';
    else if (session) next = 'home';
    if (next === screen) return;
    window.location.hash = next === 'login' ? '#/admin/login' : next === 'mfa' ? '#/admin/mfa' : '#/admin';
  }, [loading, session, aal, admin, screen]);

  return { loading, session, aal, admin };
}
