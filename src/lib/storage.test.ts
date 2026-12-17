import { LruStore } from './storage';
import { closestOnLine, haversine, lineLength, sliceLineTo } from './geo';
import type { LngLat } from './types';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe('LruStore', () => {
  it('guarda a lo más max y saca el menos usado', () => {
    const s = new LruStore<number>('x', 2, new MemoryStorage());
    s.set('a', 1);
    s.set('b', 2);
    s.get('a');
    s.set('c', 3);
    expect(s.get('b')).toBeUndefined();
    expect(s.values()).toEqual([3, 1]);
  });
  it('aguanta datos rotos', () => {
    const store = new MemoryStorage();
    store.setItem('x', '{no es json');
    expect(new LruStore<number>('x', 2, store).values()).toEqual([]);
  });
});

describe('geo', () => {
  const line: LngLat[] = [[-99.133, 19.432], [-99.12, 19.432], [-99.1, 19.432]];
  it('mide distancias razonables', () => {
    expect(haversine([-99.133, 19.432], [-99.1, 19.432])).toBeGreaterThan(3400);
    expect(lineLength(line)).toBeLessThan(3600);
  });
  it('encuentra el punto de la línea frente a otro', () => {
    const { point, index } = closestOnLine(line, [-99.11, 19.44]);
    expect(point[0]).toBeCloseTo(-99.11, 4);
    expect(point[1]).toBeCloseTo(19.432, 4);
    expect(index).toBe(2);
  });
  it('corta la línea hasta ese punto', () => {
    const part = sliceLineTo(line, [-99.11, 19.44]);
    expect(part).toHaveLength(3);
    expect(part[2][0]).toBeCloseTo(-99.11, 4);
  });
});
