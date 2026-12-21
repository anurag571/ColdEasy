import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { CustomerDetailView } from '../components/admin/CustomerDetailView';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, Card, Skeleton } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { callDealerDesk } from '../lib/dealerDesk';
import { callQuoteDesk } from '../lib/quoteDesk';
import { shownText } from '../lib/customerView';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

async function datesById(
  table: 'orders' | 'payments',
  ids: string[],
  columns: string,
): Promise<Record<string, string>> {
  if (!supabase || ids.length === 0) return {};
  const { data, error } = await supabase.from(table).select(columns).in('id', ids);
  if (error || !data) return {};
  const dates: Record<string, string> = {};
  for (const row of data as unknown as Array<Record<string, unknown>>) {
    const id = shownText(row.id);
    const stamp = shownText(row.received_on) || shownText(row.created_at);
    if (id && stamp) dates[id] = stamp;
  }
  return dates;
}

export function AdminCustomersPage({ contactId, orgId }: { contactId?: string; orgId?: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<
    { id: string; name: string | null; mobile_e164: string | null }[]
  >([]);
  const [orgs, setOrgs] = useState<{ id: string; name: string; gstin: string | null }[]>([]);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [orderDates, setOrderDates] = useState<Record<string, string>>({});
  const [paymentDates, setPaymentDates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(Boolean(contactId || orgId));
  const [loadError, setLoadError] = useState(false);
  const [loadTick, setLoadTick] = useState(0);
  const [isDealer, setIsDealer] = useState<boolean | null>(null);
  const [making, setMaking] = useState(false);
  const toast = useAdminToast();
  const role = session.status === 'ready' ? session.role : '';
  const canMakeDealer = role === 'owner' || role === 'operations';
  const detailKind = contactId ? 'contact' : orgId ? 'organisation' : null;

  useEffect(() => {
    if (!supabase || session.status !== 'ready' || contactId || orgId) return;
    supabase
      .from('contacts')
      .select('id, name, mobile_e164')
      .limit(50)
      .then(({ data }) => setContacts(data ?? []));
    supabase
      .from('organisations')
      .select('id, name, gstin')
      .eq('is_archived', false)
      .limit(50)
      .then(({ data }) => setOrgs(data ?? []));
  }, [session.status, contactId, orgId]);

  useEffect(() => {
    if (!detailKind) return;
    if (session.status !== 'ready') {
      setLoading(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    setDetail(null);
    const body = contactId
      ? { action: 'customer', contact_id: contactId }
      : { action: 'organisation', organisation_id: orgId };
    void callQuoteDesk(body).then(async (result) => {
      if (cancelled) return;
      if (!result.ok || !result.result || typeof result.result !== 'object') {
        console.error(result.error ?? 'Customer detail failed');
        setLoadError(true);
        setLoading(false);
        return;
      }
      const next = result.result as Record<string, unknown>;
      const orders = Array.isArray(next.orders) ? (next.orders as Array<Record<string, unknown>>) : [];
      const payments = Array.isArray(next.payments)
        ? (next.payments as Array<Record<string, unknown>>)
        : [];
      const [nextOrderDates, nextPaymentDates] = await Promise.all([
        datesById(
          'orders',
          orders.map((row) => shownText(row.id)).filter(Boolean),
          'id, created_at',
        ),
        datesById(
          'payments',
          payments.map((row) => shownText(row.id)).filter(Boolean),
          'id, created_at, received_on',
        ),
      ]);
      if (cancelled) return;
      setDetail(next);
      setOrderDates(nextOrderDates);
      setPaymentDates(nextPaymentDates);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [session.status, contactId, orgId, detailKind, loadTick]);

  useEffect(() => {
    if (!supabase || !orgId || !canMakeDealer) {
      setIsDealer(null);
      return;
    }
    supabase
      .from('dealer_profiles')
      .select('organisation_id')
      .eq('organisation_id', orgId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setIsDealer(null);
          return;
        }
        setIsDealer(Boolean(data));
      });
  }, [orgId, canMakeDealer]);

  async function makeDealer() {
    if (!orgId) return;
    const organisation = detail?.organisation as { state_code?: string } | undefined;
    setMaking(true);
    const result = await callDealerDesk({
      action: 'create_dealer',
      dealer: {
        organisation_id: orgId,
        ...(organisation?.state_code ? { territory_state_codes: [organisation.state_code] } : {}),
      },
    });
    setMaking(false);
    if (!result.ok) {
      toast(result.error ?? 'That could not be saved.', 'error');
      return;
    }
    window.location.hash = `#/admin/dealers/${orgId}`;
  }

  const needle = query.trim().toLowerCase();
  const shownContacts = contacts.filter((row) =>
    `${row.name ?? ''} ${row.mobile_e164 ?? ''}`.toLowerCase().includes(needle),
  );
  const shownOrgs = orgs.filter((row) =>
    `${row.name} ${row.gstin ?? ''}`.toLowerCase().includes(needle),
  );
  const loadMessage = "Couldn't load this customer. Try again.";

  return (
    <AdminLayout>
      <AdminPage
        title={contactId ? 'Customer' : orgId ? 'Organisation' : 'Customers'}
        pageKey="customers"
        actions={
          orgId && canMakeDealer && isDealer === false ? (
            <span className="inline-flex items-center gap-1">
              <InfoTip helpKey="customers.dealer" />
              <Button type="button" loading={making} onClick={() => void makeDealer()}>
                Make dealer
              </Button>
            </span>
          ) : null
        }
      >
        {!contactId && !orgId && (
          <>
            <input
              className="mb-4 w-full rounded-full border border-ink/8 bg-white px-4 py-2 text-sm shadow-sm"
              placeholder="Name, phone or GSTIN"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="grid gap-4 md:grid-cols-2">
              <Card title="People">
                <ul className="space-y-2">
                  {shownContacts.map((row) => (
                    <li key={row.id}>
                      <a className="underline" href={`/#/admin/customers/contact/${row.id}`}>
                        {shownText(row.name) || 'Unnamed'}
                        {shownText(row.mobile_e164) ? ` · ${shownText(row.mobile_e164)}` : ''}
                      </a>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="Organisations">
                <ul className="space-y-2">
                  {shownOrgs.map((row) => (
                    <li key={row.id}>
                      <a className="underline" href={`/#/admin/customers/org/${row.id}`}>
                        {row.name}
                        {shownText(row.gstin) ? ` · ${shownText(row.gstin)}` : ''}
                      </a>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
        {detailKind && loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading customer">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : null}
        {detailKind && loadError ? (
          <div className="rounded-2xl border border-ink/8 bg-white p-5 shadow-sm">
            <p className="text-sm">{loadMessage}</p>
            <Button type="button" className="mt-3" onClick={() => setLoadTick((tick) => tick + 1)}>
              Retry
            </Button>
          </div>
        ) : null}
        {detailKind && detail && !loading ? (
          <CustomerDetailView
            detail={detail}
            kind={detailKind}
            orderDates={orderDates}
            paymentDates={paymentDates}
          />
        ) : null}
      </AdminPage>
    </AdminLayout>
  );
}
