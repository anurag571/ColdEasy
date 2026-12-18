import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { Field } from '../components/admin/ui/primitives';
import { useAdminToast } from '../components/admin/ui/Toast';
import { GST_RATE_OPTIONS, hsnProblem, slugFromName, slugProblem } from '../lib/productDraft';
import { plainStaffError } from '../content/adminErrors';
import { guardMessage } from '../lib/staffCopy';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

const STATUSES = ['coming_soon', 'enquire_only', 'in_stock', 'low_stock', 'sold_out'] as const;

export function AdminNewProductPage() {
  const session = useAdminSession();
  const owner =
    session.status === 'ready' && (session.role === 'owner' || session.role === 'developer');
  const allowed =
    session.status === 'ready' &&
    ['owner', 'operations', 'marketing', 'developer'].includes(session.role);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [rangeGroup, setRangeGroup] = useState<'main' | 'other'>('main');
  const [shortDescription, setShortDescription] = useState('');
  const [bestFor, setBestFor] = useState('');
  const [notFor, setNotFor] = useState('');
  const [label, setLabel] = useState('Standard');
  const [sku, setSku] = useState('');
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('coming_soon');
  const [mrp, setMrp] = useState('');
  const [price, setPrice] = useState('');
  const [gst, setGst] = useState('');
  const [hsn, setHsn] = useState('');
  const [weight, setWeight] = useState('');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useAdminToast();
  useEffect(() => {
    if (error) toast(error, 'error');
  }, [error, toast]);

  const link = slugEdited ? slug : slugFromName(name);
  const linkProblem = useMemo(() => slugProblem(link), [link]);
  const hsnHint = hsn.trim() ? hsnProblem(hsn) : null;

  async function create() {
    if (!supabase || linkProblem) {
      setError(linkProblem ?? 'Sign in again.');
      return;
    }
    setSaving(true);
    setError('');
    const rupees = (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return undefined;
      const paise = Math.round(Number(trimmed) * 100);
      return Number.isInteger(paise) && paise > 0 ? paise : undefined;
    };
    const { data, error: rpcError } = await supabase.rpc('admin_create_product', {
      p: {
        name: name.trim(),
        slug: link,
        range_group: rangeGroup,
        short_description: shortDescription.trim(),
        best_for: bestFor
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        not_for: notFor
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        variant: {
          label: label.trim(),
          sku: sku.trim().toUpperCase(),
          status,
          mrp_paise: owner ? rupees(mrp) : undefined,
          price_paise: rupees(price),
          gst_rate_bps: owner && gst ? Number(gst) : undefined,
          hsn_code: owner ? hsn.trim() : undefined,
          weight_g: weight.trim() ? Number(weight) : undefined,
          length_mm: length.trim() ? Number(length) : undefined,
          width_mm: width.trim() ? Number(width) : undefined,
          height_mm: height.trim() ? Number(height) : undefined,
        },
      },
    });
    setSaving(false);
    if (rpcError || !data) {
      setError(plainStaffError(guardMessage(rpcError?.message ?? 'That product was not created.')));
      return;
    }
    window.location.hash = `#/admin/products/${data}`;
  }

  if (!allowed) {
    return (
      <AdminLayout>
        <AdminPage title="New product">
          Only the owner, operations and marketing can add a product.
        </AdminPage>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <AdminPage
        title="New product"
        pageKey="products"
        help="It stays hidden until the owner publishes it."
      >
        <div className="grid max-w-2xl gap-3 rounded-2xl border border-ink/8 bg-white p-4 shadow-sm">
          <label className="text-sm">
            Name
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="text-sm">
            Slug
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={link}
              onChange={(event) => {
                setSlugEdited(true);
                setSlug(event.target.value);
              }}
            />
          </label>
          <p className="text-sm text-ink-60">coldeasy.in/products/{link || '…'}</p>
          <p className="text-sm text-chilli">This link can't change after publishing.</p>
          {linkProblem && link && <p className="text-sm text-chilli">{linkProblem}</p>}
          <label className="text-sm">
            Range
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={rangeGroup}
              onChange={(event) => setRangeGroup(event.target.value as 'main' | 'other')}
            >
              <option value="main">Main range</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="text-sm">
            Short description
            <textarea
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={shortDescription}
              onChange={(event) => setShortDescription(event.target.value)}
            />
          </label>
          <label className="text-sm">
            Best for
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              placeholder="Tomatoes, leafy greens"
              value={bestFor}
              onChange={(event) => setBestFor(event.target.value)}
            />
          </label>
          <label className="text-sm">
            Not for
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={notFor}
              onChange={(event) => setNotFor(event.target.value)}
            />
          </label>
          <h2 className="mt-2 font-heading text-lg font-semibold">First variant</h2>
          <label className="text-sm">
            Label
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
          <Field label="SKU" helpKey="products.sku">
            <input
              className="w-full rounded-xl border px-3 py-2"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
            />
          </Field>
          <Field label="Status" helpKey="products.status">
            <select
              className="w-full rounded-xl border px-3 py-2"
              value={status}
              onChange={(event) => setStatus(event.target.value as (typeof STATUSES)[number])}
            >
              {STATUSES.map((item) => (
                <option key={item} value={item}>
                  {item.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </Field>
          <Field label="MRP (Rs)" helpKey="products.mrp">
            <input
              className="w-full rounded-xl border px-3 py-2"
              inputMode="decimal"
              value={mrp}
              disabled={!owner}
              onChange={(event) => setMrp(event.target.value)}
            />
          </Field>
          {!owner ? (
            <p className="text-xs text-ink-60">The owner fills MRP, GST, and HSN.</p>
          ) : null}
          <Field label="Selling price (Rs)" helpKey="products.price">
            <input
              className="w-full rounded-xl border px-3 py-2"
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </Field>
          <Field label="GST" helpKey="products.gst">
            <select
              className="w-full rounded-xl border px-3 py-2"
              value={gst}
              disabled={!owner}
              onChange={(event) => setGst(event.target.value)}
            >
              <option value="">The owner fills this</option>
              {GST_RATE_OPTIONS.map((option) => (
                <option key={option.bps} value={option.bps}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="HSN" helpKey="products.hsn" error={owner && hsnHint ? hsnHint : undefined}>
            <input
              className="w-full rounded-xl border px-3 py-2"
              value={hsn}
              disabled={!owner}
              onChange={(event) => setHsn(event.target.value)}
            />
          </Field>
          <label className="text-sm">
            Weight in grams
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              inputMode="numeric"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-sm">
              Length mm
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                inputMode="numeric"
                value={length}
                onChange={(event) => setLength(event.target.value)}
              />
            </label>
            <label className="text-sm">
              Width mm
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                inputMode="numeric"
                value={width}
                onChange={(event) => setWidth(event.target.value)}
              />
            </label>
            <label className="text-sm">
              Height mm
              <input
                className="mt-1 w-full rounded-xl border px-3 py-2"
                inputMode="numeric"
                value={height}
                onChange={(event) => setHeight(event.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            className="min-h-11 w-fit rounded-full bg-leaf px-4 text-sm font-semibold text-white disabled:opacity-50"
            disabled={saving || Boolean(linkProblem)}
            onClick={() => void create()}
          >
            {saving ? 'Creating…' : 'Create product'}
          </button>
        </div>
      </AdminPage>
    </AdminLayout>
  );
}
