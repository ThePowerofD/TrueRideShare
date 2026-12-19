import { useCallback, useRef, useState } from 'react';

/**
 * Evita el doble envío: mientras una acción corre, las demás llamadas se ignoran
 * (la ref lo frena aun antes de que el botón se vea deshabilitado).
 */
export function useBusy() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, run };
}
