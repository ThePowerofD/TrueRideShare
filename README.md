# True Ride Share

Web app (PWA) para que compañeros de un mismo lugar de trabajo compartan ride a la entrada o la salida.
El plan está en [`docs/plan.md`](docs/plan.md).

## Qué hace (MVP)

- Entrar con Google o con un enlace al correo (sin contraseñas).
- Crear un lugar de trabajo o unirse con su código; el administrador aprueba, o entran directo los correos de un dominio.
- Ofrecer ruta: marcas tu destino y la ruta se genera (OpenRouteService); la cambias con "paso por" o a mano. Hora, días, lugares, espera máxima y puntos de encuentro. Máximo 5 rutas por persona.
- Buscar ride: la app genera tu ruta, la compara con la de cada conductor y propone dónde bajarte; puedes moverlo (ej. a una parada).
- Pedir lugar para una o varias fechas, con punto de encuentro y mensaje corto; el conductor acepta o rechaza; cualquiera cancela.
- Al aceptar, botón "Abrir WhatsApp" (sin chat dentro de la app). Calificación privada después del viaje; el administrador la ve y puede suspender.
- Buscar por dirección o lugar en cada mapa donde marcas un punto; el mapa se mueve ahí y puedes ajustar el punto.
- Reportar, bloquear y borrar cuenta. Sin llave de rutas, todo se dibuja a mano.

## Correr en tu computadora

```bash
npm install
cp .env.example .env.local   # y llena los valores de Supabase
npm run dev
```

## Conectar Supabase (una vez)

1. Crea un proyecto en [supabase.com](https://supabase.com) (plan gratis).
2. En **SQL Editor**, corre en orden los archivos de `supabase/migrations/` (son 7)
   (o con la CLI: `supabase link` y `supabase db push`).
3. En **Authentication > Providers**: deja activo **Email** y, si quieres, activa **Google**
   (pide un Client ID y Secret de Google Cloud).
4. En **Authentication > URL Configuration**: pon tu dirección (por ejemplo `http://localhost:5173`
   y la de Cloudflare Pages o Vercel) en *Site URL* y *Redirect URLs*.
5. Copia **Project URL** y la llave **anon public** de *Project Settings > API* a `.env.local`.
6. Opcional, para borrar solicitudes viejas solas: activa la extensión `pg_cron` y corre
   `select cron.schedule('purge-old-requests', '0 9 * * *', 'select public.purge_old_requests()');`

## Publicar una versión de prueba

En Cloudflare Pages o Vercel, conecta este repositorio con:

- Comando de build: `npm run build`
- Carpeta de salida: `dist`
- Variables de entorno: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y, opcional, `VITE_ORS_API_KEY`.

## Cuentas de prueba

Para probar sin correos reales, `npm run seed:test` crea 7 cuentas ficticias (`@example.com`) y un lugar "Oficina Demo" con rutas, puntos de encuentro y solicitudes en varios estados.

1. Usa de preferencia un proyecto de Supabase **solo para pruebas** (el plan gratis permite dos) con todas las migraciones corridas.
2. Copia `.env.seed.example` a `.env.seed` y llena `SUPABASE_SERVICE_ROLE_KEY` (Project Settings > API) y `SEED_PASSWORD` (inventada, 12+ caracteres). `.env.seed` no se sube al repo.
3. Con `.env.local` apuntando a ese proyecto, corre `npm run seed:test`. Para ver qué hará sin conectarse: `npm run seed:test -- --dry-run`.
4. Corre `npm run dev` y entra con **Entrar con contraseña (solo pruebas)**, con cualquiera de las cuentas y tu `SEED_PASSWORD`. Ese formulario solo aparece en `npm run dev`, no en la versión publicada.

| Cuenta | Para probar |
| --- | --- |
| admin@example.com | Administrador: aprobar a Fer, ver calificaciones, suspender o reactivar |
| conductor1@example.com | Ruta saliendo 18:00 L-V; un ride aceptado, una solicitud pendiente, un viaje pasado calificado |
| conductor2@example.com | Ruta llegando 07:30 L-S y saliendo 15:00; una rechazada y una cancelada |
| pasajero1@example.com | Ride aceptado ("Abrir WhatsApp"), uno cancelado, un viaje pasado calificado |
| pasajero2@example.com | Solicitud pendiente con mensaje y punto de bajada movido; una rechazada |
| pendiente@example.com | Esperando aprobación |
| suspendido@example.com | Suspendido: no ve rutas ni puede buscar |

- `npm run seed:test -- --reset` las borra (con todo lo que crearon) y las crea de nuevo; `-- --delete` solo las borra. Si tenías la app abierta con una de esas cuentas, la app cierra esa sesión y te pide volver a entrar.
- El lugar queda en un punto genérico; si quieres probar cerca de tu zona, pon `SEED_SITE_LNG` y `SEED_SITE_LAT` en `.env.seed`.
- Los WhatsApp de prueba son números inválidos (`0000000000`…), así que el botón no le escribe a nadie.
- Si usas el mismo proyecto que la gente real, corre `-- --delete` antes de invitarla: las cuentas con contraseña conocida no deben quedarse ahí.

## Pruebas

- `npm test`: pruebas de la app (Vitest).
- `npm run test:db`: aplica las migraciones en un Postgres con PostGIS y prueba reglas RLS,
  emparejamiento, solicitudes y contacto. Usa `DATABASE_URL` (por defecto `postgres://postgres:postgres@localhost:5432/postgres`).
