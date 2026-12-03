import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAdminAuth } from '../../context/AdminAuth';
import { useAdminScreen, useNoIndex } from './adminRoute';
import { AdminCard } from './AdminLoginPage';

export const AdminMfaPage: React.FC = () => {
  const { refresh } = useAdminAuth();
  const { loading } = useAdminScreen('mfa');
  useNoIndex();
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (loading || !supabase) return;
    let cancelled = false;
    (async () => {
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (listError) {
        setError('The authenticator could not be loaded.');
        return;
      }
      const verified = data.totp.find((factor) => factor.status === 'verified');
      if (verified) {
        setFactorId(verified.id);
        return;
      }
      for (const factor of data.totp) {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
      const enrolled = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'ColdEasy' });
      if (cancelled) return;
      if (enrolled.error || !enrolled.data) {
        setError('The authenticator could not be set up.');
        return;
      }
      setFactorId(enrolled.data.id);
      setQr(enrolled.data.totp.qr_code);
      setSecret(enrolled.data.totp.secret);
    })();
    return () => {
      cancelled = true;
    };
  }, [loading]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !factorId) return;
    setPending(true);
    setError(null);
    const challenge = await supabase.auth.mfa.challenge({ factorId });
    if (challenge.error || !challenge.data) {
      setPending(false);
      setError('The code could not be checked. Try again.');
      return;
    }
    const verified = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.data.id,
      code: code.trim(),
    });
    setPending(false);
    if (verified.error) {
      setError('That code was not accepted. Use the next code from your app.');
      return;
    }
    await refresh();
  };

  return (
    <AdminCard title="Authenticator">
      {loading || !factorId ? (
        <p className="font-body text-sm text-ink-60">Preparing the authenticator.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {qr &&
            (qr.startsWith('<svg') ? (
              <div
                className="mx-auto h-44 w-44 bg-white p-2"
                dangerouslySetInnerHTML={{ __html: qr }}
              />
            ) : (
              <img src={qr} alt="Authenticator QR code" className="mx-auto h-44 w-44 bg-white p-2" />
            ))}
          {secret && (
            <p className="break-all font-body text-xs text-ink-60">
              Or enter this setup key: {secret}
            </p>
          )}
          <p className="font-body text-sm text-ink-60">
            {qr
              ? 'Scan the code with an authenticator app, then enter the 6-digit code.'
              : 'Enter the 6-digit code from your authenticator app.'}
          </p>
          {error && <p className="font-body text-sm text-chilli">{error}</p>}
          <label className="block font-heading text-xs font-bold uppercase tracking-wider text-ink-60">
            Code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-3 font-body text-base tracking-[0.3em] text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-full bg-leaf py-3 font-heading text-sm font-bold uppercase tracking-wider text-white disabled:opacity-60"
          >
            {pending ? 'Checking' : 'Verify'}
          </button>
        </form>
      )}
    </AdminCard>
  );
};
