import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, plainStaffError } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise } from '../lib/format';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Variant = { price_paise: number | null; stock_qty: number; archived_at: string | null };
type ProductRow = {
  slug: string;
  name: string;
  is_published: boolean;
  archived_at: string | null;
  updated_at: string;
  product_variants: Variant[] | null;
};

function chip(row: ProductRow): string {
  if (row.archived_at) return 'Archived';
  if (row.is_published) return 'Published';
  return 'Hidden';
}

export function AdminProductsPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('products')
      .select('slug, name, is_published, archived_at, updated_at, product_variants(price_paise, stock_qty, archived_at)')
      .order('sort_order')
      .then(({ data, error: queryError }) => {
        if (queryError) {
          setError(plainStaffError(queryError.message));
          return;
        }
        setRows((data ?? []) as ProductRow[]);
      });
  }, [session.status]);

  const visible = rows.filter((row) => showArchived || !row.archived_at);
  const canCreate = session.status === 'ready' && ['owner', 'operations', 'marketing', 'developer'].includes(session.role);

  return (
    <AdminLayout>
      <AdminPage
        title="Products"
        help="Published products are on the site. Hidden and archived products are not for sale."
        actions={
          <span className="flex gap-2">
            {canCreate && <a className="rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white" href="/#/admin/products/new">New product</a>}
            <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-sm" onClick={() => setShowArchived((value) => !value)}>
              {showArchived ? 'Hide archived' : 'Show archived'}
            </button>
          </span>
        }
      >
        {error && <p className="mb-4 text-sm text-chilli">{error}</p>}
        {visible.length === 0 ? (
          <EmptyState>No products in this view.</EmptyState>
        ) : (
          <ul className="divide-y divide-ink/10 rounded-2xl border border-ink/10 bg-cream">
            {visible.map((row) => {
              const prices = (row.product_variants ?? []).map((variant) => variant.price_paise).filter((price): price is number => price != null);
              const low = prices.length ? Math.min(...prices) : null;
              const high = prices.length ? Math.max(...prices) : null;
              return (
                <li key={row.slug} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <a className="font-heading font-semibold text-ink underline" href={`/#/admin/products/${row.slug}`}>{row.name}</a>
                    <p className="text-xs text-ink-60">{chip(row)} · {(row.product_variants ?? []).filter((variant) => !variant.archived_at).length} variants · {low == null ? 'No price' : low === high ? formatInrFromPaise(low) : `${formatInrFromPaise(low)} – ${formatInrFromPaise(high!)}`}</p>
                  </div>
                  <a className="text-sm text-leaf underline" href="/#/admin/inventory">Stock</a>
                </li>
              );
            })}
          </ul>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
