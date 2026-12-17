import { accounts, ewkt, geometry, nextDate, yesterday } from './seed-plan.mjs';

describe('datos de prueba', () => {
  it('usa solo correos del dominio de prueba', () => {
    const list = accounts();
    expect(list).toHaveLength(7);
    expect(list.every((a) => a.email.endsWith('@example.com'))).toBe(true);
    expect(accounts('pruebas.test')[0].email).toBe('admin@pruebas.test');
  });

  it('las rutas tocan el sitio en la punta correcta', () => {
    const site = [-100, 20];
    const { routes } = geometry(site);
    expect(routes.c1Out.path[0]).toEqual(site);
    expect(routes.c2In.path.at(-1)).toEqual(site);
    expect(routes.c1Out.path.length).toBeLessThanOrEqual(80);
  });

  it('elige fechas futuras en los días de la ruta', () => {
    const wed = new Date(2026, 11, 16); // miércoles
    expect(nextDate([1, 2, 3, 4, 5], wed)).toBe('2026-12-17');
    expect(nextDate([1], wed)).toBe('2026-12-21');
    expect(nextDate([1, 2, 3, 4, 5], wed, 1)).toBe('2026-12-18');
    expect(yesterday(wed)).toBe('2026-12-15');
  });

  it('arma la línea en EWKT', () => {
    expect(ewkt([[1, 2], [3, 4]])).toBe('SRID=4326;LINESTRING(1 2, 3 4)');
  });
});
