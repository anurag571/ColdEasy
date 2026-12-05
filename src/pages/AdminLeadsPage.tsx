import { useCallback, useEffect, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { rememberAdminReturn } from '../lib/adminReturn';
import { formatIst } from '../lib/format';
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
  product: { name: string; slug: string } | null;
  contact: LeadContact;
};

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

function alertCopy(row: AlertRow | null): string {
  if (!row || row.status === 'skipped') return 'No alert for this type';
  if (row.status === 'sent') return `Team alerted ${row.sent_at ? formatIst(row.sent_at) : ''}`.trim();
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
          ? 'id, ref_no, type, status, created_at, state, district, organisation, quantity, message, answers, utm, source_page, product:products(name, slug), contact:contacts!inner(id, name, mobile_e164, email, persona, pincode)'
          : 'id, ref_no, type, status, created_at, state, district, organisation, quantity, message, answers, utm, source_page, product:products(name, slug), contact:contacts(id, name, mobile_e164, email, persona, pincode)',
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
  }, [overdueOnly, page, search, session.status, status, type]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (session.status === 'ready') return;
    rememberAdminReturn();
  }, [session.status]);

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

  async function changeStatus(id: string, next: LeadStatus) {
    if (!supabase) return;
    setStatusError('');
    const reason = next === 'lost' ? window.prompt('Why was this lead lost?') ?? '' : '';
    if (next === 'lost' && !reason.trim()) {
      setStatusError('A lost lead needs a reason.');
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
    setSelected((current) => (current && current.id === id ? { ...current, status: next } : current));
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
    <AdminPage title="Leads" help={`${count} matching`}>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select className="rounded-full border border-ink/15 bg-white px-3 py-2 text-sm" value={type} onChange={(event) => { setPage(0); setType(event.target.value as LeadType | 'all'); }}>
          <option value="all">All types</option>
          {TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select className="rounded-full border border-ink/15 bg-white px-3 py-2 text-sm" value={status} onChange={(event) => { setPage(0); setOverdueOnly(false); setStatus(event.target.value as LeadStatus | 'all'); }}>
          <option value="all">All except spam</option>
          {STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <input
          className="rounded-full border border-ink/15 bg-white px-3 py-2 text-sm"
          placeholder="Ref or mobile"
          value={search}
          onChange={(event) => { setPage(0); setSearch(event.target.value); }}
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
      {error && <p className="mb-4 text-sm text-chilli">{error}</p>}
      {!error && rows.length === 0 && (
        <p className="text-sm text-ink-60">
          {session.role === 'support' || session.role === 'marketing'
            ? 'No leads are assigned to you.'
            : 'No leads yet.'}
        </p>
      )}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-ink-60">
            <tr>
              {['Ref', 'Received', 'Type', 'Status', 'Name', 'Mobile', 'Place', 'Product'].map((heading) => (
                <th key={heading} className="px-2 py-2">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="cursor-pointer border-t border-ink/10" onClick={() => setSelected(row)}>
                <td className="px-2 py-2 font-semibold">{row.ref_no}</td>
                <td className="px-2 py-2">{formatIst(row.created_at)}</td>
                <td className="px-2 py-2">{row.type}</td>
                <td className="px-2 py-2">{row.status}</td>
                <td className="px-2 py-2">{row.contact ? row.contact.name || '—' : 'Hidden for your role'}</td>
                <td className="px-2 py-2">{row.contact?.mobile_e164 ?? (row.contact ? '—' : 'Hidden for your role')}</td>
                <td className="px-2 py-2">{[row.district, row.state].filter(Boolean).join(', ') || '—'}</td>
                <td className="px-2 py-2">{row.product?.name ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <button key={row.id} type="button" className="w-full rounded-2xl border border-ink/10 bg-white p-4 text-left" onClick={() => setSelected(row)}>
            <div className="flex justify-between text-sm font-semibold"><span>{row.ref_no}</span><span>{row.status}</span></div>
            <p className="text-xs text-ink-60">{formatIst(row.created_at)} · {row.type}</p>
            <p className="mt-1 text-sm">{row.contact ? row.contact.name || '—' : 'Hidden for your role'}</p>
          </button>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" className="rounded-full border px-3 py-1 text-xs" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Previous</button>
        <button type="button" className="rounded-full border px-3 py-1 text-xs" disabled={(page + 1) * 25 >= count} onClick={() => setPage((value) => value + 1)}>Next</button>
      </div>
      {selected && (
        <section className="mt-6 rounded-3xl border border-ink/10 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-lg font-bold">{selected.ref_no}</h2>
            <select
              className="rounded-full border px-3 py-2 text-sm"
              value={selected.status}
              onChange={(event) => changeStatus(selected.id, event.target.value as LeadStatus)}
            >
              {STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
          {statusError && <p className="mt-2 text-xs text-chilli">{statusError}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-full border px-3 py-1 text-xs" disabled>Create quote (coming next)</button>
            <button
              type="button"
              className="rounded-full border px-3 py-1 text-xs"
              onClick={async () => {
                if (!supabase) return;
                const { data, error: rpcError } = await supabase.rpc('admin_export_leads', {});
                if (rpcError || !Array.isArray(data)) {
                  setStatusError(rpcError ? guardMessage(rpcError.message) : 'Export failed');
                  return;
                }
                const rows = data as Record<string, unknown>[];
                const keys = rows[0] ? Object.keys(rows[0]) : [];
                const csv = [keys.join(','), ...rows.map((row) => keys.map((key) => JSON.stringify(row[key] ?? '')).join(','))].join('\n');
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
            <button
              type="button"
              className="rounded-full border px-3 py-1 text-xs"
              onClick={async () => {
                if (!supabase || !selected) return;
                const { error: rpcError } = await supabase.rpc('admin_set_follow_up', {
                  p_lead_id: selected.id,
                  p_at: new Date(Date.now() + 86400000).toISOString(),
                });
                setStatusError(rpcError ? guardMessage(rpcError.message) : 'Follow-up set for tomorrow');
              }}
            >
              Follow up tomorrow
            </button>
            <button
              type="button"
              className="rounded-full border px-3 py-1 text-xs"
              onClick={async () => {
                if (!supabase || !selected || !session.userId) return;
                const { error: noteError } = await supabase.from('lead_notes').insert({
                  lead_id: selected.id,
                  body: 'Called the person',
                  kind: 'call',
                  actor_id: session.userId,
                });
                setStatusError(noteError ? guardMessage(noteError.message) : 'Call logged');
                await load();
              }}
            >
              Log a call
            </button>
          </div>
          <p className="mt-3 text-sm text-ink">{alertCopy(alert)}</p>
          <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-ink-60">Type</dt><dd>{selected.type}</dd></div>
            <div><dt className="text-ink-60">Received</dt><dd>{formatIst(selected.created_at)}</dd></div>
            <div><dt className="text-ink-60">Name</dt><dd>{selected.contact ? selected.contact.name || '—' : 'Hidden for your role'}</dd></div>
            <div>
              <dt className="text-ink-60">Mobile</dt>
              <dd>
                {selected.contact?.mobile_e164 ? (
                  <>
                    <a className="underline" href={`tel:${selected.contact.mobile_e164}`}>{selected.contact.mobile_e164}</a>
                    {' · '}
                    <a className="underline" href={waLink({ type: 'custom', message: `Hi, about ${selected.ref_no}` })}>WhatsApp</a>
                  </>
                ) : selected.contact ? '—' : 'Hidden for your role'}
              </dd>
            </div>
            <div><dt className="text-ink-60">Place</dt><dd>{[selected.district, selected.state].filter(Boolean).join(', ') || '—'}</dd></div>
            <div><dt className="text-ink-60">Product</dt><dd>{selected.product?.name ?? '—'}</dd></div>
            <div><dt className="text-ink-60">Organisation</dt><dd>{selected.organisation || '—'}</dd></div>
            <div><dt className="text-ink-60">Quantity</dt><dd>{selected.quantity ?? '—'}</dd></div>
            <div><dt className="text-ink-60">Source</dt><dd>{selected.source_page || '—'}</dd></div>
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
                {consent.purpose}: {consent.granted ? 'granted' : 'not granted'} · {consent.notice_version} · {formatIst(consent.captured_at)}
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
