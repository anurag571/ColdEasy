import React, { useEffect, useState } from 'react';
import { viewOrder } from '../lib/checkoutClient';
import { formatInrFromPaise } from '../lib/format';
import { waLink } from '../lib/wa';
import { useLanguage } from '../context/LanguageContext';
import { navigate } from '../lib/router';

interface OrderView {
  order_no?: string;
  status?: string;
  items?: { name: string; qty: number; line_total_paise: number }[];
  subtotal_paise?: number;
  discount_paise?: number;
  coupon_code?: string | null;
  shipping_paise?: number;
  total_paise?: number;
  paid_paise?: number;
  balance_paise?: number;
  events?: { kind: string; body: string | null; created_at: string }[];
  courier?: string | null;
  tracking_no?: string | null;
  ship_city?: string;
  ship_pincode?: string;
}

export const OrderConfirmationPage: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { t } = useLanguage();
  const [order, setOrder] = useState<OrderView | null>(null);
  const [missing, setMissing] = useState(false);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    let stopped = false;
    let ticks = 0;
    const load = async () => {
      const data = (await viewOrder(orderId)) as OrderView | null;
      if (stopped) return;
      if (!data) {
        setMissing(true);
        return;
      }
      setOrder(data);
      if (data.status !== 'verifying') return;
      ticks += 1;
      if (ticks >= 20) {
        setWaited(true);
        return;
      }
      window.setTimeout(load, 3000);
    };
    void load();
    return () => {
      stopped = true;
    };
  }, [orderId]);

  const status = order?.status;
  const title =
    status === 'paid' || status === 'packed' || status === 'dispatched' || status === 'delivered'
      ? t('order.confirmed')
      : status === 'verifying'
        ? waited
          ? t('order.bank')
          : t('order.confirming')
        : status === 'payment_failed'
          ? t('order.failed')
          : status === 'expired'
            ? t('order.expired')
            : status === 'refunded'
              ? t('order.refunded')
              : status === 'cancelled'
                ? t('order.cancelled')
                : t('order.confirming');

  return (
    <div className="w-full bg-cream py-10 md:py-16">
      <div className="mx-auto max-w-[720px] px-4 sm:px-6">
        <h1 className="font-heading text-2xl font-extrabold uppercase tracking-tight text-ink sm:text-4xl">
          {missing ? t('order.missing') : title}
        </h1>
        {order?.order_no ? (
          <p className="mt-3 font-heading text-sm text-ink-60">{order.order_no}</p>
        ) : null}
        {order ? (
          <div className="mt-8 space-y-4 rounded-[28px] border border-ink/10 bg-white p-6">
            {(order.items ?? []).map((item) => (
              <div key={`${item.name}-${item.qty}`} className="flex justify-between text-sm">
                <span>{item.qty} × {item.name}</span>
                <span>{formatInrFromPaise(item.line_total_paise)}</span>
              </div>
            ))}
            <div className="border-t border-ink/10 pt-3 text-sm">
              <p>{t('checkout.subtotal')}: {formatInrFromPaise(order.subtotal_paise ?? 0)}</p>
              {order.discount_paise ? (
                <p>Discount ({order.coupon_code}): −{formatInrFromPaise(order.discount_paise)}</p>
              ) : null}
              <p>{t('checkout.shipping')}: {formatInrFromPaise(order.shipping_paise ?? 0)}</p>
              <p className="font-heading font-bold">{t('checkout.total_short')}: {formatInrFromPaise(order.total_paise ?? 0)}</p>
              <p>Paid {formatInrFromPaise(order.paid_paise ?? 0)}. Balance {formatInrFromPaise(order.balance_paise ?? 0)}.</p>
            </div>
            {(order.events ?? []).filter((event) => event.kind === 'customer_note' && event.body).map((event) => (
              <p key={event.created_at} className="text-sm">{event.body}</p>
            ))}
            <p className="text-sm text-ink-60">{order.ship_city} {order.ship_pincode}</p>
            {order.courier || order.tracking_no ? (
              <p className="text-sm">{t('order.shipped')}: {order.courier} {order.tracking_no}</p>
            ) : null}
          </div>
        ) : null}
        {status === 'payment_failed' || status === 'expired' ? (
          <div className="mt-6 flex flex-col gap-3">
            <button type="button" className="min-h-[44px] rounded-full bg-leaf px-6 font-heading text-sm font-bold uppercase text-white" onClick={() => navigate('/checkout')}>
              {t('checkout.retry')}
            </button>
            <a className="text-center text-sm font-bold text-leaf" href={waLink({ type: 'checkout', summary: order?.order_no ?? '' })}>
              {t('checkout.wa_pay')}
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
};
