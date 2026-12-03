import React, { createContext, useContext, useEffect, useState } from 'react';
import { PRODUCTS, type Product } from './mock';
import { loadCatalogue } from './catalogue';
import { isSupabaseConfigured } from '../lib/supabase';

interface CatalogueState {
  products: Product[];
  source: 'mock' | 'supabase';
}

const CatalogueContext = createContext<CatalogueState>({
  products: PRODUCTS,
  source: 'mock',
});

export const CatalogueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<CatalogueState>({ products: PRODUCTS, source: 'mock' });

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    loadCatalogue().then((products) => {
      if (cancelled || !products) return;
      setState({ products, source: 'supabase' });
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
