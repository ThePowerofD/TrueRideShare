import { LruStore } from './storage';
import type { LngLat } from './types';

/** Cómo se mueve la persona en el tramo que calculamos. El servicio gratis no trae transporte público. */
export type TravelMode = 'car' | 'walk';

/** Cualquier servicio de rutas. Hoy OpenRouteService; se puede cambiar sin tocar las páginas. */
export interface RoutingProvider {
  route(points: LngLat[], mode: TravelMode): Promise<LngLat[]>;
}

/** Reduce una línea a lo más `max` puntos (conserva el primero y el último). */
export function thinLine(points: LngLat[], max = 80): LngLat[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

/** Llave de caché: puntos redondeados a ~10 m más el modo. */
export function cacheKey(points: LngLat[], mode: TravelMode): string {
  return `${mode}:${points.map(([a, b]) => `${round(a)},${round(b)}`).join(';')}`;
}

/** openrouteservice de HeiGIT. El servidor viejo (api.openrouteservice.org) ya responde 410; las llaves siguen sirviendo. */
export const ORS_DIRECTIONS_URL = 'https://api.heigit.org/openrouteservice/v2/directions';

export class OpenRouteService implements RoutingProvider {
  constructor(private apiKey: string, private fetchFn: typeof fetch = (...a) => fetch(...a)) {}

  async route(points: LngLat[], mode: TravelMode): Promise<LngLat[]> {
    const profile = mode === 'walk' ? 'foot-walking' : 'driving-car';
    const res = await this.fetchFn(`${ORS_DIRECTIONS_URL}/${profile}/geojson`, {
      method: 'POST',
      headers: { Authorization: this.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ coordinates: points }),
    });
    if (!res.ok) throw new Error(`No se pudo generar la ruta (${res.status})`);
    const data = (await res.json()) as { features?: { geometry: { coordinates: LngLat[] } }[] };
    const coords = data.features?.[0]?.geometry.coordinates;
    if (!coords?.length) throw new Error('El servicio no encontró ruta');
    return coords;
  }
}

/**
 * Envuelve un servicio con caché en el navegador (20 rutas, ~25 KB),
 * para no pedir la misma ruta dos veces.
 */
export class CachedRouting implements RoutingProvider {
  constructor(private inner: RoutingProvider, private cache = new LruStore<LngLat[]>('trs.routes', 20)) {}

  async route(points: LngLat[], mode: TravelMode): Promise<LngLat[]> {
    const key = cacheKey(points, mode);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const line = thinLine(await this.inner.route(points, mode));
    this.cache.set(key, line);
    return line;
  }
}

const ORS_KEY = import.meta.env.VITE_ORS_API_KEY as string | undefined;

/** null si no hay llave: entonces la ruta se dibuja a mano en el mapa. */
export const routing: RoutingProvider | null = ORS_KEY ? new CachedRouting(new OpenRouteService(ORS_KEY)) : null;
export const canSuggestRoutes = routing !== null;
