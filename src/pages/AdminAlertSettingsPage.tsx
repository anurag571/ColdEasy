import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { useAdminToast } from '../components/admin/ui/Toast';
import { plainStaffError } from '../content/adminErrors';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';
import { rememberAdminReturn, useRememberAdminReturn } from '../lib/adminReturn';

const ROUTES = [
  { route: 'sales', title: 'Sales' },
  { route: 'partners', title: 'Partners' },
  { route: 'escalation', title: 'Escalation' },
] as const;

type AlertRoute = (typeof ROUTES)[number]['route'];

type Recipient = {
  id: string;
  route: AlertRoute;
  email: string;
  label: string | null;
  is_active: boolean;
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/i;

const field =
  'w-full rounded-xl border border-ink/15 bg-cream px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-leaf';

export function AdminAlertSettingsPage() {
  const session = useAdminSession();
  const [rows, setRows] = useState<Recipient[]>([]);
  const [error, setError] = useState('');
  const toast = useAdminToast();
  useEffect(() => { if (error) toast(error, 'error'); }, [error, toast]);

  useRememberAdminReturn(session.status);

  useEffect(() => {
    if (!supabase || session.status !== 'ready' || session.role !== 'owner') return;
    supabase
      .from('alert_recipients')
      .select('id, route, email, label, is_active')
      .order('created_at')
      .then(({ data, error: queryError }) => {
        if (queryError) {
          setError(plainStaffError(queryError.message));
          return;
        }
        setRows((data ?? []) as Recipient[]);
      });
  }, [session]);

  async function reload() {
    if (!supabase) return;
    const { data, error: queryError } = await supabase
      .from('alert_recipients')
      .select('id, route, email, label, is_active')
      .order('created_at');
    if (queryError) {
      setError(plainStaffError(queryError.message));
      return;
    }
    setError('');
    setRows((data ?? []) as Recipient[]);
  }

  if (session.status !== 'ready') {
    const message =
      session.status === 'loading'
        ? 'Checking your staff session…'
        : session.status === 'needs_mfa'
          ? 'Finish two-step verification before changing alert recipients.'
          : session.status === 'no_role'
            ? 'This account has no admin role.'
            : 'Sign in on the staff page to change alert recipients.';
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

  if (session.role !== 'owner' && session.role !== 'developer') {
    return (
      <AdminLayout>
        <AdminPage title="Alert recipients" pageKey="alerts">
          <p className="text-sm text-ink">Only the owner can change alert recipients.</p>
          <a href="/#/admin/leads" className="mt-4 inline-block text-sm font-semibold text-leaf underline">
            Back to leads
          </a>
        </AdminPage>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
    <AdminPage title="Alert recipients" pageKey="alerts" help="On staging, alerts only go to the staging test address set by the developer.">
      <div className="mt-6 space-y-6">
        {ROUTES.map((section) => (
          <RouteSection
            key={section.route}
            route={section.route}
            title={section.title}
            rows={rows.filter((row) => row.route === section.route)}
            onChange={reload}
            onError={setError}
          />
        ))}
      </div>
    </AdminPage>
    </AdminLayout>
  );
}

function RouteSection({
  route,
  title,
  rows,
  onChange,
  onError,
}: {
  route: AlertRoute;
  title: string;
  rows: Recipient[];
  onChange: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const nextEmail = email.trim();
    const nextLabel = label.trim();
    if (!EMAIL.test(nextEmail)) {
      setFormError('Enter a valid email.');
      return;
    }
    if (nextLabel.length > 60) {
      setFormError('Label must be 60 characters or fewer.');
      return;
    }
    setBusy(true);
    setFormError('');
    const { error } = await supabase.from('alert_recipients').insert({
      route,
      email: nextEmail,
      label: nextLabel || null,
    });
    setBusy(false);
    if (error) {
      onError(plainStaffError(error.message, error.code));
      return;
    }
    setEmail('');
    setLabel('');
    await onChange();
  }

  async function toggle(row: Recipient) {
    if (!supabase) return;
    const { error } = await supabase.from('alert_recipients').update({ is_active: !row.is_active }).eq('id', row.id);
    if (error) {
      onError(plainStaffError(error.message, error.code));
      return;
    }
    await onChange();
  }

  async function remove(row: Recipient) {
    if (!supabase) return;
    const { error } = await supabase.from('alert_recipients').delete().eq('id', row.id);
    if (error) {
      onError(plainStaffError(error.message, error.code));
      return;
    }
    await onChange();
  }

  return (
    <section className="rounded-2xl border border-ink/8 bg-white p-5 shadow-sm">
      <h2 className="font-heading text-lg font-bold text-ink">{title}</h2>
      <ul className="mt-3 space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              <span className="font-semibold">{row.label || 'No label'}</span>
              <span className="ml-2 text-ink-60">{row.email}</span>
            </span>
            <span className="flex gap-2">
              <button type="button" className="rounded-full border px-3 py-1 text-xs" onClick={() => toggle(row)}>
                {row.is_active ? 'Active' : 'Paused'}
              </button>
              <button type="button" className="rounded-full border px-3 py-1 text-xs" onClick={() => remove(row)}>
                Remove
              </button>
            </span>
          </li>
        ))}
        {rows.length === 0 && <li className="text-sm text-ink-60">No recipients yet.</li>}
      </ul>
      <form onSubmit={add} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input className={field} placeholder="Label" value={label} onChange={(event) => setLabel(event.target.value)} />
        <input
          className={field}
          placeholder="name@coldeasy.in"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-leaf px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white disabled:opacity-50"
        >
          Add
        </button>
      </form>
      {formError && <p className="mt-2 text-xs text-chilli">{formError}</p>}
    </section>
  );
}
