import React from 'react';
import { useAdminAuth } from '../../context/AdminAuth';
import { useAdminScreen, useNoIndex } from './adminRoute';
import { AdminCard } from './AdminLoginPage';

export const AdminHomePage: React.FC = () => {
  const { email, admin, signOut } = useAdminAuth();
  const { loading } = useAdminScreen('home');
  useNoIndex();

  return (
    <AdminCard title="Admin">
      {loading ? (
        <p className="font-body text-sm text-ink-60">Checking your session.</p>
      ) : admin ? (
        <div className="space-y-6">
          <p className="font-body text-base text-ink">
            Signed in as {email}, role {admin.role}.
          </p>
          <button
            type="button"
            onClick={() => signOut()}
            className="rounded-full border border-ink/20 px-5 py-2.5 font-heading text-xs font-bold uppercase tracking-wider text-ink"
          >
            Sign out
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <p className="font-body text-base text-ink">
            This account is not an admin. Ask the owner for access.
          </p>
          <button
            type="button"
            onClick={() => signOut()}
            className="rounded-full border border-ink/20 px-5 py-2.5 font-heading text-xs font-bold uppercase tracking-wider text-ink"
          >
            Sign out
          </button>
        </div>
      )}
    </AdminCard>
  );
};
