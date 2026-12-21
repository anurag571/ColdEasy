import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, Card, Field, StatusBadge } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { paymentExportTable } from '../lib/adminListExports';
import { formatInrFromPaise, orderLabel } from '../lib/format';
import { callQuoteDesk } from '../lib/quoteDesk';
import { downloadListCsv, downloadListExcel, labelledFilters, rowsFromExport } from '../lib/listDownload';
import { callListRpc, canExportPersonal, paiseFromRupees, staffDisplayName } from '../lib/listRpc';
import { useAdminSession } from '../lib/useAdminSession';
import { useListFilters } from '../lib/useListFilters';
import type { ExportTable } from '../lib/exportTable';

type PaymentRow = {
  id: string;
  source: string;
  status: string;
  amount_paise: number;
  reference: string | null;
  proof_path: string | null;
  received_on: string | null;
  order_id: string;
  order_no: string;
  total_paise: number;
  amount_paid_paise: number;
};

const FILTER_KEYS = ['q', 'status', 'source', 'from', 'to'] as const;

export function AdminPaymentsPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const filters = useListFilters(FILTER_KEYS, '#/admin/payments');
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [total, setTotal] = useState(0);
  const toast = useAdminToast();
  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [source, setSource] = useState('bank_transfer');
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const canExport = session.status === 'ready' && canExportPersonal(session.role);

  async function load() {
    const result = await callListRpc('admin_payment_list', {
      p_filters: filters.values,
      p_limit: 50,
      p_offset: 0,
    });
    if (!result.ok) {
      toast(result.error, 'error');
      setRows([]);
      setTotal(0);
      return;
    }
    setRows(result.list.rows as unknown as PaymentRow[]);
    setTotal(result.list.total);
  }

  useEffect(() => {
    if (session.status === 'ready') {
      void load();
      void staffDisplayName(session.userId).then(setStaffName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status, filters.values.q, filters.values.status, filters.values.source, filters.values.from, filters.values.to]);

  const waiting = rows.filter(
    (row) => row.status === 'reported' || row.status === 'pending_verification',
  );

  async function exportRows(): Promise<ExportTable> {
    const result = await callQuoteDesk({ action: 'export_payments', filters: filters.values });
    if (!result.ok) throw new Error(result.error ?? 'The export could not be made.');
    return paymentExportTable(rowsFromExport(result.result));
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Payments"
        pageKey="payments"
        help="Only a verified payment counts. A customer report does not change the order."
        actions={
          canExport ? (
            <DownloadMenu
              rowCount={total}
              onExcel={async () => { await downloadListExcel('payments', await exportRows()); }}
              onCsv={async () => { downloadListCsv('payments', await exportRows()); }}
              onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
            />
          ) : null
        }
      >
        <div className="list-screen">
          <ListFilters
            searchPlaceholder="Order number or UTR"
            searchValue={filters.searchDraft}
            onSearch={filters.setSearchDraft}
            controls={[
              { kind: 'select', key: 'status', label: 'Status', options: ['reported', 'pending_verification', 'verified', 'rejected', 'captured', 'failed'].map((value) => ({ value, label: orderLabel(value) })) },
              { kind: 'select', key: 'source', label: 'Source', options: [
                { value: 'razorpay', label: 'Razorpay' },
                { value: 'bank', label: 'Bank' },
                { value: 'upi', label: 'UPI' },
                { value: 'cheque', label: 'Cheque' },
              ] },
              { kind: 'dateRange' },
            ]}
            values={filters.values}
            onChange={filters.setFilter}
            onClear={filters.clear}
            shown={rows.length}
            total={total}
            noun="payments"
          />
          <h2 className="mb-2 font-heading text-base font-semibold text-ink">To verify</h2>
          {waiting.length === 0 ? (
            <EmptyState>Nothing is waiting for the owner.</EmptyState>
          ) : (
            waiting.map((row) => (
              <Card key={row.id} className="mb-3" title={row.order_no ?? 'Payment'}>
                <p>
                  {orderLabel(row.source)} · {formatInrFromPaise(row.amount_paise)} · {row.reference}
                </p>
                <p className="mt-1">
                  <StatusBadge code={row.status} />
                </p>
                <p className="mt-1 text-ink-60">
                  Order {formatInrFromPaise(row.total_paise ?? 0)} · already verified{' '}
                  {formatInrFromPaise(row.amount_paid_paise ?? 0)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {row.proof_path && (
                    <Button
                      variant="secondary"
                      type="button"
                      onClick={() => {
                        void callQuoteDesk({ action: 'proof_url', payment_id: row.id }).then(
                          (result) => {
                            if (result.ok && typeof result.result === 'string')
                              window.open(result.result, '_blank', 'noopener');
                            else toast(result.error ?? 'That proof is not available.', 'error');
                          },
                        );
                      }}
                    >
                      View proof
                    </Button>
                  )}
                  {session.status === 'ready' && session.role === 'owner' && (
                    <Button
                      variant="primary"
                      type="button"
                      onClick={() => {
                        const seen = window.confirm('Did you see this amount in the bank statement?');
                        if (!seen) return;
                        void callQuoteDesk({ action: 'verify_payment', payment_id: row.id }).then(
                          (result) => {
                            if (!result.ok) {
                              toast(result.error ?? 'That payment could not be verified.', 'error');
                              return;
                            }
                            toast('Verified.');
                            void load();
                          },
                        );
                      }}
                    >
                      Verify
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
          <div className="mb-2 mt-6 flex flex-wrap items-center gap-1">
            <h2 className="font-heading text-base font-semibold text-ink">Record a payment</h2>
            <InfoTip helpKey="orders.paid" />
            <InfoTip helpKey="orders.verify" />
            <InfoTip helpKey="orders.refund" />
          </div>
          <form
            className="grid gap-2 md:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void callQuoteDesk({
                action: 'record_payment',
                payment: {
                  order_id: orderId,
                  source,
                  amount_paise: paiseFromRupees(amount),
                  reference,
                  received_on: new Date().toISOString().slice(0, 10),
                },
              }).then((result) => {
                if (!result.ok) {
                  toast(result.error ?? 'That payment could not be recorded.', 'error');
                  return;
                }
                toast('Recorded for verification.');
                void load();
              });
            }}
          >
            <input
              className="rounded-xl border px-3 py-2"
              placeholder="Order"
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
            />
            <select
              className="rounded-xl border px-3 py-2"
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              {['bank_transfer', 'upi_direct', 'cheque', 'demand_draft', 'cash'].map((item) => (
                <option key={item} value={item}>
                  {orderLabel(item)}
                </option>
              ))}
            </select>
            <input
              className="rounded-xl border px-3 py-2"
              placeholder="Amount in rupees"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <Field label="Bank reference" helpKey="orders.utr">
              <input
                className="w-full rounded-xl border px-3 py-2"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </Field>
            <Button variant="primary" type="submit">
              Record
            </Button>
          </form>
          <ul className="mt-6 space-y-2 text-sm">
            {rows.map((row) => (
              <li key={row.id} className="rounded-2xl border border-ink/8 bg-white px-4 py-3">
                {row.order_no} · {orderLabel(row.source)} · {formatInrFromPaise(row.amount_paise)} · {orderLabel(row.status)}
                {row.reference ? ` · ${row.reference}` : ''}
              </li>
            ))}
          </ul>
        </div>
        <PrintList title="Payments" filters={labelledFilters(filters.values, { q: 'Search', status: 'Status', source: 'Source', from: 'From', to: 'To' })} staffName={staffName} table={printTable} />
      </AdminPage>
    </AdminLayout>
  );
}
