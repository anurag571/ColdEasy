import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound, Smartphone } from 'lucide-react';
import { AdminHomePage } from './AdminHomePage';
import { supabase } from '../lib/supabase';
import { authRedirectOutcome, needsPassword, setNeedsPassword } from '../lib/authRedirect';
import { clearAdminReturn, takeAdminReturn } from '../lib/adminReturn';
import { Logo } from '../components/Logo';
import { PageHelp } from '../components/admin/ui/PageHelp';
import { PasswordField, UsernameField } from '../components/admin/PasswordField';
import { plainStaffError } from '../content/adminErrors';
import { passwordRuleError, passwordServerError } from '../lib/passwordRules';
import { navigate } from '../lib/router';

/**
 * Staff account page (#/admin). Where invite and password-reset links land.
 * Steps, in order: sign in → set password (invite/reset) → set up or enter
 * an authenticator code (MFA). The database grants no admin rights without
 * MFA (aal2), so this page must be finished before any admin screen works.
 * The admin dashboard itself is a later slice.
 */

type Step =
  | { kind: 'loading' }
  | { kind: 'not_configured' }
  | { kind: 'signed_out' }
  | { kind: 'forgot' }
  | { kind: 'set_password'; email: string }
  | { kind: 'mfa_enroll'; email: string; factorId: string; qr: string; secret: string }
  | { kind: 'mfa_verify'; email: string; factorId: string; thenPassword?: boolean }
  | { kind: 'ready'; email: string; name: string | null; role: string | null };

const field =
  'w-full rounded-xl border border-ink/15 bg-cream px-4 py-3 text-sm text-ink font-body focus:outline-none focus:ring-2 focus:ring-leaf';
const primary =
  'w-full py-3 px-6 rounded-full bg-leaf text-white font-heading font-semibold text-xs uppercase tracking-wider hover:bg-leaf/90 transition-all disabled:opacity-50';
const linkBtn = 'text-xs text-ink-60 underline underline-offset-2 hover:text-ink';

const SIGN_IN_STEPS = new Set<Step['kind']>(['signed_out', 'set_password', 'mfa_enroll', 'mfa_verify']);

export const AdminAccountPage: React.FC = () => {
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const passedSignIn = useRef(false);

  useEffect(() => {
    if (SIGN_IN_STEPS.has(step.kind)) passedSignIn.current = true;
    if (step.kind !== 'ready') return;
    if (!passedSignIn.current) {
      clearAdminReturn();
      return;
    }
    const next = takeAdminReturn();
    if (next) navigate(next);
  }, [step]);

  useEffect(() => {
    const existing = document.querySelector('meta[name="robots"]');
    const meta = existing ?? document.createElement('meta');
    const previous = existing?.getAttribute('content') ?? null;
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow');
    if (!existing) document.head.appendChild(meta);
    return () => {
      if (previous) meta.setAttribute('content', previous);
      else meta.remove();
    };
  }, []);
  const [notice, setNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const codeRef = useRef<HTMLInputElement>(null);
  const submittedCode = useRef<string | null>(null);
  const [refocusCode, setRefocusCode] = useState(false);

  const resolveStep = useCallback(async () => {
    if (!supabase) return setStep({ kind: 'not_configured' });

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return setStep({ kind: 'signed_out' });
    const userEmail = user.email ?? '';
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const verified = factors?.totp?.find((f) => f.status === 'verified');
    const level = aal?.currentLevel ?? 'aal1';

    if (needsPassword() && verified && level !== 'aal2') {
      return setStep({ kind: 'mfa_verify', email: userEmail, factorId: verified.id, thenPassword: true });
    }
    if (needsPassword()) return setStep({ kind: 'set_password', email: userEmail });

    if (level !== 'aal2') {
      if (verified) return setStep({ kind: 'mfa_verify', email: userEmail, factorId: verified.id });

      // Clear half-finished enrolments, or enroll() refuses a second one.
      for (const f of factors?.all ?? []) {
        if (f.factor_type === 'totp' && f.status !== 'verified') {
          await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
      }
      const { data: enrolled, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'ColdEasy admin',
      });
      if (error || !enrolled) {
        setNotice({
          tone: 'error',
          text: error?.message
            ? plainStaffError(error.message)
            : 'Could not start authenticator set-up.',
        });
        return setStep({ kind: 'signed_out' });
      }
      return setStep({
        kind: 'mfa_enroll',
        email: userEmail,
        factorId: enrolled.id,
        qr: enrolled.totp.qr_code,
        secret: enrolled.totp.secret,
      });
    }

    const { data: admin } = await supabase
      .from('admin_users')
      .select('full_name, role')
      .eq('id', user.id)
      .maybeSingle();
    setStep({
      kind: 'ready',
      email: userEmail,
      name: admin?.full_name ?? null,
      role: admin?.role ?? null,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    authRedirectOutcome().then((outcome) => {
      if (cancelled) return;
      if (outcome?.error) setNotice({ tone: 'error', text: outcome.error });
      else if (outcome?.type === 'invite')
        setNotice({ tone: 'info', text: 'Invite accepted. Set a password to finish.' });
      else if (outcome?.type === 'recovery')
        setNotice({
          tone: 'info',
          text: 'Enter your authenticator code, then choose a new password.',
        });
      resolveStep();
    });
    return () => {
      cancelled = true;
    };
  }, [resolveStep]);

  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setNotice(null);
    try {
      const err = await fn();
      if (err) setNotice({ tone: 'error', text: err });
    } finally {
      setBusy(false);
    }
  };

  const signIn = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return 'Email or password is wrong.';
      setPassword('');
      await resolveStep();
      return null;
    });
  };

  const sendReset = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/#/admin`,
      });
      if (error) return plainStaffError(error.message);
      setNotice({
        tone: 'info',
        text: 'If that email belongs to a staff account, a reset link is on its way.',
      });
      setStep({ kind: 'signed_out' });
      return null;
    });
  };

  const savePassword = (e: React.FormEvent) => {
    e.preventDefault();
    const rule = passwordRuleError(password, password2);
    if (rule) return setNotice({ tone: 'error', text: rule });
    run(async () => {
      const { error } = await supabase!.auth.updateUser({ password });
      if (error) return plainStaffError(passwordServerError(error.message));
      setNeedsPassword(false);
      setPassword('');
      setPassword2('');
      setNotice({ tone: 'info', text: 'Password saved. Use it next time you sign in.' });
      await resolveStep();
      return null;
    });
  };

  const submitCode = useCallback((digits: string) => {
    if (step.kind !== 'mfa_verify' && step.kind !== 'mfa_enroll') return;
    if (busy || digits.length !== 6 || digits === submittedCode.current) return;
    const factorId = step.factorId;
    submittedCode.current = digits;
    void run(async () => {
      const { error } = await supabase!.auth.mfa.challengeAndVerify({ factorId, code: digits });
      if (error) {
        submittedCode.current = null;
        setCode('');
        setRefocusCode(true);
        return 'That code did not work. Check the time on your phone and try the newest code.';
      }
      submittedCode.current = null;
      setCode('');
      await resolveStep();
      return null;
    });
  }, [step, busy, resolveStep]);

  useEffect(() => {
    if (step.kind !== 'mfa_verify' && step.kind !== 'mfa_enroll') return;
    if (code.length === 6) submitCode(code);
  }, [code, step, submitCode]);

  useEffect(() => {
    if (!refocusCode || busy) return;
    setRefocusCode(false);
    codeRef.current?.focus();
  }, [refocusCode, busy]);

  const signOut = () =>
    run(async () => {
      await supabase!.auth.signOut();
      setNeedsPassword(false);
      setStep({ kind: 'signed_out' });
      return null;
    });

  const codeInput = (
    <input
      ref={codeRef}
      className={`${field} text-center tracking-[0.4em] text-lg`}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      pattern="[0-9]{6}"
      disabled={busy}
      required
      value={code}
      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
      aria-label="6-digit code"
    />
  );

  if (step.kind === 'ready') {
    return (
      <>
        {notice && (
          <p role="status" className="bg-leaf/10 px-4 py-3 text-center text-sm text-ink">
            {notice.text}
          </p>
        )}
        <AdminHomePage />
      </>
    );
  }

  return (
    <div className="w-full min-h-[70vh] bg-sand py-16 px-4 sm:px-6 flex items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-4 flex items-center justify-center gap-2">
          <Logo variant="horizontal-color" height={36} lockVariant />
          <span className="text-xs text-ink-40">Admin</span>
        </div>
      <div className="w-full bg-white rounded-2xl p-8 sm:p-10 border border-ink/8 shadow-sm">
        <h1 className="font-heading font-bold text-lg text-ink mb-1">
          Staff account
        </h1>
        <PageHelp pageKey="account" />
        <p className="text-xs text-ink-60 mb-6">
          For the ColdEasy team. Customers do not need an account.
        </p>

        {notice && (
          <p
            role={notice.tone === 'error' ? 'alert' : 'status'}
            className={`mb-5 rounded-xl px-4 py-3 text-sm ${
              notice.tone === 'error' ? 'bg-chilli/10 text-chilli' : 'bg-leaf/10 text-ink'
            }`}
          >
            {notice.text}
          </p>
        )}

        {step.kind === 'loading' && <p className="text-sm text-ink-60">Checking your sign-in…</p>}

        {step.kind === 'not_configured' && (
          <p className="text-sm text-ink-60">Sign-in is not set up on this site yet.</p>
        )}

        {step.kind === 'signed_out' && (
          <form method="post" onSubmit={signIn} className="space-y-4">
            <input
              className={field}
              type="email"
              name="username"
              autoComplete="username"
              placeholder="Email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <PasswordField
              name="password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={setPassword}
            />
            <button className={primary} disabled={busy} type="submit">
              Sign in
            </button>
            <button type="button" className={linkBtn} onClick={() => setStep({ kind: 'forgot' })}>
              Forgot password?
            </button>
          </form>
        )}

        {step.kind === 'forgot' && (
          <form onSubmit={sendReset} className="space-y-4">
            <input
              className={field}
              type="email"
              autoComplete="email"
              placeholder="Email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button className={primary} disabled={busy} type="submit">
              Send reset link
            </button>
            <button
              type="button"
              className={linkBtn}
              onClick={() => setStep({ kind: 'signed_out' })}
            >
              Back to sign in
            </button>
          </form>
        )}

        {step.kind === 'set_password' && (
          <form method="post" onSubmit={savePassword} className="space-y-4">
            <p className="flex items-center gap-2 text-sm text-ink">
              <KeyRound className="w-4 h-4" /> Set a password for {step.email}
            </p>
            <UsernameField email={step.email} />
            <PasswordField
              name="new-password"
              autoComplete="new-password"
              placeholder="New password (12+ characters)"
              value={password}
              onChange={setPassword}
            />
            <PasswordField
              name="confirm-password"
              autoComplete="new-password"
              placeholder="Repeat password"
              value={password2}
              onChange={setPassword2}
            />
            <button className={primary} disabled={busy} type="submit">
              Save password
            </button>
          </form>
        )}

        {step.kind === 'mfa_enroll' && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submitCode(code);
            }}
            className="space-y-4"
          >
            <p className="flex items-center gap-2 text-sm text-ink">
              <Smartphone className="w-4 h-4" /> Set up an authenticator app
            </p>
            <p className="text-xs text-ink-60">
              Scan this with Google Authenticator, Microsoft Authenticator or 1Password, then type
              the 6-digit code it shows. This is required for every staff account.
            </p>
            <img
              src={step.qr}
              alt="QR code for your authenticator app"
              className="mx-auto w-48 h-48 bg-white rounded-xl p-2"
            />
            <p className="text-[11px] text-ink-60 break-all text-center">
              Can&apos;t scan? Enter this key: <span className="font-mono">{step.secret}</span>
            </p>
            {codeInput}
            <button className={primary} disabled={busy} type="submit">
              {busy ? 'Checking...' : 'Turn on'}
            </button>
          </form>
        )}

        {step.kind === 'mfa_verify' && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submitCode(code);
            }}
            className="space-y-4"
          >
            <p className="flex items-center gap-2 text-sm text-ink">
              <Smartphone className="w-4 h-4" /> Enter the code from your authenticator app
            </p>
            {step.thenPassword && (
              <p className="text-sm text-ink">Enter your authenticator code, then choose a new password.</p>
            )}
            {codeInput}
            <button className={primary} disabled={busy} type="submit">
              {busy ? 'Checking...' : 'Verify'}
            </button>
            <button type="button" className={linkBtn} onClick={signOut}>
              Sign out
            </button>
          </form>
        )}

      </div>
      </div>
    </div>
  );
};
