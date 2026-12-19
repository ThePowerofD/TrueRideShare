import { CachedRouting, OpenRouteService, thinLine } from './routing';
import { LruStore } from './storage';
import type { LngLat } from './types';

describe('thinLine', () => {
  const line: LngLat[] = Array.from({ length: 101 }, (_, i) => [i, i]);

  it('no toca líneas cortas', () => {
    expect(thinLine(line.slice(0, 5), 30)).toHaveLength(5);
  });
  it('reduce a lo más max puntos y conserva las puntas', () => {
    const t = thinLine(line, 30);
    expect(t).toHaveLength(30);
    expect(t[0]).toEqual([0, 0]);
    expect(t[29]).toEqual([100, 100]);
  });
});

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe('OpenRouteService', () => {
  it('manda la llave en el encabezado y los puntos en el cuerpo', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      features: [{ geometry: { coordinates: [[1, 1], [2, 2]] } }],
    })));
    const line = await new OpenRouteService('LLAVE123', fetchFn).route([[1, 1], [2, 2]], 'walk');
    expect(line).toEqual([[1, 1], [2, 2]]);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson');
    expect(String(url)).not.toContain('LLAVE123');
    expect(init.headers.Authorization).toBe('LLAVE123');
    expect(JSON.parse(init.body).coordinates).toEqual([[1, 1], [2, 2]]);
  });

  it('avisa si el servicio falla', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('', { status: 403 }));
    await expect(new OpenRouteService('k', fetchFn).route([[1, 1], [2, 2]], 'car')).rejects.toThrow('403');
  });
});

describe('CachedRouting', () => {
  it('no pide dos veces la misma ruta y guarda la línea reducida', async () => {
    const long: LngLat[] = Array.from({ length: 300 }, (_, i) => [i / 1000, 0]);
    const inner = { route: vi.fn().mockResolvedValue(long) };
    const cached = new CachedRouting(inner, new LruStore('t', 20, new MemoryStorage()));
    const a = await cached.route([[0, 0], [0.3, 0]], 'car');
    const b = await cached.route([[0.000001, 0], [0.3, 0]], 'car');
    expect(inner.route).toHaveBeenCalledTimes(1);
    expect(a).toHaveLength(80);
    expect(b).toEqual(a);
    await cached.route([[0, 0], [0.3, 0]], 'walk');
    expect(inner.route).toHaveBeenCalledTimes(2);
  });
});
