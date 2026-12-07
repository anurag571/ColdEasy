import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, Money } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { DataTable, StatusBadge } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatIst } from '../lib/format';
import { callOrderDesk } from '../lib/orderDesk';
import { useAdminSession } from '../lib/useAdminSession';

const TABS = [
  ['to_pay', 'To pay'],
  ['to_pack', 'To pack'],
  ['to_ship', 'To ship'],
  ['in_transit', 'In transit'],
  ['done', 'Done'],
  ['all', 'All'],
] as const;

type Row = {
  order_no: string;
  channel: string;
  created_at: string;
  status: string;
  total: number;
  paid: number;
  customer_name: string | null;
  city: string;
  state: string;
  item_summary: string | null;
  age_hours: number;
  bank_wait?: boolean;
  refund_due?: boolean;
};

export function AdminOrdersPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const initial = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('tab') ?? 'to_pay';
  const [tab, setTab] = useState(initial);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const toast = useAdminToast();
  const canCreate = session.status === 'ready' && (session.role === 'owner' || session.role === 'operations');

  function load(nextTab = tab, nextSearch = search) {
    setLoading(true);
    void callOrderDesk({ action: 'list', tab: nextTab, search: nextSearch, limit: 25, offset: 0 }).then((result) => {
      setLoading(false);
      if (!result.ok) toast(result.error ?? 'The list could not be loaded.', 'error');
      else setRows((result.result as Row[]) ?? []);
    });
  }

  useEffect(() => {
    if (session.status === 'ready') load();
    // The list reloads when the tab changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status, tab]);

  function exportOrders() {
    const from = new Date();
    from.setMonth(from.getMonth() - 1);
    void callOrderDesk({ action: 'export', from: from.toISOString(), to: new Date().toISOString() }).then((result) => {
      if (!result.ok) {
        toast(result.error ?? 'The export could not be made.', 'error');
        return;
      }
      const payload = result.result as { rows: Record<string, unknown>[]; row_count: number };
      const header = ['order_no', 'channel', 'status', 'created_at', 'city', 'state', 'pincode', 'total_paise', 'paid_paise'];
      const lines = [header.join(',')].concat((payload.rows ?? []).map((row) => header.map((key) => String(row[key] ?? '')).join(',')));
      const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'orders.csv';
      link.click();
      URL.revokeObjectURL(url);
      toast(`Exported ${payload.row_count} orders.`);
    });
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Orders"
        help="Quote, phone, and website orders. Twenty-five at a time."
        actions={canCreate ? <a className="rounded-full bg-leaf px-4 py-2 text-sm font-bold text-white" href="/#/admin/orders/new">New manual order</a> : null}
      >
        <div className="mb-4 flex flex-wrap gap-2">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" className={`min-h-11 rounded-full px-3 text-sm ${tab === id ? 'bg-ink text-cream' : 'bg-sand'}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <label className="mb-4 block text-sm">
          Search by order, quotation, organisation, mobile, or tracking
          <input className="mt-1 w-full rounded-xl border px-3 py-2" value={search} onChange={(event) => setSearch(event.target.value)} />
          <button className="mt-2 text-sm underline" type="button" onClick={() => load(tab, search)}>Search</button>
        </label>
        {canCreate && <button className="mb-4 text-sm underline" type="button" onClick={exportOrders}>Export the last month</button>}
        <DataTable
          loading={loading}
          zebra
          empty={<EmptyState>Nothing in this tab.</EmptyState>}
          columns={[
            { key: 'order', label: 'Order', render: (row) => String(row.order_no) },
            { key: 'status', label: 'Status', render: (row) => <StatusBadge code={String(row.status)} /> },
            { key: 'customer', label: 'Customer', render: (row) => `${row.customer_name ?? ''} · ${row.city}, ${row.state}` },
            { key: 'when', label: 'Created', render: (row) => formatIst(String(row.created_at)) },
            { key: 'total', label: 'Total', align: 'right', render: (row) => <Money paise={Number(row.total)} /> },
            { key: 'paid', label: 'Paid', align: 'right', render: (row) => <Money paise={Number(row.paid)} /> },
            { key: 'flags', label: '', render: (row) => (
              <>
                {row.bank_wait ? <span className="block text-xs font-semibold text-ink">Waiting for the bank.</span> : null}
                {row.refund_due ? <span className="block text-xs font-semibold text-chilli">Refund due.</span> : null}
                <span className="block text-xs text-ink-60">{String(row.item_summary ?? '')}</span>
              </>
            ) },
          ]}
          rows={rows.map((row) => ({ ...row, key: row.order_no, href: `/#/admin/orders/${row.order_no}` }))}
        />
      </AdminPage>
    </AdminLayout>
  );
}
