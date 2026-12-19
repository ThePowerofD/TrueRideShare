import { CachedGeocoder, NominatimGeocoder, OrsGeocoder } from './geocode';
import { LruStore } from './storage';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}
const json = (body: unknown) => new Response(JSON.stringify(body));

describe('OrsGeocoder', () => {
  it('autocompleta cerca del mapa y manda la llave en el encabezado', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({
      features: [{ geometry: { coordinates: [-99.1, 19.4] }, properties: { label: 'Plaza Centro, Ciudad' } }],
    }));
    const g = new OrsGeocoder('LLAVE123', fetchFn);
    expect(g.autocomplete).toBe(true);
    const r = await g.search('plaza centro', [-99.13, 19.43]);
    expect(r).toEqual([{ label: 'Plaza Centro, Ciudad', at: [-99.1, 19.4] }]);
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url).startsWith('https://api.heigit.org/pelias/v1/autocomplete?')).toBe(true);
    expect(String(url)).toContain('focus.point.lon=-99.1300');
    expect(String(url)).not.toContain('LLAVE123');
    expect(init.headers.Authorization).toBe('LLAVE123');
  });
});

describe('NominatimGeocoder', () => {
  it('no autocompleta y respeta una búsqueda por segundo', async () => {
    let t = 10_000;
    const fetchFn = vi.fn().mockImplementation(async () => json([{ display_name: 'Calle 1', lon: '-99.2', lat: '19.5' }]));
    const g = new NominatimGeocoder(fetchFn, () => t);
    expect(g.autocomplete).toBe(false);
    expect(await g.search('calle 1', [-99.13, 19.43])).toEqual([{ label: 'Calle 1', at: [-99.2, 19.5] }]);
    expect(String(fetchFn.mock.calls[0][0])).toContain('viewbox=');
    t += 300;
    await expect(g.search('otra', null)).rejects.toThrow('un segundo');
    t += 800;
    await g.search('otra', null);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe('CachedGeocoder', () => {
  it('no repite la misma búsqueda', async () => {
    const inner = { autocomplete: true, attribution: 'x', search: vi.fn().mockResolvedValue([{ label: 'A', at: [1, 2] }]) };
    const g = new CachedGeocoder(inner, new LruStore('g', 30, new MemoryStorage()));
    await g.search('Plaza ', [-99.13, 19.43]);
    await g.search('plaza', [-99.131, 19.432]);
    expect(inner.search).toHaveBeenCalledTimes(1);
  });
});
