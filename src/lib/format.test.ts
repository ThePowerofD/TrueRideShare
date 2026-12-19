import {
  addDays, formatDays, formatDistance, isoWeekday, lineToEwkt, routeWithSite, sameWeekdayDates,
  shortTime, todayLocal, waitWindow, whatsappLink,
} from './format';
import type { LngLat } from './types';

describe('fechas', () => {
  it('isoWeekday da 1 para lunes y 7 para domingo', () => {
    expect(isoWeekday('2026-12-14')).toBe(1);
    expect(isoWeekday('2026-12-20')).toBe(7);
  });
  it('addDays cruza fin de mes y de año', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
  it('sameWeekdayDates da la fecha y las siguientes semanas', () => {
    expect(sameWeekdayDates('2026-12-14', 3)).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
  });
  it('todayLocal usa la fecha local, no la UTC', () => {
    const d = new Date(2026, 11, 17, 23, 30);
    expect(todayLocal(d)).toBe('2026-12-17');
  });
});

describe('horas y textos', () => {
  it('shortTime quita los segundos', () => expect(shortTime('07:05:00')).toBe('07:05'));
  it('waitWindow muestra hasta cuándo espera', () => {
    expect(waitWindow('18:00:00', 15)).toBe('18:00 a 18:15');
    expect(waitWindow('22:50', 20)).toBe('22:50 a 23:10');
    expect(waitWindow('07:00', 0)).toBe('07:00');
  });
  it('formatDistance', () => {
    expect(formatDistance(437)).toBe('440 m');
    expect(formatDistance(2350)).toBe('2.4 km');
  });
  it('formatDays', () => {
    expect(formatDays([5, 1, 2, 3, 4])).toBe('Lun a Vie');
    expect(formatDays([6, 7])).toBe('Sáb, Dom');
  });
  it('whatsappLink deja solo dígitos', () => {
    expect(whatsappLink('+52 33 1234 5678')).toBe('https://wa.me/523312345678');
  });
});

describe('rutas', () => {
  const site: LngLat = [-99.133, 19.432];
  const drawn: LngLat[] = [[-99.12, 19.432], [-99.1, 19.44]];

  it('al salir del trabajo la ruta empieza en el sitio', () => {
    expect(routeWithSite(site, drawn, 'from_work')[0]).toEqual(site);
  });
  it('al ir al trabajo la ruta termina en el sitio', () => {
    const r = routeWithSite(site, drawn, 'to_work');
    expect(r[r.length - 1]).toEqual(site);
  });
  it('lineToEwkt arma una línea PostGIS con 5 decimales', () => {
    expect(lineToEwkt([site, [-99.123456789, 19.4]])).toBe(
      'SRID=4326;LINESTRING(-99.13300 19.43200, -99.12346 19.40000)',
    );
  });
  it('lineToEwkt rechaza líneas de un punto', () => {
    expect(() => lineToEwkt([site])).toThrow();
  });
});
