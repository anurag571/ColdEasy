import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { authRedirectOutcome, needsPassword, setNeedsPassword } from '../lib/authRedirect';
import { takeAdminReturn } from '../lib/adminReturn';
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
  | { kind: 'mfa_verify'; email: string; factorId: string }
  | { kind: 'ready'; email: string; name: string | null; role: string | null };

const field =
  'w-full rounded-xl border border-ink/15 bg-cream px-4 py-3 text-sm text-ink font-body focus:outline-none focus:ring-2 focus:ring-leaf';
const primary =
  'w-full py-3 px-6 rounded-full bg-leaf text-white font-heading font-semibold text-xs uppercase tracking-wider hover:bg-leaf/90 transition-all disabled:opacity-50';
const linkBtn = 'text-xs text-ink-60 underline underline-offset-2 hover:text-ink';

export const AdminAccountPage: React.FC = () => {
  const [step, setStep] = useState<Step>({ kind: 'loading' });

  useEffect(() => {
    if (step.kind !== 'ready') return;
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

  const resolveStep = useCallback(async () => {
    if (!supabase) return setStep({ kind: 'not_configured' });

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return setStep({ kind: 'signed_out' });
    const userEmail = user.email ?? '';

    if (needsPassword()) return setStep({ kind: 'set_password', email: userEmail });

    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== 'aal2') {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verified = factors?.totp.find((f) => f.status === 'verified');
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
          text: error?.message ?? 'Could not start authenticator set-up.',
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
        redirectTo: `${window.location.origin}/`,
      });
      if (error) return error.message;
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
    if (password.length < 12)
      return setNotice({ tone: 'error', text: 'Use at least 12 characters.' });
    if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      return setNotice({ tone: 'error', text: 'Use upper case, lower case and a number.' });
    }
    if (password !== password2)
      return setNotice({ tone: 'error', text: 'The two passwords do not match.' });
    run(async () => {
      const { error } = await supabase!.auth.updateUser({ password });
      if (error) return error.message;
      setNeedsPassword(false);
      setPassword('');
      setPassword2('');
      await resolveStep();
      return null;
    });
  };

  const verifyCode = (factorId: string) => (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { error } = await supabase!.auth.mfa.challengeAndVerify({
        factorId,
        code: code.trim(),
      });
      if (error)
        return 'That code did not work. Check the time on your phone and try the newest code.';
      setCode('');
      await resolveStep();
      return null;
    });
  };

  const signOut = () =>
    run(async () => {
      await supabase!.auth.signOut();
      setNeedsPassword(false);
      setStep({ kind: 'signed_out' });
      return null;
    });

  const codeInput = (
    <input
      className={`${field} text-center tracking-[0.4em] text-lg`}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      required
      value={code}
      onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
      aria-label="6-digit code"
    />
  );

  return (
    <div className="w-full min-h-[70vh] bg-sand py-16 px-4 sm:px-6 flex items-center justify-center">
      <div className="w-full max-w-md bg-cream rounded-[28px] p-8 sm:p-10 border border-ink/10 shadow-lg">
        <h1 className="font-heading font-bold text-lg uppercase tracking-wider text-ink mb-1">
          Staff account
        </h1>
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
          <form onSubmit={signIn} className="space-y-4">
            <input
              className={field}
              type="email"
              autoComplete="email"
              placeholder="Email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              className={field}
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
          <form onSubmit={savePassword} className="space-y-4">
            <p className="flex items-center gap-2 text-sm text-ink">
              <KeyRound className="w-4 h-4" /> Set a password for {step.email}
            </p>
            <input
              className={field}
              type="password"
              autoComplete="new-password"
              placeholder="New password (12+ characters)"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <input
              className={field}
              type="password"
              autoComplete="new-password"
              placeholder="Repeat password"
              required
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
            />
            <button className={primary} disabled={busy} type="submit">
              Save password
            </button>
          </form>
        )}

        {step.kind === 'mfa_enroll' && (
          <form onSubmit={verifyCode(step.factorId)} className="space-y-4">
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
              Turn on
            </button>
          </form>
        )}

        {step.kind === 'mfa_verify' && (
          <form onSubmit={verifyCode(step.factorId)} className="space-y-4">
            <p className="flex items-center gap-2 text-sm text-ink">
              <Smartphone className="w-4 h-4" /> Enter the code from your authenticator app
            </p>
            {codeInput}
            <button className={primary} disabled={busy} type="submit">
              Verify
            </button>
            <button type="button" className={linkBtn} onClick={signOut}>
              Sign out
            </button>
          </form>
        )}

        {step.kind === 'ready' && (
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm text-ink">
              <ShieldCheck className="w-4 h-4 text-leaf" /> Signed in with two-step verification
            </p>
            <dl className="text-sm text-ink space-y-1">
              <div>
                <dt className="inline text-ink-60">Email: </dt>
                <dd className="inline">{step.email}</dd>
              </div>
              <div>
                <dt className="inline text-ink-60">Name: </dt>
                <dd className="inline">{step.name ?? 'Not set'}</dd>
              </div>
              <div>
                <dt className="inline text-ink-60">Role: </dt>
                <dd className="inline">
                  {step.role ?? 'No admin role yet. Ask the owner to add you.'}
                </dd>
              </div>
            </dl>
            <a href="/#/admin/leads" className={`${primary} flex items-center justify-center`}>
              Leads
            </a>
            {step.role === 'owner' && (
              <a href="/#/admin/settings/alerts" className={`${primary} flex items-center justify-center`}>
                Alert recipients
              </a>
            )}
            <button
              className={`${primary} flex items-center justify-center gap-2`}
              disabled={busy}
              onClick={signOut}
            >
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
