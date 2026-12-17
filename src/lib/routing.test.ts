import { thinLine } from './routing';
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
