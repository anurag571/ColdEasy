import { useCallback, useEffect, useMemo, useState } from 'react';
import { navigate, useLocation } from './router';

export type FilterValues = Record<string, string>;

export function hashQueryParams(hash = typeof window === 'undefined' ? '' : window.location.hash): URLSearchParams {
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  return new URLSearchParams(query);
}

export function hashPath(hash = typeof window === 'undefined' ? '' : window.location.hash): string {
  const path = hash.split('?')[0] || '#/admin';
  return path.startsWith('#') ? path : `#${path}`;
}

/** Read named keys from the admin hash query. Empty values are omitted. */
export function readListFilters(keys: readonly string[], hash?: string): FilterValues {
  const params = hashQueryParams(hash);
  const values: FilterValues = {};
  for (const key of keys) {
    const value = params.get(key)?.trim() ?? '';
    if (value) values[key] = value;
  }
  return values;
}

export function writeListFilters(
  path: string,
  values: FilterValues,
  options?: { replace?: boolean; keep?: FilterValues },
): void {
  const params = new URLSearchParams();
  const merged = { ...(options?.keep ?? {}), ...values };
  for (const [key, value] of Object.entries(merged)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  const hash = query ? `${path}?${query}` : path;
  navigate(`/${hash.startsWith('#') ? hash : `#${hash}`}`, { replace: options?.replace, scroll: false });
}

export function istDayStartIso(day: string): string {
  return new Date(`${day}T00:00:00+05:30`).toISOString();
}

export function istDayEndExclusiveIso(day: string): string {
  const start = new Date(`${day}T00:00:00+05:30`);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

export function istToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function countActiveFilters(values: FilterValues, ignore: readonly string[] = []): number {
  return Object.entries(values).filter(([key, value]) => value && !ignore.includes(key)).length;
}

export function useListFilters(keys: readonly string[], path: string) {
  const location = useLocation();
  const values = useMemo(() => readListFilters(keys, location.hash), [keys, location.hash]);
  const searchFromHash = values.q ?? '';
  const [searchDraft, setSearchDraft] = useState(searchFromHash);

  useEffect(() => {
    setSearchDraft(searchFromHash);
  }, [searchFromHash]);

  useEffect(() => {
    if (searchDraft === searchFromHash) return;
    const timer = window.setTimeout(() => {
      writeListFilters(path, { ...values, q: searchDraft.trim() }, { replace: true });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [path, searchDraft, searchFromHash, values]);

  const setFilter = useCallback(
    (key: string, value: string) => {
      writeListFilters(path, { ...values, [key]: value.trim() });
    },
    [path, values],
  );

  const clear = useCallback(() => {
    writeListFilters(path, {});
    setSearchDraft('');
  }, [path]);

  return {
    values,
    searchDraft,
    setSearchDraft,
    setFilter,
    clear,
    activeCount: countActiveFilters(values),
    hasFilters: countActiveFilters(values) > 0,
  };
}
