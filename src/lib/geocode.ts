import { LruStore } from './storage';
import type { LngLat } from './types';

export interface Place {
  label: string;
  at: LngLat;
}

/** Busca lugares por dirección o nombre. `near` sesga los resultados hacia la zona que se está viendo. */
export interface Geocoder {
  /** true: se puede buscar mientras se escribe. false: solo al presionar Buscar. */
  readonly autocomplete: boolean;
  /** Texto de atribución que el servicio pide mostrar. */
  readonly attribution: string;
  search(text: string, near: LngLat | null, signal?: AbortSignal): Promise<Place[]>;
}

type Fetch = typeof fetch;
const realFetch: Fetch = (...a) => fetch(...a);

/** Pelias de HeiGIT (antes api.openrouteservice.org/geocode, que ya responde 410). Misma llave. */
export const ORS_GEOCODE_URL = 'https://api.heigit.org/pelias/v1';

/** OpenRouteService (Pelias), con la misma llave de rutas. Permite autocompletar. */
export class OrsGeocoder implements Geocoder {
  readonly autocomplete = true;
  readonly attribution = 'Búsqueda: openrouteservice, © OpenStreetMap';
  constructor(private apiKey: string, private fetchFn: Fetch = realFetch) {}

  async search(text: string, near: LngLat | null, signal?: AbortSignal): Promise<Place[]> {
    const url = new URL(`${ORS_GEOCODE_URL}/autocomplete`);
    url.searchParams.set('text', text);
    url.searchParams.set('size', '5');
    if (near) {
      url.searchParams.set('focus.point.lon', near[0].toFixed(4));
      url.searchParams.set('focus.point.lat', near[1].toFixed(4));
    }
    const res = await this.fetchFn(url, { headers: { Authorization: this.apiKey }, signal });
    if (!res.ok) throw new Error(`No se pudo buscar (${res.status})`);
    const data = (await res.json()) as { features?: { geometry: { coordinates: LngLat }; properties: { label: string } }[] };
    return (data.features ?? []).map((f) => ({ label: f.properties.label, at: f.geometry.coordinates }));
  }
}

/**
 * Nominatim de OpenStreetMap, gratis y sin llave. Su política no permite autocompletar
 * y pide como máximo una búsqueda por segundo, así que solo busca al presionar Buscar.
 */
export class NominatimGeocoder implements Geocoder {
  readonly autocomplete = false;
  readonly attribution = 'Búsqueda: Nominatim, © OpenStreetMap';
  private last = 0;
  constructor(private fetchFn: Fetch = realFetch, private now: () => number = Date.now) {}

  async search(text: string, near: LngLat | null, signal?: AbortSignal): Promise<Place[]> {
    const wait = this.last + 1000 - this.now();
    if (wait > 0) throw new Error('Espera un segundo entre búsquedas.');
    this.last = this.now();
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('q', text);
    url.searchParams.set('limit', '5');
    url.searchParams.set('accept-language', 'es');
    if (near) {
      const d = 0.3; // ~30 km alrededor: prefiere resultados cercanos sin excluir los demás
      url.searchParams.set('viewbox', [near[0] - d, near[1] + d, near[0] + d, near[1] - d].map((n) => n.toFixed(4)).join(','));
    }
    const res = await this.fetchFn(url, { signal });
    if (!res.ok) throw new Error(`No se pudo buscar (${res.status})`);
    const data = (await res.json()) as { display_name: string; lon: string; lat: string }[];
    return data.map((p) => ({ label: p.display_name, at: [Number(p.lon), Number(p.lat)] as LngLat }));
  }
}

/** Guarda las últimas 30 búsquedas en el navegador para no repetirlas. */
export class CachedGeocoder implements Geocoder {
  constructor(private inner: Geocoder, private cache = new LruStore<Place[]>('trs.geocode', 30)) {}
  get autocomplete() { return this.inner.autocomplete; }
  get attribution() { return this.inner.attribution; }

  async search(text: string, near: LngLat | null, signal?: AbortSignal): Promise<Place[]> {
    const key = `${text.trim().toLowerCase()}@${near ? near.map((n) => n.toFixed(1)).join(',') : ''}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const places = await this.inner.search(text.trim(), near, signal);
    this.cache.set(key, places);
    return places;
  }
}

const ORS_KEY = import.meta.env.VITE_ORS_API_KEY as string | undefined;

export const geocoder: Geocoder = new CachedGeocoder(ORS_KEY ? new OrsGeocoder(ORS_KEY) : new NominatimGeocoder());
