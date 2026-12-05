import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product } from '../data/mock';
import { useCatalogue } from '../data/useCatalogue';
import { track } from '../lib/track';
import { navigate } from '../lib/router';
import {
  CART_KEY,
  mergeLine,
  readStoredLines,
  skuForProduct,
  type StoredLine,
} from '../lib/cartStorage';

export interface CartItem {
  sku: string;
  product: Product;
  quantity: number;
  unitPaise: number | null;
  label: string;
}

interface CartContextType {
  items: CartItem[];
  addToCart: (productId: string, quantity?: number, power?: 'solar' | 'grid') => void;
  buyNow: (productId: string, quantity?: number, power?: 'solar' | 'grid') => void;
  updateQuantity: (sku: string, quantity: number) => void;
  removeFromCart: (sku: string) => void;
  removeSkus: (skus: string[]) => void;
  setShownPrices: (prices: { sku: string; pricePaise: number }[]) => void;
  clearCart: () => void;
  totalItems: number;
  subtotal: number;
  subtotalPaise: number;
  droppedNotice: boolean;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  openCheckoutModal: boolean;
  setOpenCheckoutModal: (open: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

function paiseFor(product: Product, sku: string, override?: number): number | null {
  if (override != null) return override;
  const offer = product.offers?.find((item) => item.sku === sku);
  if (offer?.pricePaise != null) return offer.pricePaise;
  if (product.price == null) return null;
  return Math.round(product.price * 100);
}

/** Keep a line when the SKU is still sold on the site. Missing GST or HSN is a checkout problem, not a reason to empty the cart. */
function keepInCart(product: Product, sku: string): boolean {
  const offer = product.offers?.find((item) => item.sku === sku);
  if (offer) return offer.inStock && offer.pricePaise != null;
  if (product.offers && product.offers.length > 0) return false;
  return product.inStock && product.price != null;
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { products } = useCatalogue();
  const [lines, setLines] = useState<StoredLine[]>(() => {
    try {
      return readStoredLines(localStorage);
    } catch {
      return [];
    }
  });
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [droppedNotice, setDroppedNotice] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [openCheckoutModal, setOpenCheckoutModal] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(lines));
    } catch {
      // ignore
    }
  }, [lines]);

  const items: CartItem[] = lines.flatMap((line) => {
    const product = products.find((item) => {
      if (item.sku === line.sku || item.offers?.some((offer) => offer.sku === line.sku)) return true;
      const mapped = skuForProduct(item.id, undefined, item);
      const solar = skuForProduct(item.id, 'solar', item);
      const grid = skuForProduct(item.id, 'grid', item);
      return mapped === line.sku || solar === line.sku || grid === line.sku;
    });
    if (!product || !keepInCart(product, line.sku)) return [];
    const offer = product.offers?.find((item) => item.sku === line.sku);
    return [{
      sku: line.sku,
      product,
      quantity: line.qty,
      unitPaise: paiseFor(product, line.sku, overrides[line.sku]),
      label: offer?.label ?? '',
    }];
  });

  useEffect(() => {
    if (products.length === 0) return;
    const kept = lines.filter((line) =>
      products.some((product) => {
        const known =
          product.sku === line.sku ||
          product.offers?.some((offer) => offer.sku === line.sku) ||
          skuForProduct(product.id, undefined, product) === line.sku ||
          skuForProduct(product.id, 'solar', product) === line.sku ||
          skuForProduct(product.id, 'grid', product) === line.sku;
        return known && keepInCart(product, line.sku);
      }),
    );
    if (kept.length !== lines.length) {
      setDroppedNotice(true);
      setLines(kept);
    }
  }, [products, lines]);

  const addLine = (productId: string, quantity: number, power?: 'solar' | 'grid', replace = false) => {
    const product = products.find((item) => item.id === productId);
    if (!product) return;
    const sku = skuForProduct(productId, power, product);
    const offer = product.offers?.find((item) => item.sku === sku);
    const canAdd = sku && (offer ? offer.inStock && offer.pricePaise != null : product.inStock && product.price != null);
    if (!canAdd || !sku) return;
    const count = Math.min(5, Math.max(1, quantity));
    track('add_to_cart', {
      item_id: sku,
      item_name: product.name,
      price: (paiseFor(product, sku) ?? 0) / 100,
      quantity: count,
    });
    setLines((prev) => (replace ? [{ sku, qty: count }] : mergeLine(prev, sku, count)));
  };

  const addToCart = (productId: string, quantity = 1, power?: 'solar' | 'grid') => {
    addLine(productId, quantity, power);
  };

  const buyNow = (productId: string, quantity = 1, power?: 'solar' | 'grid') => {
    const product = products.find((item) => item.id === productId);
    const sku = product ? skuForProduct(productId, power, product) : null;
    const offer = product?.offers?.find((item) => item.sku === sku);
    const canAdd = Boolean(
      product && sku && (offer ? offer.inStock && offer.pricePaise != null : product.inStock && product.price != null),
    );
    if (!canAdd) return;
    addLine(productId, quantity, power, true);
    navigate('/checkout');
  };

  const removeFromCart = (sku: string) => {
    const existing = items.find((item) => item.sku === sku);
    if (existing) {
      track('remove_from_cart', {
        item_id: sku,
        item_name: existing.product.name,
        price: (existing.unitPaise ?? 0) / 100,
        quantity: existing.quantity,
      });
    }
    setLines((prev) => prev.filter((line) => line.sku !== sku));
  };

  const updateQuantity = (sku: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(sku);
      return;
    }
    setLines((prev) => prev.map((line) => (line.sku === sku ? { ...line, qty: Math.min(5, quantity) } : line)));
  };

  const removeSkus = (skus: string[]) => {
    setLines((prev) => prev.filter((line) => !skus.includes(line.sku)));
    setDroppedNotice(true);
  };

  const setShownPrices = (prices: { sku: string; pricePaise: number }[]) => {
    setOverrides((prev) => {
      const next = { ...prev };
      for (const price of prices) next[price.sku] = price.pricePaise;
      return next;
    });
  };

  const clearCart = () => setLines([]);
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalPaise = items.reduce((sum, item) => sum + (item.unitPaise ?? 0) * item.quantity, 0);
  const subtotal = subtotalPaise / 100;

  return (
    <CartContext.Provider
      value={{
        items,
        addToCart,
        buyNow,
        updateQuantity,
        removeFromCart,
        removeSkus,
        setShownPrices,
        clearCart,
        totalItems,
        subtotal,
        subtotalPaise,
        droppedNotice,
        isCartOpen,
        setIsCartOpen,
        openCheckoutModal,
        setOpenCheckoutModal,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within a CartProvider');
  return context;
};
