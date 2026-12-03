import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export interface AdminProfile {
  fullName: string;
  role: string;
  active: boolean;
}

interface AdminAuthState {
  loading: boolean;
  session: Session | null;
  email: string | null;
  aal: 'aal1' | 'aal2' | null;
  admin: AdminProfile | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthState | null>(null);

async function readAdmin(session: Session | null): Promise<AdminProfile | null> {
  if (!supabase || !session) return null;
  const { data, error } = await supabase
    .from('admin_users')
    .select('full_name, role, is_active')
    .eq('id', session.user.id)
    .maybeSingle();
  if (error || !data || !data.is_active) return null;
  return { fullName: data.full_name, role: data.role, active: data.is_active };
}

async function readAal(session: Session | null): Promise<'aal1' | 'aal2' | null> {
  if (!supabase || !session) return null;
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.currentLevel === 'aal2' ? 'aal2' : 'aal1';
}

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [aal, setAal] = useState<'aal1' | 'aal2' | null>(null);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);

  const refresh = async () => {
    if (!supabase) {
      setSession(null);
      setAal(null);
      setAdmin(null);
      setLoading(false);
      return;
    }
    const { data } = await supabase.auth.getSession();
    const next = data.session;
    setSession(next);
    const [level, profile] = await Promise.all([readAal(next), readAdmin(next)]);
    setAal(level);
    setAdmin(profile);
    setLoading(false);
  };

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    refresh();
    const { data } = supabase.auth.onAuthStateChange(() => {
      refresh();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AdminAuthState>(
    () => ({
      loading,
      session,
      email: session?.user.email ?? null,
      aal,
      admin,
      async signIn(email, password) {
        if (!supabase) return 'Sign-in is not configured on this site yet.';
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) return 'Email or password was not accepted.';
        await refresh();
        return null;
      },
      async signOut() {
        if (supabase) await supabase.auth.signOut();
        setSession(null);
        setAal(null);
        setAdmin(null);
      },
      refresh,
    }),
    [loading, session, aal, admin],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
};

export function useAdminAuth(): AdminAuthState {
  const value = useContext(AdminAuthContext);
  if (!value) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return value;
}
