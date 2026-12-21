import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, plainStaffError } from '../components/admin/AdminBits';
import { FieldHint } from '../components/admin/ui/FieldHint';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { ActionNote, useActionNote, useBusyLock } from '../components/admin/ui/ActionFeedback';
import { Button, Field } from '../components/admin/ui/primitives';
import { CODE_TAKEN_ERROR } from '../content/adminErrors';
import { COUPON_LIMIT_COPY } from '../content/adminHelp';
import {
  campaignLink,
  CAMPAIGN_SOURCES,
  couponNeedsOwner,
  couponOwnerReasonKeys,
  type CampaignSource,
} from '../lib/campaignLink';
import {
  addDays,
  COUPON_FIELD_IDS,
  couponFieldErrors,
  couponFixSummary,
  couponSummary,
  dateToIso,
  daysBetween,
  firstCouponField,
  isoToDateInput,
  isoToDateTimeLocal,
  todayInput,
  type CouponDraft,
} from '../lib/couponForm';
import { formatInrFromPaise, formatIst, orderLabel } from '../lib/format';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { couponExportTable } from '../lib/adminListExports';
import { downloadListCsv, downloadListExcel, labelledFilters } from '../lib/listDownload';
import { callListRpc, staffDisplayName } from '../lib/listRpc';
import { useListFilters } from '../lib/useListFilters';
import type { ExportTable } from '../lib/exportTable';

const COUPON_FILTER_KEYS = ['q', 'status', 'kind', 'ending'] as const;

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
  orders: {
    order_no: string;
    created_at: string;
    total_paise: number;
    discount_paise: number;
    status: string;
  }[];
  by_source: { source: string; uses: number }[];
};

type ProductOption = { id: string; slug: string; name: string };

const control = 'w-full rounded-xl border border-ink/15 bg-white px-3 py-2';

function rupees(paise: number): string {
  const value = paise / 100;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function AdminCouponsPage() {
  const session = useAdminSession();
  const [hash, setHash] = useState(() => window.location.hash);
  const role = session.status === 'ready' ? session.role : '';
  const canWrite = role === 'owner' || role === 'marketing' || role === 'developer';
  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const path = (hash.split('?')[0] || '').replace(/^#\/?/, '/');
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
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const filters = useListFilters(COUPON_FILTER_KEYS, '#/admin/coupons');
  const session = useAdminSession();

  useEffect(() => {
    void callListRpc('admin_coupon_list_filtered', { p_filters: filters.values }).then((result) => {
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError('');
      setRows(result.list.rows as unknown as CouponRow[]);
      setTotal(result.list.total);
    });
  }, [filters.values]);

  useEffect(() => {
    if (session.status === 'ready') void staffDisplayName(session.userId).then(setStaffName);
  }, [session]);

  async function exportRows(): Promise<ExportTable> {
    const result = await callListRpc('admin_coupon_list_filtered', { p_filters: filters.values });
    if (!result.ok) throw new Error(result.error);
    return couponExportTable(result.list.rows);
  }

  return (
    <AdminPage
      title="Coupons"
      pageKey="coupons"
      help="Codes for social campaigns. The buyer sends the code. The discount is worked out on the server."
      actions={
        <span className="flex flex-wrap gap-2">
          {canWrite ? (
            <a
              href="#/admin/coupons/new"
              className="rounded-full bg-leaf px-4 py-2 text-sm font-bold text-white"
            >
              New code
            </a>
          ) : null}
          <DownloadMenu
            rowCount={total}
            onExcel={async () => { await downloadListExcel('coupons', await exportRows()); }}
            onCsv={async () => { downloadListCsv('coupons', await exportRows()); }}
            onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
          />
        </span>
      }
    >
      <div className="list-screen">
      <ListFilters
        searchPlaceholder="Code"
        searchValue={filters.searchDraft}
        onSearch={filters.setSearchDraft}
        controls={[
          { kind: 'select', key: 'status', label: 'Status', options: [
            { value: 'draft', label: 'Draft' },
            { value: 'active', label: 'Active' },
            { value: 'ended', label: 'Ended' },
          ] },
          { kind: 'select', key: 'kind', label: 'Type', options: [
            { value: 'percent', label: 'Percent' },
            { value: 'flat', label: 'Flat rupees' },
          ] },
          { kind: 'checkbox', key: 'ending', label: 'Ends within 7 days' },
        ]}
        values={filters.values}
        onChange={filters.setFilter}
        onClear={filters.clear}
        shown={rows.length}
        total={total}
        noun="coupons"
        empty={<EmptyState>No codes yet.</EmptyState>}
      />
      {error ? <p className="mb-3 text-sm text-chilli">{error}</p> : null}
      {rows.length === 0 ? (
        null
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
                  <td>{orderLabel(row.status)}</td>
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
      </div>
      <PrintList title="Coupons" filters={labelledFilters(filters.values, { q: 'Search', status: 'Status', kind: 'Type', ending: 'Ends within 7 days' })} staffName={staffName} table={printTable} />
    </AdminPage>
  );
}

function CouponEditor({
  id,
  canWrite,
  role,
}: {
  id: string | null;
  canWrite: boolean;
  role: string;
}) {
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [code, setCode] = useState('');
  const [campaign, setCampaign] = useState('');
  const [notes, setNotes] = useState('');
  const [kind, setKind] = useState<'percent' | 'flat'>('percent');
  const [percent, setPercent] = useState('10');
  const [capRupees, setCapRupees] = useState('500');
  const [flatRupees, setFlatRupees] = useState('100');
  const [uses, setUses] = useState('100');
  const [days, setDays] = useState('30');
  const [starts, setStarts] = useState(todayInput);
  const [ends, setEnds] = useState(() => addDays(todayInput(), 30));
  const [endsAt, setEndsAt] = useState('');
  const [minOrder, setMinOrder] = useState('0');
  const [perCustomer, setPerCustomer] = useState('1');
  const [appliesTo, setAppliesTo] = useState<'all' | 'products'>('all');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [firstOrder, setFirstOrder] = useState(false);
  const [page, setPage] = useState('home');
  const [source, setSource] = useState<CampaignSource>('instagram');
  const [utmCampaign, setUtmCampaign] = useState('test');
  const [copied, setCopied] = useState(false);
  const [revealErrors, setRevealErrors] = useState(false);
  const [codeTaken, setCodeTaken] = useState('');
  const actionNote = useActionNote();
  const { busy, run } = useBusyLock();

  const recordId = id ?? createdId;
  const locked =
    detail?.coupon.status === 'active' ||
    detail?.coupon.status === 'paused' ||
    detail?.coupon.status === 'ended';
  const readOnly = !canWrite || Boolean(locked);
  const limitKeys = couponOwnerReasonKeys({
    kind,
    percent: Number(percent) || 0,
    flatRupees: Number(flatRupees) || 0,
    maxRedemptions: Number(uses) || 0,
  });
  const limitText = limitKeys.map((key) => COUPON_LIMIT_COPY[key]).join(' ');
  const needsOwner = couponNeedsOwner({
    kind,
    percent: Number(percent) || 0,
    flatRupees: Number(flatRupees) || 0,
    maxRedemptions: Number(uses) || 0,
  });
  const sendToOwner = role === 'marketing' && needsOwner;
  const draft: CouponDraft = {
    code,
    campaign,
    kind,
    percent,
    capRupees,
    flatRupees,
    uses,
    days,
    perCustomer,
    minOrder,
    locked,
    starts,
    endsAt,
  };
  const fieldErrors = revealErrors ? couponFieldErrors(draft) : {};
  const problemCount = Object.keys(fieldErrors).length;
  const pickedNames = products
    .filter((item) => productIds.includes(item.id))
    .map((item) => item.name);

  useEffect(() => {
    if (!supabase) return;
    supabase
      .from('products')
      .select('id, slug, name')
      .eq('is_published', true)
      .order('name')
      .then(({ data }) => setProducts((data ?? []) as ProductOption[]));
    if (!id) return;
    supabase.rpc('admin_coupon_detail', { p_id: id }).then(({ data, error: rpcError }) => {
      if (rpcError || !data) {
        setError(plainStaffError(rpcError?.message ?? 'Missing code', rpcError?.code));
        return;
      }
      const next = data as unknown as Detail;
      setDetail(next);
      const coupon = next.coupon;
      const startDate = isoToDateInput(coupon.starts_at);
      const endDate = isoToDateInput(coupon.ends_at);
      setCode(coupon.code);
      setCampaign(coupon.campaign);
      setNotes(coupon.notes ?? '');
      setKind(coupon.kind);
      setPercent(coupon.percent_bps ? String(coupon.percent_bps / 100) : '10');
      setCapRupees(coupon.max_discount_paise ? rupees(coupon.max_discount_paise) : '500');
      setFlatRupees(coupon.flat_paise ? rupees(coupon.flat_paise) : '100');
      setUses(String(coupon.max_redemptions));
      setStarts(startDate);
      setEnds(endDate);
      setDays(String(Math.max(daysBetween(startDate, endDate), 1)));
      setEndsAt(isoToDateTimeLocal(coupon.ends_at));
      setMinOrder(rupees(coupon.min_order_paise ?? 0));
      setPerCustomer(String(coupon.max_per_mobile ?? 1));
      setAppliesTo(coupon.applies_to === 'products' ? 'products' : 'all');
      setProductIds(next.products ?? []);
      setFirstOrder(Boolean(coupon.first_order_only));
    });
  }, [id]);

  async function syncProducts(couponId: string): Promise<string> {
    if (!supabase) return '';
    const removed = await supabase.from('coupon_products').delete().eq('coupon_id', couponId);
    if (removed.error) return plainStaffError(removed.error.message, removed.error.code);
    if (appliesTo !== 'products') return '';
    const added = await supabase
      .from('coupon_products')
      .insert(productIds.map((productId) => ({ coupon_id: couponId, product_id: productId })));
    return added.error ? plainStaffError(added.error.message, added.error.code) : '';
  }

  function showCodeTaken() {
    setCodeTaken(CODE_TAKEN_ERROR);
    setError(CODE_TAKEN_ERROR);
    actionNote.fail(CODE_TAKEN_ERROR);
    const field = document.getElementById(COUPON_FIELD_IDS.code);
    field?.scrollIntoView({ block: 'center' });
    field?.focus();
  }

  async function save(mode: 'draft' | 'activate' | 'owner') {
    if (!supabase || !canWrite) return;
    setError('');
    setSaved('');
    setCodeTaken('');
    actionNote.clear();
    const problems = couponFieldErrors(draft);
    if (Object.keys(problems).length > 0) {
      setRevealErrors(true);
      const first = firstCouponField(problems);
      if (first) document.getElementById(COUPON_FIELD_IDS[first])?.focus();
      return;
    }
    if (!locked && appliesTo === 'products' && productIds.length === 0) {
      setError('Pick at least one product.');
      return;
    }
    const activate = mode === 'activate';
    if (activate && needsOwner && role !== 'owner' && role !== 'developer') {
      setError(limitText);
      return;
    }
    const maxRedemptions = Number(uses);
    if (recordId && locked) {
      const { error: updateError } = await supabase
        .from('coupons')
        .update({
          ends_at: new Date(endsAt).toISOString(),
          max_redemptions: maxRedemptions,
        })
        .eq('id', recordId);
      if (updateError) {
        const text = plainStaffError(updateError.message, updateError.code);
        if (text === CODE_TAKEN_ERROR || updateError.code === '23505') {
          showCodeTaken();
          return;
        }
        setError(text);
        actionNote.fail(text);
        return;
      }
      setSaved('Saved');
      actionNote.succeed('Saved');
      return;
    }
    const row = {
      code: code.trim().toUpperCase(),
      campaign: campaign.trim(),
      notes: notes.trim() || null,
      kind,
      percent_bps: kind === 'percent' ? Math.round(Number(percent) * 100) : null,
      flat_paise: kind === 'flat' ? Math.round(Number(flatRupees) * 100) : null,
      max_discount_paise: kind === 'percent' ? Math.round(Number(capRupees) * 100) : null,
      min_order_paise: Math.round(Number(minOrder) * 100),
      max_per_mobile: Number(perCustomer),
      applies_to: appliesTo,
      first_order_only: firstOrder,
      starts_at: dateToIso(starts),
      ends_at: dateToIso(ends),
      max_redemptions: maxRedemptions,
      status: (activate ? 'active' : 'draft') as 'active' | 'draft',
    };
    const rememberSaved = () => {
      setDetail((current) =>
        current
          ? {
              ...current,
              coupon: {
                ...current.coupon,
                ...row,
                min_order_paise: row.min_order_paise,
                max_per_mobile: row.max_per_mobile,
              },
              products: appliesTo === 'products' ? productIds : [],
            }
          : current,
      );
    };
    if (recordId) {
      const { error: updateError } = await supabase.from('coupons').update(row).eq('id', recordId);
      if (updateError) {
        const text =
          updateError.code === '23505'
            ? CODE_TAKEN_ERROR
            : plainStaffError(updateError.message, updateError.code);
        if (text === CODE_TAKEN_ERROR) {
          showCodeTaken();
          return;
        }
        setError(text);
        actionNote.fail(text);
        return;
      }
      const productError = await syncProducts(recordId);
      if (productError) {
        setError(productError);
        actionNote.fail(productError);
        return;
      }
      rememberSaved();
      const ok =
        mode === 'owner'
          ? `${limitText} Saved as a draft for the owner.`
          : activate
            ? 'Active'
            : 'Saved';
      setSaved(ok);
      actionNote.succeed(ok);
      return;
    }
    const { data, error: insertError } = await supabase
      .from('coupons')
      .insert(row)
      .select('id')
      .single();
    if (insertError || !data) {
      const text =
        insertError?.code === '23505'
          ? CODE_TAKEN_ERROR
          : plainStaffError(insertError?.message ?? 'Could not save', insertError?.code);
      if (text === CODE_TAKEN_ERROR) {
        showCodeTaken();
        return;
      }
      setError(text);
      actionNote.fail(text);
      return;
    }
    setCreatedId(data.id);
    const productError = await syncProducts(data.id);
    if (productError) {
      setError(productError);
      return;
    }
    window.location.hash = `#/admin/coupons/${data.id}`;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }

  async function setStatus(status: 'active' | 'paused' | 'ended') {
    if (!supabase || !recordId) return;
    if (status === 'active' && needsOwner && role !== 'owner' && role !== 'developer') {
      setError(limitText || 'The owner activates a discount this large');
      return;
    }
    const { error: updateError } = await supabase
      .from('coupons')
      .update({ status })
      .eq('id', recordId);
    if (updateError) {
      const text = plainStaffError(updateError.message, updateError.code);
      setError(text);
      actionNote.fail(text);
      return;
    }
    window.location.reload();
  }

  function toggleProduct(productId: string) {
    setProductIds((current) =>
      current.includes(productId)
        ? current.filter((item) => item !== productId)
        : [...current, productId],
    );
  }

  const link = code
    ? campaignLink({ code, page, source, campaign: utmCampaign || campaign || 'campaign' })
    : '';
  const summary = couponSummary({
    code,
    kind,
    percent,
    capRupees,
    flatRupees,
    uses,
    starts,
    ends: locked ? isoToDateInput(endsAt || detail?.coupon.ends_at || '') : ends,
    minOrder,
    perCustomer,
    appliesTo,
    productNames: pickedNames,
    firstOrder,
  });
  const savedNames =
    detail == null
      ? ''
      : detail.coupon.applies_to !== 'products'
        ? 'All products'
        : products
            .filter((item) => detail.products.includes(item.id))
            .map((item) => item.name)
            .join(', ') || 'Picked products';

  return (
    <AdminPage
      title={id ? code || 'Coupon' : 'New coupon'}
      pageKey="coupons"
      help="A live code can only change its end date or its use limit."
    >
      <a href="#/admin/coupons" className="mb-4 inline-block text-sm text-leaf">
        All codes
      </a>
      {error ? <p className="mb-3 text-sm text-chilli">{error}</p> : null}
      {saved ? <p className="mb-3 text-sm text-leaf">{saved}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Code"
          helpKey="coupons.code"
          role={role}
          required
          error={codeTaken || fieldErrors.code}
        >
          <input
            id={COUPON_FIELD_IDS.code}
            className={control}
            value={code}
            disabled={readOnly}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
        </Field>
        <Field
          label="Campaign"
          helpKey="coupons.campaign"
          role={role}
          required
          error={fieldErrors.campaign}
        >
          <input
            id={COUPON_FIELD_IDS.campaign}
            className={control}
            value={campaign}
            disabled={readOnly}
            onChange={(event) => setCampaign(event.target.value)}
          />
        </Field>
        <Field label="Kind" helpKey="coupons.kind" role={role} required error={fieldErrors.kind}>
          <select
            id={COUPON_FIELD_IDS.kind}
            className={control}
            value={kind}
            disabled={readOnly}
            onChange={(event) => setKind(event.target.value as 'percent' | 'flat')}
          >
            <option value="percent">Percent</option>
            <option value="flat">Flat rupees</option>
          </select>
        </Field>
        {kind === 'percent' ? (
          <>
            <Field
              label="Percent"
              helpKey="coupons.percent"
              role={role}
              required
              error={fieldErrors.percent}
            >
              <input
                id={COUPON_FIELD_IDS.percent}
                className={control}
                inputMode="decimal"
                value={percent}
                disabled={readOnly}
                onChange={(event) => setPercent(event.target.value)}
              />
            </Field>
            <Field
              label="Cap (Rs)"
              helpKey="coupons.cap"
              role={role}
              required
              error={fieldErrors.cap}
            >
              <input
                id={COUPON_FIELD_IDS.cap}
                className={control}
                inputMode="decimal"
                value={capRupees}
                disabled={readOnly}
                onChange={(event) => setCapRupees(event.target.value)}
              />
            </Field>
          </>
        ) : (
          <Field
            label="Flat amount (Rs)"
            helpKey="coupons.flat"
            role={role}
            required
            error={fieldErrors.flat}
          >
            <input
              id={COUPON_FIELD_IDS.flat}
              className={control}
              inputMode="decimal"
              value={flatRupees}
              disabled={readOnly}
              onChange={(event) => setFlatRupees(event.target.value)}
            />
          </Field>
        )}
        <Field label="Uses" helpKey="coupons.uses" role={role} required error={fieldErrors.uses}>
          <input
            id={COUPON_FIELD_IDS.uses}
            className={control}
            inputMode="numeric"
            value={uses}
            disabled={!canWrite}
            onChange={(event) => setUses(event.target.value)}
          />
        </Field>
        {locked ? (
          <Field label="Ends" helpKey="coupons.ends" role={role} error={fieldErrors.ends}>
            <input
              id={COUPON_FIELD_IDS.ends}
              type="datetime-local"
              className={control}
              value={endsAt}
              disabled={!canWrite}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </Field>
        ) : (
          <Field label="Days" helpKey="coupons.days" role={role} required error={fieldErrors.days}>
            <input
              id={COUPON_FIELD_IDS.days}
              className={control}
              inputMode="numeric"
              value={days}
              disabled={!canWrite}
              onChange={(event) => {
                const next = event.target.value;
                setDays(next);
                const count = Number(next);
                if (Number.isInteger(count)) setEnds(addDays(starts, count));
              }}
            />
          </Field>
        )}
        <Field label="Notes" helpKey="coupons.notes" role={role} className="sm:col-span-2">
          <input
            className={control}
            value={notes}
            disabled={readOnly}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </div>

      <details open className="mt-4 rounded-2xl border border-ink/10 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-ink">More rules</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field
            label="Minimum order (Rs)"
            helpKey="coupons.minOrder"
            role={role}
            error={fieldErrors.minOrder}
          >
            <input
              id={COUPON_FIELD_IDS.minOrder}
              className={control}
              inputMode="decimal"
              value={minOrder}
              disabled={readOnly}
              onChange={(event) => setMinOrder(event.target.value)}
            />
          </Field>
          <Field
            label="Uses per customer"
            helpKey="coupons.perCustomer"
            role={role}
            error={fieldErrors.perCustomer}
          >
            <input
              id={COUPON_FIELD_IDS.perCustomer}
              className={control}
              inputMode="numeric"
              value={perCustomer}
              disabled={readOnly}
              onChange={(event) => setPerCustomer(event.target.value)}
            />
          </Field>
          <Field label="Starts" helpKey="coupons.starts" role={role}>
            <input
              type="date"
              className={control}
              value={starts}
              disabled={readOnly}
              onChange={(event) => {
                const next = event.target.value;
                setStarts(next);
                const count = Number(days);
                if (next && Number.isInteger(count)) setEnds(addDays(next, count));
              }}
            />
          </Field>
          {locked ? null : (
            <Field label="Ends" helpKey="coupons.ends" role={role}>
              <input
                type="date"
                className={control}
                value={ends}
                disabled={!canWrite}
                onChange={(event) => {
                  const next = event.target.value;
                  setEnds(next);
                  if (starts && next) setDays(String(daysBetween(starts, next)));
                }}
              />
            </Field>
          )}
          <Field
            label="Applies to"
            helpKey="coupons.products"
            role={role}
            className="sm:col-span-2"
          >
            <select
              className={control}
              value={appliesTo}
              disabled={readOnly}
              onChange={(event) => setAppliesTo(event.target.value as 'all' | 'products')}
            >
              <option value="all">All products</option>
              <option value="products">Pick products</option>
            </select>
          </Field>
          {appliesTo === 'products' ? (
            <fieldset className="grid gap-2 sm:col-span-2" disabled={readOnly}>
              <legend className="text-sm text-ink">Products</legend>
              {products.length === 0 ? (
                <p className="text-sm text-ink-60">Published products show here once they load.</p>
              ) : null}
              {products.map((product) => (
                <label key={product.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={productIds.includes(product.id)}
                    onChange={() => toggleProduct(product.id)}
                  />
                  {product.name}
                </label>
              ))}
            </fieldset>
          ) : null}
          <Field label="First order only" helpKey="coupons.firstOrder" role={role}>
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={firstOrder}
              disabled={readOnly}
              onChange={(event) => setFirstOrder(event.target.checked)}
            />
          </Field>
        </div>
      </details>

      <p className="mt-4 rounded-2xl bg-sand px-4 py-3 text-sm text-ink" aria-live="polite">
        {summary}
      </p>

      {detail ? (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-ink-60">Minimum order</dt>
            <dd>Rs {rupees(detail.coupon.min_order_paise ?? 0)}</dd>
          </div>
          <div>
            <dt className="text-ink-60">Uses per customer</dt>
            <dd>{detail.coupon.max_per_mobile}</dd>
          </div>
          <div>
            <dt className="text-ink-60">Applies to</dt>
            <dd>{savedNames}</dd>
          </div>
          <div>
            <dt className="text-ink-60">First order only</dt>
            <dd>{detail.coupon.first_order_only ? 'Yes' : 'No'}</dd>
          </div>
        </dl>
      ) : null}

      <div className="mt-4">
        <div className="flex items-center gap-1">
          <span className="text-sm font-semibold text-ink">Status</span>
          <InfoTip helpKey="coupons.status" role={role} />
        </div>
        <FieldHint helpKey="coupons.status" role={role} />
        {limitText ? <p className="mt-2 text-sm text-ink">{limitText}</p> : null}
        {problemCount > 0 ? (
          <p className="mt-3 text-sm text-chilli" role="alert">
            {couponFixSummary(problemCount)}
          </p>
        ) : null}
        {canWrite ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {!locked ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  loading={busy === 'draft'}
                  disabled={Boolean(busy)}
                  onClick={() => void run('draft', () => save('draft'))}
                >
                  {busy === 'draft' ? 'Saving...' : 'Save draft'}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  loading={busy === 'activate'}
                  disabled={Boolean(busy)}
                  onClick={() => void run('activate', () => save(sendToOwner ? 'owner' : 'activate'))}
                >
                  {busy === 'activate' ? 'Saving...' : sendToOwner ? 'Send to owner' : 'Activate'}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="primary"
                loading={busy === 'draft'}
                disabled={Boolean(busy)}
                onClick={() => void run('draft', () => save('draft'))}
              >
                {busy === 'draft' ? 'Saving...' : 'Save end date and uses'}
              </Button>
            )}
            {detail?.coupon.status === 'active' ? (
              <Button
                type="button"
                variant="secondary"
                loading={busy === 'paused'}
                disabled={Boolean(busy)}
                onClick={() => void run('paused', () => setStatus('paused'))}
              >
                {busy === 'paused' ? 'Saving...' : 'Pause'}
              </Button>
            ) : null}
            {detail?.coupon.status === 'paused' ? (
              <Button
                type="button"
                variant="secondary"
                loading={busy === 'active'}
                disabled={Boolean(busy)}
                onClick={() => void run('active', () => setStatus('active'))}
              >
                {busy === 'active' ? 'Saving...' : 'Resume'}
              </Button>
            ) : null}
            {detail && detail.coupon.status !== 'ended' ? (
              <Button
                type="button"
                variant="secondary"
                loading={busy === 'ended'}
                disabled={Boolean(busy)}
                onClick={() => void run('ended', () => setStatus('ended'))}
              >
                {busy === 'ended' ? 'Saving...' : 'End'}
              </Button>
            ) : null}
            <ActionNote text={actionNote.text} tone={actionNote.tone} />
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink-60">
            You can read codes. Creating one needs marketing or the owner.
          </p>
        )}
      </div>

      <div className="mt-8 rounded-2xl border border-ink/10 p-4">
        <h2 className="font-heading text-sm font-bold uppercase">Campaign link</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Page" helpKey="coupons.page" role={role}>
            <select
              className={control}
              value={page}
              onChange={(event) => setPage(event.target.value)}
            >
              <option value="home">Home</option>
              {products.map((product) => (
                <option key={product.id} value={product.slug}>
                  {product.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Source" helpKey="coupons.source" role={role}>
            <select
              className={control}
              value={source}
              onChange={(event) => setSource(event.target.value as CampaignSource)}
            >
              {CAMPAIGN_SOURCES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Campaign name" helpKey="coupons.linkCampaign" role={role}>
            <input
              className={control}
              value={utmCampaign}
              onChange={(event) => setUtmCampaign(event.target.value)}
            />
          </Field>
        </div>
        <p className="mt-3 break-all text-sm">{link || 'Add a code to build the link.'}</p>
        <Button
          type="button"
          variant="secondary"
          className="mt-2"
          disabled={!link}
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>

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
