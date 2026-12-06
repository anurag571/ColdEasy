import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState } from '../components/admin/AdminBits';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { formatInrFromPaise } from '../lib/format';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type QuoteRow = {
  id: string;
  quote_no: string;
  version: number;
  status: string;
  total_paise: number;
  valid_until: string;
  owner_id: string | null;
  organisations: { name: string; type: string; state: string; gstin: string | null } | null;
  admin_users: { full_name: string } | null;
};

const TABS = [
  ['draft', 'Drafts'],
  ['pending_approval', 'Awaiting approval'],
  ['sent', 'Sent'],
  ['accepted', 'Accepted / ordered'],
  ['expired', 'Expired'],
  ['lost', 'Lost'],
  ['all', 'All'],
] as const;

function soon(date: string): boolean {
  const until = new Date(`${date}T00:00:00`);
  const days = (until.getTime() - Date.now()) / 86_400_000;
  return days <= 3;
}

export function AdminQuotesPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const params = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const tab = params.get('tab') ?? 'draft';
  const mine = params.get('mine') === '1';
  const expiring = params.get('expiring') === '1';
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('quotes')
      .select('id, quote_no, version, status, total_paise, valid_until, owner_id, organisations(name, type, state, gstin), admin_users!quotes_owner_id_fkey(full_name)')
      .order('created_at', { ascending: false })
      .then(({ data, error: readError }) => {
        if (readError) setError(readError.message);
        setRows((data ?? []) as unknown as QuoteRow[]);
      });
  }, [session.status]);

  const filtered = rows.filter((row) => {
    if (mine && session.status === 'ready' && row.owner_id !== session.userId) return false;
    if (expiring && (!soon(row.valid_until) || row.status !== 'sent')) return false;
    if (tab !== 'all' && tab !== 'accepted' && row.status !== tab) return false;
    if (tab === 'accepted' && row.status !== 'accepted' && row.status !== 'ordered') return false;
    const hay = `${row.quote_no} ${row.organisations?.name ?? ''} ${row.organisations?.gstin ?? ''}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  return (
    <AdminLayout>
      <AdminPage
        title="Quotes"
        help="A quotation is not a tax invoice. Zoho Books issues the invoice later."
        actions={<a className="rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white" href="/#/admin/quotes/new">New quotation</a>}
      >
        <div className="mb-4 flex flex-wrap gap-2">
          {TABS.map(([id, label]) => (
            <a key={id} href={`/#/admin/quotes?tab=${id}`} className={`rounded-full px-3 py-1 text-sm ${tab === id ? 'bg-ink text-cream' : 'bg-white'}`}>{label}</a>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          <a className={`rounded-full px-3 py-1 ${mine ? 'bg-ink text-cream' : 'bg-white'}`} href={`/#/admin/quotes?tab=${tab}&mine=1`}>Mine</a>
          <a className="rounded-full bg-white px-3 py-1" href="/#/admin/quotes?tab=pending_approval">Awaiting approval</a>
          <a className={`rounded-full px-3 py-1 ${expiring ? 'bg-ink text-cream' : 'bg-white'}`} href={`/#/admin/quotes?tab=sent&expiring=1`}>Expiring in 3 days</a>
        </div>
        <input className="mb-4 w-full rounded-xl border bg-white px-3 py-2 text-sm" placeholder="Search quote number, organisation or GSTIN" value={query} onChange={(event) => setQuery(event.target.value)} />
        {error && <p className="mb-3 text-sm text-chilli">{error}</p>}
        {filtered.length === 0 ? <EmptyState>No quotations in this list.</EmptyState> : (
          <div className="overflow-x-auto rounded-2xl border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="text-ink-60"><tr><th className="p-3">Quotation</th><th>Organisation</th><th>Type</th><th>State</th><th>Total</th><th>Valid until</th><th>Owner</th><th>Status</th></tr></thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-3"><a className="font-semibold underline" href={`/#/admin/quotes/${row.quote_no}`}>{row.quote_no} v{row.version}</a></td>
                    <td>{row.organisations?.name}</td>
                    <td>{row.organisations?.type}</td>
                    <td>{row.organisations?.state}</td>
                    <td>{formatInrFromPaise(row.total_paise)}</td>
                    <td className={soon(row.valid_until) ? 'text-chilli' : ''}>{row.valid_until}</td>
                    <td>{row.admin_users?.full_name}</td>
                    <td>{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
