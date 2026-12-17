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
- Reportar, bloquear y borrar cuenta. Sin llave de rutas, todo se dibuja a mano.

## Correr en tu computadora

```bash
npm install
cp .env.example .env.local   # y llena los valores de Supabase
npm run dev
```

## Conectar Supabase (una vez)

1. Crea un proyecto en [supabase.com](https://supabase.com) (plan gratis).
2. En **SQL Editor**, corre en orden los archivos de `supabase/migrations/`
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

## Pruebas

- `npm test`: pruebas de la app (Vitest).
- `npm run test:db`: aplica las migraciones en un Postgres con PostGIS y prueba reglas RLS,
  emparejamiento, solicitudes y contacto. Usa `DATABASE_URL` (por defecto `postgres://postgres:postgres@localhost:5432/postgres`).
