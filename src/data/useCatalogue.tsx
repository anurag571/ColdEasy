import React, { createContext, useContext, useEffect, useState } from 'react';
import { PRODUCTS, type Product } from './mock';
import { loadCatalogue } from './catalogue';
import { isSupabaseConfigured } from '../lib/supabase';

interface CatalogueState {
  products: Product[];
  source: 'loading' | 'mock' | 'supabase';
}

const CatalogueContext = createContext<CatalogueState>({
  products: PRODUCTS,
  source: 'mock',
});

export const CatalogueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<CatalogueState>(() =>
    isSupabaseConfigured ? { products: [], source: 'loading' } : { products: PRODUCTS, source: 'mock' },
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    loadCatalogue()
      .then((products) => {
        if (cancelled) return;
        if (!products) {
          setState({ products: PRODUCTS, source: 'mock' });
          return;
        }
        setState({ products, source: 'supabase' });
      })
      .catch(() => {
        if (!cancelled) setState({ products: PRODUCTS, source: 'mock' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <CatalogueContext.Provider value={state}>{children}</CatalogueContext.Provider>;
};

export function useCatalogue(): CatalogueState {
  return useContext(CatalogueContext);
}

export function pickProduct(products: Product[], id: string): Product {
  return (
    products.find((product) => product.id === id || product.slug === id) ??
    products[0] ??
    PRODUCTS[0]
  );
}

export type StorefrontProduct = Product | 'loading' | 'missing';

/** A successful Supabase catalogue that lacks the slug is a 404. Built-in data is only for a failed read. */
export function resolveStorefrontProduct(source: CatalogueState['source'], products: Product[], slug: string): StorefrontProduct {
  if (source === 'loading') return 'loading';
  const found = products.find((product) => product.id === slug || product.slug === slug);
  if (found) return found;
  if (source === 'mock') return pickProduct(products.length > 0 ? products : PRODUCTS, slug);
  return 'missing';
}

export function storefrontRobots(source: CatalogueState['source'], products: Product[], slug: string): 'index' | 'noindex' {
  return resolveStorefrontProduct(source, products, slug) === 'missing' ? 'noindex' : 'index';
}
