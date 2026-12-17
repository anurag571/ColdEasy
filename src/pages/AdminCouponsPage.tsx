import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, plainStaffError } from '../components/admin/AdminBits';
import { campaignLink, CAMPAIGN_SOURCES, couponNeedsOwner, type CampaignSource } from '../lib/campaignLink';
import { formatInrFromPaise, formatIst } from '../lib/format';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type CouponRow = {
  id: string;
  code: string;
  campaign: string;
  status: string;
  kind: 'percent' | 'flat';
  percent_bps: number | null;
  flat_paise: number | null;
  max_discount_paise: number | null;
  min_order_paise: number;
  starts_at: string;
  ends_at: string;
  max_redemptions: number;
  redeemed: number;
  revenue_paise: number;
  discount_given_paise: number;
  ends_in_days: number;
  notes: string | null;
  max_per_mobile: number;
  applies_to: string;
  first_order_only: boolean;
};

type Detail = {
  coupon: CouponRow;
  products: string[];
  orders: { order_no: string; created_at: string; total_paise: number; discount_paise: number; status: string }[];
  by_source: { source: string; uses: number }[];
};

function couponPath(): string {
  return (window.location.hash.split('?')[0] || '').replace(/^#\/?/, '/');
}

export function AdminCouponsPage() {
  const session = useAdminSession();
  const role = session.status === 'ready' ? session.role : '';
  const canWrite = role === 'owner' || role === 'marketing' || role === 'developer';
  const path = couponPath();
  const id = path.startsWith('/admin/coupons/') ? path.slice('/admin/coupons/'.length) : '';

  return (
    <AdminLayout>
      {id === 'new' || id.length > 10 ? (
        <CouponEditor id={id === 'new' ? null : id} canWrite={canWrite} role={role} />
      ) : (
        <CouponList canWrite={canWrite} />
      )}
    </AdminLayout>
  );
}

function CouponList({ canWrite }: { canWrite: boolean }) {
  const [rows, setRows] = useState<CouponRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) return;
    supabase.rpc('admin_coupon_list').then(({ data, error: rpcError }) => {
      if (rpcError) {
        setError(plainStaffError(rpcError.message));
        return;
      }
      setRows((data ?? []) as CouponRow[]);
    });
  }, []);

  return (
    <AdminPage
      title="Coupons"
      help="Codes for social campaigns. The buyer sends the code. The discount is worked out on the server."
      actions={
        canWrite ? (
          <a href="#/admin/coupons/new" className="rounded-full bg-leaf px-4 py-2 text-sm font-bold text-white">
            New code
          </a>
        ) : null
      }
    >
      {error ? <p className="mb-3 text-sm text-chilli">{error}</p> : null}
      {rows.length === 0 ? (
        <EmptyState>No codes yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="text-ink-60">
                <th className="py-2">Code</th>
                <th>Campaign</th>
                <th>Status</th>
                <th>Uses</th>
                <th>Revenue</th>
                <th>Discount given</th>
                <th>Ends in</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-ink/10">
                  <td className="py-2 font-heading font-bold">
                    <a href={`#/admin/coupons/${row.id}`}>{row.code}</a>
                  </td>
                  <td>{row.campaign}</td>
                  <td>{row.status}</td>
                  <td>
                    {row.redeemed} / {row.max_redemptions}
                  </td>
                  <td>{formatInrFromPaise(row.revenue_paise)}</td>
                  <td>{formatInrFromPaise(row.discount_given_paise)}</td>
                  <td>{row.ends_in_days} days</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminPage>
  );
}

function CouponEditor({ id, canWrite, role }: { id: string | null; canWrite: boolean; role: string }) {
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [products, setProducts] = useState<{ id: string; slug: string; name: string }[]>([]);
  const [code, setCode] = useState('');
  const [campaign, setCampaign] = useState('');
  const [notes, setNotes] = useState('');
  const [kind, setKind] = useState<'percent' | 'flat'>('percent');
  const [percent, setPercent] = useState('10');
  const [capRupees, setCapRupees] = useState('500');
  const [flatRupees, setFlatRupees] = useState('100');
  const [uses, setUses] = useState('100');
  const [days, setDays] = useState('30');
  const [endsAt, setEndsAt] = useState('');
  const [page, setPage] = useState('home');
  const [source, setSource] = useState<CampaignSource>('instagram');
  const [utmCampaign, setUtmCampaign] = useState('test');
  const [copied, setCopied] = useState(false);

  const locked = detail?.coupon.status === 'active' || detail?.coupon.status === 'paused' || detail?.coupon.status === 'ended';
  const needsOwner = couponNeedsOwner({
    kind,
    percent: Number(percent) || 0,
    flatRupees: Number(flatRupees) || 0,
    maxRedemptions: Number(uses) || 0,
  });

  useEffect(() => {
    if (!supabase) return;
    supabase
      .from('products')
      .select('id, slug, name')
      .eq('is_published', true)
      .order('name')
      .then(({ data }) => setProducts((data ?? []) as { id: string; slug: string; name: string }[]));
    if (!id) return;
    supabase.rpc('admin_coupon_detail', { p_id: id }).then(({ data, error: rpcError }) => {
      if (rpcError || !data) {
        setError(plainStaffError(rpcError?.message ?? 'Missing code'));
        return;
      }
      const next = data as unknown as Detail;
      setDetail(next);
      const coupon = next.coupon;
      setCode(coupon.code);
      setCampaign(coupon.campaign);
      setNotes(coupon.notes ?? '');
      setKind(coupon.kind);
      setPercent(coupon.percent_bps ? String(coupon.percent_bps / 100) : '10');
      setCapRupees(coupon.max_discount_paise ? String(coupon.max_discount_paise / 100) : '500');
      setFlatRupees(coupon.flat_paise ? String(coupon.flat_paise / 100) : '100');
      setUses(String(coupon.max_redemptions));
      setEndsAt(coupon.ends_at.slice(0, 16));
    });
  }, [id]);

  async function save(activate: boolean) {
    if (!supabase || !canWrite) return;
    setError('');
    setSaved('');
    const maxRedemptions = Number(uses);
    const start = new Date();
    const end = new Date(start.getTime() + Number(days) * 86400000);
    const row = {
      code: code.trim().toUpperCase(),
      campaign: campaign.trim(),
      notes: notes.trim() || null,
      kind,
      percent_bps: kind === 'percent' ? Math.round(Number(percent) * 100) : null,
      flat_paise: kind === 'flat' ? Math.round(Number(flatRupees) * 100) : null,
      max_discount_paise: kind === 'percent' ? Math.round(Number(capRupees) * 100) : null,
      starts_at: start.toISOString(),
      ends_at: locked && endsAt ? new Date(endsAt).toISOString() : end.toISOString(),
      max_redemptions: maxRedemptions,
      status: (activate ? 'active' : 'draft') as 'active' | 'draft',
    };
    if (activate && needsOwner && role !== 'owner' && role !== 'developer') {
      setError('The owner activates a discount this large');
      return;
    }
    if (id && locked) {
      const { error: updateError } = await supabase
        .from('coupons')
        .update({
          ends_at: new Date(endsAt).toISOString(),
          max_redemptions: maxRedemptions,
        })
        .eq('id', id);
      if (updateError) {
        setError(plainStaffError(updateError.message));
        return;
      }
      setSaved('Saved');
      return;
    }
    if (id) {
      const { error: updateError } = await supabase.from('coupons').update(row).eq('id', id);
      if (updateError) {
        setError(plainStaffError(updateError.message));
        return;
      }
      setSaved(activate ? 'Active' : 'Saved');
      return;
    }
    const { data, error: insertError } = await supabase.from('coupons').insert(row).select('id').single();
    if (insertError || !data) {
      setError(plainStaffError(insertError?.message ?? 'Could not save'));
      return;
    }
    window.location.hash = `#/admin/coupons/${data.id}`;
  }

  async function setStatus(status: 'active' | 'paused' | 'ended') {
    if (!supabase || !id) return;
    if (status === 'active' && needsOwner && role !== 'owner' && role !== 'developer') {
      setError('The owner activates a discount this large');
      return;
    }
    const { error: updateError } = await supabase.from('coupons').update({ status }).eq('id', id);
    if (updateError) {
      setError(plainStaffError(updateError.message));
      return;
    }
    window.location.reload();
  }

  const link = code
    ? campaignLink({ code, page, source, campaign: utmCampaign || campaign || 'campaign' })
    : '';

  return (
    <AdminPage title={id ? code || 'Coupon' : 'New coupon'} help="A live code can only change its end date or its use limit.">
      <a href="#/admin/coupons" className="mb-4 inline-block text-sm text-leaf">
        All codes
      </a>
      {error ? <p className="mb-3 text-sm text-chilli">{error}</p> : null}
      {saved ? <p className="mb-3 text-sm text-leaf">{saved}</p> : null}
      {needsOwner ? <p className="mb-3 text-sm text-ink">The owner activates a discount this large.</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Code
          <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={code} disabled={!canWrite || Boolean(locked)} onChange={(event) => setCode(event.target.value.toUpperCase())} />
        </label>
        <label className="text-sm">
          Campaign
          <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={campaign} disabled={!canWrite || Boolean(locked)} onChange={(event) => setCampaign(event.target.value)} />
        </label>
        <label className="text-sm">
          Kind
          <select className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={kind} disabled={!canWrite || Boolean(locked)} onChange={(event) => setKind(event.target.value as 'percent' | 'flat')}>
            <option value="percent">Percent</option>
            <option value="flat">Flat rupees</option>
          </select>
        </label>
        {kind === 'percent' ? (
          <>
            <label className="text-sm">
              Percent
              <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={percent} disabled={!canWrite || Boolean(locked)} onChange={(event) => setPercent(event.target.value)} />
            </label>
            <label className="text-sm">
              Cap (Rs)
              <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={capRupees} disabled={!canWrite || Boolean(locked)} onChange={(event) => setCapRupees(event.target.value)} />
            </label>
          </>
        ) : (
          <label className="text-sm">
            Flat (Rs)
            <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={flatRupees} disabled={!canWrite || Boolean(locked)} onChange={(event) => setFlatRupees(event.target.value)} />
          </label>
        )}
        <label className="text-sm">
          Uses
          <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={uses} disabled={!canWrite} onChange={(event) => setUses(event.target.value)} />
        </label>
        {locked ? (
          <label className="text-sm">
            Ends
            <input type="datetime-local" className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={endsAt} disabled={!canWrite} onChange={(event) => setEndsAt(event.target.value)} />
          </label>
        ) : (
          <label className="text-sm">
            Days
            <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={days} disabled={!canWrite} onChange={(event) => setDays(event.target.value)} />
          </label>
        )}
        <label className="text-sm sm:col-span-2">
          Notes
          <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={notes} disabled={!canWrite || Boolean(locked)} onChange={(event) => setNotes(event.target.value)} />
        </label>
      </div>
      {canWrite ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {!locked ? (
            <>
              <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-sm" onClick={() => void save(false)}>
                Save draft
              </button>
              <button type="button" className="rounded-full bg-leaf px-4 py-2 text-sm font-bold text-white" onClick={() => void save(true)}>
                Activate
              </button>
            </>
          ) : (
            <button type="button" className="rounded-full bg-leaf px-4 py-2 text-sm font-bold text-white" onClick={() => void save(false)}>
              Save end date and uses
            </button>
          )}
          {detail?.coupon.status === 'active' ? (
            <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-sm" onClick={() => void setStatus('paused')}>
              Pause
            </button>
          ) : null}
          {detail?.coupon.status === 'paused' ? (
            <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-sm" onClick={() => void setStatus('active')}>
              Resume
            </button>
          ) : null}
          {detail && detail.coupon.status !== 'ended' ? (
            <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-sm" onClick={() => void setStatus('ended')}>
              End
            </button>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 text-sm text-ink-60">You can read codes. Creating one needs marketing or the owner.</p>
      )}

      {code ? (
        <div className="mt-8 rounded-2xl border border-ink/10 p-4">
          <h2 className="font-heading text-sm font-bold uppercase">Campaign link</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Page
              <select className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={page} onChange={(event) => setPage(event.target.value)}>
                <option value="home">Home</option>
                {products.map((product) => (
                  <option key={product.id} value={product.slug}>
                    {product.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Source
              <select className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={source} onChange={(event) => setSource(event.target.value as CampaignSource)}>
                {CAMPAIGN_SOURCES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Campaign name
              <input className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2" value={utmCampaign} onChange={(event) => setUtmCampaign(event.target.value)} />
            </label>
          </div>
          <p className="mt-3 break-all text-sm">{link}</p>
          <button
            type="button"
            className="mt-2 rounded-full border border-ink/15 px-4 py-2 text-sm"
            onClick={() => {
              void navigator.clipboard.writeText(link).then(() => setCopied(true));
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      ) : null}

      {detail ? (
        <div className="mt-8">
          <h2 className="font-heading text-sm font-bold uppercase">Orders</h2>
          {detail.orders.length === 0 ? (
            <p className="mt-2 text-sm text-ink-60">No orders yet.</p>
          ) : (
            <table className="mt-2 w-full text-left text-sm">
              <thead>
                <tr className="text-ink-60">
                  <th className="py-1">Order</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Discount</th>
                </tr>
              </thead>
              <tbody>
                {detail.orders.map((order) => (
                  <tr key={order.order_no} className="border-t border-ink/10">
                    <td className="py-1">{order.order_no}</td>
                    <td>{formatIst(order.created_at)}</td>
                    <td>{formatInrFromPaise(order.total_paise)}</td>
                    <td>{formatInrFromPaise(order.discount_paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h2 className="mt-6 font-heading text-sm font-bold uppercase">Uses by source</h2>
          {detail.by_source.length === 0 ? (
            <p className="mt-2 text-sm text-ink-60">No paid uses yet.</p>
          ) : (
            <ul className="mt-2 text-sm">
              {detail.by_source.map((row) => (
                <li key={row.source}>
                  {row.source}: {row.uses}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </AdminPage>
  );
}
