import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, Money } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, DataTable, StatusBadge } from '../components/admin/ui/primitives';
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
  const initial =
    new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('tab') ?? 'to_pay';
  const [tab, setTab] = useState(initial);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const toast = useAdminToast();
  const canCreate =
    session.status === 'ready' && (session.role === 'owner' || session.role === 'operations');

  function load(nextTab = tab, nextSearch = search) {
    setLoading(true);
    void callOrderDesk({
      action: 'list',
      tab: nextTab,
      search: nextSearch,
      limit: 25,
      offset: 0,
    }).then((result) => {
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
    void callOrderDesk({
      action: 'export',
      from: from.toISOString(),
      to: new Date().toISOString(),
    }).then((result) => {
      if (!result.ok) {
        toast(result.error ?? 'The export could not be made.', 'error');
        return;
      }
      const payload = result.result as { rows: Record<string, unknown>[]; row_count: number };
      const header = [
        'order_no',
        'channel',
        'status',
        'created_at',
        'city',
        'state',
        'pincode',
        'total_paise',
        'paid_paise',
      ];
      const lines = [header.join(',')].concat(
        (payload.rows ?? []).map((row) => header.map((key) => String(row[key] ?? '')).join(',')),
      );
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
        pageKey="orders"
        help="Quote, phone, and website orders. Twenty-five at a time."
        actions={
          canCreate ? (
            <a
              className="rounded-full bg-leaf px-4 py-2 text-sm font-bold text-white"
              href="/#/admin/orders/new"
            >
              New manual order
            </a>
          ) : null
        }
      >
        <div className="mb-3 flex items-center gap-1 text-sm">
          <span className="font-semibold">Status</span>
          <InfoTip helpKey="orders.status" />
          <InfoTip helpKey="orders.paid" />
        </div>
        <div
          className="mb-3 flex w-full min-w-0 max-w-full flex-wrap rounded-full border border-ink/8 bg-white p-1 shadow-sm"
          role="group"
          aria-label="Order tabs"
        >
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              className={`min-h-11 rounded-full px-3 text-sm ${tab === id ? 'bg-ink text-cream' : 'text-ink'}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <form
          className="mb-4 flex min-w-0 flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            load(tab, search);
          }}
        >
          <div className="flex min-w-0 flex-1 items-center rounded-full border border-ink/8 bg-white shadow-sm">
            <label className="sr-only" htmlFor="order-search">
              Search by order, quotation, organisation, mobile, or tracking
            </label>
            <input
              id="order-search"
              className="min-w-0 flex-1 bg-transparent px-4 py-2 text-sm"
              placeholder="Search by order, quotation, organisation, mobile, or tracking"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <button
              className="grid min-h-11 min-w-11 place-items-center rounded-full text-ink"
              type="submit"
              aria-label="Search"
            >
              <Search className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {canCreate ? (
            <Button variant="secondary" type="button" onClick={exportOrders}>
              Export the last month
            </Button>
          ) : null}
        </form>
        <DataTable
          loading={loading}
          zebra
          empty={<EmptyState>Nothing in this tab.</EmptyState>}
          cards={(row) => (
            <>
              <div className="flex items-start justify-between gap-2">
                <span className="font-heading font-semibold">{String(row.order_no)}</span>
                <StatusBadge code={String(row.status)} />
              </div>
              <p className="mt-1">
                {String(row.customer_name ?? '')} · {String(row.city)}, {String(row.state)}
              </p>
              <p className="mt-1 text-right tabular-nums">
                <Money paise={Number(row.total)} />
              </p>
              <p className="text-xs text-ink-60">{formatIst(String(row.created_at))}</p>
            </>
          )}
          columns={[
            { key: 'order', label: 'Order', render: (row) => String(row.order_no) },
            {
              key: 'status',
              label: 'Status',
              render: (row) => <StatusBadge code={String(row.status)} />,
            },
            {
              key: 'customer',
              label: 'Customer',
              render: (row) => `${row.customer_name ?? ''} · ${row.city}, ${row.state}`,
            },
            { key: 'when', label: 'Created', render: (row) => formatIst(String(row.created_at)) },
            {
              key: 'total',
              label: 'Total',
              align: 'right',
              render: (row) => <Money paise={Number(row.total)} />,
            },
            {
              key: 'paid',
              label: 'Paid',
              align: 'right',
              render: (row) => <Money paise={Number(row.paid)} />,
            },
            {
              key: 'flags',
              label: '',
              render: (row) => (
                <>
                  {row.bank_wait ? (
                    <span className="block text-xs font-semibold text-ink">
                      Waiting for the bank.
                    </span>
                  ) : null}
                  {row.refund_due ? (
                    <span className="block text-xs font-semibold text-chilli">Refund due.</span>
                  ) : null}
                  <span className="block text-xs text-ink-60">
                    {String(row.item_summary ?? '')}
                  </span>
                </>
              ),
            },
          ]}
          rows={rows.map((row) => ({
            ...row,
            key: row.order_no,
            href: `/#/admin/orders/${row.order_no}`,
          }))}
        />
      </AdminPage>
    </AdminLayout>
  );
}
