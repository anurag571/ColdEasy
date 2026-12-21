import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog, Money } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import {
  Button,
  Card,
  Field,
  StatusBadge,
  Tabs,
  Timeline,
} from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { plainStaffError } from '../content/adminErrors';
import { callDealerDesk } from '../lib/dealerDesk';
import { formatInrFromPaise, formatIst } from '../lib/format';
import { INDIAN_STATES } from '../lib/indianStates';
import { callQuoteDesk } from '../lib/quoteDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type Profile = {
  organisation_id: string;
  name: string;
  type: string;
  gstin: string | null;
  status: string;
  territory_state_codes: string[];
  territory_districts: string[];
  is_exclusive: boolean | null;
  price_tier_id: string | null;
  tier_name: string | null;
  security_deposit_paise: number | null;
  agreement_start: string | null;
  next_follow_up_on: string | null;
  primary_contact_name: string | null;
  primary_contact_mobile: string | null;
};

type Doc = {
  id: string;
  kind: string;
  storage_path: string;
  expires_on: string | null;
  verified_at: string | null;
};
type Note = { id: string; body: string; kind: string; created_at: string };
type Price = {
  variant_id?: string;
  sku?: string;
  price_paise?: number | null;
  tier_name?: string;
  price_error?: string | null;
};

const DOC_KINDS = [
  'agreement',
  'gst_certificate',
  'pan',
  'cancelled_cheque',
  'shop_photo',
  'trade_licence',
  'other',
];

export function AdminDealerPage({ organisationId }: { organisationId: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const toast = useAdminToast();
  const role = session.status === 'ready' ? session.role : '';
  const owner = role === 'owner';
  const desk = role === 'owner' || role === 'operations';
  const marketing = role === 'marketing';
  const [tab, setTab] = useState('overview');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [prices, setPrices] = useState<Price[]>([]);
  const [tiers, setTiers] = useState<{ id: string; name: string }[]>([]);
  const [gstin, setGstin] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactMobile, setContactMobile] = useState('');
  const [siteLine, setSiteLine] = useState('');
  const [siteCity, setSiteCity] = useState('');
  const [sitePin, setSitePin] = useState('');
  const [stateCode, setStateCode] = useState('36');
  const [district, setDistrict] = useState('Hyderabad');
  const [exclusive, setExclusive] = useState(false);
  const [tierId, setTierId] = useState('');
  const [agreementStart, setAgreementStart] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [note, setNote] = useState('');
  const [docKind, setDocKind] = useState('agreement');
  const [orders, setOrders] = useState<{ order_no: string; status: string; total_paise: number }[]>(
    [],
  );
  const [quotes, setQuotes] = useState<{ quote_no: string; status: string; total_paise: number }[]>(
    [],
  );
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [terminateOpen, setTerminateOpen] = useState(false);
  const [terminateReason, setTerminateReason] = useState('');

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'contacts', label: 'Contacts & sites' },
    { id: 'territory', label: 'Territory' },
    ...(marketing ? [] : [{ id: 'pricing', label: 'Pricing' }]),
    ...(marketing || role === 'support' ? [] : [{ id: 'documents', label: 'Documents' }]),
    ...(role === 'support' ? [] : [{ id: 'notes', label: 'Notes' }]),
    ...(role === 'support' ? [] : [{ id: 'orders', label: 'Orders & quotes' }]),
  ];

  function load() {
    if (!supabase) return;
    supabase
      .from('dealer_register')
      .select('*')
      .eq('organisation_id', organisationId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) toast(plainStaffError(error.message, error.code), 'error');
        const row = data as Profile | null;
        setProfile(row);
        if (row) {
          setGstin(row.gstin ?? '');
          setStateCode(row.territory_state_codes?.[0] ?? '36');
          setDistrict(row.territory_districts?.[0] ?? '');
          setExclusive(Boolean(row.is_exclusive));
          setTierId(row.price_tier_id ?? '');
          setAgreementStart(row.agreement_start ?? '');
          setFollowUp(row.next_follow_up_on ?? '');
        }
      });
    if (desk) {
      supabase
        .from('dealer_documents')
        .select('id, kind, storage_path, expires_on, verified_at')
        .eq('organisation_id', organisationId)
        .then(({ data }) => setDocs((data ?? []) as Doc[]));
      supabase
        .from('dealer_price_tiers')
        .select('id, name')
        .eq('is_active', true)
        .then(({ data }) => setTiers((data ?? []) as { id: string; name: string }[]));
    }
    if (desk || marketing) {
      supabase
        .from('dealer_notes')
        .select('id, body, kind, created_at')
        .eq('organisation_id', organisationId)
        .order('created_at', { ascending: false })
        .then(({ data }) => setNotes((data ?? []) as Note[]));
    }
    if (desk) {
      supabase
        .rpc('dealer_quote_prices', { p_org: organisationId })
        .then(({ data }) => setPrices((data ?? []) as Price[]));
      void callQuoteDesk({ action: 'organisation', organisation_id: organisationId }).then(
        (result) => {
          if (!result.ok || !result.result || typeof result.result !== 'object') return;
          const body = result.result as { orders?: typeof orders; quotes?: typeof quotes };
          setOrders(body.orders ?? []);
          setQuotes(body.quotes ?? []);
        },
      );
    }
  }

  useEffect(() => {
    if (session.status === 'ready') load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status, organisationId]);

  async function setStatus(status: string, reason?: string) {
    const result = await callDealerDesk({
      action: 'set_status',
      organisation_id: organisationId,
      status,
      reason,
    });
    if (!result.ok) {
      toast(result.error ?? 'That status could not be saved.', 'error');
      return;
    }
    const warning = (result.result as { warning?: string } | null)?.warning;
    toast(warning || 'Status saved.', warning ? 'error' : 'success');
    load();
  }

  async function saveTerritory(event: FormEvent) {
    event.preventDefault();
    const result = await callDealerDesk({
      action: 'save',
      dealer: {
        organisation_id: organisationId,
        territory_state_codes: [stateCode],
        territory_districts: district.trim() ? [district.trim()] : [],
        is_exclusive: exclusive,
        price_tier_id: tierId || null,
        agreement_start: agreementStart || null,
        next_follow_up_on: followUp || null,
      },
    });
    toast(
      result.ok ? 'Saved.' : (result.error ?? 'That could not be saved.'),
      result.ok ? 'success' : 'error',
    );
    if (result.ok) load();
  }

  async function saveGstin(event: FormEvent) {
    event.preventDefault();
    const stateName =
      INDIAN_STATES.find((item) => item.code === (gstin.slice(0, 2) || stateCode))?.name ??
      'Telangana';
    const result = await callQuoteDesk({
      action: 'upsert_organisation',
      organisation: {
        id: organisationId,
        name: profile?.name,
        type: profile?.type,
        state: stateName,
        state_code: gstin.slice(0, 2) || stateCode,
        gstin,
      },
    });
    toast(
      result.ok ? 'GSTIN saved.' : (result.error ?? 'GSTIN could not be saved.'),
      result.ok ? 'success' : 'error',
    );
  }

  async function saveContact(event: FormEvent) {
    event.preventDefault();
    const mobile = contactMobile.startsWith('+')
      ? contactMobile
      : `+91${contactMobile.replace(/\D/g, '').slice(-10)}`;
    const linked = await callDealerDesk({
      action: 'ensure_contact',
      organisation_id: organisationId,
      name: contactName,
      mobile,
    });
    toast(
      linked.ok ? 'Contact saved.' : (linked.error ?? 'That contact could not be saved.'),
      linked.ok ? 'success' : 'error',
    );
    if (linked.ok) load();
  }

  async function saveSite(event: FormEvent) {
    event.preventDefault();
    const stateName = INDIAN_STATES.find((item) => item.code === stateCode)?.name ?? 'Telangana';
    const result = await callQuoteDesk({
      action: 'upsert_site',
      site: {
        organisation_id: organisationId,
        label: 'Shop',
        ship_line1: siteLine,
        city: siteCity,
        state: stateName,
        state_code: stateCode,
        pincode: sitePin,
      },
    });
    toast(
      result.ok ? 'Site saved.' : (result.error ?? 'That site could not be saved.'),
      result.ok ? 'success' : 'error',
    );
  }

  async function upload(file: File) {
    const signed = await callDealerDesk({
      action: 'upload_url',
      organisation_id: organisationId,
      content_type: file.type,
      size: file.size,
    });
    if (!signed.ok || !supabase) {
      toast(signed.error ?? 'That file was not accepted.', 'error');
      return;
    }
    const upload = signed.result as { path: string; token: string };
    const stored = await supabase.storage
      .from('dealer-docs')
      .uploadToSignedUrl(upload.path, upload.token, file);
    if (stored.error) {
      toast(plainStaffError(stored.error.message), 'error');
      return;
    }
    const registered = await callDealerDesk({
      action: 'register_document',
      document: { organisation_id: organisationId, kind: docKind, storage_path: upload.path },
    });
    toast(
      registered.ok
        ? 'Document uploaded.'
        : (registered.error ?? 'That document could not be saved.'),
      registered.ok ? 'success' : 'error',
    );
    if (registered.ok) load();
  }

  if (!profile) {
    return (
      <AdminLayout>
        <AdminPage title="Dealer">{'Loading.'}</AdminPage>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <AdminPage
        title={profile.name}
        pageKey="dealers"
        help={profile.type === 'distributor' ? 'Distributor' : 'Dealer'}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <StatusBadge code={profile.status} />
          <span className="text-sm text-ink-60">
            {profile.primary_contact_name} {profile.primary_contact_mobile}
          </span>
        </div>
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {tab === 'overview' && (
          <Card title="Overview">
            <div className="flex items-start gap-2 text-sm">
              <p>
                Activate only when GSTIN, a primary contact, a site, a price tier, an agreement
                start date, and a verified agreement are all in place.
              </p>
              <InfoTip helpKey="dealers.activate" />
            </div>
            {desk && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {profile.status === 'applicant' && (
                  <Button type="button" onClick={() => void setStatus('onboarding')}>
                    Move to onboarding
                  </Button>
                )}
                {profile.status === 'onboarding' && (
                  <Button type="button" onClick={() => void setStatus('active')}>
                    Activate
                  </Button>
                )}
                {profile.status === 'active' && (
                  <Button type="button" variant="secondary" onClick={() => setSuspendOpen(true)}>
                    Suspend
                  </Button>
                )}
                {profile.status === 'suspended' && (
                  <Button type="button" onClick={() => void setStatus('active')}>
                    Reactivate
                  </Button>
                )}
                {desk && (
                  <a
                    className="inline-flex min-h-11 items-center rounded-full border border-ink/20 bg-white px-4 text-sm font-semibold text-ink"
                    href={`/#/admin/quotes/new?org=${organisationId}`}
                  >
                    New quotation
                  </a>
                )}
                {owner && profile.status !== 'terminated' && (
                  <Button
                    type="button"
                    variant="danger"
                    className="sm:ml-auto"
                    onClick={() => {
                      setTerminateReason('');
                      setTerminateOpen(true);
                    }}
                  >
                    Terminate
                  </Button>
                )}
              </div>
            )}
            {owner && profile.security_deposit_paise != null && (
              <p className="mt-3 text-sm">
                Security deposit <Money paise={profile.security_deposit_paise} />
              </p>
            )}
          </Card>
        )}
        {tab === 'contacts' && desk && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="GSTIN">
              <form className="grid gap-3" onSubmit={(event) => void saveGstin(event)}>
                <Field label="GSTIN">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={gstin}
                    onChange={(event) => setGstin(event.target.value.toUpperCase())}
                  />
                </Field>
                <Button type="submit">Save GSTIN</Button>
              </form>
            </Card>
            <Card title="Primary contact">
              <form className="grid gap-3" onSubmit={(event) => void saveContact(event)}>
                <Field label="Name">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={contactName}
                    onChange={(event) => setContactName(event.target.value)}
                  />
                </Field>
                <Field label="Mobile">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={contactMobile}
                    onChange={(event) => setContactMobile(event.target.value)}
                  />
                </Field>
                <Button type="submit">Save contact</Button>
              </form>
            </Card>
            <Card title="Site">
              <form className="grid gap-3" onSubmit={(event) => void saveSite(event)}>
                <Field label="Address">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={siteLine}
                    onChange={(event) => setSiteLine(event.target.value)}
                  />
                </Field>
                <Field label="City">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={siteCity}
                    onChange={(event) => setSiteCity(event.target.value)}
                  />
                </Field>
                <Field label="PIN">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={sitePin}
                    onChange={(event) => setSitePin(event.target.value)}
                  />
                </Field>
                <Button type="submit">Save site</Button>
              </form>
            </Card>
          </div>
        )}
        {tab === 'contacts' && !desk && (
          <p className="text-sm">
            {profile.primary_contact_name} · {profile.primary_contact_mobile}
          </p>
        )}
        {tab === 'territory' && (
          <Card title="Territory">
            <form className="grid gap-3" onSubmit={(event) => void saveTerritory(event)}>
              <Field label="State">
                <select
                  className="w-full min-w-0 rounded-xl border px-3 py-2"
                  value={stateCode}
                  onChange={(event) => setStateCode(event.target.value)}
                >
                  {INDIAN_STATES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="District" help="Leave empty for the whole state.">
                <input
                  className="w-full min-w-0 rounded-xl border px-3 py-2"
                  value={district}
                  onChange={(event) => setDistrict(event.target.value)}
                />
              </Field>
              {owner && (
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={exclusive}
                      onChange={(event) => setExclusive(event.target.checked)}
                    />{' '}
                    Exclusive territory
                  </label>
                  <InfoTip helpKey="dealers.exclusive" />
                </div>
              )}
              {owner && (
                <Field label="Price tier" helpKey="dealers.tier">
                  <select
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={tierId}
                    onChange={(event) => setTierId(event.target.value)}
                  >
                    <option value="">None yet</option>
                    {tiers.map((tier) => (
                      <option key={tier.id} value={tier.id}>
                        {tier.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {desk && (
                <Field label="Agreement start">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    type="date"
                    value={agreementStart}
                    onChange={(event) => setAgreementStart(event.target.value)}
                  />
                </Field>
              )}
              {desk && (
                <Field label="Next follow-up">
                  <input
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    type="date"
                    value={followUp}
                    onChange={(event) => setFollowUp(event.target.value)}
                  />
                </Field>
              )}
              {desk && <Button type="submit">Save territory</Button>}
            </form>
          </Card>
        )}
        {tab === 'pricing' && (
          <Card title="Pricing">
            <p className="mb-3 text-sm">
              {profile.tier_name ? `Dealer price (${profile.tier_name})` : 'No tier yet.'}
            </p>
            <ul className="space-y-2 text-sm">
              {prices.map((price) => (
                <li
                  key={price.variant_id}
                  className="flex flex-wrap justify-between gap-2 border-t border-ink/8 py-2"
                >
                  <span>{price.sku}</span>
                  <span>
                    {price.price_error
                      ? price.price_error
                      : price.price_paise != null
                        ? `Dealer price (${price.tier_name}) ${formatInrFromPaise(price.price_paise)}`
                        : '—'}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {tab === 'documents' && (
          <Card title="Documents" actions={<InfoTip helpKey="dealers.documents" />}>
            <div className="mb-3 flex flex-wrap items-end gap-2">
              <Field label="Kind">
                <select
                  className="rounded-xl border px-3 py-2"
                  value={docKind}
                  onChange={(event) => setDocKind(event.target.value)}
                >
                  {DOC_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="File" help="PDF, JPG, or PNG, up to 10 MB">
                <input
                  id="dealer-document-file"
                  className="block w-full"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void upload(file);
                  }}
                />
              </Field>
            </div>
            <ul className="space-y-2 text-sm">
              {docs.map((doc) => (
                <li
                  key={doc.id}
                  className="flex flex-wrap items-center gap-2 border-t border-ink/8 py-2"
                >
                  <span>{doc.kind.replaceAll('_', ' ')}</span>
                  <StatusBadge code={doc.verified_at ? 'verified' : 'pending_verification'} />
                  {doc.expires_on && <span className="text-ink-60">Expires {doc.expires_on}</span>}
                  <button
                    type="button"
                    className="underline"
                    onClick={() =>
                      void callDealerDesk({
                        action: 'document_url',
                        storage_path: doc.storage_path,
                      }).then((result) => {
                        if (result.ok) window.open(String(result.result), '_blank');
                        else toast(result.error ?? 'That document is not available.', 'error');
                      })
                    }
                  >
                    Open
                  </button>
                  {owner && !doc.verified_at && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        void callDealerDesk({
                          action: 'verify_document',
                          document_id: doc.id,
                        }).then((result) => {
                          toast(
                            result.ok
                              ? 'Verified.'
                              : (result.error ?? 'That could not be verified.'),
                            result.ok ? 'success' : 'error',
                          );
                          if (result.ok) load();
                        })
                      }
                    >
                      Verify
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {tab === 'notes' && (
          <Card title="Notes">
            {desk && (
              <form
                className="mb-4 grid gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void callDealerDesk({
                    action: 'add_note',
                    organisation_id: organisationId,
                    body: note,
                    kind: 'note',
                  }).then((result) => {
                    toast(
                      result.ok ? 'Note added.' : (result.error ?? 'That note could not be saved.'),
                      result.ok ? 'success' : 'error',
                    );
                    if (result.ok) {
                      setNote('');
                      load();
                    }
                  });
                }}
              >
                <Field label="Note">
                  <textarea
                    className="w-full min-w-0 rounded-xl border px-3 py-2"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </Field>
                <Button type="submit" variant="primary">Add note</Button>
              </form>
            )}
            <Timeline
              items={notes.map((item) => ({
                title: item.body,
                actor: item.kind,
                time: formatIst(item.created_at),
              }))}
            />
          </Card>
        )}
        <ConfirmDialog
          open={suspendOpen}
          title="Suspend this dealer"
          body="New quotations will use the normal price until the dealer is active again."
          confirmLabel="Suspend"
          onCancel={() => setSuspendOpen(false)}
          onConfirm={() => {
            setSuspendOpen(false);
            void setStatus('suspended');
          }}
        />
        <ConfirmDialog
          open={terminateOpen}
          title="Terminate this dealer"
          body="This is final. The dealer can't be reactivated."
          confirmLabel="Terminate dealer"
          danger
          reason={terminateReason}
          onReason={setTerminateReason}
          reasonMin={10}
          onCancel={() => setTerminateOpen(false)}
          onConfirm={() => {
            setTerminateOpen(false);
            void setStatus('terminated', terminateReason.trim());
          }}
        />
        {tab === 'orders' && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Orders">
              <ul className="space-y-1 text-sm">
                {orders.map((order) => (
                  <li key={order.order_no}>
                    {order.order_no} · <StatusBadge code={order.status} /> ·{' '}
                    {formatInrFromPaise(order.total_paise)}
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Quotes">
              <ul className="space-y-1 text-sm">
                {quotes.map((quote) => (
                  <li key={quote.quote_no}>
                    {quote.quote_no} · <StatusBadge code={quote.status} /> ·{' '}
                    {formatInrFromPaise(quote.total_paise)}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
