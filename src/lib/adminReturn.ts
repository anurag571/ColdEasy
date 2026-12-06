import { useEffect } from 'react';
import type { AdminSession } from './useAdminSession';

const KEY = 'ce_admin_return';

export function rememberAdminReturn(): void {
  try {
    const hash = window.location.hash.split('?')[0];
    if (hash.startsWith('#/admin/')) sessionStorage.setItem(KEY, hash);
  } catch {
    /* storage unavailable */
  }
}

/** Store the page only when the visitor still has to sign in. Loading must not write. */
export function useRememberAdminReturn(status: AdminSession['status']): void {
  useEffect(() => {
    if (status === 'signed_out' || status === 'needs_mfa') rememberAdminReturn();
  }, [status]);
}

export function clearAdminReturn(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

export function takeAdminReturn(): string | null {
  try {
    const value = sessionStorage.getItem(KEY);
    if (!value || !value.startsWith('#/admin/')) return null;
    sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return null;
  }
}
