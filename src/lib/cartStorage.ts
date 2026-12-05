export interface StoredLine {
  sku: string;
  qty: number;
}

export const CART_KEY = 'coldeasy_cart_v3';
export const LEGACY_CART_KEY = 'coldeasy_cart_items';

export const DEFAULT_SKU: Record<string, { sku: string; solar?: string; grid?: string }> = {
  'coldeasy-box': { sku: 'CE-BOX' },
  'coldeasy-autobox-3': { sku: 'CE-AB3-SOLAR', solar: 'CE-AB3-SOLAR', grid: 'CE-AB3-GRID' },
  'coldeasy-autobox-2': { sku: 'CE-AB2-SOLAR', solar: 'CE-AB2-SOLAR', grid: 'CE-AB2-GRID' },
  'coldeasy-breezey': { sku: 'CE-BREEZY' },
  'coldeasy-mushroom-maker': { sku: 'CE-MUSHROOM' },
  'coldeasy-onion-keeper': { sku: 'CE-ONION' },
};

export function skuForProduct(
  productId: string,
  power?: 'solar' | 'grid',
  override?: { sku?: string; variantSkus?: { solar?: string; grid?: string } },
): string | null {
  if (power === 'grid') return override?.variantSkus?.grid ?? DEFAULT_SKU[productId]?.grid ?? null;
  if (power === 'solar') {
    return override?.variantSkus?.solar ?? override?.sku ?? DEFAULT_SKU[productId]?.solar ?? DEFAULT_SKU[productId]?.sku ?? null;
  }
  return override?.sku ?? DEFAULT_SKU[productId]?.sku ?? null;
}

export function readStoredLines(storage: Pick<Storage, 'getItem' | 'removeItem'>): StoredLine[] {
  const current = parseLines(storage.getItem(CART_KEY));
  if (current) return current;
  const legacy = storage.getItem(LEGACY_CART_KEY);
  if (!legacy) return [];
  const migrated = migrateLegacy(legacy);
  storage.removeItem(LEGACY_CART_KEY);
  return migrated;
}

export function parseLines(raw: string | null): StoredLine[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const line = item as { sku?: unknown; qty?: unknown };
      if (typeof line.sku !== 'string' || !Number.isInteger(line.qty) || Number(line.qty) < 1) return [];
      return [{ sku: line.sku, qty: Math.min(5, Number(line.qty)) }];
    });
  } catch {
    return null;
  }
}

export function migrateLegacy(raw: string): StoredLine[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const lines: StoredLine[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as { quantity?: unknown; product?: { id?: unknown } };
      const productId = typeof record.product?.id === 'string' ? record.product.id : '';
      const sku = DEFAULT_SKU[productId]?.sku;
      const qty = Number(record.quantity);
      if (!sku || !Number.isInteger(qty) || qty < 1) continue;
      const existing = lines.find((line) => line.sku === sku);
      if (existing) existing.qty = Math.min(5, existing.qty + qty);
      else lines.push({ sku, qty: Math.min(5, qty) });
    }
    return lines;
  } catch {
    return [];
  }
}

export function mergeLine(lines: StoredLine[], sku: string, qty: number): StoredLine[] {
  const count = Math.min(5, Math.max(1, qty));
  const existing = lines.find((line) => line.sku === sku);
  if (!existing) return [...lines, { sku, qty: count }];
  return lines.map((line) => (line.sku === sku ? { ...line, qty: Math.min(5, line.qty + count) } : line));
}
