import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, Money } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { productExportTable } from '../lib/adminListExports';
import { downloadListCsv, downloadListExcel, labelledFilters } from '../lib/listDownload';
import { callListRpc, staffDisplayName } from '../lib/listRpc';
import { useAdminSession } from '../lib/useAdminSession';
import { useListFilters } from '../lib/useListFilters';
import type { ExportTable } from '../lib/exportTable';

type Variant = { price_paise: number | null; stock_qty: number; archived_at: string | null; sku?: string };
type ProductRow = {
  slug: string;
  name: string;
  is_published: boolean;
  archived_at: string | null;
  updated_at: string;
  product_variants: Variant[] | null;
};

const FILTER_KEYS = ['q', 'status'] as const;

function chip(row: ProductRow): string {
  if (row.archived_at) return 'Archived';
  if (row.is_published) return 'Published';
  return 'Hidden';
}

export function AdminProductsPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const filters = useListFilters(FILTER_KEYS, '#/admin/products');
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [total, setTotal] = useState(0);
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const toast = useAdminToast();

  useEffect(() => {
    if (session.status !== 'ready') return;
    void callListRpc('admin_product_list', { p_filters: filters.values }).then((result) => {
      if (!result.ok) {
        toast(result.error, 'error');
        return;
      }
      setRows(result.list.rows as unknown as ProductRow[]);
      setTotal(result.list.total);
    });
    void staffDisplayName(session.userId).then(setStaffName);
  }, [session, filters.values, toast]);

  const canCreate = session.status === 'ready' && ['owner', 'operations', 'marketing', 'developer'].includes(session.role);

  async function exportRows(): Promise<ExportTable> {
    const result = await callListRpc('admin_product_list', { p_filters: filters.values });
    if (!result.ok) throw new Error(result.error);
    return productExportTable(result.list.rows);
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Products"
        pageKey="products"
        help="Published products are on the site. Hidden and archived products are not for sale."
        actions={
          <span className="flex flex-wrap gap-2">
            {canCreate && <a className="inline-flex min-h-11 items-center rounded-full bg-leaf px-4 text-sm font-semibold text-white" href="/#/admin/products/new">New product</a>}
            <DownloadMenu
              rowCount={total}
              onExcel={async () => { await downloadListExcel('products', await exportRows()); }}
              onCsv={async () => { downloadListCsv('products', await exportRows()); }}
              onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
            />
          </span>
        }
      >
        <div className="list-screen">
          <ListFilters
            searchPlaceholder="Name or SKU"
            searchValue={filters.searchDraft}
            onSearch={filters.setSearchDraft}
            controls={[{ kind: 'select', key: 'status', label: 'Status', options: [
              { value: 'published', label: 'Published' },
              { value: 'hidden', label: 'Hidden' },
              { value: 'archived', label: 'Archived' },
            ] }]}
            values={filters.values}
            onChange={filters.setFilter}
            onClear={filters.clear}
            shown={rows.length}
            total={total}
            noun="products"
            empty={<EmptyState>No products in this view.</EmptyState>}
          />
          {rows.length === 0 ? null : (
            <ul className="space-y-2">
              {rows.map((row) => {
                const prices = (row.product_variants ?? []).map((variant) => variant.price_paise).filter((price): price is number => price != null);
                const low = prices.length ? Math.min(...prices) : null;
                const high = prices.length ? Math.max(...prices) : null;
                return (
                  <li key={row.slug} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/8 bg-white px-4 py-3 shadow-sm">
                    <div>
                      <a className="font-heading font-semibold text-ink underline" href={`/#/admin/products/${row.slug}`}>{row.name}</a>
                      <p className="text-xs text-ink-60">{chip(row)} · {(row.product_variants ?? []).filter((variant) => !variant.archived_at).length} variants · {low == null ? 'No price' : low === high ? <Money paise={low} /> : <><Money paise={low} /> – <Money paise={high!} /></>}</p>
                    </div>
                    <a className="text-sm text-leaf underline" href="/#/admin/inventory">Stock</a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <PrintList title="Products" filters={labelledFilters(filters.values, { q: 'Search', status: 'Status' })} staffName={staffName} table={printTable} />
      </AdminPage>
    </AdminLayout>
  );
}
