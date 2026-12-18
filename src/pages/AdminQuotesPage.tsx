import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, Money } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Button, DataTable, StatusBadge } from '../components/admin/ui/primitives';
import { orgTypeLabel } from '../content/adminLabels';
import { plainStaffError } from '../content/adminErrors';
import { useRememberAdminReturn } from '../lib/adminReturn';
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
  const toast = useAdminToast();

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('quotes')
      .select('id, quote_no, version, status, total_paise, valid_until, owner_id, organisations(name, type, state, gstin), admin_users!quotes_owner_id_fkey(full_name)')
      .order('created_at', { ascending: false })
      .then(({ data, error: readError }) => {
        if (readError) toast(plainStaffError(readError.message, readError.code), 'error');
        setRows((data ?? []) as unknown as QuoteRow[]);
      });
  }, [session.status, toast]);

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
        pageKey="quotes"
        help="A quotation is not a tax invoice. Zoho Books issues the invoice later."
        actions={<Button variant="primary" type="button" onClick={() => { window.location.hash = '#/admin/quotes/new'; }}>New quotation</Button>}
      >
        <div className="mb-3 flex w-full min-w-0 max-w-full flex-wrap rounded-full border border-ink/8 bg-white p-1 shadow-sm">
          {TABS.map(([id, label]) => (
            <a key={id} href={`/#/admin/quotes?tab=${id}`} className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm ${tab === id ? 'bg-ink text-cream' : 'text-ink'}`}>{label}</a>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          <a className={`inline-flex min-h-11 items-center rounded-full border border-ink/8 px-3 ${mine ? 'bg-ink text-cream' : 'bg-white shadow-sm'}`} href={`/#/admin/quotes?tab=${tab}&mine=1`}>Mine</a>
          <a className="inline-flex min-h-11 items-center rounded-full border border-ink/8 bg-white px-3 shadow-sm" href="/#/admin/quotes?tab=pending_approval">Awaiting approval</a>
          <a className={`inline-flex min-h-11 items-center rounded-full border border-ink/8 px-3 ${expiring ? 'bg-ink text-cream' : 'bg-white shadow-sm'}`} href={`/#/admin/quotes?tab=sent&expiring=1`}>Expiring in 3 days</a>
        </div>
        <input className="mb-4 w-full rounded-full border border-ink/8 bg-white px-4 py-2 text-sm shadow-sm" placeholder="Search quote number, organisation or GSTIN" value={query} onChange={(event) => setQuery(event.target.value)} />
        <DataTable
          zebra
          empty={<EmptyState>No quotations in this list.</EmptyState>}
          columns={[
            { key: 'quote', label: 'Quotation', render: (row) => `${row.quote_no} v${row.version}` },
            { key: 'org', label: 'Organisation', render: (row) => String(row.orgName ?? '') },
            { key: 'type', label: 'Type', render: (row) => orgTypeLabel(String(row.orgType ?? '')) },
            { key: 'state', label: 'State', render: (row) => String(row.orgState ?? '') },
            { key: 'total', label: 'Total', align: 'right', render: (row) => <Money paise={Number(row.total_paise)} /> },
            { key: 'valid', label: 'Valid until', render: (row) => <span className={row.expiring ? 'font-semibold text-chilli' : ''}>{String(row.valid_until)}</span> },
            { key: 'owner', label: 'Owner', render: (row) => String(row.ownerName ?? '') },
            { key: 'status', label: 'Status', render: (row) => <StatusBadge code={String(row.status)} /> },
          ]}
          cards={(row) => (
            <>
              <div className="flex items-start justify-between gap-2">
                <span className="font-heading font-semibold">{String(row.quote_no)} v{String(row.version)}</span>
                <StatusBadge code={String(row.status)} />
              </div>
              <p className="mt-1">{String(row.orgName ?? '')}</p>
              <p className="text-right tabular-nums"><Money paise={Number(row.total_paise)} /></p>
              <p className="text-xs text-ink-60">{String(row.valid_until)}</p>
            </>
          )}
          rows={filtered.map((row) => ({
            key: row.id,
            href: `/#/admin/quotes/${row.quote_no}`,
            quote_no: row.quote_no,
            version: row.version,
            orgName: row.organisations?.name,
            orgType: row.organisations?.type,
            orgState: row.organisations?.state,
            total_paise: row.total_paise,
            valid_until: row.valid_until,
            expiring: soon(row.valid_until),
            ownerName: row.admin_users?.full_name,
            status: row.status,
          }))}
        />
      </AdminPage>
    </AdminLayout>
  );
}
