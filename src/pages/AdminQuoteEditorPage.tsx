import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, Field, StatusBadge } from '../components/admin/ui/primitives';
import { ActionNote, useActionNote, useBusyLock } from '../components/admin/ui/ActionFeedback';
import {
  approvalReasonSentence,
  ORG_TYPE_OPTIONS,
  placeOfSupplySentence,
} from '../content/adminLabels';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise } from '../lib/format';
import { GSTIN_STATE, INDIAN_STATES } from '../lib/indianStates';
import { gstSplit, inclFromExclPaise, paiseFromRupeeInput, rupeesInputFromPaise, taxablePaise, amountInWords } from '../lib/quoteMoney';
import { CustomerTypeChip } from '../components/admin/CustomerTypeChip';
import { callQuoteDesk, deskFailure, SIGN_IN_CHECK_FAILED } from '../lib/quoteDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Line = {
  kind: 'catalogue' | 'custom_goods' | 'service' | 'transport';
  variant_id: string;
  description: string;
  hsn_sac_code: string;
  gst_rate_bps: number;
  qty: number;
  unit_price_incl_paise: number;
  list_unit_price_incl_paise: number | null;
  price_excl: boolean;
};

type Variant = {
  id: string;
  sku: string;
  product_id: string;
  price_paise: number | null;
  stock_qty: number;
  gst_rate_bps: number | null;
  hsn_code: string | null;
  is_default?: boolean;
  variant_label?: string | null;
  product_name?: string;
};

function variantProductName(variant: Variant | undefined): string {
  if (!variant) return '';
  const name = variant.product_name?.trim() || '';
  const label = variant.variant_label?.trim() || '';
  if (name && label) return `${name} · ${label}`;
  return name || label;
}
type FieldErrors = Partial<
  Record<'orgName' | 'state' | 'siteLine' | 'siteCity' | 'siteState' | 'sitePin' | 'lines', string>
>;
type Tone = 'error' | 'success';

const emptyLine = (): Line => ({
  kind: 'catalogue',
  variant_id: '',
  description: '',
  hsn_sac_code: '',
  gst_rate_bps: 1800,
  qty: 1,
  unit_price_incl_paise: 0,
  list_unit_price_incl_paise: null,
  price_excl: false,
});

function lineReady(line: Line): boolean {
  if (line.qty < 1) return false;
  if (line.kind === 'catalogue') return Boolean(line.variant_id);
  return Boolean(line.description.trim());
}

function focusField(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView({ block: 'center' });
  if (el instanceof HTMLElement) el.focus();
}

function Status({
  message,
  tone,
  className = '',
}: {
  message: string;
  tone: Tone;
  className?: string;
}) {
  if (!message) return null;
  return (
    <p
      role="status"
      aria-live="polite"
      className={`text-sm ${tone === 'error' ? 'text-chilli' : 'text-leaf'} ${className}`}
    >
      {message}
    </p>
  );
}

function fieldClass(invalid: boolean): string {
  return `mt-1 w-full rounded-xl border px-3 py-2 ${invalid ? 'border-chilli' : ''}`;
}

export function AdminQuoteEditorPage({ quoteNo }: { quoteNo?: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const leadId = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('lead');
  const orgParam = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('org');
  const contactParam = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('contact');
  const productParam = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('product');
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState('fpo');
  const [state, setState] = useState('');
  const [gstin, setGstin] = useState('');
  const [orgId, setOrgId] = useState('');
  const [contactId, setContactId] = useState('');
  const [siteState, setSiteState] = useState('');
  const [siteLine, setSiteLine] = useState('');
  const [siteCity, setSiteCity] = useState('');
  const [sitePin, setSitePin] = useState('');
  const [siteId, setSiteId] = useState('');
  const [useBillTo, setUseBillTo] = useState(false);
  const [pan, setPan] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('advance_balance');
  const [advancePercent, setAdvancePercent] = useState(50);
  const [netDays, setNetDays] = useState('');
  const [dispatchAfter, setDispatchAfter] = useState('full_payment');
  const [validityDays, setValidityDays] = useState(15);
  const [deliveryTerms, setDeliveryTerms] = useState('');
  const [terms, setTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [discountBand, setDiscountBand] = useState(1000);
  const [versions, setVersions] = useState<{ version: number; status: string }[]>([]);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [dealerPrices, setDealerPrices] = useState<
    Record<string, { pricePaise: number; tierName: string }>
  >({});
  const [variants, setVariants] = useState<Variant[]>([]);
  const [quoteId, setQuoteId] = useState('');
  const [status, setStatus] = useState('draft');
  const [token, setToken] = useState('');
  const [reasons, setReasons] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<Tone>('error');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const lock = useBusyLock();
  const busy = lock.busy;
  const [place, setPlace] = useState('');
  const [placeRule, setPlaceRule] = useState('ship_to');
  const [reviewAbove, setReviewAbove] = useState(50_000_000);
  const [contactLabel, setContactLabel] = useState('');
  const [contactSegment, setContactSegment] = useState('');
  const role = session.status === 'ready' ? session.role : '';
  const actionNote = useActionNote();

  function notice(text: string, next: Tone) {
    setMessage(text);
    setTone(next);
    if (next === 'error') actionNote.fail(text);
    else actionNote.succeed(text);
  }

  function chooseOrgState(next: string) {
    setState(next);
    setSiteState((current) => current || next);
  }

  useEffect(() => {
    if (!supabase || !orgId) {
      setDealerPrices({});
      return;
    }
    if (typeof supabase.rpc !== 'function') return;
    supabase.rpc('dealer_quote_prices', { p_org: orgId }).then(({ data }) => {
      const next: Record<string, { pricePaise: number; tierName: string }> = {};
      const rows = Array.isArray(data)
        ? (data as Array<{ variant_id?: string; price_paise?: number | null; tier_name?: string }>)
        : [];
      for (const row of rows) {
        if (row.variant_id && row.price_paise != null && row.tier_name)
          next[row.variant_id] = { pricePaise: row.price_paise, tierName: row.tier_name };
      }
      setDealerPrices(next);
    });
  }, [orgId]);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('product_variants')
      .select('id, sku, product_id, price_paise, stock_qty, gst_rate_bps, hsn_code, is_default, variant_label, products(name)')
      .is('archived_at', null)
      .then(({ data }) => {
        const next = ((data ?? []) as Array<Variant & { products?: { name?: string } | null }>).map((row) => ({
          ...row,
          product_name: row.products?.name ?? '',
        }));
        setVariants(next);
        if (productParam && (!quoteNo || quoteNo === 'new')) {
          const variant = next.find((item) => item.product_id === productParam && item.is_default) ?? next.find((item) => item.product_id === productParam);
          if (variant?.price_paise) {
            setLines((current) =>
              current.map((line, index) =>
                index === 0
                  ? {
                      ...line,
                      variant_id: variant.id,
                      unit_price_incl_paise: variant.price_paise ?? 0,
                      list_unit_price_incl_paise: variant.price_paise,
                      gst_rate_bps: variant.gst_rate_bps ?? 1800,
                      hsn_sac_code: variant.hsn_code ?? '',
                      description: variantProductName(variant),
                    }
                  : line,
              ),
            );
          }
        }
      });
    supabase
      .from('shop_settings')
      .select(
        'quote_discount_band_bps, quote_validity_days, quote_default_terms, quote_default_advance_bps, quote_owner_review_above_paise',
      )
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setDiscountBand(data.quote_discount_band_bps);
        setValidityDays(data.quote_validity_days);
        setAdvancePercent(Math.round(data.quote_default_advance_bps / 100));
        setTerms((current) => current || data.quote_default_terms || '');
        if (data.quote_owner_review_above_paise) setReviewAbove(data.quote_owner_review_above_paise);
      });
    if (orgParam && (!quoteNo || quoteNo === 'new')) {
      supabase
        .from('organisations')
        .select('id, name, type, state, gstin')
        .eq('id', orgParam)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) return;
          setOrgId(data.id);
          setOrgName(data.name);
          setOrgType(data.type);
          setState(data.state);
          setSiteState((current) => current || data.state);
          setGstin(data.gstin ?? '');
        });
      supabase
        .from('organisation_contacts')
        .select('contact_id')
        .eq('organisation_id', orgParam)
        .eq('is_primary', true)
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.contact_id) setContactId(data.contact_id);
        });
      supabase
        .from('organisation_sites')
        .select('id, ship_line1, city, state, pincode')
        .eq('organisation_id', orgParam)
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) return;
          setSiteId(data.id);
          setSiteLine(data.ship_line1 ?? '');
          setSiteCity(data.city ?? '');
          setSiteState(data.state ?? '');
          setSitePin(data.pincode ?? '');
        });
    }
    if (contactParam && (!quoteNo || quoteNo === 'new')) setContactId(contactParam);
    if (leadId) {
      supabase
        .from('leads')
        .select('id, contact_id, organisation, state, quantity, product_id')
        .eq('id', leadId)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) return;
          setContactId(data.contact_id);
          setOrgName(data.organisation ?? '');
          if (data.state) {
            setState(data.state);
            setSiteState((current) => current || data.state);
          }
          setLines((current) =>
            current.map((line, index) =>
              index === 0 ? { ...line, qty: data.quantity ?? 1 } : line,
            ),
          );
        });
    }
    if (quoteNo && quoteNo !== 'new') {
      supabase
        .from('quotes')
        .select(
          'id, status, public_token, organisation_id, contact_id, site_id, place_of_supply_state_code, place_of_supply_rule, approval_reasons, version, payment_terms, advance_bps, net_days, dispatch_after, valid_until, delivery_terms, terms, internal_notes',
        )
        .eq('quote_no', quoteNo)
        .order('version', { ascending: false })
        .then(async ({ data: all }) => {
          const rows = all ?? [];
          setVersions(rows.map((row) => ({ version: row.version, status: row.status })));
          const wanted = Number(
            new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('version'),
          );
          const data = rows.find((row) => row.version === wanted) ?? rows[0];
          if (!data || !supabase) return;
          setQuoteId(data.id);
          setStatus(data.status);
          setToken(data.public_token);
          setOrgId(data.organisation_id);
          setContactId(data.contact_id);
          setSiteId(data.site_id ?? '');
          setPlace(data.place_of_supply_state_code);
          setPlaceRule(data.place_of_supply_rule);
          setUseBillTo(data.place_of_supply_rule === 'bill_to');
          setReasons(data.approval_reasons ?? []);
          setPaymentTerms(data.payment_terms);
          setAdvancePercent(Math.round(data.advance_bps / 100));
          setNetDays(data.net_days == null ? '' : String(data.net_days));
          setDispatchAfter(data.dispatch_after);
          setDeliveryTerms(data.delivery_terms ?? '');
          setTerms(data.terms ?? '');
          setNotes(data.internal_notes ?? '');
          const { data: org } = await supabase
            .from('organisations')
            .select('name, type, state, gstin')
            .eq('id', data.organisation_id)
            .maybeSingle();
          if (org) {
            setOrgName(org.name);
            setOrgType(org.type);
            setState(org.state);
            setGstin(org.gstin ?? '');
          }
          const { data: savedLines } = await supabase
            .from('quote_lines')
            .select(
              'kind, variant_id, description, hsn_sac_code, gst_rate_bps, qty, unit_price_incl_paise, list_unit_price_incl_paise',
            )
            .eq('quote_id', data.id)
            .order('position');
          if (savedLines && savedLines.length > 0) {
            setLines(
              savedLines.map((line) => ({
                ...line,
                kind: line.kind as Line['kind'],
                variant_id: line.variant_id ?? '',
                price_excl: false,
              })),
            );
          }
        });
    }
  }, [session.status, leadId, orgParam, contactParam, productParam, quoteNo]);

  useEffect(() => {
    if (!supabase || !contactId) {
      setContactLabel('');
      setContactSegment('');
      return;
    }
    supabase
      .from('contacts')
      .select('name, mobile_e164, segment')
      .eq('id', contactId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) {
          setContactLabel('Contact on file');
          setContactSegment('');
          return;
        }
        setContactLabel([data.name, data.mobile_e164].filter(Boolean).join(' · ') || 'Contact on file');
        setContactSegment(data.segment ?? '');
      });
  }, [contactId]);

  const totals = useMemo(() => {
    const rows = lines.map((line) => {
      const unit = line.price_excl
        ? inclFromExclPaise(line.unit_price_incl_paise, line.gst_rate_bps)
        : line.unit_price_incl_paise;
      const total = unit * line.qty;
      const taxable = taxablePaise(total, line.gst_rate_bps);
      return { total, gst: total - taxable };
    });
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const gst = rows.reduce((sum, row) => sum + row.gst, 0);
    return { total, ...gstSplit(gst, place || '36') };
  }, [lines, place]);

  async function run(id: string, work: () => Promise<void>) {
    await lock.run(id, async () => {
      try {
        await work();
      } catch {
        notice(SIGN_IN_CHECK_FAILED, 'error');
      }
    });
  }

  async function persistOrganisation(): Promise<string | null> {
    const organisation = await callQuoteDesk({
      action: 'upsert_organisation',
      organisation: { id: orgId || undefined, name: orgName, type: orgType, state, gstin },
    });
    if (!organisation.ok) {
      notice(deskFailure(organisation.error), 'error');
      return null;
    }
    const nextOrg = String(organisation.result ?? orgId);
    setOrgId(nextOrg);
    if (contactId) {
      const linked = await callQuoteDesk({
        action: 'link_contact',
        organisation_id: nextOrg,
        contact_id: contactId,
        primary: true,
      });
      if (!linked.ok) {
        notice(deskFailure(linked.error), 'error');
        return null;
      }
    }
    return nextOrg;
  }

  async function saveOrganisation() {
    const errors: FieldErrors = {};
    if (!orgName.trim()) errors.orgName = 'Add the organisation name.';
    if (!state) errors.state = 'Choose a state.';
    setFieldErrors(errors);
    if (errors.orgName || errors.state) {
      notice(errors.orgName || errors.state || '', 'error');
      focusField(errors.orgName ? 'quote-org-name' : 'quote-org-state');
      return;
    }
    const saved = await persistOrganisation();
    if (saved) notice('Organisation saved', 'success');
  }

  async function save() {
    const errors: FieldErrors = {};
    if (!orgName.trim()) errors.orgName = 'Add the organisation name.';
    if (!state) errors.state = 'Choose a state.';
    if (!siteLine.trim()) errors.siteLine = 'Add the street.';
    if (!siteCity.trim()) errors.siteCity = 'Add the city.';
    if (!siteState) errors.siteState = 'Choose a state.';
    if (!sitePin.trim()) errors.sitePin = 'Add the PIN.';
    if (!lines.some(lineReady)) errors.lines = 'Add at least one line.';
    setFieldErrors(errors);
    if (errors.siteLine || errors.siteCity || errors.siteState || errors.sitePin) {
      notice('Add a delivery address before saving the quotation.', 'error');
      focusField(
        errors.siteLine
          ? 'quote-site-line'
          : errors.siteCity
            ? 'quote-site-city'
            : errors.siteState
              ? 'quote-site-state'
              : 'quote-site-pin',
      );
      return;
    }
    if (errors.lines) {
      notice('Add at least one line.', 'error');
      focusField('quote-lines');
      return;
    }
    if (errors.orgName || errors.state) {
      notice(errors.orgName || errors.state || '', 'error');
      focusField(errors.orgName ? 'quote-org-name' : 'quote-org-state');
      return;
    }
    const nextOrg = orgId || (await persistOrganisation());
    if (!nextOrg) return;
    const site = await callQuoteDesk({
      action: 'upsert_site',
      site: {
        id: siteId || undefined,
        organisation_id: nextOrg,
        label: 'Delivery',
        ship_line1: siteLine,
        city: siteCity,
        state: siteState,
        pincode: sitePin,
      },
    });
    if (!site.ok) return notice(deskFailure(site.error), 'error');
    const nextSite = String(site.result ?? siteId);
    setSiteId(nextSite);
    const saved = await callQuoteDesk({
      action: 'save',
      quote: {
        id: quoteId || undefined,
        organisation_id: nextOrg,
        contact_id: contactId,
        site_id: nextSite || undefined,
        lead_id: leadId || undefined,
        use_bill_to: useBillTo,
        payment_terms: paymentTerms,
        advance_bps: advancePercent * 100,
        net_days: netDays ? Number(netDays) : undefined,
        dispatch_after: dispatchAfter,
        valid_until: new Date(Date.now() + validityDays * 86_400_000).toISOString().slice(0, 10),
        delivery_terms: deliveryTerms,
        terms,
        internal_notes: notes,
        lines: lines.filter(lineReady).map((line) => ({
          kind: line.kind,
          variant_id: line.variant_id || undefined,
          description: line.description,
          hsn_sac_code: line.hsn_sac_code,
          gst_rate_bps: line.gst_rate_bps,
          qty: line.qty,
          unit_price_incl_paise: line.price_excl
            ? inclFromExclPaise(line.unit_price_incl_paise, line.gst_rate_bps)
            : line.unit_price_incl_paise,
        })),
      },
    });
    if (!saved.ok) return notice(deskFailure(saved.error), 'error');
    setQuoteId(String(saved.result ?? quoteId));
    notice('Saved', 'success');
    if (!quoteNo || quoteNo === 'new') window.location.hash = '#/admin/quotes';
  }

  async function act(action: string, extra: Record<string, unknown> = {}) {
    const result = await callQuoteDesk({ action, id: quoteId, ...extra });
    if (!result.ok) {
      notice(deskFailure(result.error), 'error');
      return;
    }
    notice(action === 'send' ? 'Quote sent' : 'Saved', 'success');
    window.location.reload();
  }

  function busyLabel(id: string, idle: string, sending = false): string {
    if (busy !== id) return idle;
    return sending ? 'Sending...' : 'Saving...';
  }

  return (
    <AdminLayout>
      <AdminPage
        title={quoteNo && quoteNo !== 'new' ? quoteNo : 'New quotation'}
        pageKey="quotes"
        help="Prices include tax. Goods and services stay on separate quotations."
      >
        <Status message={message} tone={tone} className="mb-3" />
        {reasons.length > 0 && (
          <p className="mb-3 rounded-xl bg-marigold/20 p-3 text-sm">
            Needs owner approval:{' '}
            {reasons
              .map((code) => approvalReasonSentence(code, discountBand, reviewAbove))
              .join(' ')}
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            Organisation
            <input
              id="quote-org-name"
              aria-invalid={Boolean(fieldErrors.orgName)}
              className={fieldClass(Boolean(fieldErrors.orgName))}
              value={orgName}
              onChange={(event) => setOrgName(event.target.value)}
            />
            {fieldErrors.orgName && (
              <span className="mt-1 block text-xs text-chilli">{fieldErrors.orgName}</span>
            )}
          </label>
          <label className="text-sm">
            Type
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={orgType}
              onChange={(event) => setOrgType(event.target.value)}
            >
              {ORG_TYPE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            State
            <select
              id="quote-org-state"
              aria-invalid={Boolean(fieldErrors.state)}
              className={fieldClass(Boolean(fieldErrors.state))}
              value={state}
              onChange={(event) => chooseOrgState(event.target.value)}
            >
              <option value="">Choose a state</option>
              {INDIAN_STATES.map((item) => (
                <option key={item.code} value={item.name}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
            {fieldErrors.state && (
              <span className="mt-1 block text-xs text-chilli">{fieldErrors.state}</span>
            )}
          </label>
          <label className="text-sm">
            GSTIN
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={gstin}
              onChange={(event) => {
                const next = event.target.value
                  .toUpperCase()
                  .replace(/[^0-9A-Z]/g, '')
                  .slice(0, 15);
                setGstin(next);
                const named = GSTIN_STATE[next.slice(0, 2)];
                if (named) chooseOrgState(named);
                if (next.length >= 12) setPan(next.slice(2, 12));
              }}
            />
          </label>
          {pan && <p className="text-sm">PAN {pan}</p>}
          <label className="text-sm">
            Contact
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={contactLabel}
              readOnly
            />
          </label>
          {contactLabel ? <CustomerTypeChip segment={contactSegment} /> : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            loading={busy === 'save-org'}
            disabled={Boolean(busy)}
            onClick={() => void run('save-org', saveOrganisation)}
          >
            {busyLabel('save-org', 'Save organisation')}
          </Button>
          {busy !== 'save-org' ? <ActionNote text={actionNote.text} tone={actionNote.tone} /> : null}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            Ship-to state
            <select
              id="quote-site-state"
              aria-invalid={Boolean(fieldErrors.siteState)}
              className={fieldClass(Boolean(fieldErrors.siteState))}
              value={siteState}
              onChange={(event) => setSiteState(event.target.value)}
            >
              <option value="">Choose a state</option>
              {INDIAN_STATES.map((item) => (
                <option key={item.code} value={item.name}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
            {fieldErrors.siteState && (
              <span className="mt-1 block text-xs text-chilli">{fieldErrors.siteState}</span>
            )}
          </label>
          <label className="text-sm">
            Ship-to address
            <input
              id="quote-site-line"
              aria-invalid={Boolean(fieldErrors.siteLine)}
              className={fieldClass(Boolean(fieldErrors.siteLine))}
              value={siteLine}
              onChange={(event) => setSiteLine(event.target.value)}
            />
            {fieldErrors.siteLine && (
              <span className="mt-1 block text-xs text-chilli">{fieldErrors.siteLine}</span>
            )}
          </label>
          <label className="text-sm">
            Ship-to city
            <input
              id="quote-site-city"
              aria-invalid={Boolean(fieldErrors.siteCity)}
              className={fieldClass(Boolean(fieldErrors.siteCity))}
              value={siteCity}
              onChange={(event) => setSiteCity(event.target.value)}
            />
            {fieldErrors.siteCity && (
              <span className="mt-1 block text-xs text-chilli">{fieldErrors.siteCity}</span>
            )}
          </label>
          <label className="text-sm">
            Ship-to PIN
            <input
              id="quote-site-pin"
              aria-invalid={Boolean(fieldErrors.sitePin)}
              className={fieldClass(Boolean(fieldErrors.sitePin))}
              value={sitePin}
              onChange={(event) => setSitePin(event.target.value)}
            />
            {fieldErrors.sitePin && (
              <span className="mt-1 block text-xs text-chilli">{fieldErrors.sitePin}</span>
            )}
          </label>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            Payment terms
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={paymentTerms}
              onChange={(event) => setPaymentTerms(event.target.value)}
            >
              <option value="advance_balance">Advance and balance</option>
              <option value="full_advance">Full advance</option>
              <option value="net">Net</option>
            </select>
          </label>
          <Field label="Advance %" helpKey="quotes.advance">
            <input
              type="number"
              className="w-full rounded-xl border px-3 py-2"
              value={advancePercent}
              onChange={(event) => setAdvancePercent(Number(event.target.value))}
            />
          </Field>
          <label className="text-sm">
            Balance days
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={netDays}
              onChange={(event) => setNetDays(event.target.value)}
            />
          </label>
          <label className="text-sm">
            Dispatch after
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={dispatchAfter}
              onChange={(event) => setDispatchAfter(event.target.value)}
            >
              <option value="full_payment">Full payment</option>
              <option value="advance">Advance</option>
            </select>
          </label>
          <Field label="Valid for days" helpKey="quotes.validity">
            <input
              type="number"
              className="w-full rounded-xl border px-3 py-2"
              value={validityDays}
              onChange={(event) => setValidityDays(Number(event.target.value))}
            />
          </Field>
          <label className="text-sm">
            Delivery terms
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2"
              value={deliveryTerms}
              onChange={(event) => setDeliveryTerms(event.target.value)}
            />
          </label>
          <label className="text-sm md:col-span-2">
            Terms
            <textarea
              className="mt-1 w-full rounded-xl border px-3 py-2"
              rows={3}
              value={terms}
              onChange={(event) => setTerms(event.target.value)}
            />
          </label>
          <label className="text-sm md:col-span-2">
            Internal notes
            <textarea
              className="mt-1 w-full rounded-xl border px-3 py-2"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </div>
        {versions.length > 1 && (
          <p className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            {versions.map((item) => (
              <a
                key={item.version}
                className="inline-flex items-center gap-2 underline"
                href={`/#/admin/quotes/${quoteNo}?version=${item.version}`}
              >
                v{item.version} <StatusBadge code={item.status} />
              </a>
            ))}
          </p>
        )}
        <div className="mt-3 flex items-start gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={useBillTo}
              onChange={(event) => setUseBillTo(event.target.checked)}
            />
            Bill-to / ship-to: use the organisation state when it differs from the delivery site
          </label>
          <InfoTip helpKey="quotes.place" />
        </div>
        {place ? (
          <p className="mt-2 text-sm">{placeOfSupplySentence(place, useBillTo ? 'bill_to' : placeRule)}</p>
        ) : null}
        <div
          id="quote-lines"
          className={`mt-4 space-y-3 ${fieldErrors.lines ? 'rounded-2xl border border-chilli p-3' : ''}`}
        >
          {lines.map((line, index) => (
            <div
              key={index}
              className="grid min-w-0 gap-2 rounded-2xl border border-ink/8 bg-white p-3 shadow-sm md:grid-cols-6 [&>*]:min-w-0 [&>*]:w-full"
            >
              <select
                value={line.kind}
                onChange={(event) =>
                  setLines(
                    lines.map((item, i) =>
                      i === index ? { ...item, kind: event.target.value as Line['kind'] } : item,
                    ),
                  )
                }
              >
                <option value="catalogue">Catalogue</option>
                <option value="custom_goods">Custom goods</option>
                <option value="service">Service</option>
                <option value="transport">Transport</option>
              </select>
              {line.kind === 'catalogue' ? (
                <select
                  value={line.variant_id}
                  onChange={(event) => {
                    const variant = variants.find((item) => item.id === event.target.value);
                    const dealer = dealerPrices[event.target.value];
                    const price = dealer?.pricePaise ?? variant?.price_paise ?? 0;
                    setLines(
                      lines.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              variant_id: event.target.value,
                              unit_price_incl_paise: price,
                              list_unit_price_incl_paise: price,
                              gst_rate_bps: variant?.gst_rate_bps ?? 1800,
                              hsn_sac_code: variant?.hsn_code ?? '',
                              description: variantProductName(variant),
                            }
                          : item,
                      ),
                    );
                  }}
                >
                  <option value="">Product</option>
                  {variants.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variantProductName(variant) || 'Product'} ·{' '}
                      {formatInrFromPaise(variant.price_paise ?? 0)}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  placeholder="Description"
                  value={line.description}
                  onChange={(event) =>
                    setLines(
                      lines.map((item, i) =>
                        i === index ? { ...item, description: event.target.value } : item,
                      ),
                    )
                  }
                />
              )}
              <input
                placeholder="HSN or SAC"
                value={line.hsn_sac_code}
                onChange={(event) =>
                  setLines(
                    lines.map((item, i) =>
                      i === index ? { ...item, hsn_sac_code: event.target.value } : item,
                    ),
                  )
                }
              />
              <input
                type="number"
                placeholder="Qty"
                value={line.qty}
                onChange={(event) =>
                  setLines(
                    lines.map((item, i) =>
                      i === index ? { ...item, qty: Number(event.target.value) } : item,
                    ),
                  )
                }
              />
              <input
                type="number"
                step="0.01"
                min="0"
                aria-label={line.price_excl ? 'Price in rupees before GST' : 'Price in rupees including GST'}
                placeholder={line.price_excl ? 'Price in rupees before GST' : 'Price in rupees including GST'}
                value={rupeesInputFromPaise(line.unit_price_incl_paise)}
                onChange={(event) =>
                  setLines(
                    lines.map((item, i) =>
                      i === index
                        ? { ...item, unit_price_incl_paise: paiseFromRupeeInput(event.target.value) }
                        : item,
                    ),
                  )
                }
              />
              {line.kind === 'catalogue' && line.variant_id ? (
                <p className="text-sm font-semibold md:col-span-6">
                  {variantProductName(variants.find((item) => item.id === line.variant_id)) || 'Product'}
                  {' · '}
                  {formatInrFromPaise(line.unit_price_incl_paise)}
                </p>
              ) : null}
              <label className="text-xs">
                <input
                  type="checkbox"
                  checked={line.price_excl}
                  onChange={(event) =>
                    setLines(
                      lines.map((item, i) =>
                        i === index ? { ...item, price_excl: event.target.checked } : item,
                      ),
                    )
                  }
                />{' '}
                Ex-GST
              </label>
              <div className="text-xs">
                <span className="inline-flex items-center gap-1">
                  Discount %
                  <InfoTip helpKey="quotes.discount" />
                </span>
                <input
                  aria-label="Discount percent"
                  type="number"
                  className="mt-1 w-full rounded-xl border px-2 py-1"
                  value={
                    line.list_unit_price_incl_paise
                      ? Math.floor(
                          ((line.list_unit_price_incl_paise - line.unit_price_incl_paise) * 100) /
                            line.list_unit_price_incl_paise,
                        )
                      : 0
                  }
                  onChange={(event) => {
                    const list = line.list_unit_price_incl_paise || line.unit_price_incl_paise;
                    const percent = Number(event.target.value);
                    const next = Math.max(0, Math.round((list * (100 - percent)) / 100));
                    setLines(
                      lines.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              list_unit_price_incl_paise: list,
                              unit_price_incl_paise: next,
                            }
                          : item,
                      ),
                    );
                  }}
                />
                {line.list_unit_price_incl_paise ? (
                  <span>
                    {dealerPrices[line.variant_id]
                      ? `Dealer price (${dealerPrices[line.variant_id].tierName})`
                      : 'List'}{' '}
                    {formatInrFromPaise(line.list_unit_price_incl_paise)}
                    {((line.list_unit_price_incl_paise - line.unit_price_incl_paise) * 10000) /
                      line.list_unit_price_incl_paise >
                    discountBand
                      ? ' · over the approval band'
                      : ''}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setLines([...lines, emptyLine()])}
          >
            Add line
          </Button>
          {fieldErrors.lines && <p className="text-xs text-chilli">{fieldErrors.lines}</p>}
        </div>
        <p className="mt-4 text-sm">
          Total {formatInrFromPaise(totals.total)}.{' '}
          {place === '36' || !place
            ? `CGST ${formatInrFromPaise(totals.cgst)} · SGST ${formatInrFromPaise(totals.sgst)}`
            : `IGST ${formatInrFromPaise(totals.igst)}`}
          . {amountInWords(totals.total)}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span>Sending</span>
          <InfoTip helpKey="quotes.send" />
          <span>Revise</span>
          <InfoTip helpKey="quotes.revise" />
        </div>
        <div
          data-testid="quote-actions"
          className="sticky bottom-16 z-10 mt-6 flex flex-wrap items-center gap-2 border-t border-ink/8 bg-white px-2 py-3 md:bottom-0"
        >
          <Button
            type="button"
            variant="primary"
            loading={busy === 'save'}
            disabled={Boolean(busy)}
            onClick={() => void run('save', save)}
          >
            {busyLabel('save', 'Save')}
          </Button>
          {quoteId && status === 'draft' && (
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'submit'}
              disabled={Boolean(busy)}
              onClick={() => void run('submit', () => act('submit'))}
            >
              {busyLabel('submit', 'Submit', true)}
            </Button>
          )}
          {quoteId && status === 'pending_approval' && role === 'owner' && (
            <Button
              type="button"
              variant="primary"
              loading={busy === 'approve'}
              disabled={Boolean(busy)}
              onClick={() => void run('approve', () => act('approve'))}
            >
              {busyLabel('approve', 'Approve')}
            </Button>
          )}
          {quoteId && status === 'pending_approval' && role === 'owner' && (
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'reject'}
              disabled={Boolean(busy)}
              onClick={() => {
                const reason = window.prompt('Why is this quotation rejected?');
                if (reason) void run('reject', () => act('reject_quote', { reason }));
              }}
            >
              {busy === 'reject' ? 'Saving...' : 'Reject'}
            </Button>
          )}
          {quoteId && (status === 'draft' || status === 'approved') && (
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'send'}
              disabled={Boolean(busy)}
              onClick={() => void run('send', () => act('send'))}
            >
              {busyLabel('send', 'Mark sent', true)}
            </Button>
          )}
          {quoteId && status === 'sent' && (
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'send_email'}
              disabled={Boolean(busy)}
              onClick={() =>
                void run('send_email', async () => {
                  const result = await callQuoteDesk({ action: 'send_email', id: quoteId });
                  notice(
                    result.ok ? 'Email sent.' : deskFailure(result.error ?? 'Email not configured'),
                    result.ok ? 'success' : 'error',
                  );
                })
              }
            >
              {busyLabel('send_email', 'Send email', true)}
            </Button>
          )}
          {token && (
            <Button
              type="button"
              variant="secondary"
              disabled={Boolean(busy)}
              onClick={() =>
                void navigator.clipboard
                  .writeText(`${window.location.origin}/quote/${token}`)
                  .then(() => notice('Customer link copied.', 'success'))
              }
            >
              Copy customer link
            </Button>
          )}
          {token && (
            <a
              className="inline-flex min-h-11 items-center rounded-full border border-ink/20 bg-white px-4 text-sm"
              href={`/quote/${token}`}
            >
              Open customer page
            </a>
          )}
          {quoteId && status === 'sent' && (
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'revise'}
              disabled={Boolean(busy)}
              onClick={() => void run('revise', () => act('revise'))}
            >
              {busy === 'revise' ? 'Saving...' : 'Revise'}
            </Button>
          )}
          {quoteId && (
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'lost'}
              disabled={Boolean(busy)}
              onClick={() => {
                const reason = window.prompt('Why was this quotation lost?');
                if (reason) void run('lost', () => act('lost', { reason }));
              }}
            >
              {busy === 'lost' ? 'Saving...' : 'Mark lost'}
            </Button>
          )}
          {quoteId && (
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'cancel'}
              disabled={Boolean(busy)}
              onClick={() => void run('cancel', () => act('cancel'))}
            >
              {busy === 'cancel' ? 'Saving...' : 'Cancel'}
            </Button>
          )}
          <Status message={message} tone={tone} />
        </div>
      </AdminPage>
    </AdminLayout>
  );
}
