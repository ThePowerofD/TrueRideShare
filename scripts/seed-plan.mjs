// Datos de prueba ficticios. Nada aquí es de una persona o lugar real.
// Las coordenadas se arman alrededor del sitio que pases (o uno genérico), con desplazamientos de ~1 km.

export const DEFAULT_SITE = [-99.1332, 19.4326];

/** Cuentas de prueba. `key` es solo un nombre interno del script. */
export function accounts(domain = 'example.com') {
  const a = (key, name, role) => ({ key, email: `${key}@${domain}`, name, role });
  return [
    a('admin', 'Ana Admin', 'Crea el lugar "Oficina Demo", aprueba y suspende'),
    a('conductor1', 'Beto Conductor', 'Ruta saliendo del trabajo 18:00 L-V, 2 puntos de encuentro'),
    a('conductor2', 'Carla Conductora', 'Ruta llegando 07:30 L-S y otra saliendo 15:00'),
    a('pasajero1', 'Dani Pasajero', 'Ride aceptado, uno cancelado y un viaje pasado calificado'),
    a('pasajero2', 'Eli Pasajera', 'Solicitud pendiente con mensaje y punto de bajada movido; una rechazada'),
    a('pendiente', 'Fer Pendiente', 'Se unió con el código y espera aprobación'),
    a('suspendido', 'Gabo Suspendido', 'Aprobado, reportado y suspendido por el admin'),
  ];
}

const at = ([lng, lat], dx, dy) => [+(lng + dx).toFixed(5), +(lat + dy).toFixed(5)];

/** Rutas y puntos relativos al sitio. */
export function geometry(site = DEFAULT_SITE) {
  return {
    routes: {
      c1Out: {
        direction: 'from_work', depart_time: '18:00', days: [1, 2, 3, 4, 5], seats: 3, max_wait_min: 10,
        zone_label: 'Rumbo al oriente',
        path: [site, at(site, 0.015, 0), at(site, 0.03, 0.005), at(site, 0.045, 0.01)],
        meeting_points: [
          { label: 'Puerta principal', lng: at(site, 0.0002, 0.0002)[0], lat: at(site, 0.0002, 0.0002)[1] },
          { label: 'Salida norte', lng: at(site, 0, 0.0012)[0], lat: at(site, 0, 0.0012)[1] },
        ],
      },
      c2In: {
        direction: 'to_work', depart_time: '07:30', days: [1, 2, 3, 4, 5, 6], seats: 2, max_wait_min: 5,
        zone_label: 'Desde el norte',
        path: [at(site, 0, 0.04), at(site, 0.005, 0.02), site],
        meeting_points: [{ label: 'Glorieta', lng: at(site, 0.002, 0.03)[0], lat: at(site, 0.002, 0.03)[1] }],
      },
      c2Out: {
        direction: 'from_work', depart_time: '15:00', days: [1, 2, 3, 4, 5], seats: 2, max_wait_min: 15,
        zone_label: 'Rumbo al poniente',
        path: [site, at(site, -0.02, 0), at(site, -0.035, -0.01)],
        meeting_points: [],
      },
    },
    places: {
      p1Dest: at(site, 0.03, 0.012),
      p1Drop: at(site, 0.03, 0.005),
      p2Dest: at(site, 0.02, 0.006),
      p2Drop: at(site, 0.02, 0.002),
      p2North: at(site, 0.004, 0.035),
      p1West: at(site, -0.03, -0.008),
    },
  };
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Fecha (YYYY-MM-DD) desde mañana en adelante cuyo día ISO (1 = lunes) esté en `days`. `skip` salta coincidencias. */
export function nextDate(days, from = new Date(), skip = 0) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let i = 1; i <= 21; i++) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay() === 0 ? 7 : d.getDay();
    if (days.includes(dow) && skip-- <= 0) return iso(d);
  }
  throw new Error('Sin fecha para esos días');
}

export function yesterday(from = new Date()) {
  return iso(new Date(from.getFullYear(), from.getMonth(), from.getDate() - 1));
}

/** Línea en EWKT para la columna geography. */
export const ewkt = (points) => `SRID=4326;LINESTRING(${points.map(([a, b]) => `${a} ${b}`).join(', ')})`;
