import type { LngLat } from './types';

const ORS_KEY = import.meta.env.VITE_ORS_API_KEY as string | undefined;

/** true si hay llave de OpenRouteService para sugerir rutas; si no, se dibujan a mano. */
export const canSuggestRoutes = Boolean(ORS_KEY);

/** Reduce una línea a lo más `max` puntos (conserva el primero y el último). */
export function thinLine(points: LngLat[], max = 30): LngLat[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

/** Pide a OpenRouteService una ruta en coche entre dos puntos. */
export async function suggestRoute(from: LngLat, to: LngLat, fetchFn: typeof fetch = fetch): Promise<LngLat[]> {
  if (!ORS_KEY) throw new Error('Falta la llave de OpenRouteService');
  const url = new URL('https://api.openrouteservice.org/v2/directions/driving-car');
  url.searchParams.set('api_key', ORS_KEY);
  url.searchParams.set('start', from.join(','));
  url.searchParams.set('end', to.join(','));
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`No se pudo sugerir la ruta (${res.status})`);
  const data = (await res.json()) as { features?: { geometry: { coordinates: LngLat[] } }[] };
  const coords = data.features?.[0]?.geometry.coordinates;
  if (!coords?.length) throw new Error('El servicio no encontró ruta');
  return thinLine(coords);
}
