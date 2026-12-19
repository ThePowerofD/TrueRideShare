import type { LngLat } from './types';

/**
 * Caché pequeño en localStorage, del más nuevo al más viejo.
 * Se usa localStorage y no cookies: las cookies tienen tope de ~4 KB y viajan en cada petición.
 */
export class LruStore<T> {
  constructor(private key: string, private max: number, private store: Storage | undefined = globalThis.localStorage) {}

  private read(): [string, T][] {
    try {
      const raw = this.store?.getItem(this.key);
      return raw ? (JSON.parse(raw) as [string, T][]) : [];
    } catch {
      return [];
    }
  }

  private write(items: [string, T][]) {
    try {
      this.store?.setItem(this.key, JSON.stringify(items));
    } catch {
      // Sin espacio o en modo privado: se sigue sin caché.
    }
  }

  get(id: string): T | undefined {
    const items = this.read();
    const i = items.findIndex(([k]) => k === id);
    if (i < 0) return undefined;
    const [hit] = items.splice(i, 1);
    this.write([hit, ...items]);
    return hit[1];
  }

  set(id: string, value: T) {
    const items = this.read().filter(([k]) => k !== id);
    const next: [string, T][] = [[id, value], ...items];
    this.write(next.slice(0, this.max));
  }

  values(): T[] {
    return this.read().map(([, v]) => v);
  }

  remove(id: string) {
    this.write(this.read().filter(([k]) => k !== id));
  }
}

export interface SavedPlace {
  label: string;
  at: LngLat;
}

/** Destinos que la persona guardó (máx. 5). Solo en su navegador. */
export const savedPlaces = new LruStore<SavedPlace>('trs.places', 5);
