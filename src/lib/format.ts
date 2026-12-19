import type { Direction, LngLat, MatchKind, RequestStatus } from './types';

export const DAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

/** Día ISO (1 = lunes … 7 = domingo) de una fecha AAAA-MM-DD, sin depender de la zona horaria. */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Fecha local de hoy como AAAA-MM-DD. */
export function todayLocal(now = new Date()): string {
  const off = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - off).toISOString().slice(0, 10);
}

/** La fecha elegida y las siguientes del mismo día de la semana, para pedir varias a la vez. */
export function sameWeekdayDates(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(start, 7 * i));
}

/** "18:00:00" -> "18:00" */
export function shortTime(t: string): string {
  return t.slice(0, 5);
}

/** Hora de salida y hasta cuándo espera: "18:00 a 18:15". */
export function waitWindow(depart: string, maxWaitMin: number): string {
  const [h, m] = depart.split(':').map(Number);
  const end = h * 60 + m + maxWaitMin;
  const eh = String(Math.floor(end / 60) % 24).padStart(2, '0');
  const em = String(end % 60).padStart(2, '0');
  return maxWaitMin > 0 ? `${shortTime(depart)} a ${eh}:${em}` : shortTime(depart);
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

export function formatDays(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join() === '1,2,3,4,5') return 'Lun a Vie';
  if (sorted.length === 7) return 'Todos los días';
  return sorted.map((d) => DAY_LABELS[d - 1]).join(', ');
}

export const directionLabel: Record<Direction, string> = {
  to_work: 'Voy al trabajo',
  from_work: 'Salgo del trabajo',
};

export const matchKindLabel: Record<MatchKind, string> = {
  near: 'Te deja cerca',
  closer: 'Te acerca',
};

export const statusLabel: Record<RequestStatus, string> = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
  completed: 'Completada',
};

/** Línea en formato EWKT para guardarla en una columna geography de PostGIS. */
export function lineToEwkt(points: LngLat[]): string {
  if (points.length < 2) throw new Error('Una ruta necesita al menos dos puntos');
  const coords = points.map(([lng, lat]) => `${lng.toFixed(5)} ${lat.toFixed(5)}`).join(', ');
  return `SRID=4326;LINESTRING(${coords})`;
}

/**
 * Arma la ruta completa con el sitio en la punta correcta:
 * al ir al trabajo termina en el sitio; al salir, empieza en el sitio.
 */
export function routeWithSite(site: LngLat, drawn: LngLat[], direction: Direction): LngLat[] {
  return direction === 'to_work' ? [...drawn, site] : [site, ...drawn];
}

/** Enlace de WhatsApp a partir de un número con o sin espacios ni "+". */
export function whatsappLink(phone: string): string {
  return `https://wa.me/${phone.replace(/[^0-9]/g, '')}`;
}
