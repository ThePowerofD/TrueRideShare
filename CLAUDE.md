# CLAUDE.md — True Ride Share

Web app (PWA) para que compañeros de un mismo lugar de trabajo compartan ride a la entrada o la salida. El plan completo está en `docs/plan.md`; léelo antes de cambiar algo.

## Stack
- Frontend: Vite + React + TypeScript, como PWA.
- Mapa: Leaflet con mapas de OpenStreetMap.
- Datos y registro: Supabase (Postgres + PostGIS + Auth con Google o enlace por correo). Sin contraseñas propias.
- Rutas generadas: interfaz `RoutingProvider` en `src/lib/routing.ts` (hoy OpenRouteService, llave en `VITE_ORS_API_KEY`), con caché LRU en localStorage. Sin llave, se dibujan a mano.
- Alojamiento: Cloudflare Pages o Vercel, desplegado desde GitHub.

## Reglas que no se rompen
- El WhatsApp de una persona solo sale por una función del servidor si existe una solicitud aceptada entre las dos personas. Probarlo con RLS.
- Nunca guardar el domicilio exacto: rutas como líneas aproximadas y puntos por zona.
- Cada fila lleva `workplace_id`; las reglas RLS separan un lugar de trabajo de otro.
- La app no usa nombres ni logos de empresas.
- No hay pagos ni cobros dentro de la app.

## Comandos
- `npm install`, luego `cp .env.example .env.local` y llenar Supabase.
- `npm run dev`: servidor local (Vite).
- `npm test`: pruebas de la app (Vitest + Testing Library).
- `npm run typecheck` / `npm run build`: revisar tipos y compilar a `dist/`.
- `npm run seed:test`: cuentas y datos ficticios en un Supabase de pruebas (`scripts/`, variables en `.env.seed`). El login con contraseña solo existe en `npm run dev`.
- `npm run test:db`: migraciones + pruebas SQL en Postgres con PostGIS (`DATABASE_URL`).

## Estructura
- `supabase/migrations/`: esquema, reglas RLS y funciones (`match_routes` con `route_overlap`, `request_ride`, `respond_request`, `cancel_request`, `get_contact`, `leave_feedback`, `suspend_member`, `member_feedback*`, `my_*`). Toda escritura de solicitudes pasa por funciones.
- `supabase/tests/`: `00_supabase_stub.sql` imita roles y `auth.uid()`; `10_*.sql` y `20_*.sql` son las pruebas.
- `src/lib/`: cliente de Supabase, llamadas (`api.ts`), utilidades (`format.ts`), rutas sugeridas (`routing.ts`).
- `src/pages/`: pantallas (Login, Lugares, Perfil, Ofrecer, Buscar, Solicitudes).
- Coordenadas en la app siempre como `[lng, lat]`, igual que PostGIS.
- El WhatsApp vive en `profile_contacts` (solo su dueño lo lee); a los demás les llega por `get_contact()`.
- El repositorio es público: nada de llaves, nombres de empresas ni ubicaciones reales en código, pruebas o commits.

## Emparejamiento
- Filtro: mismo lugar, mismo sentido (voy / salgo), mismo día; la hora del pasajero (± su margen de 15, 30 o 60 min) cae entre la hora del conductor y esa hora más su espera máxima.
- "Te deja cerca": distancia del punto del pasajero a la línea de la ruta ≤ lo que acepta caminar (0.5 a 3 km), con `ST_Distance` / `ST_ClosestPoint`.
- "Te acerca": la distancia es mayor, pero el ride ahorra al menos la mitad del camino desde el sitio.
- Orden: primero "te deja cerca" por distancia, luego "te acerca". Ocultar rutas sin lugares libres en esa fecha.

## Solicitudes
- Por fecha; al pedir se pueden elegir varias fechas, y cada una se acepta aparte.
- Estados: pendiente → aceptada o rechazada → cancelada o completada. Las viejas se borran solas.

## Primeras tareas (en orden)
1. Esqueleto Vite + React + TS con Leaflet y despliegue de prueba.
2. Esquema de Supabase: tablas, PostGIS, reglas RLS y función de contacto.
3. Crear lugar de trabajo y registro con Google o correo, unión por código o dominio, y aprobación.
4. Ofrecer ruta (sugerida y ajustable, con espera máxima).
5. Buscar ride con la función de emparejamiento en SQL.
6. Pedir (una o varias fechas), aceptar, cancelar y mostrar contacto.
7. Reportar, bloquear y borrar cuenta.

## Pruebas
- Función de emparejamiento con rutas de ejemplo (horarios de 7 am a 11 pm).
- RLS: un usuario no ve el contacto de otro sin solicitud aceptada, ni datos de otro lugar.
