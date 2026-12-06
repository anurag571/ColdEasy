import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise } from '../lib/format';
import { gstSplit, inclFromExclPaise, taxablePaise, amountInWords } from '../lib/quoteMoney';
import { callQuoteDesk } from '../lib/quoteDesk';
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

type Variant = { id: string; sku: string; price_paise: number | null; stock_qty: number; gst_rate_bps: number | null; hsn_code: string | null };

const GSTIN_STATE: Record<string, string> = {
  '10': 'Bihar', '36': 'Telangana', '27': 'Maharashtra', '29': 'Karnataka', '33': 'Tamil Nadu',
  '07': 'Delhi', '09': 'Uttar Pradesh', '19': 'West Bengal', '24': 'Gujarat', '08': 'Rajasthan',
};

const emptyLine = (): Line => ({
  kind: 'catalogue', variant_id: '', description: '', hsn_sac_code: '', gst_rate_bps: 1800, qty: 1, unit_price_incl_paise: 0, list_unit_price_incl_paise: null, price_excl: false,
});

export function AdminQuoteEditorPage({ quoteNo }: { quoteNo?: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const leadId = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('lead');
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
  const [version, setVersion] = useState(1);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [quoteId, setQuoteId] = useState('');
  const [status, setStatus] = useState('draft');
  const [token, setToken] = useState('');
  const [reasons, setReasons] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [place, setPlace] = useState('');
  const role = session.status === 'ready' ? session.role : '';

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.from('product_variants').select('id, sku, price_paise, stock_qty, gst_rate_bps, hsn_code').is('archived_at', null).then(({ data }) => {
      setVariants((data ?? []) as Variant[]);
    });
    supabase.from('shop_settings').select('quote_discount_band_bps, quote_validity_days, quote_default_terms, quote_default_advance_bps').eq('id', 1).maybeSingle().then(({ data }) => {
      if (!data) return;
      setDiscountBand(data.quote_discount_band_bps);
      setValidityDays(data.quote_validity_days);
      setAdvancePercent(Math.round(data.quote_default_advance_bps / 100));
      setTerms((current) => current || data.quote_default_terms || '');
    });
    if (leadId) {
      supabase.from('leads').select('id, contact_id, organisation, state, quantity, product_id').eq('id', leadId).maybeSingle().then(({ data }) => {
        if (!data) return;
        setContactId(data.contact_id);
        setOrgName(data.organisation ?? '');
        setState(data.state ?? '');
        setLines((current) => current.map((line, index) => index === 0 ? { ...line, qty: data.quantity ?? 1 } : line));
      });
    }
    if (quoteNo && quoteNo !== 'new') {
      supabase.from('quotes').select('id, status, public_token, organisation_id, contact_id, site_id, place_of_supply_state_code, place_of_supply_rule, approval_reasons, version, payment_terms, advance_bps, net_days, dispatch_after, valid_until, delivery_terms, terms, internal_notes').eq('quote_no', quoteNo).order('version', { ascending: false }).then(async ({ data: all }) => {
        const rows = all ?? [];
        setVersions(rows.map((row) => ({ version: row.version, status: row.status })));
        const wanted = Number(new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('version'));
        const data = rows.find((row) => row.version === wanted) ?? rows[0];
        if (!data || !supabase) return;
        setQuoteId(data.id);
        setStatus(data.status);
        setToken(data.public_token);
        setOrgId(data.organisation_id);
        setContactId(data.contact_id);
        setSiteId(data.site_id ?? '');
        setPlace(data.place_of_supply_state_code);
        setUseBillTo(data.place_of_supply_rule === 'bill_to');
        setReasons(data.approval_reasons ?? []);
        setVersion(data.version);
        setPaymentTerms(data.payment_terms);
        setAdvancePercent(Math.round(data.advance_bps / 100));
        setNetDays(data.net_days == null ? '' : String(data.net_days));
        setDispatchAfter(data.dispatch_after);
        setDeliveryTerms(data.delivery_terms ?? '');
        setTerms(data.terms ?? '');
        setNotes(data.internal_notes ?? '');
        const { data: org } = await supabase.from('organisations').select('name, type, state, gstin').eq('id', data.organisation_id).maybeSingle();
        if (org) {
          setOrgName(org.name);
          setOrgType(org.type);
          setState(org.state);
          setGstin(org.gstin ?? '');
        }
        const { data: savedLines } = await supabase.from('quote_lines').select('kind, variant_id, description, hsn_sac_code, gst_rate_bps, qty, unit_price_incl_paise, list_unit_price_incl_paise').eq('quote_id', data.id).order('position');
        if (savedLines && savedLines.length > 0) {
          setLines(savedLines.map((line) => ({ ...line, kind: line.kind as Line['kind'], variant_id: line.variant_id ?? '', price_excl: false })));
        }
      });
    }
  }, [session.status, leadId, quoteNo]);

  const totals = useMemo(() => {
    const rows = lines.map((line) => {
      const unit = line.price_excl ? inclFromExclPaise(line.unit_price_incl_paise, line.gst_rate_bps) : line.unit_price_incl_paise;
      const total = unit * line.qty;
      const taxable = taxablePaise(total, line.gst_rate_bps);
      return { total, gst: total - taxable };
    });
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const gst = rows.reduce((sum, row) => sum + row.gst, 0);
    return { total, ...gstSplit(gst, place || '36') };
  }, [lines, place]);

  async function save() {
    setMessage('');
    if (!siteLine.trim() || !siteCity.trim() || !siteState.trim() || !sitePin.trim()) {
      setMessage('Add the ship-to address before saving.');
      return;
    }
    const organisation = await callQuoteDesk({
      action: 'upsert_organisation',
      organisation: { id: orgId || undefined, name: orgName, type: orgType, state, gstin },
    });
    if (!organisation.ok) return setMessage(organisation.error ?? 'That could not be saved.');
    const nextOrg = String(organisation.result ?? orgId);
    setOrgId(nextOrg);
    if (contactId) {
      const linked = await callQuoteDesk({
        action: 'link_contact',
        organisation_id: nextOrg,
        contact_id: contactId,
        primary: true,
      });
      if (!linked.ok) return setMessage(linked.error ?? 'The contact could not be linked.');
    }
    let nextSite = siteId;
    if (siteState && siteLine && siteCity && sitePin) {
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
      if (!site.ok) return setMessage(site.error ?? 'That site could not be saved.');
      nextSite = String(site.result ?? siteId);
      setSiteId(nextSite);
    }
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
        lines: lines.map((line) => ({
          kind: line.kind,
          variant_id: line.variant_id || undefined,
          description: line.description,
          hsn_sac_code: line.hsn_sac_code,
          gst_rate_bps: line.gst_rate_bps,
          qty: line.qty,
          unit_price_incl_paise: line.price_excl ? inclFromExclPaise(line.unit_price_incl_paise, line.gst_rate_bps) : line.unit_price_incl_paise,
        })),
      },
    });
    if (!saved.ok) return setMessage(saved.error ?? 'That quotation could not be saved.');
    setQuoteId(String(saved.result ?? quoteId));
    setMessage('Saved.');
    if (!quoteNo || quoteNo === 'new') window.location.hash = '#/admin/quotes';
  }

  async function act(action: string, extra: Record<string, unknown> = {}) {
    const result = await callQuoteDesk({ action, id: quoteId, ...extra });
    if (!result.ok) {
      setMessage(result.error ?? 'That could not be saved.');
      return;
    }
    setMessage('Done.');
    if (result.ok) window.location.reload();
  }

  return (
    <AdminLayout>
      <AdminPage title={quoteNo && quoteNo !== 'new' ? quoteNo : 'New quotation'} help="Prices are GST-inclusive paise. Goods and services stay on separate quotations.">
        {message && <p className="mb-3 text-sm">{message}</p>}
        {reasons.length > 0 && <p className="mb-3 rounded-xl bg-marigold/20 p-3 text-sm">Needs owner approval: {reasons.join(', ')}</p>}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">Organisation<input className="mt-1 w-full rounded-xl border px-3 py-2" value={orgName} onChange={(event) => setOrgName(event.target.value)} /></label>
          <label className="text-sm">Type<select className="mt-1 w-full rounded-xl border px-3 py-2" value={orgType} onChange={(event) => setOrgType(event.target.value)}>{['fpo','ngo','csr','company','government','distributor','dealer','institution','other'].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="text-sm">State<input className="mt-1 w-full rounded-xl border px-3 py-2" value={state} onChange={(event) => setState(event.target.value)} /></label>
          <label className="text-sm">GSTIN<input className="mt-1 w-full rounded-xl border px-3 py-2" value={gstin} onChange={(event) => {
            const next = event.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
            setGstin(next);
            const named = GSTIN_STATE[next.slice(0, 2)];
            if (named) setState(named);
            if (next.length >= 12) setPan(next.slice(2, 12));
          }} /></label>
          {pan && <p className="text-sm">PAN {pan}</p>}
          <label className="text-sm">Contact<input className="mt-1 w-full rounded-xl border px-3 py-2" value={contactId} onChange={(event) => setContactId(event.target.value)} /></label>
          <label className="text-sm">Ship-to state<input className="mt-1 w-full rounded-xl border px-3 py-2" value={siteState} onChange={(event) => setSiteState(event.target.value)} /></label>
          <label className="text-sm">Ship-to address<input className="mt-1 w-full rounded-xl border px-3 py-2" value={siteLine} onChange={(event) => setSiteLine(event.target.value)} /></label>
          <label className="text-sm">Ship-to city<input className="mt-1 w-full rounded-xl border px-3 py-2" value={siteCity} onChange={(event) => setSiteCity(event.target.value)} /></label>
          <label className="text-sm">Ship-to PIN<input className="mt-1 w-full rounded-xl border px-3 py-2" value={sitePin} onChange={(event) => setSitePin(event.target.value)} /></label>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-sm">Payment terms<select className="mt-1 w-full rounded-xl border px-3 py-2" value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)}><option value="advance_balance">Advance and balance</option><option value="full_advance">Full advance</option><option value="net">Net</option></select></label>
          <label className="text-sm">Advance %<input type="number" className="mt-1 w-full rounded-xl border px-3 py-2" value={advancePercent} onChange={(event) => setAdvancePercent(Number(event.target.value))} /></label>
          <label className="text-sm">Balance days<input className="mt-1 w-full rounded-xl border px-3 py-2" value={netDays} onChange={(event) => setNetDays(event.target.value)} /></label>
          <label className="text-sm">Dispatch after<select className="mt-1 w-full rounded-xl border px-3 py-2" value={dispatchAfter} onChange={(event) => setDispatchAfter(event.target.value)}><option value="full_payment">Full payment</option><option value="advance">Advance</option></select></label>
          <label className="text-sm">Valid for days<input type="number" className="mt-1 w-full rounded-xl border px-3 py-2" value={validityDays} onChange={(event) => setValidityDays(Number(event.target.value))} /></label>
          <label className="text-sm">Delivery terms<input className="mt-1 w-full rounded-xl border px-3 py-2" value={deliveryTerms} onChange={(event) => setDeliveryTerms(event.target.value)} /></label>
          <label className="text-sm md:col-span-2">Terms<textarea className="mt-1 w-full rounded-xl border px-3 py-2" rows={3} value={terms} onChange={(event) => setTerms(event.target.value)} /></label>
          <label className="text-sm md:col-span-2">Internal notes<textarea className="mt-1 w-full rounded-xl border px-3 py-2" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        </div>
        {versions.length > 1 && <p className="mt-3 text-sm">{versions.map((item) => <a key={item.version} className="mr-3 underline" href={`/#/admin/quotes/${quoteNo}?version=${item.version}`}>v{item.version} {item.status}</a>)}</p>}
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={useBillTo} onChange={(event) => setUseBillTo(event.target.checked)} />
          Bill-to / ship-to: use the organisation state when it differs from the delivery site
        </label>
        <div className="mt-4 space-y-3">
          {lines.map((line, index) => (
            <div key={index} className="grid gap-2 rounded-2xl border bg-white p-3 md:grid-cols-6">
              <select value={line.kind} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, kind: event.target.value as Line['kind'] } : item))}>
                <option value="catalogue">Catalogue</option>
                <option value="custom_goods">Custom goods</option>
                <option value="service">Service</option>
                <option value="transport">Transport</option>
              </select>
              {line.kind === 'catalogue' ? (
                <select value={line.variant_id} onChange={(event) => {
                  const variant = variants.find((item) => item.id === event.target.value);
                  setLines(lines.map((item, i) => i === index ? {
                    ...item,
                    variant_id: event.target.value,
                    unit_price_incl_paise: variant?.price_paise ?? 0,
                    list_unit_price_incl_paise: variant?.price_paise ?? null,
                    gst_rate_bps: variant?.gst_rate_bps ?? 1800,
                    hsn_sac_code: variant?.hsn_code ?? '',
                    description: variant?.sku ?? '',
                  } : item));
                }}>
                  <option value="">Product</option>
                  {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.sku} · stock {variant.stock_qty} · {formatInrFromPaise(variant.price_paise ?? 0)}</option>)}
                </select>
              ) : (
                <input placeholder="Description" value={line.description} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, description: event.target.value } : item))} />
              )}
              <input placeholder="HSN or SAC" value={line.hsn_sac_code} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, hsn_sac_code: event.target.value } : item))} />
              <input type="number" placeholder="Qty" value={line.qty} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, qty: Number(event.target.value) } : item))} />
              <input type="number" placeholder={line.price_excl ? 'Ex-GST paise' : 'Incl paise'} value={line.unit_price_incl_paise} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, unit_price_incl_paise: Number(event.target.value) } : item))} />
              <label className="text-xs"><input type="checkbox" checked={line.price_excl} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, price_excl: event.target.checked } : item))} /> Ex-GST</label>
              <label className="text-xs">Discount %
                <input type="number" className="mt-1 w-full rounded-xl border px-2 py-1" value={line.list_unit_price_incl_paise ? Math.floor((line.list_unit_price_incl_paise - line.unit_price_incl_paise) * 100 / line.list_unit_price_incl_paise) : 0} onChange={(event) => {
                  const list = line.list_unit_price_incl_paise || line.unit_price_incl_paise;
                  const percent = Number(event.target.value);
                  const next = Math.max(0, Math.round(list * (100 - percent) / 100));
                  setLines(lines.map((item, i) => i === index ? { ...item, list_unit_price_incl_paise: list, unit_price_incl_paise: next } : item));
                }} />
                {line.list_unit_price_incl_paise ? <span>List {formatInrFromPaise(line.list_unit_price_incl_paise)}{(line.list_unit_price_incl_paise - line.unit_price_incl_paise) * 10000 / line.list_unit_price_incl_paise > discountBand ? ' · over the approval band' : ''}</span> : null}
              </label>
            </div>
          ))}
          <button type="button" className="text-sm underline" onClick={() => setLines([...lines, emptyLine()])}>Add line</button>
        </div>
        <p className="mt-4 text-sm">Total {formatInrFromPaise(totals.total)}. {place === '36' || !place ? `CGST ${formatInrFromPaise(totals.cgst)} · SGST ${formatInrFromPaise(totals.sgst)}` : `IGST ${formatInrFromPaise(totals.igst)}`}. {amountInWords(totals.total)}</p>
        <div className="sticky bottom-0 mt-6 flex flex-wrap gap-2 bg-cream py-3">
          <button type="button" className="rounded-full bg-ink px-4 py-2 text-sm text-cream" onClick={() => void save()}>Save</button>
          {quoteId && status === 'draft' && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void act('submit')}>Submit</button>}
          {quoteId && status === 'pending_approval' && role === 'owner' && <button type="button" className="rounded-full bg-leaf px-4 py-2 text-sm text-white" onClick={() => void act('approve')}>Approve</button>}
          {quoteId && status === 'pending_approval' && role === 'owner' && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => { const reason = window.prompt('Why is this quotation rejected?'); if (reason) void act('reject_quote', { reason }); }}>Reject</button>}
          {quoteId && (status === 'draft' || status === 'approved') && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void act('send')}>Mark sent</button>}
          {quoteId && status === 'sent' && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void callQuoteDesk({ action: 'send_email', id: quoteId }).then((result) => setMessage(result.ok ? 'Email sent.' : (result.error ?? 'Email not configured')))}>Send email</button>}
          {token && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void navigator.clipboard.writeText(`Quotation ${quoteNo} version ${version}\n${window.location.origin}/quote/${token}\nThis is not a tax invoice.`).then(() => setMessage('WhatsApp message copied.'))}>Copy WhatsApp</button>}
          {token && <a className="rounded-full border px-4 py-2 text-sm" href={`/quote/${token}`}>Open customer page</a>}
          {quoteId && status === 'sent' && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void act('revise')}>Revise</button>}
          {quoteId && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => { const reason = window.prompt('Why was this quotation lost?'); if (reason) void act('lost', { reason }); }}>Mark lost</button>}
          {quoteId && <button type="button" className="rounded-full border px-4 py-2 text-sm" onClick={() => void act('cancel')}>Cancel</button>}
        </div>
      </AdminPage>
    </AdminLayout>
  );
}
