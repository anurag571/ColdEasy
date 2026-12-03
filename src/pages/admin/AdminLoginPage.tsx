import React, { useState } from 'react';
import { takeAuthError } from '../../lib/authCallback';
import { useAdminAuth } from '../../context/AdminAuth';
import { useAdminScreen, useNoIndex } from './adminRoute';

export const AdminLoginPage: React.FC = () => {
  const { signIn } = useAdminAuth();
  const { loading } = useAdminScreen('login');
  useNoIndex();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(() => takeAuthError());
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const message = await signIn(email.trim(), password);
    setPending(false);
    if (message) setError(message);
  };

  return (
    <AdminCard title="Admin sign in">
      {loading ? (
        <p className="font-body text-sm text-ink-60">Checking your session.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <p className="font-body text-sm text-chilli">{error}</p>}
          <label className="block font-heading text-xs font-bold uppercase tracking-wider text-ink-60">
            Email
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-3 font-body text-base text-ink"
            />
          </label>
          <label className="block font-heading text-xs font-bold uppercase tracking-wider text-ink-60">
            Password
            <input
              type="password"
              autoComplete="current-password"
              required
              minLength={12}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-3 font-body text-base text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-full bg-leaf py-3 font-heading text-sm font-bold uppercase tracking-wider text-white disabled:opacity-60"
          >
            {pending ? 'Signing in' : 'Sign in'}
          </button>
        </form>
      )}
    </AdminCard>
  );
};

export const AdminCard: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center px-4 py-16">
    <div className="w-full rounded-[28px] border border-ink/10 bg-cream p-8">
      <h1 className="font-heading text-2xl font-extrabold uppercase tracking-wide text-ink">{title}</h1>
      <div className="mt-6">{children}</div>
    </div>
  </div>
);
