import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise } from '../lib/format';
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
  const [message, setMessage] = useState('');
  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [source, setSource] = useState('bank_transfer');

  async function load() {
    if (!supabase) return;
    const { data } = await supabase.from('payments').select('id, source, status, amount_paise, reference, proof_path, received_on, order_id, orders(order_no, total_paise, amount_paid_paise)').order('created_at', { ascending: false });
    setRows((data ?? []) as unknown as PaymentRow[]);
  }

  useEffect(() => {
    if (session.status === 'ready') void load();
  }, [session.status]);

  const waiting = rows.filter((row) => row.status === 'reported' || row.status === 'pending_verification');

  return (
    <AdminLayout>
      <AdminPage title="Payments" help="Only a verified payment counts. A customer report does not change the order.">
        {message && <p className="mb-3 text-sm">{message}</p>}
        <h2 className="mb-2 font-heading text-sm font-bold uppercase">To verify</h2>
        {waiting.length === 0 ? <EmptyState>Nothing is waiting for the owner.</EmptyState> : waiting.map((row) => (
          <div key={row.id} className="mb-3 rounded-2xl border bg-white p-4 text-sm">
            <p>{row.orders?.order_no} · {row.source} · {formatInrFromPaise(row.amount_paise)} · {row.reference}</p>
            <p className="text-ink-60">Order {formatInrFromPaise(row.orders?.total_paise ?? 0)} · already verified {formatInrFromPaise(row.orders?.amount_paid_paise ?? 0)}</p>
            {row.proof_path && <button type="button" className="mt-2 mr-2 rounded-full border px-3 py-1" onClick={() => {
              void callQuoteDesk({ action: 'proof_url', payment_id: row.id }).then((result) => {
                if (result.ok && typeof result.result === 'string') window.open(result.result, '_blank', 'noopener');
                else setMessage(result.error ?? 'That proof is not available.');
              });
            }}>View proof</button>}
            {session.status === 'ready' && session.role === 'owner' && (
              <button type="button" className="mt-2 rounded-full bg-leaf px-3 py-1 text-white" onClick={() => {
                const seen = window.confirm('Did you see this amount in the bank statement?');
                if (!seen) return;
                void callQuoteDesk({ action: 'verify_payment', payment_id: row.id }).then((result) => {
                  if (!result.ok) {
                    setMessage(result.error ?? 'That payment could not be verified.');
                    return;
                  }
                  setMessage('Verified.');
                  void load();
                });
              }}>Verify</button>
            )}
          </div>
        ))}
        <h2 className="mb-2 mt-6 font-heading text-sm font-bold uppercase">Record a payment</h2>
        <form className="grid gap-2 md:grid-cols-2" onSubmit={(event) => {
          event.preventDefault();
          void callQuoteDesk({
            action: 'record_payment',
            payment: { order_id: orderId, source, amount_paise: Number(amount), reference, received_on: new Date().toISOString().slice(0, 10) },
          }).then((result) => {
            if (!result.ok) {
              setMessage(result.error ?? 'That payment could not be recorded.');
              return;
            }
            setMessage('Recorded for verification.');
            void load();
          });
        }}>
          <input className="rounded-xl border px-3 py-2" placeholder="Order id" value={orderId} onChange={(event) => setOrderId(event.target.value)} />
          <select className="rounded-xl border px-3 py-2" value={source} onChange={(event) => setSource(event.target.value)}>
            {['bank_transfer', 'upi_direct', 'cheque', 'demand_draft', 'cash'].map((item) => <option key={item}>{item}</option>)}
          </select>
          <input className="rounded-xl border px-3 py-2" placeholder="Amount in paise" value={amount} onChange={(event) => setAmount(event.target.value)} />
          <input className="rounded-xl border px-3 py-2" placeholder="Reference" value={reference} onChange={(event) => setReference(event.target.value)} />
          <button className="rounded-full bg-ink px-4 py-2 text-sm text-cream" type="submit">Record</button>
        </form>
      </AdminPage>
    </AdminLayout>
  );
}
