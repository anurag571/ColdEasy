const KEY = 'ce_admin_return';

export function rememberAdminReturn(): void {
  try {
    const hash = window.location.hash;
    if (hash.startsWith('#/admin/')) sessionStorage.setItem(KEY, hash);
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
