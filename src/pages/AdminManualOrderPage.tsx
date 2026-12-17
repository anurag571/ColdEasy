import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Card } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise } from '../lib/format';
import { callOrderDesk } from '../lib/orderDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Variant = { id: string; sku: string; price_paise: number | null; name: string };

export function AdminManualOrderPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [variantId, setVariantId] = useState('');
  const [qty, setQty] = useState(1);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('+91');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pin, setPin] = useState('');
  const [shipping, setShipping] = useState(0);
  const [dispatchAfter, setDispatchAfter] = useState('full_payment');
  const [message, setMessage] = useState('');
  const toast = useAdminToast();
  useEffect(() => { if (message) toast(message, 'error'); }, [message, toast]);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.from('product_variants').select('id, sku, price_paise, products(name)').is('archived_at', null).then(({ data }) => {
      setVariants((data ?? []).map((row) => ({
        id: row.id,
        sku: row.sku,
        price_paise: row.price_paise,
        name: (row.products as { name?: string } | null)?.name ?? row.sku,
      })));
    });
  }, [session.status]);

  const price = variants.find((item) => item.id === variantId)?.price_paise ?? 0;
  const preview = price * qty + shipping * 100;

  return (
    <AdminLayout>
      <AdminPage title="New manual order" pageKey="orders" help="A phone or WhatsApp sale at list price. A discount beyond the usual band needs a quotation.">
        <Card title="Order">
        <form className="grid max-w-xl gap-3 text-sm" onSubmit={(event) => {
          event.preventDefault();
          void callOrderDesk({
            action: 'create_manual',
            order: {
              name, mobile, ship_name: name, ship_line1: line1, ship_city: city, ship_state: state, ship_pincode: pin,
              shipping_paise: Math.round(shipping * 100), dispatch_after: dispatchAfter,
              lines: [{ variant_id: variantId, qty }],
            },
          }).then((result) => {
            if (!result.ok) setMessage(result.error ?? 'That order could not be saved.');
            else window.location.assign(`/#/admin/orders/${result.result}`);
          });
        }}>
          <label>Customer name<input className="mt-1 w-full rounded-xl border px-3 py-2" value={name} onChange={(event) => setName(event.target.value)} /><span className="text-ink-60">The person who placed the order by phone.</span></label>
          <label>Mobile<input className="mt-1 w-full rounded-xl border px-3 py-2" value={mobile} onChange={(event) => setMobile(event.target.value)} /><span className="text-ink-60">Indian mobile, including +91. Verbal consent is recorded in your name.</span></label>
          <label>Ship-to line<input className="mt-1 w-full rounded-xl border px-3 py-2" value={line1} onChange={(event) => setLine1(event.target.value)} /></label>
          <label>City<input className="mt-1 w-full rounded-xl border px-3 py-2" value={city} onChange={(event) => setCity(event.target.value)} /></label>
          <label>State<input className="mt-1 w-full rounded-xl border px-3 py-2" value={state} onChange={(event) => setState(event.target.value)} /></label>
          <label>PIN<input className="mt-1 w-full rounded-xl border px-3 py-2" value={pin} onChange={(event) => setPin(event.target.value)} /></label>
          <label>Catalogue line
            <select className="mt-1 w-full rounded-xl border px-3 py-2" value={variantId} onChange={(event) => setVariantId(event.target.value)}>
              <option value="">Choose a product</option>
              {variants.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sku} · {formatInrFromPaise(item.price_paise ?? 0)}</option>)}
            </select>
          </label>
          <label>Quantity<input className="mt-1 w-full rounded-xl border px-3 py-2" type="number" min={1} value={qty} onChange={(event) => setQty(Number(event.target.value))} /></label>
          <label>Shipping, rupees<input className="mt-1 w-full rounded-xl border px-3 py-2" type="number" min={0} value={shipping} onChange={(event) => setShipping(Number(event.target.value))} /><span className="text-ink-60">The server prices the goods. This preview uses the list price.</span></label>
          <label>Dispatch after
            <select className="mt-1 w-full rounded-xl border px-3 py-2" value={dispatchAfter} onChange={(event) => setDispatchAfter(event.target.value)}>
              <option value="full_payment">Full payment</option>
              <option value="advance">Advance</option>
            </select>
          </label>
          <p>Preview {formatInrFromPaise(preview)}. The saved total is calculated again on the server.</p>
          <button className="min-h-11 rounded-full bg-leaf px-4 text-sm font-bold text-white" type="submit">Save order</button>
        </form>
        </Card>
      </AdminPage>
    </AdminLayout>
  );
}
