import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog } from '../components/admin/AdminBits';
import { ActionNote, useActionNote, useBusyLock } from '../components/admin/ui/ActionFeedback';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, DataTable, StatusBadge } from '../components/admin/ui/primitives';
import { DownloadMenu } from '../components/admin/ui/DownloadMenu';
import { ListFilters } from '../components/admin/ui/ListFilters';
import { PrintList } from '../components/admin/ui/PrintList';
import {
  answerKeyLabel,
  answerValueLabel,
  consentSentence,
  hideLeadMessage,
  noteKindLabel,
  sourcePageLabel,
  utmRows,
} from '../content/adminLabels';
import { plainStaffError } from '../content/adminErrors';
import { callDealerDesk } from '../lib/dealerDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { rememberAdminReturn, useRememberAdminReturn } from '../lib/adminReturn';
import {
  followUpInputValue,
  followUpIsoFromInput,
  followUpQuickPicks,
  lostReasonError,
  relativeTime,
} from '../lib/adminDesk';
import { formatIst, leadTypeLabel, orderLabel } from '../lib/format';
import { guardMessage } from '../lib/staffCopy';
import { backToAdminList, revealAdminTarget } from '../lib/adminReveal';
import { waLink } from '../lib/wa';
import { leadExportTable } from '../lib/adminListExports';
import { downloadListCsv, downloadListExcel, labelledFilters, rowsFromExport } from '../lib/listDownload';
import { canExportPersonal, staffDisplayName } from '../lib/listRpc';
import { callQuoteDesk } from '../lib/quoteDesk';
import { CUSTOMER_SEGMENT_OPTIONS, suggestedSegmentFromPersona, type CustomerSegment } from '../lib/customerSegment';
import { istDayEndExclusiveIso, istDayStartIso, istToday, useListFilters } from '../lib/useListFilters';
import { INDIAN_STATES } from '../lib/indianStates';
import type { ExportTable } from '../lib/exportTable';

const TYPES = [
  'signup',
  'product_enquiry',
  'bulk',
  'distributor',
  'partner',
  'affiliate',
  'contact',
  'notify_me',
  'privacy',
] as const;
const STATUSES = ['new', 'contacted', 'qualified', 'won', 'lost', 'spam'] as const;
const FILTER_KEYS = [
  'q',
  'status',
  'type',
  'product',
  'state',
  'owner',
  'follow',
  'from',
  'to',
  'overdue',
  'followup',
  'unassigned',
  'ref',
] as const;
type LeadStatus = (typeof STATUSES)[number];

type LeadContact = {
  id: string;
  name: string | null;
  mobile_e164: string | null;
  email: string | null;
  persona: string | null;
  pincode: string | null;
  segment?: string | null;
} | null;

type LeadRow = {
  id: string;
  ref_no: string;
  type: string;
  status: string;
  created_at: string;
  state: string | null;
  district: string | null;
  organisation: string | null;
  quantity: number | null;
  message: string | null;
  answers: Record<string, unknown> | null;
  utm: Record<string, unknown> | null;
  source_page: string | null;
  owner_id: string | null;
  next_follow_up_at: string | null;
  lost_reason: string | null;
  product: { name: string; slug: string } | null;
  contact: LeadContact;
};

type StaffName = { id: string; full_name: string; role: string };
type NoteRow = { id: string; body: string; kind: string; created_at: string; actor_id: string };

type ConsentRow = {
  purpose: string;
  granted: boolean;
  notice_version: string;
  captured_at: string;
};

type AlertRow = {
  status: string;
  sent_at: string | null;
  attempts: number;
};

function hashRef(): string {
  return new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('ref') ?? '';
}

function staffError(raw: string): string {
  return plainStaffError(guardMessage(raw));
}

function LeadMessages({ error, statusError }: { error: string; statusError: string }) {
  const toast = useAdminToast();
  useEffect(() => {
    if (error) toast(error, 'error');
  }, [error, toast]);
  useEffect(() => {
    if (statusError) toast(statusError, 'error');
  }, [statusError, toast]);
  return null;
}

function alertCopy(row: AlertRow | null): string {
  if (!row || row.status === 'skipped') return 'No team alert is sent for this kind of lead.';
  if (row.status === 'sent')
    return `Team alerted ${row.sent_at ? formatIst(row.sent_at) : ''}`.trim();
  if (row.status === 'throttled') return 'Alert held during a spike';
  return 'Alert failed (will retry)';
}

export function AdminLeadsPage() {
  const session = useAdminSession();
  const filters = useListFilters(FILTER_KEYS, '#/admin/leads');
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<LeadRow | null>(null);
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [alert, setAlert] = useState<AlertRow | null>(null);
  const [statusError, setStatusError] = useState('');
  const [staff, setStaff] = useState<StaffName[]>([]);
  const [products, setProducts] = useState<{ slug: string; name: string }[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [noteBody, setNoteBody] = useState('');
  const [lostDraft, setLostDraft] = useState('');
  const [revealTick, setRevealTick] = useState(0);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [pendingLead, setPendingLead] = useState<LeadRow | null | 'leave'>(null);
  const [highlightNote, setHighlightNote] = useState('');
  const [printTable, setPrintTable] = useState<ExportTable | null>(null);
  const [staffName, setStaffName] = useState('');
  const [quoteTypeOpen, setQuoteTypeOpen] = useState(false);
  const [quoteType, setQuoteType] = useState<CustomerSegment | ''>('');
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const openedRef = useRef('');
  const rowsRef = useRef<LeadRow[]>([]);
  rowsRef.current = rows;
  const noteBodyRef = useRef(noteBody);
  noteBodyRef.current = noteBody;
  const callResult = useActionNote();
  const whatsappResult = useActionNote();
  const noteResult = useActionNote();
  const { busy, run } = useBusyLock();
  const canExport = session.status === 'ready' && canExportPersonal(session.role);

  const load = useCallback(async () => {
    if (!supabase || session.status !== 'ready') return;
    setError('');
    const search = filters.values.q ?? filters.values.ref ?? '';
    const digits = search.replace(/\D/g, '');
    const refQuery = /^L-\d{2}-\d{5}$/i.test(search.trim());
    const mobileQuery = !refQuery && digits.length >= 4;
    const nameQuery = !refQuery && !mobileQuery && search.trim().length > 0;
    let query = supabase
      .from('leads')
      .select(
        mobileQuery || nameQuery
          ? 'id, ref_no, type, status, created_at, state, district, organisation, quantity, message, answers, utm, source_page, owner_id, next_follow_up_at, lost_reason, product:products(name, slug), contact:contacts!inner(id, name, mobile_e164, email, persona, pincode, segment)'
          : 'id, ref_no, type, status, created_at, state, district, organisation, quantity, message, answers, utm, source_page, owner_id, next_follow_up_at, lost_reason, product:products(name, slug), contact:contacts(id, name, mobile_e164, email, persona, pincode, segment)',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })
      .range(page * 25, page * 25 + 24);
    if (filters.values.type) query = query.eq('type', filters.values.type as (typeof TYPES)[number]);
    if (filters.values.overdue === '1') {
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      query = query.eq('status', 'new').lt('created_at', cutoff);
    } else if (!filters.values.status) query = query.neq('status', 'spam');
    else query = query.eq('status', filters.values.status as LeadStatus);
    if (filters.values.product) query = query.eq('product.slug', filters.values.product);
    if (filters.values.state) query = query.ilike('state', filters.values.state);
    if (filters.values.owner === 'unassigned' || filters.values.unassigned === '1') query = query.is('owner_id', null);
    else if (filters.values.owner) query = query.eq('owner_id', filters.values.owner);
    const follow = filters.values.follow || (filters.values.followup === '1' ? 'overdue' : '');
    if (follow === 'overdue') {
      query = query
        .lt('next_follow_up_at', istDayStartIso(istToday()))
        .not('status', 'in', '("won","lost","spam")');
    } else if (follow === 'today') {
      query = query
        .gte('next_follow_up_at', istDayStartIso(istToday()))
        .lt('next_follow_up_at', istDayEndExclusiveIso(istToday()));
    } else if (follow === 'week') {
      const start = new Date(`${istToday()}T00:00:00+05:30`);
      const endDay = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000);
      const endStamp = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(endDay);
      query = query
        .gte('next_follow_up_at', istDayStartIso(istToday()))
        .lt('next_follow_up_at', istDayEndExclusiveIso(endStamp));
    }
    if (filters.values.from) query = query.gte('created_at', istDayStartIso(filters.values.from));
    if (filters.values.to) query = query.lt('created_at', istDayEndExclusiveIso(filters.values.to));
    if (refQuery) query = query.eq('ref_no', search.trim().toUpperCase());
    if (mobileQuery) query = query.ilike('contact.mobile_e164', `%${digits}%`);
    if (nameQuery) {
      query = query.or(`ref_no.ilike.%${search.trim()}%,contact.name.ilike.%${search.trim()}%`);
    }
    const { data, error: queryError, count: total } = await query;
    if (queryError) {
      setError(plainStaffError(queryError.message, queryError.code));
      setRows([]);
      return;
    }
    const list = (data ?? []) as unknown as LeadRow[];
    setRows(list);
    setCount(total ?? list.length);
    const wanted = hashRef().toUpperCase();
    if (wanted && openedRef.current !== wanted) {
      const match = list.find((row) => row.ref_no === wanted) ?? list[0] ?? null;
      setSelected(match);
      if (match) {
        openedRef.current = wanted;
        setRevealTick((tick) => tick + 1);
      }
    }
  }, [filters.values, page, session]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const sync = () => {
      const wanted = hashRef().toUpperCase();
      if (!wanted) return;
      const match = rowsRef.current.find((row) => row.ref_no === wanted);
      if (match) {
        openedRef.current = wanted;
        setSelected(match);
        setRevealTick((tick) => tick + 1);
        return;
      }
      openedRef.current = '';
      filters.setSearchDraft(wanted);
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [filters]);

  useEffect(() => {
    if (!revealTick || !selected?.id) return;
    const frame = window.requestAnimationFrame(() => {
      revealAdminTarget(detailHeading.current, true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [revealTick, selected?.id]);

  useRememberAdminReturn(session.status);

  useEffect(() => {
    const contactId = selected?.contact?.id;
    if (!supabase || !contactId) {
      setConsents([]);
      return;
    }
    supabase
      .from('consents')
      .select('purpose, granted, notice_version, captured_at')
      .eq('contact_id', contactId)
      .order('captured_at', { ascending: false })
      .then(({ data }) => setConsents((data ?? []) as ConsentRow[]));
  }, [selected]);

  useEffect(() => {
    if (!supabase || !selected) {
      setAlert(null);
      return;
    }
    supabase
      .from('lead_alerts')
      .select('status, sent_at, attempts')
      .eq('lead_id', selected.id)
      .maybeSingle()
      .then(({ data }) => setAlert((data ?? null) as AlertRow | null));
  }, [selected]);

  useEffect(() => {
    if (
      !supabase ||
      session.status !== 'ready' ||
      session.role === 'support' ||
      session.role === 'marketing'
    )
      return;
    supabase
      .from('admin_users')
      .select('id, full_name, role')
      .eq('is_active', true)
      .then(({ data }) => {
        setStaff(
          (data ?? []).filter((row) =>
            ['owner', 'operations', 'support'].includes(row.role),
          ) as StaffName[],
        );
      });
    supabase
      .from('products')
      .select('slug, name')
      .is('archived_at', null)
      .then(({ data }) => setProducts((data ?? []) as { slug: string; name: string }[]));
    void staffDisplayName(session.userId).then(setStaffName);
  }, [session]);

  useEffect(() => {
    if (!supabase || !selected) {
      setNotes([]);
      return;
    }
    supabase
      .from('lead_notes')
      .select('id, body, kind, created_at, actor_id')
      .eq('lead_id', selected.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setNotes((data ?? []) as unknown as NoteRow[]);
      });
  }, [selected]);

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!noteBodyRef.current.trim()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const onClick = (event: MouseEvent) => {
      if (!noteBodyRef.current.trim()) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a');
      const href = anchor?.getAttribute('href') ?? '';
      if (!href || href === window.location.pathname + window.location.hash) return;
      const nextHash = href.includes('#') ? href.slice(href.indexOf('#')) : '';
      if (nextHash.startsWith('#/admin/leads')) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingLead('leave');
      setDiscardOpen(true);
      (window as Window & { __cePendingLeave?: string }).__cePendingLeave = href;
    };
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  function requestSelect(row: LeadRow) {
    if (noteBody.trim() && selected && selected.id !== row.id) {
      setPendingLead(row);
      setDiscardOpen(true);
      return;
    }
    setSelected(row);
    setRevealTick((tick) => tick + 1);
  }

  async function saveNote(kind: 'call' | 'whatsapp' | 'note') {
    if (!supabase || session.status !== 'ready' || !selected || noteBody.trim().length < 1) return;
    const result = kind === 'call' ? callResult : kind === 'whatsapp' ? whatsappResult : noteResult;
    result.clear();
    const { error: insertError } = await supabase.from('lead_notes').insert({
      lead_id: selected.id,
      body: noteBody.trim(),
      kind,
      actor_id: session.userId,
    });
    if (insertError) {
      const text = staffError(insertError.message);
      setStatusError(text);
      result.fail(text);
      return;
    }
    setNoteBody('');
    await load();
    const { data } = await supabase
      .from('lead_notes')
      .select('id, body, kind, created_at, actor_id')
      .eq('lead_id', selected.id)
      .order('created_at', { ascending: false });
    const nextNotes = (data ?? []) as unknown as NoteRow[];
    setNotes(nextNotes);
    setHighlightNote(nextNotes[0]?.id ?? '');
    window.setTimeout(() => setHighlightNote(''), 1600);
    const { data: fresh } = await supabase.from('leads').select('status').eq('id', selected.id).single();
    if (fresh) setSelected({ ...selected, status: fresh.status as LeadStatus });
    result.succeed('Added');
  }

  async function changeStatus(id: string, next: LeadStatus) {
    if (!supabase) return;
    setStatusError('');
    const reason = next === 'lost' ? lostDraft : '';
    const blocked = lostReasonError(next, reason);
    if (blocked) {
      setStatusError(blocked);
      return;
    }
    const { error: updateError } = await supabase.rpc('admin_set_lead_status', {
      p_lead_id: id,
      p_status: next,
      p_lost_reason: reason,
    });
    if (updateError) {
      setStatusError(staffError(updateError.message));
      return;
    }
    await load();
    setSelected((current) =>
      current && current.id === id ? { ...current, status: next } : current,
    );
  }

  async function exportRows(): Promise<ExportTable> {
    const result = await callQuoteDesk({
      action: 'export_leads',
      filters: {
        ...filters.values,
        follow: filters.values.follow || (filters.values.followup === '1' ? 'overdue' : ''),
        owner: filters.values.owner || (filters.values.unassigned === '1' ? 'unassigned' : ''),
        q: filters.values.q || filters.values.ref || '',
      },
    });
    if (!result.ok) throw new Error(result.error ?? 'The export could not be made.');
    return leadExportTable(rowsFromExport(result.result));
  }

  if (session.status !== 'ready') {
    const message =
      session.status === 'loading'
        ? 'Checking your staff session…'
        : session.status === 'needs_mfa'
          ? 'Finish two-step verification before opening leads.'
          : session.status === 'no_role'
            ? 'This account has no admin role.'
            : 'Sign in on the staff page to see leads.';
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-ink">{message}</p>
        <a
          href="/#/admin"
          className="mt-4 inline-block text-sm font-semibold text-leaf underline"
          onClick={rememberAdminReturn}
        >
          Go to staff sign-in
        </a>
      </main>
    );
  }

  const answers = Object.entries(selected?.answers ?? {});
  const cameFrom = utmRows(selected?.utm);
  const showMessage = selected ? !hideLeadMessage(selected.message, selected.source_page) : false;
  const privacyLead = selected?.type === 'privacy';
  const noteReady = noteBody.trim().length > 0;

  return (
    <AdminLayout>
      <LeadMessages error={error} statusError={statusError} />
      <AdminPage
        title="Leads"
        pageKey="leads"
        help={`${count} matching`}
        actions={
          canExport ? (
            <DownloadMenu
              rowCount={count}
              onExcel={async () => {
                await downloadListExcel('leads', await exportRows());
              }}
              onCsv={async () => {
                downloadListCsv('leads', await exportRows());
              }}
              onPrint={async () => {
                setPrintTable(await exportRows());
                window.setTimeout(() => window.print(), 50);
              }}
            />
          ) : null
        }
      >
        <div className="list-screen">
          <ListFilters
            searchPlaceholder="Reference, name, or mobile"
            searchValue={filters.searchDraft}
            onSearch={filters.setSearchDraft}
            controls={[
              {
                kind: 'select',
                key: 'status',
                label: 'Status',
                options: STATUSES.map((item) => ({ value: item, label: orderLabel(item) })),
              },
              {
                kind: 'select',
                key: 'type',
                label: 'Type',
                options: TYPES.map((item) => ({ value: item, label: leadTypeLabel(item) })),
              },
              {
                kind: 'select',
                key: 'product',
                label: 'Product',
                options: products.map((item) => ({ value: item.slug, label: item.name })),
              },
              {
                kind: 'select',
                key: 'state',
                label: 'State',
                options: INDIAN_STATES.map((item) => ({ value: item.name, label: item.name })),
              },
              {
                kind: 'select',
                key: 'owner',
                label: 'Owner',
                options: [
                  { value: 'unassigned', label: 'Unassigned' },
                  ...staff.map((person) => ({ value: person.id, label: person.full_name })),
                ],
              },
              {
                kind: 'select',
                key: 'follow',
                label: 'Follow-up due',
                options: [
                  { value: 'overdue', label: 'Overdue' },
                  { value: 'today', label: 'Today' },
                  { value: 'week', label: 'This week' },
                ],
              },
              { kind: 'dateRange' },
            ]}
            values={filters.values}
            onChange={(key, value) => {
              setPage(0);
              filters.setFilter(key, value);
            }}
            onClear={() => {
              setPage(0);
              filters.clear();
            }}
            shown={rows.length}
            total={count}
            noun="leads"
          />
          <DataTable
            zebra
            empty={
              error ? null : (
                <p className="text-sm text-ink-60">
                  {session.role === 'support' || session.role === 'marketing'
                    ? 'No leads are assigned to you.'
                    : 'No leads yet.'}
                </p>
              )
            }
            columns={[
              { key: 'ref', label: 'Ref', render: (row) => String(row.ref_no) },
              {
                key: 'received',
                label: 'Received',
                render: (row) => formatIst(String(row.created_at)),
              },
              { key: 'type', label: 'Type', render: (row) => leadTypeLabel(String(row.type)) },
              {
                key: 'status',
                label: 'Status',
                render: (row) => (
                  <span className="inline-flex items-center gap-2">
                    <StatusBadge code={String(row.status)} />
                    {row.overdue ? (
                      <span className="text-xs font-semibold text-chilli">Overdue</span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'owner',
                label: 'Owner',
                render: (row) => (
                  <span className={row.followDue ? 'text-chilli' : ''}>{String(row.ownerLabel)}</span>
                ),
              },
              { key: 'name', label: 'Name', render: (row) => String(row.nameLabel) },
              { key: 'mobile', label: 'Mobile', render: (row) => String(row.mobileLabel) },
              { key: 'place', label: 'Place', render: (row) => String(row.place) },
              { key: 'product', label: 'Product', render: (row) => String(row.productName) },
            ]}
            cards={(row) => (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-heading font-semibold">{String(row.ref_no)}</span>
                  <span className="inline-flex items-center gap-2">
                    <StatusBadge code={String(row.status)} />
                    {row.overdue ? (
                      <span className="text-xs font-semibold text-chilli">Overdue</span>
                    ) : null}
                  </span>
                </div>
                <p className="mt-1">{String(row.nameLabel)}</p>
                <p className="text-ink-60">{leadTypeLabel(String(row.type))}</p>
                <p className="text-xs text-ink-60">{formatIst(String(row.created_at))}</p>
              </>
            )}
            rows={rows.map((row) => {
              const overdue =
                Boolean(row.next_follow_up_at) &&
                String(row.next_follow_up_at) < istDayStartIso(istToday()) &&
                !['won', 'lost', 'spam'].includes(row.status);
              return {
                key: row.id,
                ref_no: row.ref_no,
                created_at: row.created_at,
                type: row.type,
                status: row.status,
                overdue,
                followDue: Boolean(
                  row.next_follow_up_at && new Date(row.next_follow_up_at).getTime() <= Date.now(),
                ),
                ownerLabel:
                  row.owner_id && row.owner_id === session.userId
                    ? 'You'
                    : (staff.find((person) => person.id === row.owner_id)?.full_name ?? 'Unassigned'),
                nameLabel: row.contact ? row.contact.name || '—' : 'Hidden for your role',
                mobileLabel: row.contact?.mobile_e164 ?? (row.contact ? '—' : 'Hidden for your role'),
                place: [row.district, row.state].filter(Boolean).join(', ') || '—',
                productName: row.product?.name ?? '—',
                rowClass: overdue ? 'bg-chilli-light' : '',
                selected: selected?.id === row.id,
                anchorId: row.id,
                onClick: () => requestSelect(row),
              };
            })}
          />
          <div className="mt-4 flex gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={page === 0}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={(page + 1) * 25 >= count}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </Button>
          </div>
          {selected && (
            <section className="mt-6 scroll-mt-28 rounded-3xl border border-ink/10 bg-white p-5">
              <button
                type="button"
                className="mb-3 text-sm font-semibold text-leaf underline"
                onClick={() => {
                  if (noteBody.trim()) {
                    setPendingLead('leave');
                    setDiscardOpen(true);
                    return;
                  }
                  backToAdminList(selected.id);
                }}
              >
                Back to list
              </button>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  ref={detailHeading}
                  tabIndex={-1}
                  className="scroll-mt-28 font-heading text-lg font-bold outline-none focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-leaf"
                >
                  {selected.ref_no}
                </h2>
                <div className="flex items-center gap-1">
                  <InfoTip helpKey="leads.status" />
                  <select
                    className="rounded-full border px-3 py-2 text-sm"
                    value={selected.status}
                    onChange={(event) => changeStatus(selected.id, event.target.value as LeadStatus)}
                  >
                    {STATUSES.map((item) => (
                      <option key={item} value={item}>
                        {orderLabel(item)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="mt-2 block text-sm">
                Lost reason
                <input
                  className="mt-1 w-full rounded-xl border px-3 py-2"
                  maxLength={300}
                  value={lostDraft}
                  onChange={(event) => setLostDraft(event.target.value)}
                />
              </label>
              <Button
                type="button"
                variant="secondary"
                className="mt-2"
                loading={busy === 'lost'}
                onClick={() => void run('lost', () => changeStatus(selected.id, 'lost'))}
              >
                {busy === 'lost' ? 'Saving...' : 'Mark lost'}
              </Button>
              {session.status === 'ready' &&
                session.role !== 'support' &&
                session.role !== 'marketing' && (
                  <>
                    <label className="mt-3 block text-sm">
                      <span className="inline-flex items-center gap-1">
                        Owner
                        <InfoTip helpKey="leads.owner" />
                      </span>
                      <select
                        className="mt-1 rounded-full border px-3 py-2"
                        value={selected.owner_id ?? ''}
                        onChange={async (event) => {
                          if (!supabase) return;
                          const ownerId = event.target.value;
                          const { error: rpcError } = await supabase.rpc('admin_assign_lead', {
                            p_lead_id: selected.id,
                            p_owner_id: ownerId,
                          });
                          if (rpcError) setStatusError(staffError(rpcError.message));
                          else setSelected({ ...selected, owner_id: ownerId });
                        }}
                      >
                        <option value="">Unassigned</option>
                        {staff.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              <div className="mt-3 flex items-center gap-1">
                <span className="text-sm font-semibold">Follow-up</span>
                <InfoTip helpKey="leads.followUp" />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['Tomorrow 10:00', 'In 3 days', 'Next Monday 10:00'] as const).map((label) => (
                  <Button
                    key={label}
                    type="button"
                    variant="secondary"
                    loading={busy === label}
                    onClick={() =>
                      void run(label, async () => {
                        if (!supabase) return;
                        const picks = followUpQuickPicks(new Date());
                        const when =
                          label === 'Tomorrow 10:00'
                            ? picks.tomorrow
                            : label === 'In 3 days'
                              ? picks.in3Days
                              : picks.nextMonday;
                        const { error: rpcError } = await supabase.rpc('admin_set_follow_up', {
                          p_lead_id: selected.id,
                          p_at: when.toISOString(),
                        });
                        setStatusError(rpcError ? staffError(rpcError.message) : '');
                        if (!rpcError)
                          setSelected({ ...selected, next_follow_up_at: when.toISOString() });
                      })
                    }
                  >
                    {busy === label ? 'Saving...' : label}
                  </Button>
                ))}
                <input
                  aria-label="Follow-up time"
                  className="rounded-full border px-3 py-1 text-xs"
                  type="datetime-local"
                  value={followUpInputValue(selected.next_follow_up_at)}
                  onChange={async (event) => {
                    if (!supabase || !event.target.value) return;
                    const when = followUpIsoFromInput(event.target.value);
                    const { error: rpcError } = await supabase.rpc('admin_set_follow_up', {
                      p_lead_id: selected.id,
                      p_at: when,
                    });
                    setStatusError(rpcError ? staffError(rpcError.message) : '');
                    if (!rpcError) setSelected({ ...selected, next_follow_up_at: when });
                  }}
                />
              </div>
              {selected.next_follow_up_at && (
                <p
                  className={`mt-2 text-sm ${new Date(selected.next_follow_up_at).getTime() <= Date.now() ? 'text-chilli' : ''}`}
                >
                  Follow-up {formatIst(selected.next_follow_up_at)}
                </p>
              )}
              <div className="mt-4 space-y-2">
                <label className="block text-sm font-semibold">
                  Add a note
                  <textarea
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm font-normal"
                    maxLength={2000}
                    placeholder="What happened? e.g. Called, wants 2 Boxes, call back Friday"
                    value={noteBody}
                    onChange={(event) => setNoteBody(event.target.value)}
                    onKeyDown={(event) => {
                      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                        event.preventDefault();
                        void run('note', () => saveNote('note'));
                      }
                    }}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {!privacyLead ? (
                    <>
                      <span className="inline-flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          loading={busy === 'call'}
                          disabled={!noteReady || Boolean(busy)}
                          title={!noteReady ? 'Type a note first' : undefined}
                          onClick={() => void run('call', () => saveNote('call'))}
                        >
                          {busy === 'call' ? 'Saving...' : 'Log call'}
                        </Button>
                        <ActionNote text={callResult.text} tone={callResult.tone} />
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          loading={busy === 'whatsapp'}
                          disabled={!noteReady || Boolean(busy)}
                          title={!noteReady ? 'Type a note first' : undefined}
                          onClick={() => void run('whatsapp', () => saveNote('whatsapp'))}
                        >
                          {busy === 'whatsapp' ? 'Saving...' : 'Log WhatsApp'}
                        </Button>
                        <ActionNote text={whatsappResult.text} tone={whatsappResult.tone} />
                      </span>
                    </>
                  ) : null}
                  <span className="inline-flex items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      loading={busy === 'note'}
                      disabled={!noteReady || Boolean(busy)}
                      title={!noteReady ? 'Type a note first' : undefined}
                      onClick={() => void run('note', () => saveNote('note'))}
                    >
                      {busy === 'note' ? 'Saving...' : 'Save note'}
                    </Button>
                    <ActionNote text={noteResult.text} tone={noteResult.tone} />
                  </span>
                  {!noteReady ? <span className="text-xs text-ink-60">Type a note first</span> : null}
                </div>
                {notes.map((note) => (
                  <article
                    key={note.id}
                    className={`rounded-2xl p-3 text-sm ${highlightNote === note.id ? 'bg-marigold/30' : 'bg-sand'}`}
                  >
                    <p className="text-xs text-ink-60">
                      {noteKindLabel(note.kind)} ·{' '}
                      {staff.find((person) => person.id === note.actor_id)?.full_name ?? 'Staff'} ·{' '}
                      {formatIst(note.created_at)} ({relativeTime(note.created_at)})
                    </p>
                    <p>{note.body}</p>
                  </article>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {privacyLead ? (
                  <a className="text-sm font-semibold text-leaf underline" href="#/admin/privacy">
                    Handle this in Privacy requests
                  </a>
                ) : null}
                {!privacyLead && ['distributor', 'partner'].includes(selected.type) ? (
                  <span className="inline-flex items-center gap-1">
                    <Button
                      type="button"
                      variant="secondary"
                      loading={busy === 'convert'}
                      onClick={() =>
                        void run('convert', async () => {
                          const result = await callDealerDesk({
                            action: 'convert_lead',
                            lead_id: selected.id,
                          });
                          if (!result.ok) {
                            setStatusError(plainStaffError(result.error ?? 'That lead could not be converted.'));
                            return;
                          }
                          window.location.hash = `#/admin/dealers/${String(result.result)}`;
                        })
                      }
                    >
                      {busy === 'convert' ? 'Creating...' : 'Convert to dealer applicant'}
                    </Button>
                    <InfoTip helpKey="leads.convert" />
                  </span>
                ) : null}
                {!privacyLead &&
                ['bulk', 'distributor', 'partner', 'product_enquiry', 'contact'].includes(
                  selected.type,
                ) ? (
                  <span className="inline-flex flex-col items-start gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          const saved = selected.contact?.segment ?? '';
                          setQuoteType((saved || suggestedSegmentFromPersona(selected.contact?.persona)) as CustomerSegment | '');
                          setQuoteTypeOpen(true);
                        }}
                      >
                        Create quote
                      </Button>
                      <InfoTip helpKey="leads.quote" />
                    </span>
                    {quoteTypeOpen ? (
                      <span className="flex flex-wrap items-end gap-2 rounded-2xl border border-ink/8 bg-white p-3">
                        <label className="text-sm">
                          Customer type
                          <select
                            aria-label="Customer type"
                            className="mt-1 block min-h-11 rounded-xl border border-ink/15 bg-white px-3 text-sm"
                            value={quoteType}
                            onChange={(event) => setQuoteType(event.target.value as CustomerSegment | '')}
                          >
                            <option value="">Choose a type</option>
                            {CUSTOMER_SEGMENT_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </label>
                        {!selected.contact?.segment && suggestedSegmentFromPersona(selected.contact?.persona) ? (
                          <span className="text-xs text-ink-60">Suggested from website form</span>
                        ) : null}
                        <Button
                          type="button"
                          loading={busy === 'quote-type'}
                          onClick={() =>
                            void run('quote-type', async () => {
                              if (!quoteType || !selected.contact?.id) {
                                setStatusError('Choose a customer type.');
                                return;
                              }
                              const result = await callQuoteDesk({
                                action: 'set_contact_segment',
                                contact_id: selected.contact.id,
                                segment: quoteType,
                              });
                              if (!result.ok) {
                                setStatusError(plainStaffError(result.error ?? 'That type could not be saved.'));
                                return;
                              }
                              window.location.hash = `#/admin/quotes/new?lead=${selected.id}`;
                            })
                          }
                        >
                          Save type and create quote
                        </Button>
                      </span>
                    ) : null}
                  </span>
                ) : !privacyLead ? (
                  <span className="inline-flex items-center gap-1">
                    <Button type="button" variant="secondary" disabled>
                      Create quote
                    </Button>
                    <InfoTip helpKey="leads.quote" />
                  </span>
                ) : null}
              </div>
              <p className="mt-3 text-sm text-ink">{alertCopy(alert)}</p>
              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-ink-60">Type</dt>
                  <dd>{leadTypeLabel(selected.type)}</dd>
                </div>
                <div>
                  <dt className="text-ink-60">Received</dt>
                  <dd>{formatIst(selected.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-ink-60">Name</dt>
                  <dd>{selected.contact ? selected.contact.name || '—' : 'Hidden for your role'}</dd>
                </div>
                <div>
                  <dt className="text-ink-60">Mobile</dt>
                  <dd>
                    {selected.contact?.mobile_e164 ? (
                      <>
                        <a className="underline" href={`tel:${selected.contact.mobile_e164}`}>
                          {selected.contact.mobile_e164}
                        </a>
                        {' · '}
                        <a
                          className="underline"
                          href={waLink({ type: 'custom', message: `Hi, about ${selected.ref_no}` })}
                        >
                          WhatsApp
                        </a>
                      </>
                    ) : selected.contact ? (
                      '—'
                    ) : (
                      'Hidden for your role'
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-60">Place</dt>
                  <dd>{[selected.district, selected.state].filter(Boolean).join(', ') || '—'}</dd>
                </div>
                <div>
                  <dt className="text-ink-60">Product</dt>
                  <dd>{selected.product?.name ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-ink-60">Organisation</dt>
                  <dd>{selected.organisation || '—'}</dd>
                </div>
                <div>
                  <dt className="text-ink-60">Quantity</dt>
                  <dd>{selected.quantity ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-ink-60">Source</dt>
                  <dd>{sourcePageLabel(selected.source_page)}</dd>
                </div>
              </dl>
              {showMessage && <p className="mt-4 text-sm">{selected.message}</p>}
              {answers.length > 0 ? (
                <>
                  <h3 className="mt-4 text-xs font-bold uppercase">Answers</h3>
                  <dl className="text-sm">
                    {answers.map(([key, value]) => (
                      <div key={key} className="grid grid-cols-2 gap-2 border-t border-ink/10 py-1">
                        <dt>{answerKeyLabel(key)}</dt>
                        <dd>{answerValueLabel(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : null}
              {cameFrom.length > 0 ? (
                <>
                  <h3 className="mt-4 text-xs font-bold uppercase">Where this lead came from</h3>
                  <dl className="text-sm">
                    {cameFrom.map((row) => (
                      <div key={row.label} className="grid grid-cols-2 gap-2 border-t border-ink/10 py-1">
                        <dt>{row.label}</dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : null}
              <h3 className="mt-4 text-xs font-bold uppercase">Consents</h3>
              <ul className="text-sm">
                {consents.map((consent) => (
                  <li key={`${consent.purpose}-${consent.captured_at}`}>
                    {consentSentence(consent.purpose, consent.granted, consent.captured_at)}
                    <details className="mt-1 text-xs text-ink-60">
                      <summary className="cursor-pointer">Details</summary>
                      <p>Privacy notice version: {consent.notice_version}</p>
                    </details>
                  </li>
                ))}
                {consents.length === 0 && <li className="text-ink-60">None visible.</li>}
              </ul>
            </section>
          )}
        </div>
        <PrintList
          title="Leads"
          filters={labelledFilters(filters.values, {
            q: 'Search',
            status: 'Status',
            type: 'Type',
            product: 'Product',
            state: 'State',
            owner: 'Owner',
            follow: 'Follow-up',
            from: 'From',
            to: 'To',
          })}
          staffName={staffName}
          table={printTable}
        />
        <ConfirmDialog
          open={discardOpen}
          title="Unsaved note"
          body="You have an unsaved note. Discard it?"
          confirmLabel="Discard"
          onCancel={() => {
            setDiscardOpen(false);
            setPendingLead(null);
          }}
          onConfirm={() => {
            setNoteBody('');
            setDiscardOpen(false);
            if (pendingLead === 'leave') {
              const pendingHref = (window as Window & { __cePendingLeave?: string }).__cePendingLeave;
              delete (window as Window & { __cePendingLeave?: string }).__cePendingLeave;
              if (pendingHref) window.location.assign(pendingHref);
              else if (selected) backToAdminList(selected.id);
            } else if (pendingLead) {
              setSelected(pendingLead);
              setRevealTick((tick) => tick + 1);
            }
            setPendingLead(null);
          }}
        />
      </AdminPage>
    </AdminLayout>
  );
}
