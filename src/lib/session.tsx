import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { myWorkplaces } from './api';
import { STALE_SESSION_MESSAGE, isStaleSession, setStaleSessionHandler } from './errors';
import type { Workplace } from './types';

interface SessionState {
  session: Session | null;
  loading: boolean;
  workplaces: Workplace[];
  current: Workplace | null;
  setCurrentId: (id: string) => void;
  reloadWorkplaces: () => Promise<void>;
  /** Aviso para la pantalla de entrada, p. ej. cuando la sesión era de una cuenta borrada. */
  notice: string;
}

const Ctx = createContext<SessionState | null>(null);
const STORAGE_KEY = 'trs.currentWorkplace';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  const [notice, setNotice] = useState('');
  const [currentId, setCurrentIdState] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));

  useEffect(() => {
    // Cierra solo la sesión de este navegador y explica por qué.
    const dropStale = () => {
      setNotice(STALE_SESSION_MESSAGE);
      setSession(null);
      setWorkplaces([]);
      void supabase.auth.signOut({ scope: 'local' });
    };
    setStaleSessionHandler(dropStale);

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        // La sesión guardada puede ser de una cuenta que ya se borró: se confirma con el servidor.
        const { error } = await supabase.auth.getUser();
        if (error && (error.status === 401 || error.status === 403 || isStaleSession(error))) {
          dropStale();
          setLoading(false);
          return;
        }
      }
      setSession(data.session);
      setLoading(false);
    })();

    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (s) setNotice('');
    });
    return () => {
      data.subscription.unsubscribe();
      setStaleSessionHandler(null);
    };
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
    <Ctx.Provider value={{ session, loading, workplaces, current, setCurrentId, reloadWorkplaces, notice }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession fuera de SessionProvider');
  return v;
}
