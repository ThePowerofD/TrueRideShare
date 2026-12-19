import type { LngLat } from './types';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Distancia en metros entre dos puntos [lng, lat]. */
export function haversine([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Largo de una línea en metros. */
export function lineLength(points: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversine(points[i - 1], points[i]);
  return total;
}

/** Punto de la línea más cercano a `p` (aproximación plana, suficiente a escala de ciudad). */
export function closestOnLine(points: LngLat[], p: LngLat): { point: LngLat; index: number } {
  let best = { point: points[0], index: 0, d: Infinity };
  const k = Math.cos(rad(p[1]));
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const dx = (bx - ax) * k;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (((p[0] - ax) * k) * dx + (p[1] - ay) * dy) / len2));
    const q: LngLat = [ax + (bx - ax) * t, ay + (by - ay) * t];
    const d = haversine(q, p);
    if (d < best.d) best = { point: q, index: i, d };
  }
  return { point: best.point, index: best.index };
}

/** Tramo de la línea desde su inicio hasta el punto más cercano a `p` (para pintar lo que comparten). */
export function sliceLineTo(points: LngLat[], p: LngLat): LngLat[] {
  if (points.length < 2) return points;
  const { point, index } = closestOnLine(points, p);
  return [...points.slice(0, index), point];
}
