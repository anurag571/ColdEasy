import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type AdminSession =
  | { status: 'loading' | 'no_supabase' | 'signed_out' | 'needs_mfa' | 'no_role'; role: null }
  | { status: 'ready'; role: string; userId: string };

export function useAdminSession(): AdminSession {
  const [session, setSession] = useState<AdminSession>({ status: 'loading', role: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase) {
        if (!cancelled) setSession({ status: 'no_supabase', role: null });
        return;
      }
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user) {
        if (!cancelled) setSession({ status: 'signed_out', role: null });
        return;
      }
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.data?.currentLevel !== 'aal2') {
        if (!cancelled) setSession({ status: 'needs_mfa', role: null });
        return;
      }
      const { data: row } = await supabase
        .from('admin_users')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if (!row?.role) {
        if (!cancelled) setSession({ status: 'no_role', role: null });
        return;
      }
      if (!cancelled) setSession({ status: 'ready', role: row.role, userId: user.id });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return session;
}
