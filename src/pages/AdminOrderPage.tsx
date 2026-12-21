import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, Money } from '../components/admin/AdminBits';
import { CustomerTypeChip } from '../components/admin/CustomerTypeChip';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Card, StatusBadge, Timeline } from '../components/admin/ui/primitives';
import { PackingSlip } from '../components/admin/PackingSlip';
import {
  RecordPaymentFields,
  RecordPaymentProvider,
  RecordPaymentSubmit,
} from '../components/admin/RecordPaymentPanel';
import { useRememberAdminReturn } from '../lib/adminReturn';
import {
  channelLabel,
  formatInrFromPaise,
  formatIst,
  orderLabel,
  orderWaitingLabel,
  statusChangeLabel,
} from '../lib/format';
import { callOrderDesk, nextOrderActions } from '../lib/orderDesk';
import { callQuoteDesk } from '../lib/quoteDesk';
import { waLink } from '../lib/wa';
import { useAdminSession } from '../lib/useAdminSession';

type Detail = Record<string, unknown>;

export function AdminOrderPage({ orderNo }: { orderNo: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [order, setOrder] = useState<Detail | null>(null);
  const [missing, setMissing] = useState('');
  const toast = useAdminToast();
  const [courier, setCourier] = useState('');
  const [tracking, setTracking] = useState('');
  const [eway, setEway] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelNote, setCancelNote] = useState('');
  const [refundMethod, setRefundMethod] = useState('bank_transfer');
  const [refundRef, setRefundRef] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const role = session.status === 'ready' ? session.role : '';

  function load() {
    void callOrderDesk({ action: 'detail', order_no: orderNo }).then((result) => {
      if (!result.ok) {
        const text = result.error ?? 'This order was not found.';
        setMissing(text);
        toast(text, 'error');
      } else setOrder(result.result as Detail);
    });
  }

  useEffect(() => {
    if (session.status === 'ready') load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status, orderNo]);

  if (!order || order.error) {
    return (
      <AdminLayout>
        <AdminPage title={orderNo} help="Order desk.">
          <p>{missing || 'Loading.'}</p>
        </AdminPage>
      </AdminLayout>
    );
  }

  const actions = nextOrderActions({
    status: String(order.status),
    role,
    channel: String(order.channel),
    dispatchAfter: String(order.dispatch_after),
    bankWait: Boolean(order.bank_wait),
  });
  const items = (order.items as Detail[]) ?? [];
  const payments = (order.payments as Detail[]) ?? [];
  const refunds = (order.refunds as Detail[]) ?? [];
  const events = (order.events as Detail[]) ?? [];
  const contact = (order.contact as Detail | null) ?? {};
  const reasons = (order.cancel_reasons as { id: number; label: string }[]) ?? [];
  const address = `${order.ship_name}, ${order.ship_line1}, ${order.ship_city} ${order.ship_pincode}`;
  const showRecordPayment = actions.includes('record_payment') && Number(order.balance_paise) > 0;
  const offlineRefunds = refunds.filter(
    (refund) => refund.status === 'requested' && refund.source !== 'razorpay',
  );
  const paymentKey = payments
    .map((payment) => `${String(payment.id)}:${String(payment.status)}`)
    .join('|');

  async function run(action: string, extra: Record<string, unknown> = {}) {
    const result = await callOrderDesk({ action, order_no: orderNo, ...extra });
    toast(
      result.ok ? 'Saved.' : (result.error ?? 'That could not be saved.'),
      result.ok ? 'success' : 'error',
    );
    if (result.ok) load();
  }

  const page = (
    <>
      <style>{`@media print { @page { size: A4; margin: 12mm; } header, nav, footer, .no-print { display: none !important; } .label { width: 100mm; height: 150mm; } }`}</style>
      <AdminPage
        title={String(order.order_no)}
        pageKey="orders"
        help="Fulfilment, payment, and refunds. A quotation is not a tax invoice."
      >
        <div className="no-print grid min-w-0 gap-4 text-sm lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex rounded-full border border-ink/15 bg-sand px-2 py-0.5 text-xs font-semibold text-ink">
                {channelLabel(String(order.channel))}
              </span>
              <StatusBadge code={String(order.status)} />
              <InfoTip helpKey="orders.status" />
              <span className="text-ink-60">{orderWaitingLabel(String(order.created_at))}</span>
            </div>
            {order.bank_wait ? (
              <p>Waiting for the bank. Staff cannot change this order yet.</p>
            ) : null}
            {order.refund_due ? <p>Refund due.</p> : null}
            {order.quote_no ? (
              <a className="underline" href={`/#/admin/quotes/${order.quote_no}`}>
                Quotation {String(order.quote_no)}
              </a>
            ) : null}
            <Card title="Items">
              <p className="mb-2">GST invoice: raised in Zoho Books (sync comes later).</p>
              <div className="min-w-0 max-w-full">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-ink-60">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Item</th>
                      <th className="py-2 pr-2 font-semibold">HSN</th>
                      <th className="py-2 pr-2 text-right font-semibold">GST %</th>
                      <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                      <th className="py-2 pr-2 text-right font-semibold">Price</th>
                      <th className="py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={String(item.sku)} className="border-t border-ink/8">
                        <td className="break-words py-2 pr-2">{String(item.name || item.sku)}</td>
                        <td className="py-2 pr-2 tabular-nums">{String(item.hsn_code ?? '')}</td>
                        <td className="py-2 pr-2 text-right tabular-nums">
                          {Number(item.gst_rate_bps) / 100}
                        </td>
                        <td className="py-2 pr-2 text-right tabular-nums">{String(item.qty)}</td>
                        <td className="py-2 pr-2 text-right tabular-nums">
                          {formatInrFromPaise(Number(item.unit_price_paise))}
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {formatInrFromPaise(Number(item.line_total_paise))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="mt-3 space-y-1 border-t border-ink/8 pt-3 text-sm">
                <div className="flex justify-between">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums">
                    {formatInrFromPaise(
                      Number(
                        order.subtotal_paise ??
                          items.reduce((sum, item) => sum + Number(item.line_total_paise ?? 0), 0),
                      ),
                    )}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt>Shipping</dt>
                  <dd className="tabular-nums">
                    {formatInrFromPaise(Number(order.shipping_paise ?? 0))}
                  </dd>
                </div>
                <div className="flex justify-between font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatInrFromPaise(Number(order.total_paise))}</dd>
                </div>
              </dl>
            </Card>
            <Card title="Customer">
              <p className="flex flex-wrap items-center gap-2">
                {String(contact.name)}
                <CustomerTypeChip segment={contact.segment} />
                ·{' '}
                <a href={`tel:${contact.mobile}`}>{String(contact.mobile ?? '')}</a>
              </p>
              <p>{address}</p>
              <button
                type="button"
                className="underline"
                onClick={() => void navigator.clipboard.writeText(address)}
              >
                Copy address
              </button>
              <a
                className="ml-3 underline"
                href={waLink({ type: 'custom', message: `Order ${order.order_no}` })}
              >
                WhatsApp
              </a>
            </Card>
            <Card title="Timeline">
              <Timeline
                items={events.map((event) => ({
                  title:
                    `${statusChangeLabel(String(event.from_status ?? ''), String(event.to_status ?? ''))} ${String(event.body ?? '')}`.trim() ||
                    String(event.kind),
                  actor: String(event.actor ?? ''),
                  time: formatIst(String(event.created_at)),
                }))}
              />
            </Card>
          </div>
          <div className="min-w-0 space-y-4">
            <Card title="Payment">
              <p className="flex flex-wrap items-center gap-1">
                Paid <Money paise={Number(order.amount_paid_paise)} /> of{' '}
                <Money paise={Number(order.total_paise)} />. Balance{' '}
                <Money paise={Number(order.balance_paise)} />. <InfoTip helpKey="orders.paid" />
              </p>
              <div className="mt-3">
                <RecordPaymentFields />
              </div>
              <div className="mt-3 flex items-center gap-1">
                <span className="font-semibold">Verify</span>
                <InfoTip helpKey="orders.verify" />
              </div>
              <ul className="mt-3">
                {payments.map((payment) => (
                  <li key={String(payment.id)} className="break-words">
                    {orderLabel(String(payment.source))} ·{' '}
                    <StatusBadge code={String(payment.status)} /> ·{' '}
                    {formatInrFromPaise(Number(payment.amount_paise))}
                    {Number(payment.refunded_paise ?? 0) > 0
                      ? ` · refunded ${formatInrFromPaise(Number(payment.refunded_paise))}`
                      : ''}
                    {String(payment.reference ?? '').trim()
                      ? ` · ${String(payment.reference).trim()}`
                      : ''}
                    {role === 'owner' &&
                      ['reported', 'pending_verification'].includes(String(payment.status)) && (
                        <button
                          type="button"
                          className="ml-2 underline"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Verify ${formatInrFromPaise(Number(payment.amount_paise))}?`,
                              )
                            ) {
                              void callQuoteDesk({
                                action: 'verify_payment',
                                payment_id: payment.id,
                              }).then(() => load());
                            }
                          }}
                        >
                          Verify
                        </button>
                      )}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center gap-1">
                <span className="font-semibold">Refunds</span>
                <InfoTip helpKey="orders.refund" />
              </div>
              <ul className="mt-2">
                {refunds.map((refund) => (
                  <li key={String(refund.id)}>
                    <StatusBadge code={String(refund.status)} /> ·{' '}
                    {formatInrFromPaise(Number(refund.amount_paise))} · {String(refund.source)}
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Actions">
              {actions.includes('dispatch') && (
                <div className="grid min-w-0 gap-2">
                  <label className="block min-w-0 break-words">
                    Courier
                    <input
                      className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                      value={courier}
                      onChange={(event) => setCourier(event.target.value)}
                    />
                    <span className="text-ink-60">The transporter, 2 to 40 characters.</span>
                  </label>
                  <label className="block min-w-0 break-words">
                    Tracking
                    <input
                      className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                      value={tracking}
                      onChange={(event) => setTracking(event.target.value)}
                    />
                  </label>
                  <label className="block min-w-0 break-words">
                    E-way bill no. (generate in Zoho Books or via transporter)
                    <input
                      className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                      value={eway}
                      onChange={(event) => setEway(event.target.value)}
                    />
                    <span className="block break-words text-ink-60">
                      {order.eway_required
                        ? 'Required for this total. 12 digits.'
                        : 'Only when the total is ₹50,000 or more.'}
                    </span>
                  </label>
                </div>
              )}
              <label className="mt-2 block min-w-0 break-words">
                Note
                <input
                  className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
              {offlineRefunds.length > 0 && (
                <div className="mt-2 grid gap-2">
                  <label className="block min-w-0 break-words">
                    Refund method
                    <select
                      className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                      value={refundMethod}
                      onChange={(event) => setRefundMethod(event.target.value)}
                    >
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="upi_direct">UPI</option>
                      <option value="cash">Cash</option>
                    </select>
                  </label>
                  <label className="block min-w-0 break-words">
                    Refund reference
                    <input
                      className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                      value={refundRef}
                      onChange={(event) => setRefundRef(event.target.value)}
                    />
                  </label>
                </div>
              )}
            </Card>
          </div>
        </div>
        <div className="print-only hidden print:block">
          <PackingSlip
            order={{
              orderNo: String(order.order_no),
              shipName: String(order.ship_name),
              shipLine1: String(order.ship_line1),
              city: String(order.ship_city),
              state: String(order.ship_state),
              pin: String(order.ship_pincode),
            }}
          />
          <section className="label mt-6 border p-4">
            <p>{String(order.ship_name)}</p>
            <p>{String(order.ship_line1)}</p>
            <p>
              {String(order.ship_city)} {String(order.ship_pincode)}
            </p>
            <p className="mt-4 font-heading text-xl">{String(order.order_no)}</p>
          </section>
        </div>
        {cancelOpen && actions.includes('cancel') && (
          <div className="no-print mt-6 grid gap-2 text-sm">
            <label className="block min-w-0 break-words">
              Cancel reason
              <select
                className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              >
                <option value="">Choose</option>
                {reasons.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0 break-words">
              Note
              <input
                className="mt-1 w-full min-w-0 rounded-xl border px-3 py-2"
                value={cancelNote}
                onChange={(event) => setCancelNote(event.target.value)}
              />
            </label>
            <button
              className="min-h-11 justify-self-start rounded-full bg-chilli px-4 text-sm text-white disabled:opacity-50"
              type="button"
              disabled={!reason}
              onClick={() => void run('cancel', { reason_id: Number(reason), note: cancelNote })}
            >
              Cancel this order
            </button>
          </div>
        )}
        <div className="no-print sticky bottom-16 z-10 -mx-4 mt-6 flex min-w-0 max-w-full flex-nowrap items-center gap-2 border-t border-ink/8 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:bottom-0 md:flex-wrap">
          <RecordPaymentSubmit />
          {actions.includes('pack') && (
            <button
              className="min-h-11 rounded-full bg-ink px-4 text-sm text-cream"
              type="button"
              onClick={() => void run('pack')}
            >
              Mark packed
            </button>
          )}
          {actions.includes('dispatch') && (
            <button
              className="min-h-11 rounded-full bg-ink px-4 text-sm text-cream"
              type="button"
              onClick={() =>
                void run('dispatch', { courier, tracking_no: tracking, eway_bill_no: eway })
              }
            >
              Dispatch
            </button>
          )}
          {actions.includes('deliver') && (
            <button
              className="min-h-11 rounded-full bg-ink px-4 text-sm text-cream"
              type="button"
              onClick={() => void run('deliver')}
            >
              Mark delivered
            </button>
          )}
          {actions.includes('record_refund') &&
            offlineRefunds.map((refund) => (
              <button
                key={String(refund.id)}
                className="min-h-11 rounded-full bg-marigold px-4 text-sm text-ink"
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `Record a refund of ${formatInrFromPaise(Number(refund.amount_paise))} by ${refundMethod.replace('_', ' ')}?`,
                    )
                  ) {
                    void run('record_refund', {
                      refund_id: refund.id,
                      refund: {
                        method: refundMethod,
                        reference: refundRef,
                        refunded_on: new Date().toISOString().slice(0, 10),
                      },
                    });
                  }
                }}
              >
                Record refund
              </button>
            ))}
          {actions.includes('record_refund') &&
            refunds
              .filter((refund) => refund.status === 'requested' && refund.source === 'razorpay')
              .map((refund) => (
                <button
                  key={String(refund.id)}
                  className="min-h-11 rounded-full bg-marigold px-4 text-sm text-ink"
                  type="button"
                  onClick={() => {
                    void callOrderDesk({ action: 'refund_online', refund_id: refund.id }).then(
                      (result) => {
                        toast(
                          result.ok
                            ? 'Refund sent to the bank.'
                            : (result.error ?? 'Online refunds not configured'),
                          result.ok ? 'success' : 'error',
                        );
                        if (result.ok) load();
                      },
                    );
                  }}
                >
                  Refund online
                </button>
              ))}
          <div className="relative ml-auto md:ml-0 md:flex md:min-w-0 md:flex-1 md:items-center">
            <button
              className="min-h-11 rounded-full border border-ink/20 bg-white px-4 text-sm md:hidden"
              type="button"
              aria-expanded={moreOpen}
              aria-haspopup="true"
              onClick={() => setMoreOpen((open) => !open)}
            >
              More
            </button>
            <div
              className={`${moreOpen ? 'absolute right-0 bottom-full z-20 mb-2 grid w-56 gap-1 rounded-2xl border border-ink/8 bg-white p-2 shadow-sm' : 'max-md:hidden'} md:static md:mb-0 md:flex md:w-full md:items-center md:gap-2 md:border-0 md:bg-transparent md:p-0 md:shadow-none`}
            >
              {actions.includes('note') && (
                <button
                  className="min-h-11 rounded-full bg-leaf px-4 text-sm font-semibold text-white"
                  type="button"
                  onClick={() => void run('note', { body: note, visible_to_customer: false })}
                >
                  Add note
                </button>
              )}
              <button
                className="min-h-11 rounded-full border border-ink/20 bg-white px-4 text-sm"
                type="button"
                onClick={() => window.print()}
              >
                Print / Save as PDF
              </button>
              {String(order.status) === 'dispatched' && (
                <button
                  className="min-h-11 rounded-full border border-ink/20 bg-white px-4 text-sm"
                  type="button"
                  onClick={() => {
                    void callOrderDesk({ action: 'send_dispatch_email', order_no: orderNo }).then(
                      (result) => {
                        toast(
                          result.ok
                            ? 'Dispatch email sent.'
                            : (result.error ?? 'Email not configured'),
                          result.ok ? 'success' : 'error',
                        );
                      },
                    );
                  }}
                >
                  Send dispatch email
                </button>
              )}
              <button
                className="min-h-11 rounded-full border border-ink/20 bg-white px-4 text-sm"
                type="button"
                onClick={() => {
                  void callOrderDesk({ action: 'whatsapp_text', order_no: orderNo }).then(
                    (result) => {
                      if (result.ok)
                        window.open(
                          waLink({ type: 'custom', message: String(result.result) }),
                          '_blank',
                        );
                    },
                  );
                }}
              >
                Send on WhatsApp
              </button>
              {actions.includes('cancel') && (
                <button
                  className="min-h-11 rounded-full bg-chilli px-4 text-sm text-white md:ml-auto"
                  type="button"
                  onClick={() => setCancelOpen(true)}
                >
                  Cancel order...
                </button>
              )}
            </div>
          </div>
        </div>
      </AdminPage>
    </>
  );

  return (
    <AdminLayout>
      {showRecordPayment ? (
        <RecordPaymentProvider
          orderNo={orderNo}
          balancePaise={Number(order.balance_paise)}
          paymentKey={paymentKey}
          onSaved={load}
        >
          {page}
        </RecordPaymentProvider>
      ) : (
        page
      )}
    </AdminLayout>
  );
}
