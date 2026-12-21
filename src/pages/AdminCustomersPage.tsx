import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { CustomerDetailView } from '../components/admin/CustomerDetailView';
import { CustomerTypeChip } from '../components/admin/CustomerTypeChip';
import { CustomerTypePanel } from '../components/admin/CustomerTypePanel';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, Skeleton } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { customerExportTable } from '../lib/adminListExports';
import { callDealerDesk } from '../lib/dealerDesk';
import { callQuoteDesk } from '../lib/quoteDesk';
import { shownText } from '../lib/customerView';
import { downloadListCsv, downloadListExcel, labelledFilters, rowsFromExport } from '../lib/listDownload';
import { callListRpc, canExportPersonal, staffDisplayName } from '../lib/listRpc';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { useListFilters } from '../lib/useListFilters';
import { CUSTOMER_SEGMENT_OPTIONS } from '../lib/customerSegment';
import { INDIAN_STATES } from '../lib/indianStates';
import { formatIst } from '../lib/format';
import type { ExportTable } from '../lib/exportTable';

const FILTER_KEYS = ['q', 'kind', 'segment', 'state', 'orders', 'product', 'bought', 'from', 'to'] as const;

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
  const filters = useListFilters(FILTER_KEYS, '#/admin/customers');
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [orderDates, setOrderDates] = useState<Record<string, string>>({});
  const [paymentDates, setPaymentDates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(Boolean(contactId || orgId));
  const [loadError, setLoadError] = useState(false);
  const [loadTick, setLoadTick] = useState(0);
  const [isDealer, setIsDealer] = useState<boolean | null>(null);
  const [making, setMaking] = useState(false);
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [marketingOnly, setMarketingOnly] = useState(true);
  const [exportNote, setExportNote] = useState('');
  const toast = useAdminToast();
  const role = session.status === 'ready' ? session.role : '';
  const canMakeDealer = role === 'owner' || role === 'operations';
  const canExport = canExportPersonal(role);
  const detailKind = contactId ? 'contact' : orgId ? 'organisation' : null;

  useEffect(() => {
    if (session.status !== 'ready' || contactId || orgId) return;
    void callListRpc('admin_customer_list', {
      p_filters: filters.values,
      p_limit: 50,
      p_offset: 0,
    }).then((result) => {
      if (!result.ok) {
        toast(result.error, 'error');
        setRows([]);
        setTotal(0);
        return;
      }
      setRows(result.list.rows);
      setTotal(result.list.total);
    });
  }, [session.status, contactId, orgId, filters.values, toast]);

  useEffect(() => {
    if (session.status === 'ready') void staffDisplayName(session.userId).then(setStaffName);
  }, [session]);

  useEffect(() => {
    if (!supabase || session.status !== 'ready' || contactId || orgId) return;
    supabase.from('products').select('id, name').order('name').then(({ data }) => {
      setProducts((data ?? []) as { id: string; name: string }[]);
    });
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
        setLoadError(true);
        setLoading(false);
        return;
      }
      const next = result.result as Record<string, unknown>;
      const orders = Array.isArray(next.orders) ? (next.orders as Record<string, unknown>[]) : [];
      const payments = Array.isArray(next.payments) ? (next.payments as Record<string, unknown>[]) : [];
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

  async function exportRows(): Promise<ExportTable> {
    const result = await callQuoteDesk({
      action: 'export_customers',
      filters: { ...filters.values, ...(marketingOnly ? { marketing_only: '1' } : {}) },
    });
    if (!result.ok) throw new Error(result.error ?? 'The export could not be made.');
    const payload = result.result && typeof result.result === 'object' ? (result.result as { left_out?: number }) : {};
    const leftOut = marketingOnly ? Number(payload.left_out ?? 0) : 0;
    setExportNote(
      leftOut > 0
        ? `Left out ${leftOut} ${leftOut === 1 ? 'person' : 'people'} who did not agree to marketing messages.`
        : '',
    );
    return customerExportTable(rowsFromExport(result.result), leftOut);
  }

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
          ) : !contactId && !orgId && canExport ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={marketingOnly}
                  onChange={(event) => setMarketingOnly(event.target.checked)}
                />
                Only people who agreed to marketing messages
              </label>
              <DownloadMenu
                rowCount={total}
                onExcel={async () => { await downloadListExcel('customers', await exportRows()); }}
                onCsv={async () => { downloadListCsv('customers', await exportRows()); }}
                onPrint={async () => { setPrintTable(await exportRows()); window.setTimeout(() => window.print(), 50); }}
              />
            </div>
          ) : null
        }
      >
        {exportNote ? <p className="mb-3 text-sm" role="status">{exportNote}</p> : null}
        {!contactId && !orgId && (
          <div className="list-screen">
            <ListFilters
              searchPlaceholder="Name, phone, or GSTIN"
              searchValue={filters.searchDraft}
              onSearch={filters.setSearchDraft}
              controls={[
                { kind: 'select', key: 'kind', label: 'Kind', options: [{ value: 'person', label: 'Person' }, { value: 'organisation', label: 'Organisation' }] },
                { kind: 'select', key: 'segment', label: 'Type', options: CUSTOMER_SEGMENT_OPTIONS },
                { kind: 'select', key: 'state', label: 'State', options: INDIAN_STATES.map((item) => ({ value: item.name, label: item.name })) },
                { kind: 'select', key: 'orders', label: 'Has orders', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
                { kind: 'select', key: 'product', label: 'Product', options: products.map((item) => ({ value: item.id, label: item.name })) },
                { kind: 'select', key: 'bought', label: 'Has not bought', options: [{ value: 'no', label: 'Has not bought' }, { value: 'yes', label: 'Has bought' }] },
                { kind: 'dateRange' },
              ]}
              values={filters.values}
              onChange={filters.setFilter}
              onClear={filters.clear}
              shown={rows.length}
              total={total}
              noun="customers"
            />
            <ul className="space-y-2">
              {rows.map((row) => {
                const kind = String(row.kind);
                const href = kind === 'organisation'
                  ? `/#/admin/customers/org/${String(row.id)}`
                  : `/#/admin/customers/contact/${String(row.id)}`;
                return (
                  <li key={`${kind}-${String(row.id)}`} className="rounded-2xl border border-ink/8 bg-white px-4 py-3 shadow-sm">
                    <a className="font-semibold underline" href={href}>
                      {shownText(row.name) || 'Unnamed'}
                    </a>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-60">
                      <CustomerTypeChip segment={row.segment} />
                      <span>{kind === 'organisation' ? 'Organisation' : 'Person'}</span>
                      <span>Can message: {row.can_message ? 'Yes' : 'No'}</span>
                      {shownText(row.phone) ? <span>{shownText(row.phone)}</span> : null}
                      {shownText(row.gstin) ? <span>{shownText(row.gstin)}</span> : null}
                      {shownText(row.state) ? <span>{shownText(row.state)}</span> : null}
                      {row.created_at ? <span>{formatIst(String(row.created_at))}</span> : null}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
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
          <div className="space-y-4">
            <CustomerTypePanel
              kind={detailKind}
              recordId={contactId || orgId || ''}
              detail={detail}
              canEdit={role === 'owner' || role === 'operations' || role === 'developer'}
              onSaved={() => setLoadTick((tick) => tick + 1)}
            />
            <CustomerDetailView
              detail={detail}
              kind={detailKind}
              orderDates={orderDates}
              paymentDates={paymentDates}
            />
          </div>
        ) : null}
        {!contactId && !orgId ? (
          <PrintList
            title="Customers"
            filters={labelledFilters(filters.values, { q: 'Search', kind: 'Kind', segment: 'Type', state: 'State', orders: 'Has orders', product: 'Product', bought: 'Bought', from: 'From', to: 'To' })}
            staffName={staffName}
            table={printTable}
          />
        ) : null}
      </AdminPage>
    </AdminLayout>
  );
}
