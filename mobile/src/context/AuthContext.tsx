import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Household } from '../lib/types';

type AuthState = {
  session: Session | null;
  household: Household | null;
  displayName: string | null;
  /** True until we know both the session and whether a household exists. */
  loading: boolean;
  refreshHousehold: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [householdReady, setHouseholdReady] = useState(false);

  const loadHousehold = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setHousehold(null);
      setDisplayName(null);
      setHouseholdReady(true);
      return;
    }

    const { data, error } = await supabase
      .from('household_members')
      .select('display_name, households(*)')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn('Failed to load household:', error.message);
    }

    // households comes back as an object for a to-one relationship, but the
    // generated types can widen it to an array — normalise both shapes.
    const raw = (data as any)?.households;
    const h: Household | null = Array.isArray(raw) ? (raw[0] ?? null) : (raw ?? null);

    setHousehold(h);
    setDisplayName((data as any)?.display_name ?? null);
    setHouseholdReady(true);
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setSessionReady(true);
      loadHousehold(data.session?.user?.id);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!active) return;
      setSession(next);
      setSessionReady(true);
      setHouseholdReady(false);
      loadHousehold(next?.user?.id);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadHousehold]);

  const refreshHousehold = useCallback(
    () => loadHousehold(session?.user?.id),
    [loadHousehold, session]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setHousehold(null);
    setDisplayName(null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      session,
      household,
      displayName,
      loading: !sessionReady || !householdReady,
      refreshHousehold,
      signOut,
    }),
    [session, household, displayName, sessionReady, householdReady, refreshHousehold, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Convenience for screens that only render once a household exists. */
export function useHouseholdId(): string {
  const { household } = useAuth();
  if (!household) throw new Error('No household in context');
  return household.id;
}
