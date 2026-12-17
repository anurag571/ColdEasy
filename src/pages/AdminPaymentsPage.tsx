import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, Card, Field, StatusBadge } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise, orderLabel } from '../lib/format';
import { callQuoteDesk } from '../lib/quoteDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type PaymentRow = {
  id: string;
  source: string;
  status: string;
  amount_paise: number;
  reference: string | null;
  proof_path: string | null;
  received_on: string | null;
  order_id: string;
  orders: { order_no: string; total_paise: number; amount_paid_paise: number } | null;
};

export function AdminPaymentsPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const toast = useAdminToast();
  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [source, setSource] = useState('bank_transfer');

  async function load() {
    if (!supabase) return;
    const { data } = await supabase
      .from('payments')
      .select(
        'id, source, status, amount_paise, reference, proof_path, received_on, order_id, orders(order_no, total_paise, amount_paid_paise)',
      )
      .order('created_at', { ascending: false });
    setRows((data ?? []) as unknown as PaymentRow[]);
  }

  useEffect(() => {
    if (session.status === 'ready') void load();
  }, [session.status]);

  const waiting = rows.filter(
    (row) => row.status === 'reported' || row.status === 'pending_verification',
  );

  return (
    <AdminLayout>
      <AdminPage
        title="Payments"
        pageKey="payments"
        help="Only a verified payment counts. A customer report does not change the order."
      >
        <h2 className="mb-2 font-heading text-base font-semibold text-ink">To verify</h2>
        {waiting.length === 0 ? (
          <EmptyState>Nothing is waiting for the owner.</EmptyState>
        ) : (
          waiting.map((row) => (
            <Card key={row.id} className="mb-3" title={row.orders?.order_no ?? 'Payment'}>
              <p>
                {orderLabel(row.source)} · {formatInrFromPaise(row.amount_paise)} · {row.reference}
              </p>
              <p className="mt-1">
                <StatusBadge code={row.status} />
              </p>
              <p className="mt-1 text-ink-60">
                Order {formatInrFromPaise(row.orders?.total_paise ?? 0)} · already verified{' '}
                {formatInrFromPaise(row.orders?.amount_paid_paise ?? 0)}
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
                amount_paise: Number(amount),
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
            placeholder="Order id"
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
            placeholder="Amount in paise"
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
      </AdminPage>
    </AdminLayout>
  );
}
