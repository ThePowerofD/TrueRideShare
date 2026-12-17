#!/usr/bin/env node
// Crea cuentas y datos de prueba en TU proyecto de Supabase (de preferencia uno solo para pruebas).
//
//   npm run seed:test -- --dry-run   muestra qué haría, sin conectarse
//   npm run seed:test                crea todo
//   npm run seed:test -- --reset     borra las cuentas de prueba (y todo lo suyo) y las crea de nuevo
//   npm run seed:test -- --delete    solo las borra
//
// Variables (en .env.local y .env.seed, que no se suben al repo):
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY   las mismas de la app
//   SUPABASE_SERVICE_ROLE_KEY                   llave secreta; solo para este script, nunca en la app
//   SEED_PASSWORD                               contraseña de las cuentas de prueba (12+ caracteres)
//   SEED_EMAIL_DOMAIN   opcional, default example.com
//   SEED_SITE_LNG / SEED_SITE_LAT   opcional, ubicación del lugar ficticio (default genérico)
import { createClient } from '@supabase/supabase-js';
import { accounts, DEFAULT_SITE, ewkt, geometry, nextDate, yesterday } from './seed-plan.mjs';

const args = new Set(process.argv.slice(2));
const env = process.env;
const domain = env.SEED_EMAIL_DOMAIN || 'example.com';
const site = env.SEED_SITE_LNG && env.SEED_SITE_LAT ? [+env.SEED_SITE_LNG, +env.SEED_SITE_LAT] : DEFAULT_SITE;
const people = accounts(domain);
const geo = geometry(site);
const WORKPLACE = 'Oficina Demo';

if (args.has('--dry-run')) {
  console.log(`Lugar "${WORKPLACE}" en ${site.join(', ')} (código + aprobación)`);
  for (const p of people) console.log(`- ${p.email.padEnd(28)} ${p.name}: ${p.role}`);
  for (const [k, r] of Object.entries(geo.routes)) console.log(`- ruta ${k}: ${r.direction} ${r.depart_time}, ${r.path.length} puntos`);
  process.exit(0);
}

const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const anon = env.VITE_SUPABASE_ANON_KEY;
const service = env.SUPABASE_SERVICE_ROLE_KEY;
const password = env.SEED_PASSWORD;
const missing = [
  !url && 'VITE_SUPABASE_URL', !anon && 'VITE_SUPABASE_ANON_KEY', !service && 'SUPABASE_SERVICE_ROLE_KEY',
  !(args.has('--delete')) && !(password && password.length >= 12) && 'SEED_PASSWORD (12+ caracteres)',
].filter(Boolean);
if (missing.length) {
  console.error(`Faltan variables: ${missing.join(', ')}. Mira el README, sección "Cuentas de prueba".`);
  process.exit(1);
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, service, opts);

async function findSeedUsers() {
  const wanted = new Set(people.map((p) => p.email));
  const found = [];
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    found.push(...data.users.filter((u) => wanted.has(u.email)));
    if (data.users.length < 200) break;
  }
  return found;
}

async function deleteSeedUsers() {
  const users = await findSeedUsers();
  for (const u of users) {
    const { error } = await admin.auth.admin.deleteUser(u.id);
    if (error) throw error;
  }
  console.log(`Borradas ${users.length} cuenta(s) de prueba y todo lo que crearon.`);
}

/** Cliente con la sesión de una cuenta de prueba: pasa por las mismas reglas que la app. */
async function signIn(email) {
  const c = createClient(url, anon, opts);
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`No pude entrar como ${email}: ${error.message}`);
  return { c, id: data.user.id };
}

async function rpc(who, fn, params) {
  const { data, error } = await who.c.rpc(fn, params);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

async function seed() {
  const existing = await findSeedUsers();
  if (existing.length) {
    console.error('Ya existen cuentas de prueba. Usa --reset para borrarlas y crearlas de nuevo.');
    process.exit(1);
  }

  for (const p of people) {
    const { error } = await admin.auth.admin.createUser({
      email: p.email, password, email_confirm: true, user_metadata: { full_name: p.name },
    });
    if (error) throw new Error(`No pude crear ${p.email}: ${error.message}`);
  }
  const u = {};
  for (const p of people) u[p.key] = await signIn(p.email);

  // WhatsApp ficticio (no es un número válido; el botón abre WhatsApp pero no llega a nadie).
  for (const [i, p] of people.entries()) {
    const { error } = await u[p.key].c.from('profile_contacts').upsert({ user_id: u[p.key].id, whatsapp: `000000000${i}` });
    if (error) throw new Error(`profile_contacts: ${error.message}`);
  }

  // Lugar y membresías.
  const wp = await rpc(u.admin, 'create_workplace', {
    p_name: WORKPLACE, p_lng: site[0], p_lat: site[1], p_access_mode: 'code_approval', p_allowed_domain: null,
  });
  for (const k of ['conductor1', 'conductor2', 'pasajero1', 'pasajero2', 'pendiente', 'suspendido']) {
    await rpc(u[k], 'join_workplace', { p_code: wp.join_code });
  }
  for (const k of ['conductor1', 'conductor2', 'pasajero1', 'pasajero2', 'suspendido']) {
    await rpc(u.admin, 'review_member', { p_workplace: wp.id, p_user: u[k].id, p_approve: true });
  }

  // Rutas.
  const route = async (who, r) => {
    const { data, error } = await who.c.from('routes').insert({
      workplace_id: wp.id, direction: r.direction, depart_time: r.depart_time, days: r.days, seats: r.seats,
      max_wait_min: r.max_wait_min, zone_label: r.zone_label, meeting_points: r.meeting_points, path: ewkt(r.path),
    }).select('id').single();
    if (error) throw new Error(`routes: ${error.message}`);
    return data.id;
  };
  const { routes: R, places: P } = geo;
  const c1Out = await route(u.conductor1, R.c1Out);
  const c2In = await route(u.conductor2, R.c2In);
  const c2Out = await route(u.conductor2, R.c2Out);

  const ask = async (who, routeId, date, dest, extra = {}) => {
    const rows = await rpc(who, 'request_ride', {
      p_route: routeId, p_dates: [date], p_lng: dest[0], p_lat: dest[1], p_zone_label: '',
      p_dropoff_lng: extra.drop?.[0] ?? null, p_dropoff_lat: extra.drop?.[1] ?? null,
      p_meeting_label: extra.meeting ?? null, p_message: extra.message ?? null,
    });
    return rows[0].id;
  };

  // Solicitudes en distintos estados.
  const d1 = nextDate(R.c1Out.days);
  const d1b = nextDate(R.c1Out.days, new Date(), 1);
  const accepted = await ask(u.pasajero1, c1Out, d1, P.p1Dest, { drop: P.p1Drop, meeting: 'Puerta principal', message: 'Gracias, te veo en la puerta.' });
  await rpc(u.conductor1, 'respond_request', { p_request: accepted, p_accept: true });

  await ask(u.pasajero2, c1Out, d1, P.p2Dest, { drop: P.p2Drop, meeting: 'Salida norte', message: 'Me bajo en la parada de camión, ¿te queda?' });

  const rejected = await ask(u.pasajero2, c2In, nextDate(R.c2In.days), P.p2North, { meeting: 'Glorieta' });
  await rpc(u.conductor2, 'respond_request', { p_request: rejected, p_accept: false });

  const cancelled = await ask(u.pasajero1, c2Out, nextDate(R.c2Out.days), P.p1West);
  await rpc(u.pasajero1, 'cancel_request', { p_request: cancelled });

  // Un viaje "de ayer" para probar la calificación: se acepta y luego se mueve la fecha al pasado.
  const past = await ask(u.pasajero1, c1Out, d1b, P.p1Dest, { meeting: 'Puerta principal' });
  await rpc(u.conductor1, 'respond_request', { p_request: past, p_accept: true });
  const { error: moveErr } = await admin.from('ride_requests').update({ ride_date: yesterday() }).eq('id', past);
  if (moveErr) {
    console.warn(`Aviso: no pude mover el viaje al pasado (${moveErr.message}); sin calificaciones de ejemplo.`);
  } else {
    await rpc(u.pasajero1, 'leave_feedback', { p_request: past, p_rating: 5, p_comment: 'Puntual y amable.' });
    await rpc(u.conductor1, 'leave_feedback', { p_request: past, p_rating: 4, p_comment: 'Llegó un poco tarde al punto.' });
  }

  // Reporte y suspensión.
  const { error: repErr } = await u.conductor2.c.from('reports').insert({
    workplace_id: wp.id, reported_id: u.suspendido.id, reason: 'Reporte de prueba', block: false,
  });
  if (repErr) throw new Error(`reports: ${repErr.message}`);
  await rpc(u.admin, 'suspend_member', { p_workplace: wp.id, p_user: u.suspendido.id, p_suspend: true });

  console.log(`Listo. Lugar "${WORKPLACE}", código ${wp.join_code}.`);
  for (const p of people) console.log(`- ${p.email.padEnd(28)} ${p.name}: ${p.role}`);
  console.log('Contraseña: la de SEED_PASSWORD. Entra con "Entrar con contraseña (solo pruebas)" en npm run dev.');
}

try {
  if (args.has('--delete')) await deleteSeedUsers();
  else {
    if (args.has('--reset')) await deleteSeedUsers();
    await seed();
  }
} catch (e) {
  console.error(e.message ?? e);
  process.exit(1);
}
