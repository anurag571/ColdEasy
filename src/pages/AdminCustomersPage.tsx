import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { callQuoteDesk } from '../lib/quoteDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

export function AdminCustomersPage({ contactId, orgId }: { contactId?: string; orgId?: string }) {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<{ id: string; name: string | null; mobile_e164: string | null }[]>([]);
  const [orgs, setOrgs] = useState<{ id: string; name: string; gstin: string | null }[]>([]);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!supabase || session.status !== 'ready' || contactId || orgId) return;
    supabase.from('contacts').select('id, name, mobile_e164').limit(50).then(({ data }) => setContacts(data ?? []));
    supabase.from('organisations').select('id, name, gstin').eq('is_archived', false).limit(50).then(({ data }) => setOrgs(data ?? []));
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

  const needle = query.trim().toLowerCase();
  const shownContacts = contacts.filter((row) => `${row.name ?? ''} ${row.mobile_e164 ?? ''}`.toLowerCase().includes(needle));
  const shownOrgs = orgs.filter((row) => `${row.name} ${row.gstin ?? ''}`.toLowerCase().includes(needle));

  return (
    <AdminLayout>
      <AdminPage title={contactId ? 'Customer' : orgId ? 'Organisation' : 'Customers'}>
        {!contactId && !orgId && (
          <>
            <input className="mb-4 w-full rounded-xl border px-3 py-2" placeholder="Name, phone or GSTIN" value={query} onChange={(event) => setQuery(event.target.value)} />
            <div className="grid gap-6 md:grid-cols-2">
              <ul>{shownContacts.map((row) => <li key={row.id}><a className="underline" href={`/#/admin/customers/contact/${row.id}`}>{row.name ?? 'Unnamed'} · {row.mobile_e164}</a></li>)}</ul>
              <ul>{shownOrgs.map((row) => <li key={row.id}><a className="underline" href={`/#/admin/customers/org/${row.id}`}>{row.name} · {row.gstin}</a></li>)}</ul>
            </div>
          </>
        )}
        {detail && ['contact', 'organisations', 'organisation', 'sites', 'contacts', 'leads', 'quotes', 'orders', 'payments'].filter((key) => key in detail).map((key) => (
          <section key={key} className="mb-4">
            <h2 className="font-heading text-sm font-bold uppercase">{key}</h2>
            <pre className="overflow-auto rounded-2xl bg-white p-4 text-xs">{JSON.stringify(detail[key], null, 2)}</pre>
          </section>
        ))}
      </AdminPage>
    </AdminLayout>
  );
}
