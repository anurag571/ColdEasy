import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Button, Card } from '../components/admin/ui/primitives';
import { CUSTOMER_SEGMENT_OPTIONS, type CustomerSegment } from '../lib/customerSegment';
import { callQuoteDesk } from '../lib/quoteDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { useRememberAdminReturn } from '../lib/adminReturn';

type ProductChoice = { id: string; name: string; thumb: string };
type SuggestionRow = { segment: string; product_id: string; sort_order: number };

export function AdminCustomerTypesPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const toast = useAdminToast();
  const [products, setProducts] = useState<ProductChoice[]>([]);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const owner = session.status === 'ready' && (session.role === 'owner' || session.role === 'developer');

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    void Promise.all([
      supabase.from('products').select('id, name').order('name'),
      supabase.from('product_media').select('product_id, thumb_path, role').eq('role', 'main'),
      supabase.from('segment_suggestions').select('segment, product_id, sort_order').order('sort_order'),
    ]).then(([productResult, mediaResult, suggestionResult]) => {
      const thumbs = new Map<string, string>();
      for (const row of mediaResult.data ?? []) {
        const path = String(row.thumb_path ?? '');
        if (path && supabase) thumbs.set(String(row.product_id), supabase.storage.from('product-media').getPublicUrl(path).data.publicUrl);
      }
      setProducts(
        ((productResult.data ?? []) as { id: string; name: string }[]).map((row) => ({
          id: row.id,
          name: row.name,
          thumb: thumbs.get(row.id) ?? '',
        })),
      );
      const next: Record<string, string[]> = {};
      for (const option of CUSTOMER_SEGMENT_OPTIONS) next[option.value] = [];
      for (const row of (suggestionResult.data ?? []) as SuggestionRow[]) {
        next[row.segment] = [...(next[row.segment] ?? []), row.product_id];
      }
      setPicked(next);
    });
  }, [session.status]);

  function toggle(segment: string, productId: string) {
    setPicked((current) => {
      const list = current[segment] ?? [];
      return {
        ...current,
        [segment]: list.includes(productId) ? list.filter((id) => id !== productId) : [...list, productId],
      };
    });
  }

  function move(segment: string, productId: string, direction: -1 | 1) {
    setPicked((current) => {
      const list = [...(current[segment] ?? [])];
      const index = list.indexOf(productId);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= list.length) return current;
      [list[index], list[next]] = [list[next], list[index]];
      return { ...current, [segment]: list };
    });
  }

  async function save(segment: CustomerSegment) {
    const result = await callQuoteDesk({
      action: 'save_segment_suggestions',
      segment,
      product_ids: picked[segment] ?? [],
    });
    toast(result.ok ? 'Suggested products saved.' : (result.error ?? 'Those products could not be saved.'), result.ok ? 'success' : 'error');
  }

  if (session.status === 'ready' && !owner) {
    return (
      <AdminLayout>
        <AdminPage title="Customer types" pageKey="settings">
          <p className="text-sm">Only the owner can change suggested products.</p>
        </AdminPage>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <AdminPage title="Customer types" pageKey="settings" help="Pick the products to suggest for each customer type. A type is not a dealer.">
        <div className="space-y-4">
          {CUSTOMER_SEGMENT_OPTIONS.map((option) => {
            const chosen = picked[option.value] ?? [];
            return (
              <Card key={option.value} title={option.label}>
                <ul className="space-y-2">
                  {products.map((product) => {
                    const on = chosen.includes(product.id);
                    return (
                      <li key={product.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <label className="flex min-h-11 items-center gap-2">
                          <input type="checkbox" checked={on} onChange={() => toggle(option.value, product.id)} />
                          {product.thumb ? <img src={product.thumb} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="inline-block h-8 w-8 rounded bg-sand" />}
                          {product.name}
                        </label>
                        {on ? (
                          <span className="flex gap-1">
                            <button type="button" className="text-xs font-semibold underline" onClick={() => move(option.value, product.id, -1)}>
                              Up
                            </button>
                            <button type="button" className="text-xs font-semibold underline" onClick={() => move(option.value, product.id, 1)}>
                              Down
                            </button>
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                <Button type="button" className="mt-3" onClick={() => void save(option.value)}>
                  Save
                </Button>
              </Card>
            );
          })}
        </div>
      </AdminPage>
    </AdminLayout>
  );
}
