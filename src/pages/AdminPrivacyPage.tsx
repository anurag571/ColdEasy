import { useEffect, useRef, useState } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage, ConfirmDialog } from '../components/admin/AdminBits';
import { ActionNote, useActionNote, useBusyLock } from '../components/admin/ui/ActionFeedback';
import { useAdminToast } from '../components/admin/ui/Toast';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { Button, Card, StatusBadge } from '../components/admin/ui/primitives';
import { dataRequestTypeLabel, formatIstDay } from '../content/adminLabels';
import { useRememberAdminReturn } from '../lib/adminReturn';
import { backToAdminList, revealAdminTarget } from '../lib/adminReveal';
import { plainStaffError } from '../content/adminErrors';
import { downloadJsonText } from '../lib/staffDownload';
import { formatIst } from '../lib/format';
import { guardMessage } from '../lib/staffCopy';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

type RequestRow = {
  id: string;
  ref_no: string;
  contact_id: string;
  type: string;
  status: string;
  due_at: string;
  identity_verified_at: string | null;
  verified_by: string | null;
  outcome_note: string | null;
};

const REQUEST_SELECT =
  'id, ref_no, contact_id, type, status, due_at, identity_verified_at, verified_by, outcome_note';

const CHECK_CHIPS = [
  'Called the registered mobile',
  'OTP to registered mobile',
  'Checked ID document',
] as const;

const CANNOT_CHANGE = "You can't change this request. Ask the owner.";

function exportKindLabel(kind: string): string {
  if (kind === 'leads') return 'Leads';
  if (kind === 'orders') return 'Orders';
  if (kind === 'dealers') return 'Dealers';
  if (kind === 'quotes') return 'Quotes';
  if (kind === 'customers') return 'Customers';
  if (kind === 'payments') return 'Payments';
  if (kind === 'contacts') return 'Contacts';
  return 'Export';
}

function dueClass(due: string, status: string): string {
  if (status === 'done' || status === 'rejected') return 'text-ink-60';
  const days = (new Date(due).getTime() - Date.now()) / 86400000;
  if (days < 0) return 'text-chilli';
  if (days <= 7) return 'text-marigold';
  return 'text-leaf';
}

function checkReady(note: string): boolean {
  return note.trim().length >= 5;
}

function verifiedHow(note: string | null): string {
  const text = note?.trim() ?? '';
  if (!text || text.startsWith('Kept for tax law')) return '';
  return text;
}

export function AdminPrivacyPage() {
  const session = useAdminSession();
  useRememberAdminReturn(session.status);
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const [note, setNote] = useState('');
  const [staff, setStaff] = useState<Record<string, string>>({});
  const toast = useAdminToast();
  const [confirmErase, setConfirmErase] = useState(false);
  const [tab, setTab] = useState<'requests' | 'log'>('requests');
  const [log, setLog] = useState<Array<{ export_kind: string; row_count: number; at: string }>>([]);
  const [revealTick, setRevealTick] = useState(0);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const verifyResult = useActionNote();
  const downloadResult = useActionNote();
  const eraseResult = useActionNote();
  const { busy, run } = useBusyLock();

  async function load() {
    if (!supabase) return;
    const { data, error: queryError } = await supabase
      .from('data_requests')
      .select(REQUEST_SELECT)
      .order('due_at');
    if (queryError) toast(plainStaffError(guardMessage(queryError.message)), 'error');
    setRows((data ?? []) as RequestRow[]);
  }

  async function refreshSelected(id: string): Promise<RequestRow | null> {
    if (!supabase) return null;
    const { data, error: queryError } = await supabase
      .from('data_requests')
      .select(REQUEST_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (queryError) toast(plainStaffError(guardMessage(queryError.message)), 'error');
    const fresh = (data as RequestRow | null) ?? null;
    if (fresh) setSelected(fresh);
    await load();
    return fresh;
  }

  useEffect(() => {
    if (session.status === 'ready') load();
  }, [session.status]);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase
      .from('admin_users')
      .select('id, full_name')
      .then(({ data }) => {
        const names: Record<string, string> = {};
        for (const row of data ?? []) names[row.id] = row.full_name;
        setStaff(names);
      });
  }, [session.status]);

  useEffect(() => {
    if (!revealTick || !selected?.id) return;
    const frame = window.requestAnimationFrame(() => {
      revealAdminTarget(detailHeading.current, true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [revealTick, selected?.id]);

  function openRequest(row: RequestRow) {
    setSelected(row);
    setNote('');
    verifyResult.clear();
    downloadResult.clear();
    eraseResult.clear();
    setRevealTick((tick) => tick + 1);
  }

  async function verify() {
    if (!supabase || !selected || session.status !== 'ready') return;
    const how = note.trim();
    if (!checkReady(how)) return;
    verifyResult.clear();
    const verifiedAt = new Date().toISOString();
    const { data, error: updateError } = await supabase
      .from('data_requests')
      .update({
        identity_verified_at: verifiedAt,
        verified_by: session.userId,
        status: 'in_progress',
        outcome_note: how,
      })
      .eq('id', selected.id)
      .select('id');
    if (updateError) {
      verifyResult.fail(plainStaffError(guardMessage(updateError.message)));
      return;
    }
    if (!data || data.length === 0) {
      verifyResult.fail(CANNOT_CHANGE);
      return;
    }
    const fresh = await refreshSelected(selected.id);
    verifyResult.succeed(`Identity verified ${formatIst(fresh?.identity_verified_at ?? verifiedAt)}`);
  }

  async function download() {
    if (!supabase || !selected) return;
    downloadResult.clear();
    const { data, error: rpcError } = await supabase.rpc('admin_export_contact_data', {
      p_contact_id: selected.contact_id,
    });
    if (rpcError || !data) {
      downloadResult.fail(rpcError ? plainStaffError(guardMessage(rpcError.message)) : 'No data');
      return;
    }
    const blob = new Blob([downloadJsonText(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selected.ref_no}.json`;
    link.click();
    URL.revokeObjectURL(url);
    await refreshSelected(selected.id);
    downloadResult.succeed('Data downloaded');
  }

  async function erase() {
    if (!supabase || !selected) return;
    eraseResult.clear();
    const { error: rpcError } = await supabase.rpc('admin_erase_contact', {
      p_contact_id: selected.contact_id,
      p_request_id: selected.id,
    });
    setConfirmErase(false);
    if (rpcError) {
      eraseResult.fail(plainStaffError(guardMessage(rpcError.message)));
      return;
    }
    await refreshSelected(selected.id);
    eraseResult.succeed('Personal data erased');
  }

  async function showLog() {
    if (!supabase) return;
    const { data } = await supabase
      .from('export_log')
      .select('export_kind, row_count, at')
      .order('at', { ascending: false })
      .limit(50);
    setLog((data ?? []) as typeof log);
    setTab('log');
  }

  const verified = Boolean(selected?.identity_verified_at);
  const noteReady = checkReady(note);
  const verifiedName = selected?.verified_by ? staff[selected.verified_by] : '';
  const how = verifiedHow(selected?.outcome_note ?? null);
  const verifiedLine =
    selected?.identity_verified_at &&
    `${verifiedName ? `Verified by ${verifiedName}` : 'Verified'} on ${formatIst(selected.identity_verified_at)}${how ? `: ${how}` : ''}`;

  return (
    <AdminLayout>
      <AdminPage
        title="Privacy"
        pageKey="privacy"
        help="Data requests are due on the date shown. Green is more than 7 days, amber is inside 7, red is overdue."
      >
        <div className="mb-3 flex items-center gap-1 text-sm">
          <span className="font-semibold">Due date</span>
          <InfoTip helpKey="privacy.due" />
        </div>
        <div className="mb-4 flex gap-2">
          <Button
            variant={tab === 'requests' ? 'primary' : 'secondary'}
            type="button"
            onClick={() => setTab('requests')}
          >
            Requests
          </Button>
          <Button variant={tab === 'log' ? 'primary' : 'secondary'} type="button" onClick={showLog}>
            Export log
          </Button>
        </div>
        {tab === 'log' ? (
          <Card title="Export log">
            <ul className="space-y-1 text-sm">
              {log.map((row) => (
                <li key={row.at}>
                  {formatIst(row.at)} · {exportKindLabel(row.export_kind)} · {row.row_count} rows
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => {
              const current = selected?.id === row.id;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    data-admin-row={row.id}
                    aria-current={current ? 'true' : undefined}
                    className={`scroll-mt-28 flex w-full flex-wrap items-center gap-2 rounded-2xl border p-3 text-left text-sm shadow-sm ${current ? 'border-sky bg-sky-light' : 'border-ink/8 bg-white'}`}
                    onClick={() => openRequest(row)}
                  >
                    <span className="font-semibold">{row.ref_no}</span>
                    <span>{dataRequestTypeLabel(row.type)}</span>
                    <StatusBadge code={row.status} />
                    <span className={dueClass(row.due_at, row.status)}>
                      Due {formatIstDay(row.due_at)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {selected && tab === 'requests' && (
          <Card
            title={selected.ref_no}
            className="mt-4 scroll-mt-28"
            headingRef={detailHeading}
            headingTabIndex={-1}
          >
            <button
              type="button"
              className="mb-3 text-sm font-semibold text-leaf underline"
              onClick={() => backToAdminList(selected.id)}
            >
              Back to list
            </button>
            <p className="flex flex-wrap items-center gap-2">
              Type {dataRequestTypeLabel(selected.type)}. Due {formatIstDay(selected.due_at)}.{' '}
              <StatusBadge code={selected.status} />
            </p>
            {verified ? (
              <p className="mt-3 text-sm">{verifiedLine}</p>
            ) : (
              <>
                <label className="mt-2 block">
                  How identity was checked
                  <input
                    className="mt-1 w-full rounded-xl border px-3 py-2"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Called the registered mobile"
                    minLength={5}
                  />
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {CHECK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="rounded-full border border-ink/20 bg-white px-3 py-1 text-sm"
                      onClick={() => setNote(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!verified && (
                <Button
                  type="button"
                  loading={busy === 'verify'}
                  disabled={!noteReady || Boolean(busy)}
                  title={!noteReady ? 'Write how you checked' : undefined}
                  onClick={() => void run('verify', verify)}
                >
                  {busy === 'verify' ? 'Verifying...' : 'Verify identity'}
                </Button>
              )}
              <ActionNote text={verifyResult.text} tone={verifyResult.tone} />
              {selected.type === 'access' && (
                <span className="inline-flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    loading={busy === 'download'}
                    disabled={!verified || Boolean(busy)}
                    title={!verified ? 'Verify identity first' : undefined}
                    onClick={() => void run('download', download)}
                  >
                    {busy === 'download' ? 'Downloading...' : 'Download data'}
                  </Button>
                  <ActionNote text={downloadResult.text} tone={downloadResult.tone} />
                </span>
              )}
              {selected.type === 'erasure' && selected.status !== 'done' && (
                <span className="inline-flex items-center gap-2">
                  <Button
                    type="button"
                    variant="danger"
                    disabled={!verified || Boolean(busy)}
                    title={!verified ? 'Verify identity first' : undefined}
                    onClick={() => setConfirmErase(true)}
                  >
                    {busy === 'erase' ? 'Erasing...' : 'Erase personal data'}
                  </Button>
                  <ActionNote text={eraseResult.text} tone={eraseResult.tone} />
                </span>
              )}
              {selected.type === 'correction' && (
                <a className="rounded-full border px-3 py-1" href="/#/admin/leads">
                  Open the contact on the lead
                </a>
              )}
            </div>
            {!verified && !noteReady ? (
              <p className="mt-2 text-xs text-ink-60">Write how you checked</p>
            ) : null}
            {!verified && (selected.type === 'access' || selected.type === 'erasure') ? (
              <p className="mt-1 text-xs text-ink-60">Verify identity first</p>
            ) : null}
            {verified && selected.outcome_note && !how ? (
              <p className="mt-3">{selected.outcome_note}</p>
            ) : null}
          </Card>
        )}
        <ConfirmDialog
          open={confirmErase}
          title="Erase personal data"
          body="This clears the name, mobile, email, message and notes. Orders, payments, refunds and webhook records stay for tax law, including the address on the invoice."
          confirmLabel="Erase"
          onConfirm={() => void run('erase', erase)}
          onCancel={() => setConfirmErase(false)}
        />
      </AdminPage>
    </AdminLayout>
  );
}
