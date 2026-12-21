import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, Money } from '../components/admin/AdminBits';
import { CustomerTypeChip } from '../components/admin/CustomerTypeChip';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { DataTable, StatusBadge } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { orderExportTable } from '../lib/adminListExports';
import { formatIst, orderLabel } from '../lib/format';
import { downloadListCsv, downloadListExcel, labelledFilters, rowsFromExport } from '../lib/listDownload';
import { asRpcList, canExportPersonal, staffDisplayName } from '../lib/listRpc';
import { callOrderDesk } from '../lib/orderDesk';
import { istDayEndExclusiveIso, istDayStartIso, useListFilters, writeListFilters } from '../lib/useListFilters';
import { useAdminSession } from '../lib/useAdminSession';
import { INDIAN_STATES } from '../lib/indianStates';
import type { ExportTable } from '../lib/exportTable';

const QUEUES = [
  ['to_pay', 'To pay'],
  ['to_pack', 'To pack'],
  ['to_ship', 'To ship'],
  ['in_transit', 'In transit'],
  ['done', 'Done'],
] as const;
const QUEUE_IDS = new Set<string>(QUEUES.map(([id]) => id));

const FILTER_KEYS = ['q', 'status', 'channel', 'payment', 'state', 'from', 'to', 'tab'] as const;

const ORDER_STATUSES = [
  'pending_payment',
  'payment_failed',
  'verifying',
  'part_paid',
  'paid',
  'packed',
  'dispatched',
  'delivered',
  'cancelled',
  'refunded',
] as const;

type Row = {
  order_no: string;
  channel: string;
  created_at: string;
  status: string;
  total: number;
  paid: number;
  customer_name: string | null;
  customer_segment?: string | null;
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
  const filters = useListFilters(FILTER_KEYS, '#/admin/orders');
  const tab = filters.values.status ? 'all' : filters.values.tab || 'all';
  const statusControl =
    filters.values.status || (filters.values.tab && QUEUE_IDS.has(filters.values.tab) ? filters.values.tab : '');
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const toast = useAdminToast();
  const canCreate =
    session.status === 'ready' && (session.role === 'owner' || session.role === 'operations');
  const canExport = session.status === 'ready' && canExportPersonal(session.role);

  function listBody() {
    return {
      action: 'list',
      tab,
      search: filters.values.q ?? '',
      limit: 25,
      offset: 0,
      status: filters.values.status ?? null,
      channel: filters.values.channel ?? null,
      payment: filters.values.payment ?? null,
      state: filters.values.state ?? null,
      from: filters.values.from ? istDayStartIso(filters.values.from) : null,
      to: filters.values.to ? istDayEndExclusiveIso(filters.values.to) : null,
    };
  }

  function load() {
    setLoading(true);
    void callOrderDesk(listBody()).then((result) => {
      setLoading(false);
      if (!result.ok) {
        toast(result.error ?? 'The list could not be loaded.', 'error');
        return;
      }
      const list = asRpcList(result.result);
      setRows(list.rows as unknown as Row[]);
      setTotal(list.total);
    });
  }

  useEffect(() => {
    if (session.status === 'ready') load();
    // Reload when the hash filters or tab change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status, tab, filters.values.q, filters.values.status, filters.values.channel, filters.values.payment, filters.values.state, filters.values.from, filters.values.to]);

  useEffect(() => {
    if (session.status === 'ready') void staffDisplayName(session.userId).then(setStaffName);
  }, [session]);

  async function exportRows(): Promise<ExportTable> {
    const result = await callOrderDesk({
      action: 'export',
      from: filters.values.from ? istDayStartIso(filters.values.from) : null,
      to: filters.values.to ? istDayEndExclusiveIso(filters.values.to) : null,
      filters: {
        q: filters.values.q ?? '',
        status: filters.values.status ?? '',
        channel: filters.values.channel ?? '',
        payment: filters.values.payment ?? '',
        state: filters.values.state ?? '',
        from: filters.values.from ?? '',
        to: filters.values.to ?? '',
        tab,
      },
    });
    if (!result.ok) throw new Error(result.error ?? 'The export could not be made.');
    const payload = result.result;
    const exported = rowsFromExport(payload);
    toast(`Exported ${exported.length} orders.`);
    return orderExportTable(exported);
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Orders"
        pageKey="orders"
        help="Quote, phone, and website orders. Twenty-five at a time."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreate ? (
              <a
                className="rounded-full bg-leaf px-4 py-2 text-sm font-bold text-white"
                href="/#/admin/orders/new"
              >
                New manual order
              </a>
            ) : null}
            {canExport ? (
              <DownloadMenu
                rowCount={total}
                onExcel={async () => {
                  await downloadListExcel('orders', await exportRows());
                }}
                onCsv={async () => {
                  downloadListCsv('orders', await exportRows());
                }}
                onPrint={async () => {
                  const table = await exportRows();
                  setPrintTable(table);
                  window.setTimeout(() => window.print(), 50);
                }}
              />
            ) : null}
          </div>
        }
      >
        <div className="list-screen">
          <div className="mb-3 flex items-center gap-1 text-sm">
            <span className="font-semibold">Status</span>
            <InfoTip helpKey="orders.status" />
            <InfoTip helpKey="orders.paid" />
          </div>
          <ListFilters
            searchPlaceholder="Order number, name, mobile, or tracking"
            searchValue={filters.searchDraft}
            onSearch={filters.setSearchDraft}
            controls={[
              {
                kind: 'select',
                key: 'status',
                label: 'Status',
                options: [
                  ...QUEUES.map(([value, label]) => ({ value, label })),
                  ...ORDER_STATUSES.map((value) => ({ value, label: orderLabel(value) })),
                ],
              },
              {
                kind: 'select',
                key: 'channel',
                label: 'Channel',
                options: [
                  { value: 'web', label: 'Website' },
                  { value: 'quote', label: 'Quote' },
                  { value: 'manual', label: 'Manual' },
                ],
              },
              {
                kind: 'select',
                key: 'payment',
                label: 'Payment',
                options: [
                  { value: 'unpaid', label: 'Unpaid' },
                  { value: 'part_paid', label: 'Part paid' },
                  { value: 'paid', label: 'Paid' },
                ],
              },
              {
                kind: 'select',
                key: 'state',
                label: 'State',
                options: INDIAN_STATES.map((item) => ({ value: item.name, label: item.name })),
              },
              { kind: 'dateRange' },
            ]}
            values={{ ...filters.values, status: statusControl }}
            onChange={(key, value) => {
              if (key !== 'status') {
                filters.setFilter(key, value);
                return;
              }
              if (QUEUE_IDS.has(value)) {
                writeListFilters('#/admin/orders', { ...filters.values, status: '', tab: value });
                return;
              }
              writeListFilters('#/admin/orders', { ...filters.values, status: value, tab: value ? 'all' : '' });
            }}
            onClear={filters.clear}
            shown={rows.length}
            total={total}
            noun="orders"
            empty={<EmptyState>Nothing in this tab.</EmptyState>}
          />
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
                <p className="mt-1 flex flex-wrap items-center gap-2">
                  {String(row.customer_name ?? '')}
                  <CustomerTypeChip segment={row.customer_segment} />
                  <span>· {String(row.city)}, {String(row.state)}</span>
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
                render: (row) => (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {String(row.customer_name ?? '')}
                    <CustomerTypeChip segment={row.customer_segment} />
                    <span>· {String(row.city)}, {String(row.state)}</span>
                  </span>
                ),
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
                      <span className="block text-xs font-semibold text-ink">Waiting for the bank.</span>
                    ) : null}
                    {row.refund_due ? (
                      <span className="block text-xs font-semibold text-chilli">Refund due.</span>
                    ) : null}
                    <span className="block text-xs text-ink-60">{String(row.item_summary ?? '')}</span>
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
        </div>
        <PrintList
          title="Orders"
          filters={labelledFilters(filters.values, {
            q: 'Search',
            status: 'Status',
            channel: 'Channel',
            payment: 'Payment',
            state: 'State',
            from: 'From',
            to: 'To',
            tab: 'Queue',
          })}
          staffName={staffName}
          table={printTable}
        />
      </AdminPage>
    </AdminLayout>
  );
}
