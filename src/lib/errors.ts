/** Error tal como lo regresa Supabase (Postgres vía PostgREST, o Auth). */
export interface ApiErrorLike {
  message: string;
  code?: string;
  status?: number;
}

export const STALE_SESSION_MESSAGE = 'Tu sesión ya no es válida (la cuenta se borró o se volvió a crear). Vuelve a entrar.';

// Llaves foráneas hacia auth.users: si fallan, la persona de la sesión ya no existe.
const USER_FKEY = /(_(created_by|driver_id|user_id|rider_id|reporter_id|author_id)_fkey|"profiles_id_fkey")/;

/** true si el error dice que la sesión es de una cuenta que ya no existe o ya no sirve. */
export function isStaleSession(err: ApiErrorLike): boolean {
  if (err.code === '28000') return true; // require_user en la base de datos
  if (err.code === '23503' && USER_FKEY.test(err.message)) return true;
  if (err.code === 'PGRST301' || err.code === 'user_not_found' || err.code === 'session_not_found') return true;
  return false;
}

let onStale: (() => void) | null = null;

/** La sesión registra aquí qué hacer cuando la base de datos rechaza la sesión. */
export function setStaleSessionHandler(fn: (() => void) | null) {
  onStale = fn;
}

/** Convierte un error de Supabase en uno para la persona; si la sesión ya no sirve, la cierra. */
export function toAppError(err: ApiErrorLike): Error {
  if (isStaleSession(err)) {
    onStale?.();
    return new Error(STALE_SESSION_MESSAGE);
  }
  return new Error(err.message);
}
