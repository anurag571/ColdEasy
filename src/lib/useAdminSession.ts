import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type AdminSession =
  | { status: 'loading' | 'no_supabase' | 'signed_out' | 'needs_mfa' | 'no_role'; role: null }
  | { status: 'ready'; role: string; userId: string };

export function useAdminSession(): AdminSession {
  const [session, setSession] = useState<AdminSession>({ status: 'loading', role: null });

  useEffect(() => {
    if (!supabase) {
      setSession({ status: 'no_supabase', role: null });
      return;
    }
    let cancelled = false;
    let generation = 0;

    const resolve = async () => {
      const ticket = ++generation;
      const current = () => !cancelled && ticket === generation;
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!current()) return;
      if (!user) {
        setSession({ status: 'signed_out', role: null });
        return;
      }
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!current()) return;
      if (assurance.data?.currentLevel !== 'aal2') {
        setSession({ status: 'needs_mfa', role: null });
        return;
      }
      const { data: row } = await supabase.from('admin_users').select('role').eq('id', user.id).maybeSingle();
      if (!current()) return;
      if (!row?.role) {
        setSession({ status: 'no_role', role: null });
        return;
      }
      setSession({ status: 'ready', role: row.role, userId: user.id });
    };

    void resolve();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT') {
        generation += 1;
        setSession({ status: 'signed_out', role: null });
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'MFA_CHALLENGE_VERIFIED') {
        void resolve();
      }
    });

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  return session;
}
