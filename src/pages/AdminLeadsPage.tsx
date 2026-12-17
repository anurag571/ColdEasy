import { useCallback, useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { DataTable, StatusBadge } from '../components/admin/ui/primitives';
import { callDealerDesk } from '../lib/dealerDesk';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { rememberAdminReturn, useRememberAdminReturn } from '../lib/adminReturn';
import { followUpQuickPicks, lostReasonError, relativeTime } from '../lib/adminDesk';
import { formatIst, leadTypeLabel } from '../lib/format';
import { guardMessage } from '../lib/staffCopy';
import { waLink } from '../lib/wa';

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
type LeadType = (typeof TYPES)[number];
type LeadStatus = (typeof STATUSES)[number];

type LeadContact = {
  id: string;
  name: string | null;
  mobile_e164: string | null;
  email: string | null;
  persona: string | null;
  pincode: string | null;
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

function humanKey(key: string): string {
  return key.replace(/_/g, ' ');
}

function hashRef(): string {
  return new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('ref') ?? '';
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
  if (!row || row.status === 'skipped') return 'No alert for this type';
  if (row.status === 'sent')
    return `Team alerted ${row.sent_at ? formatIst(row.sent_at) : ''}`.trim();
  if (row.status === 'throttled') return 'Alert held during a spike';
  return 'Alert failed (will retry)';
}

export function AdminLeadsPage() {
  const session = useAdminSession();
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [type, setType] = useState<LeadType | 'all'>(() => {
    const value = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('type') ?? '';
    return (TYPES as readonly string[]).includes(value) ? (value as LeadType) : 'all';
  });
  const [status, setStatus] = useState<LeadStatus | 'all'>('all');
  const [search, setSearch] = useState(hashRef);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<LeadRow | null>(null);
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [alert, setAlert] = useState<AlertRow | null>(null);
  const [overdueOnly, setOverdueOnly] = useState(
    () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('overdue') === '1',
  );
  const [statusError, setStatusError] = useState('');
  const [desk, setDesk] = useState<'all' | 'mine' | 'due' | 'unassigned'>('all');
  const [staff, setStaff] = useState<StaffName[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [noteBody, setNoteBody] = useState('');
  const [noteKind, setNoteKind] = useState('note');
  const [lostDraft, setLostDraft] = useState('');

  const load = useCallback(async () => {
    if (!supabase || session.status !== 'ready') return;
    setError('');
    const digits = search.replace(/\D/g, '');
    const refQuery = /^L-\d{2}-\d{5}$/i.test(search.trim());
    const mobileQuery = !refQuery && digits.length >= 4;
    let query = supabase
      .from('leads')
      .select(
        mobileQuery
          ? 'id, ref_no, type, status, created_at, state, district, organisation, quantity, message, answers, utm, source_page, owner_id, next_follow_up_at, lost_reason, product:products(name, slug), contact:contacts!inner(id, name, mobile_e164, email, persona, pincode)'
          : 'id, ref_no, type, status, created_at, state, district, organisation, quantity, message, answers, utm, source_page, owner_id, next_follow_up_at, lost_reason, product:products(name, slug), contact:contacts(id, name, mobile_e164, email, persona, pincode)',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })
      .range(page * 25, page * 25 + 24);
    if (type !== 'all') query = query.eq('type', type);
    if (overdueOnly) {
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      query = query.eq('status', 'new').lt('created_at', cutoff);
    } else if (status === 'all') query = query.neq('status', 'spam');
    else query = query.eq('status', status);
    if (desk === 'mine' && session.status === 'ready') query = query.eq('owner_id', session.userId);
    if (desk === 'unassigned') query = query.is('owner_id', null);
    if (desk === 'due')
      query = query
        .lte('next_follow_up_at', new Date().toISOString())
        .not('status', 'in', '("won","lost","spam")');
    if (refQuery) query = query.eq('ref_no', search.trim().toUpperCase());
    if (mobileQuery) query = query.ilike('contact.mobile_e164', `%${digits}%`);
    const { data, error: queryError, count: total } = await query;
    if (queryError) {
      setError(queryError.message);
      setRows([]);
      return;
    }
    const list = (data ?? []) as unknown as LeadRow[];
    setRows(list);
    setCount(total ?? list.length);
    const wanted = hashRef().toUpperCase();
    if (wanted) setSelected(list.find((row) => row.ref_no === wanted) ?? list[0] ?? null);
  }, [desk, overdueOnly, page, search, session, status, type]);

  useEffect(() => {
    load();
  }, [load]);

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
      setStatusError(guardMessage(updateError.message));
      return;
    }
    await load();
    setSelected((current) =>
      current && current.id === id ? { ...current, status: next } : current,
    );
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

  return (
    <AdminLayout>
      <LeadMessages error={error} statusError={statusError} />
      <AdminPage title="Leads" pageKey="leads" help={`${count} matching`}>
        <div className="mb-3 flex flex-wrap gap-2">
          {(['all', 'mine', 'due', 'unassigned'] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={`rounded-full px-3 py-1 text-sm ${desk === item ? 'bg-ink text-cream' : 'border border-ink/15'}`}
              onClick={() => {
                setPage(0);
                setDesk(item);
              }}
            >
              {item === 'all'
                ? 'All'
                : item === 'mine'
                  ? 'My leads'
                  : item === 'due'
                    ? 'Follow-ups due'
                    : 'Unassigned'}
            </button>
          ))}
        </div>
        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select
            className="rounded-full border border-ink/15 bg-white px-3 py-2 text-sm"
            value={type}
            onChange={(event) => {
              setPage(0);
              setType(event.target.value as LeadType | 'all');
            }}
          >
            <option value="all">All types</option>
            {TYPES.map((item) => (
              <option key={item} value={item}>
                {leadTypeLabel(item)}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            <InfoTip helpKey="leads.status" />
            <select
              aria-label="Lead status"
              className="min-w-0 flex-1 rounded-full border border-ink/15 bg-white px-3 py-2 text-sm"
              value={status}
              onChange={(event) => {
                setPage(0);
                setOverdueOnly(false);
                setStatus(event.target.value as LeadStatus | 'all');
              }}
            >
              <option value="all">All except spam</option>
              {STATUSES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <input
            className="rounded-full border border-ink/15 bg-white px-3 py-2 text-sm"
            placeholder="Ref or mobile"
            value={search}
            onChange={(event) => {
              setPage(0);
              setSearch(event.target.value);
            }}
          />
          <button
            type="button"
            aria-pressed={overdueOnly}
            className={`rounded-full border px-3 py-2 text-sm ${overdueOnly ? 'border-leaf bg-leaf/10' : 'border-ink/15 bg-white'}`}
            onClick={() => {
              setPage(0);
              setOverdueOnly((value) => !value);
            }}
          >
            Waiting over 24h
          </button>
        </div>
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
                <StatusBadge code={String(row.status)} />
              </div>
              <p className="mt-1">{String(row.nameLabel)}</p>
              <p className="text-ink-60">{leadTypeLabel(String(row.type))}</p>
              <p className="text-xs text-ink-60">{formatIst(String(row.created_at))}</p>
            </>
          )}
          rows={rows.map((row) => {
            const overdue =
              row.status === 'new' &&
              new Date(row.created_at).getTime() < Date.now() - 24 * 60 * 60 * 1000;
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
              onClick: () => setSelected(row),
            };
          })}
        />
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="rounded-full border px-3 py-1 text-xs"
            disabled={page === 0}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="rounded-full border px-3 py-1 text-xs"
            disabled={(page + 1) * 25 >= count}
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </button>
        </div>
        {selected && (
          <section className="mt-6 rounded-3xl border border-ink/10 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-lg font-bold">{selected.ref_no}</h2>
              <div className="flex items-center gap-1">
                <InfoTip helpKey="leads.status" />
                <select
                  className="rounded-full border px-3 py-2 text-sm"
                  value={selected.status}
                  onChange={(event) => changeStatus(selected.id, event.target.value as LeadStatus)}
                >
                  {STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {item}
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
            <button
              type="button"
              className="mt-2 rounded-full border px-3 py-1 text-xs"
              onClick={() => changeStatus(selected.id, 'lost')}
            >
              Mark lost
            </button>
            {session.status === 'ready' &&
              session.role !== 'support' &&
              session.role !== 'marketing' && (
                <>
                  <div className="mt-3 flex items-center gap-1">
                    <span className="text-sm">Owner</span>
                    <InfoTip helpKey="leads.owner" />
                  </div>
                  <label className="block text-sm">
                    Owner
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
                        if (rpcError) setStatusError(guardMessage(rpcError.message));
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
                <button
                  key={label}
                  type="button"
                  className="rounded-full border px-3 py-1 text-xs"
                  onClick={async () => {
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
                    setStatusError(rpcError ? guardMessage(rpcError.message) : '');
                    if (!rpcError)
                      setSelected({ ...selected, next_follow_up_at: when.toISOString() });
                  }}
                >
                  {label}
                </button>
              ))}
              <input
                aria-label="Follow-up time"
                className="rounded-full border px-3 py-1 text-xs"
                type="datetime-local"
                onChange={async (event) => {
                  if (!supabase || !event.target.value) return;
                  const when = new Date(event.target.value);
                  const { error: rpcError } = await supabase.rpc('admin_set_follow_up', {
                    p_lead_id: selected.id,
                    p_at: when.toISOString(),
                  });
                  setStatusError(rpcError ? guardMessage(rpcError.message) : '');
                  if (!rpcError)
                    setSelected({ ...selected, next_follow_up_at: when.toISOString() });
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
              {notes.map((note) => (
                <article key={note.id} className="rounded-2xl bg-sand p-3 text-sm">
                  <p className="text-xs uppercase text-ink-60">
                    {note.kind} ·{' '}
                    {staff.find((person) => person.id === note.actor_id)?.full_name ?? 'Staff'} ·{' '}
                    <span title={formatIst(note.created_at)}>{relativeTime(note.created_at)}</span>
                  </p>
                  <p>{note.body}</p>
                </article>
              ))}
              <textarea
                className="w-full rounded-xl border px-3 py-2 text-sm"
                maxLength={2000}
                value={noteBody}
                onChange={(event) => setNoteBody(event.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <select
                  className="rounded-full border px-3 py-1 text-xs"
                  value={noteKind}
                  onChange={(event) => setNoteKind(event.target.value)}
                >
                  {['note', 'call', 'whatsapp', 'email', 'visit'].map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="rounded-full border px-3 py-1 text-xs"
                  onClick={() => {
                    setNoteKind('call');
                  }}
                >
                  Log call
                </button>
                <button
                  type="button"
                  className="rounded-full border px-3 py-1 text-xs"
                  onClick={() => {
                    setNoteKind('whatsapp');
                  }}
                >
                  Log WhatsApp
                </button>
                <button
                  type="button"
                  className="rounded-full bg-leaf px-3 py-1 text-xs font-semibold text-white"
                  onClick={async () => {
                    if (!supabase || session.status !== 'ready' || noteBody.trim().length < 1)
                      return;
                    const actorId = session.userId;
                    const { error: insertError } = await supabase
                      .from('lead_notes')
                      .insert({
                        lead_id: selected.id,
                        body: noteBody.trim(),
                        kind: noteKind,
                        actor_id: actorId,
                      });
                    if (insertError) {
                      setStatusError(guardMessage(insertError.message));
                      return;
                    }
                    setNoteBody('');
                    await load();
                    const { data } = await supabase
                      .from('lead_notes')
                      .select('id, body, kind, created_at, actor_id')
                      .eq('lead_id', selected.id)
                      .order('created_at', { ascending: false });
                    setNotes((data ?? []) as unknown as NoteRow[]);
                    const { data: fresh } = await supabase
                      .from('leads')
                      .select('status')
                      .eq('id', selected.id)
                      .single();
                    if (fresh) setSelected({ ...selected, status: fresh.status as LeadStatus });
                  }}
                >
                  Save note
                </button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <InfoTip helpKey="leads.convert" />
              <InfoTip helpKey="leads.quote" />
              {['distributor', 'partner'].includes(selected.type) ? (
                <button
                  type="button"
                  className="rounded-full border px-3 py-1 text-xs"
                  onClick={() => {
                    void callDealerDesk({ action: 'convert_lead', lead_id: selected.id }).then(
                      (result) => {
                        if (!result.ok) {
                          setStatusError(result.error ?? 'That lead could not be converted.');
                          return;
                        }
                        window.location.hash = `#/admin/dealers/${String(result.result)}`;
                      },
                    );
                  }}
                >
                  Convert to dealer applicant
                </button>
              ) : null}
              {['bulk', 'distributor', 'partner', 'product_enquiry', 'contact'].includes(
                selected.type,
              ) ? (
                <a
                  className="rounded-full border px-3 py-1 text-xs"
                  href={`/#/admin/quotes/new?lead=${selected.id}`}
                >
                  Create quote
                </a>
              ) : (
                <button type="button" className="rounded-full border px-3 py-1 text-xs" disabled>
                  Create quote
                </button>
              )}
              <button
                type="button"
                className="rounded-full border px-3 py-1 text-xs"
                onClick={async () => {
                  if (!supabase) return;
                  const { data, error: rpcError } = await supabase.rpc('admin_export_leads', {
                    p_from: null,
                    p_to: null,
                    p_type: null,
                  });
                  if (rpcError || !Array.isArray(data)) {
                    setStatusError(rpcError ? guardMessage(rpcError.message) : 'Export failed');
                    return;
                  }
                  const rows = data as Record<string, unknown>[];
                  const keys = rows[0] ? Object.keys(rows[0]) : [];
                  const csv = [
                    keys.join(','),
                    ...rows.map((row) =>
                      keys.map((key) => JSON.stringify(row[key] ?? '')).join(','),
                    ),
                  ].join('\n');
                  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = 'leads.csv';
                  link.click();
                  URL.revokeObjectURL(url);
                  setStatusError('Export logged');
                }}
              >
                Export CSV
              </button>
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
                <dd>{selected.source_page || '—'}</dd>
              </div>
            </dl>
            {selected.message && <p className="mt-4 text-sm">{selected.message}</p>}
            <h3 className="mt-4 text-xs font-bold uppercase">Answers</h3>
            <dl className="text-sm">
              {Object.entries(selected.answers ?? {}).map(([key, value]) => (
                <div key={key} className="grid grid-cols-2 gap-2 border-t border-ink/10 py-1">
                  <dt>{humanKey(key)}</dt>
                  <dd>{Array.isArray(value) ? value.join(', ') : String(value)}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-4 text-xs font-bold uppercase">UTM</h3>
            <pre className="text-xs">{JSON.stringify(selected.utm ?? {}, null, 2)}</pre>
            <h3 className="mt-4 text-xs font-bold uppercase">Consents</h3>
            <ul className="text-sm">
              {consents.map((consent) => (
                <li key={`${consent.purpose}-${consent.captured_at}`}>
                  {consent.purpose}: {consent.granted ? 'granted' : 'not granted'} ·{' '}
                  {consent.notice_version} · {formatIst(consent.captured_at)}
                </li>
              ))}
              {consents.length === 0 && <li className="text-ink-60">None visible.</li>}
            </ul>
          </section>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
