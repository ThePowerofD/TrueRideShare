import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { myWorkplaces } from './api';
import type { Workplace } from './types';

interface SessionState {
  session: Session | null;
  loading: boolean;
  workplaces: Workplace[];
  current: Workplace | null;
  setCurrentId: (id: string) => void;
  reloadWorkplaces: () => Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);
const STORAGE_KEY = 'trs.currentWorkplace';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  const [currentId, setCurrentIdState] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const reloadWorkplaces = useCallback(async () => {
    if (!session) return setWorkplaces([]);
    setWorkplaces(await myWorkplaces());
  }, [session]);

  useEffect(() => {
    reloadWorkplaces().catch(console.error);
  }, [reloadWorkplaces]);

  const setCurrentId = (id: string) => {
    localStorage.setItem(STORAGE_KEY, id);
    setCurrentIdState(id);
  };

  const approved = workplaces.filter((w) => w.status === 'approved' && !w.suspended);
  const current = approved.find((w) => w.id === currentId) ?? approved[0] ?? null;

  return (
    <Ctx.Provider value={{ session, loading, workplaces, current, setCurrentId, reloadWorkplaces }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession fuera de SessionProvider');
  return v;
}
