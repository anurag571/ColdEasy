import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise } from '../lib/format';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

export function AdminOrderPage({ orderNo }: { orderNo: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [order, setOrder] = useState<Record<string, unknown> | null>(null);
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [payments, setPayments] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.from('orders').select('id, order_no, status, total_paise, amount_paid_paise, channel').eq('order_no', orderNo).maybeSingle().then(async ({ data }) => {
      setOrder(data);
      if (!data || !supabase) return;
      const [itemRes, payRes] = await Promise.all([
        supabase.from('order_items').select('name, qty, line_total_paise').eq('order_id', data.id),
        supabase.from('payments').select('source, status, amount_paise, reference').eq('order_id', data.id),
      ]);
      setItems(itemRes.data ?? []);
      setPayments(payRes.data ?? []);
    });
  }, [session.status, orderNo]);

  const total = Number(order?.total_paise ?? 0);
  const paid = Number(order?.amount_paid_paise ?? 0);

  return (
    <AdminLayout>
      <AdminPage title={orderNo} help="Read only. Dispatch is a later desk.">
        {!order ? <p>This order was not found.</p> : (
          <div className="space-y-4 text-sm">
            <p>Status {String(order.status)} · channel {String(order.channel)}</p>
            <p>Paid {formatInrFromPaise(paid)} of {formatInrFromPaise(total)}. Balance {formatInrFromPaise(Math.max(total - paid, 0))}.</p>
            <ul>{items.map((item, index) => <li key={index}>{String(item.name)} × {String(item.qty)} · {formatInrFromPaise(Number(item.line_total_paise))}</li>)}</ul>
            <ul>{payments.map((payment, index) => <li key={index}>{String(payment.source)} · {String(payment.status)} · {formatInrFromPaise(Number(payment.amount_paise))} · {String(payment.reference ?? '')}</li>)}</ul>
            <a className="underline" href={`/#/admin/payments`}>Record payment</a>
          </div>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
