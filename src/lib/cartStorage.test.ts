import { describe, expect, it } from 'vitest';
import { mergeLine, readStoredLines } from './cartStorage';

describe('cart storage', () => {
  it('migrates the old product cart into sku lines and removes that key', () => {
    const store = new Map<string, string>();
    store.set(
      'coldeasy_cart_items',
      JSON.stringify([
        { product: { id: 'coldeasy-box', name: 'Box' }, quantity: 2 },
        { product: { id: 'coldeasy-autobox-3', name: 'Auto' }, quantity: 1 },
      ]),
    );
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      removeItem: (key: string) => store.delete(key),
    };
    expect(readStoredLines(storage)).toEqual([
      { sku: 'CE-BOX', qty: 2 },
      { sku: 'CE-AB3-SOLAR', qty: 1 },
    ]);
    expect(storage.getItem('coldeasy_cart_items')).toBeNull();
  });

  it('keeps solar and grid as separate lines', () => {
    expect(mergeLine([{ sku: 'CE-AB3-SOLAR', qty: 1 }], 'CE-AB3-GRID', 1)).toEqual([
      { sku: 'CE-AB3-SOLAR', qty: 1 },
      { sku: 'CE-AB3-GRID', qty: 1 },
    ]);
  });
});
