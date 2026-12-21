import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, EmptyState, Money } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { Button, DataTable, StatusBadge } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { CustomerTypeChip } from '../components/admin/CustomerTypeChip';
import { orgTypeLabel } from '../content/adminLabels';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { quoteExportTable } from '../lib/adminListExports';
import { formatIstDay } from '../content/adminLabels';
import { downloadListCsv, downloadListExcel, labelledFilters, rowsFromExport } from '../lib/listDownload';
import { callListRpc, canExportPersonal, staffDisplayName } from '../lib/listRpc';
import { callQuoteDesk } from '../lib/quoteDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { useListFilters } from '../lib/useListFilters';
import type { ExportTable } from '../lib/exportTable';
import { orderLabel } from '../lib/format';

type QuoteRow = {
  id: string;
  quote_no: string;
  version: number;
  status: string;
  total_paise: number;
  valid_until: string;
  owner_id: string | null;
  org_name: string | null;
  customer_segment: string | null;
  org_type: string | null;
  org_state: string | null;
  owner_name: string | null;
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

const FILTER_KEYS = ['q', 'status', 'owner', 'valid', 'amount', 'from', 'to', 'tab', 'mine', 'expiring'] as const;

function soon(date: string): boolean {
  const until = new Date(`${date}T00:00:00`);
  const days = (until.getTime() - Date.now()) / 86_400_000;
  return days <= 3;
}

export function AdminQuotesPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const filters = useListFilters(FILTER_KEYS, '#/admin/quotes');
  const tab = filters.values.tab || 'draft';
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [total, setTotal] = useState(0);
  const [staff, setStaff] = useState<{ id: string; full_name: string }[]>([]);
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const toast = useAdminToast();
  const canExport = session.status === 'ready' && canExportPersonal(session.role);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('admin_users')
      .select('id, full_name')
      .eq('is_active', true)
      .then(({ data }) => setStaff((data ?? []) as { id: string; full_name: string }[]));
    void staffDisplayName(session.userId).then(setStaffName);
  }, [session]);

  useEffect(() => {
    if (session.status !== 'ready') return;
    void callListRpc('admin_quote_list', {
      p_filters: { ...filters.values, tab },
      p_limit: 50,
      p_offset: 0,
    }).then((result) => {
      if (!result.ok) {
        toast(result.error, 'error');
        setRows([]);
        setTotal(0);
        return;
      }
      setRows(result.list.rows as unknown as QuoteRow[]);
      setTotal(result.list.total);
    });
  }, [session.status, toast, tab, filters.values]);

  async function exportRows(): Promise<ExportTable> {
    const result = await callQuoteDesk({ action: 'export_quotes', filters: { ...filters.values, tab } });
    if (!result.ok) throw new Error(result.error ?? 'The export could not be made.');
    return quoteExportTable(rowsFromExport(result.result));
  }

  return (
    <AdminLayout>
      <AdminPage
        title="Quotes"
        pageKey="quotes"
        help="A quotation is not a tax invoice. Zoho Books issues the invoice later."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" type="button" onClick={() => { window.location.hash = '#/admin/quotes/new'; }}>New quotation</Button>
            {canExport ? (
              <DownloadMenu
                rowCount={total}
                onExcel={async () => { await downloadListExcel('quotes', await exportRows()); }}
                onCsv={async () => { downloadListCsv('quotes', await exportRows()); }}
                onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
              />
            ) : null}
          </div>
        }
      >
        <div className="list-screen">
          <div className="mb-3 flex w-full min-w-0 max-w-full flex-wrap rounded-full border border-ink/8 bg-white p-1 shadow-sm">
            {TABS.map(([id, label]) => (
              <a key={id} href={`/#/admin/quotes?tab=${id}`} className={`inline-flex min-h-11 items-center rounded-full px-3 text-sm ${tab === id ? 'bg-ink text-cream' : 'text-ink'}`}>{label}</a>
            ))}
          </div>
          <div className="mb-4 flex flex-wrap gap-2 text-sm">
            <a className={`inline-flex min-h-11 items-center rounded-full border border-ink/8 px-3 ${filters.values.mine === '1' ? 'bg-ink text-cream' : 'bg-white shadow-sm'}`} href={`/#/admin/quotes?tab=${tab}&mine=1`}>Mine</a>
            <a className="inline-flex min-h-11 items-center rounded-full border border-ink/8 bg-white px-3 shadow-sm" href="/#/admin/quotes?tab=pending_approval">Awaiting approval</a>
            <a className={`inline-flex min-h-11 items-center rounded-full border border-ink/8 px-3 ${filters.values.expiring === '1' ? 'bg-ink text-cream' : 'bg-white shadow-sm'}`} href="/#/admin/quotes?tab=sent&expiring=1">Expiring in 3 days</a>
          </div>
          <ListFilters
            searchPlaceholder="Quote number, organisation, or contact"
            searchValue={filters.searchDraft}
            onSearch={filters.setSearchDraft}
            controls={[
              { kind: 'select', key: 'status', label: 'Status', options: ['draft', 'pending_approval', 'sent', 'accepted', 'ordered', 'expired', 'lost'].map((value) => ({ value, label: orderLabel(value) })) },
              { kind: 'select', key: 'owner', label: 'Created by', options: staff.map((person) => ({ value: person.id, label: person.full_name })) },
              { kind: 'select', key: 'valid', label: 'Valid until', options: [{ value: 'expired', label: 'Expired' }, { value: 'expiring_7', label: 'Expiring in 7 days' }] },
              { kind: 'select', key: 'amount', label: 'Amount', options: [
                { value: 'under_10000', label: 'Under Rs 10,000' },
                { value: '10000_50000', label: 'Rs 10,000 to 50,000' },
                { value: '50000_200000', label: 'Rs 50,000 to 2,00,000' },
                { value: 'over_200000', label: 'Over Rs 2,00,000' },
              ] },
              { kind: 'dateRange' },
            ]}
            values={filters.values}
            onChange={filters.setFilter}
            onClear={filters.clear}
            shown={rows.length}
            total={total}
            noun="quotes"
            empty={<EmptyState>No quotations in this list.</EmptyState>}
          />
          <DataTable
            zebra
            empty={<EmptyState>No quotations in this list.</EmptyState>}
            columns={[
              { key: 'quote', label: 'Quotation', render: (row) => `${row.quote_no} v${row.version}` },
              { key: 'org', label: 'Organisation', render: (row) => (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {String(row.org_name ?? '')}
                  <CustomerTypeChip segment={row.customer_segment} />
                </span>
              ) },
              { key: 'type', label: 'Type', render: (row) => orgTypeLabel(String(row.org_type ?? '')) },
              { key: 'state', label: 'State', render: (row) => String(row.org_state ?? '') },
              { key: 'total', label: 'Total', align: 'right', render: (row) => <Money paise={Number(row.total_paise)} /> },
              { key: 'valid', label: 'Valid until', render: (row) => <span className={row.expiring ? 'font-semibold text-chilli' : ''}>{formatIstDay(`${String(row.valid_until)}T00:00:00+05:30`)}</span> },
              { key: 'owner', label: 'Owner', render: (row) => String(row.owner_name ?? '') },
              { key: 'status', label: 'Status', render: (row) => <StatusBadge code={String(row.status)} /> },
            ]}
            cards={(row) => (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-heading font-semibold">{String(row.quote_no)} v{String(row.version)}</span>
                  <StatusBadge code={String(row.status)} />
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-2">{String(row.org_name ?? '')} <CustomerTypeChip segment={row.customer_segment} /></p>
                <p className="text-right tabular-nums"><Money paise={Number(row.total_paise)} /></p>
                <p className="text-xs text-ink-60">{formatIstDay(`${String(row.valid_until)}T00:00:00+05:30`)}</p>
              </>
            )}
            rows={rows.map((row) => ({
              key: row.id,
              href: `/#/admin/quotes/${row.quote_no}`,
              quote_no: row.quote_no,
              version: row.version,
              org_name: row.org_name,
              customer_segment: row.customer_segment,
              org_type: row.org_type,
              org_state: row.org_state,
              total_paise: row.total_paise,
              valid_until: row.valid_until,
              expiring: soon(row.valid_until),
              owner_name: row.owner_name,
              status: row.status,
            }))}
          />
        </div>
        <PrintList title="Quotes" filters={labelledFilters(filters.values, { q: 'Search', status: 'Status', owner: 'Created by', valid: 'Valid until', amount: 'Amount', from: 'From', to: 'To' })} staffName={staffName} table={printTable} />
      </AdminPage>
    </AdminLayout>
  );
}
