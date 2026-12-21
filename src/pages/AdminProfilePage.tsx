import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { PasswordField, UsernameField } from '../components/admin/PasswordField';
import { AdminLayout, signOutStaff } from '../components/admin/AdminLayout';
import { AdminPage } from '../components/admin/AdminBits';
import { rememberAdminReturn, useRememberAdminReturn } from '../lib/adminReturn';
import { plainStaffError } from '../content/adminErrors';
import { needsReauthentication, passwordRuleError, passwordServerError } from '../lib/passwordRules';
import { supabase } from '../lib/supabase';
import { useAdminSession } from '../lib/useAdminSession';

const CHANGED = 'Password changed.';

export function AdminProfilePage() {
  const session = useAdminSession();
  const [email, setEmail] = useState('');
  const [name, setName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [nonce, setNonce] = useState('');
  const [needNonce, setNeedNonce] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const nonceRef = useRef<HTMLInputElement>(null);
  const lastNonce = useRef<string | null>(null);
  const [refocusNonce, setRefocusNonce] = useState(false);

  const closePassword = useCallback(() => {
    lastNonce.current = null;
    setOpen(false);
    setPassword('');
    setPassword2('');
    setNonce('');
    setNeedNonce(false);
  }, []);

  const sendPassword = useCallback(async (code = nonce) => {
    const rule = passwordRuleError(password, password2);
    if (rule) {
      setNotice({ tone: 'error', text: rule });
      return;
    }
    if (!supabase || busy) return;
    if (needNonce && code.length === 6 && code === lastNonce.current) return;
    if (needNonce && code.length === 6) lastNonce.current = code;
    setBusy(true);
    setNotice(null);
    const { error } = await supabase.auth.updateUser({
      password,
      ...(needNonce && code ? { nonce: code } : {}),
    });
    if (error && needsReauthentication(error.message) && !needNonce) {
      await supabase.auth.reauthenticate();
      setNeedNonce(true);
      setNotice({ tone: 'info', text: 'We emailed you a code. Enter it to confirm this password change.' });
      setBusy(false);
      return;
    }
    if (error) {
      if (needNonce) {
        lastNonce.current = null;
        setNonce('');
        setRefocusNonce(true);
      }
      setNotice({ tone: 'error', text: plainStaffError(passwordServerError(error.message)) });
      setBusy(false);
      return;
    }
    closePassword();
    setNotice({ tone: 'info', text: CHANGED });
    setBusy(false);
  }, [busy, closePassword, needNonce, nonce, password, password2]);

  useEffect(() => {
    if (!needNonce || busy || nonce.length !== 6 || nonce === lastNonce.current) return;
    if (passwordRuleError(password, password2)) return;
    void sendPassword(nonce);
  }, [needNonce, busy, nonce, password, password2, sendPassword]);

  useEffect(() => {
    if (!refocusNonce || busy) return;
    setRefocusNonce(false);
    nonceRef.current?.focus();
  }, [refocusNonce, busy]);

  useRememberAdminReturn(session.status);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      if (!user) return;
      setEmail(user.email ?? '');
      const { data: row } = await supabase.from('admin_users').select('full_name').eq('id', user.id).maybeSingle();
      setName(row?.full_name ?? null);
    });
  }, [session.status]);

  if (session.status !== 'ready') {
    const message =
      session.status === 'loading'
        ? 'Checking your staff session…'
        : session.status === 'needs_mfa'
          ? 'Finish two-step verification before opening your account.'
          : session.status === 'no_role'
            ? 'This account has no admin role.'
            : 'Sign in on the staff page to see your account.';
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-ink">{message}</p>
        <a href="/#/admin" className="mt-4 inline-block text-sm font-semibold text-leaf underline" onClick={rememberAdminReturn}>
          Go to staff sign-in
        </a>
      </main>
    );
  }

  return (
    <AdminLayout>
      <AdminPage title="Account" help="Your staff sign-in. Customers do not use this page.">
        <div className="max-w-md space-y-4 rounded-3xl border border-ink/10 bg-cream p-6">
          <p className="flex items-center gap-2 text-sm text-ink">
            <ShieldCheck className="h-4 w-4 text-leaf" /> Signed in with two-step verification
          </p>
          <dl className="space-y-1 text-sm text-ink">
            <div>
              <dt className="inline text-ink-60">Email: </dt>
              <dd className="inline">{email || 'Not set'}</dd>
            </div>
            <div>
              <dt className="inline text-ink-60">Name: </dt>
              <dd className="inline">{name ?? 'Not set'}</dd>
            </div>
            <div>
              <dt className="inline text-ink-60">Role: </dt>
              <dd className="inline">{session.role}</dd>
            </div>
            <div>
              <dt className="inline text-ink-60">Two-step verification: </dt>
              <dd className="inline">On</dd>
            </div>
          </dl>
          {notice && !open && (
            <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${notice.tone === 'error' ? 'text-chilli' : 'text-leaf'}`}>
              {notice.text}
            </p>
          )}
          {!open ? (
            <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink" onClick={() => setOpen(true)}>
              Change password
            </button>
          ) : (
            <form
              method="post"
              className="space-y-3 border-t border-ink/10 pt-4"
              onSubmit={(event) => {
                event.preventDefault();
                void sendPassword();
              }}
            >
              <h2 className="font-heading text-sm font-bold uppercase">Change password</h2>
              <UsernameField email={email} />
              <PasswordField name="new-password" autoComplete="new-password" placeholder="New password (12+ characters)" value={password} onChange={setPassword} />
              <PasswordField name="confirm-password" autoComplete="new-password" placeholder="Repeat password" value={password2} onChange={setPassword2} />
              {needNonce && (
                <input
                  ref={nonceRef}
                  className="w-full rounded-xl border border-ink/15 bg-cream px-4 py-3 text-sm"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  disabled={busy}
                  placeholder="Code from the email"
                  aria-label="Code from the email"
                  value={nonce}
                  onChange={(event) => setNonce(event.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              )}
              {notice && (
                <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${notice.tone === 'error' ? 'text-chilli' : 'text-leaf'}`}>
                  {notice.text}
                </p>
              )}
              <div className="flex gap-2">
                <button type="submit" className="rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>
                  {busy && needNonce ? 'Checking...' : 'Save'}
                </button>
                <button type="button" className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink" onClick={closePassword}>
                  Cancel
                </button>
              </div>
            </form>
          )}
          <button
            type="button"
            className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink disabled:opacity-60"
            disabled={signingOut}
            onClick={() => {
              setSigningOut(true);
              void signOutStaff();
            }}
          >
            {signingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </AdminPage>
    </AdminLayout>
  );
}
