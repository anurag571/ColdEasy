import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { PlainFields } from '../components/admin/ui/PlainFields';
import { Button, Card } from '../components/admin/ui/primitives';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { callDealerDesk } from '../lib/dealerDesk';
import { callQuoteDesk } from '../lib/quoteDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

export function AdminCustomersPage({ contactId, orgId }: { contactId?: string; orgId?: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<
    { id: string; name: string | null; mobile_e164: string | null }[]
  >([]);
  const [orgs, setOrgs] = useState<{ id: string; name: string; gstin: string | null }[]>([]);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [isDealer, setIsDealer] = useState<boolean | null>(null);
  const [making, setMaking] = useState(false);
  const toast = useAdminToast();
  const role = session.status === 'ready' ? session.role : '';
  const canMakeDealer = role === 'owner' || role === 'operations';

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
    if (session.status !== 'ready') return;
    if (contactId) {
      void callQuoteDesk({ action: 'customer', contact_id: contactId }).then((result) => {
        if (result.ok) setDetail(result.result as Record<string, unknown>);
      });
    }
    if (orgId) {
      void callQuoteDesk({ action: 'organisation', organisation_id: orgId }).then((result) => {
        if (result.ok) setDetail(result.result as Record<string, unknown>);
      });
    }
  }, [session.status, contactId, orgId]);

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
                        {row.name ?? 'Unnamed'} · {row.mobile_e164}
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
                        {row.name} · {row.gstin}
                      </a>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
        {detail &&
          [
            'contact',
            'organisations',
            'organisation',
            'sites',
            'contacts',
            'leads',
            'quotes',
            'orders',
            'payments',
          ]
            .filter((key) => key in detail)
            .map((key) => (
              <Card key={key} title={key.replaceAll('_', ' ')} className="mb-4">
                <PlainFields value={detail[key]} />
              </Card>
            ))}
      </AdminPage>
    </AdminLayout>
  );
}
