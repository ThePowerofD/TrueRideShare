# True Ride Share: plan de la app

Dec 15, 2026

## Problema y usuarios

True Ride Share es una web app para que compañeros de un mismo lugar de trabajo compartan ride a la entrada o la salida. Está pensada para cualquier persona en cualquier trabajo; el piloto empieza en un solo lugar de trabajo.

- **Problema:** varios compañeros salen a la misma hora hacia zonas parecidas, y quien no maneja gasta en camión, taxi o app, a veces de noche.
- **Quien maneja:** ofrece su ruta de siempre, su hora y cuántos lugares tiene.
- **Quien busca:** pone a dónde va (o de dónde sale) y la hora, y ve quién lo deja cerca o lo acerca.
- **Administrador del lugar:** cualquiera puede crear su lugar de trabajo, elegir cómo se entra y aprobar a quien llega. No necesita tu permiso.
- **Tú, como dueño de la app:** no apruebas lugares ni personas; solo atiendes reportes graves y mantienes la app.
- **Fuera del alcance:** cobrar, calificar como taxi, o que la empresa tenga que contratarla.

## Funciones del MVP

El MVP ya soporta varios lugares de trabajo, pero se prueba solo en tu sitio; son siete funciones.

1. **Crear lugar de trabajo:** nombre, ubicación aproximada y cómo se entra; la app genera el código y quien lo crea queda como administrador.
2. **Registro:** entrar con Google o con un enlace al correo, y unirse a un lugar con su código (y aprobación del administrador) o con un correo del dominio que el lugar permita.
3. **Perfil:** nombre, foto opcional, turno habitual, WhatsApp (oculto hasta aceptar un ride).
4. **Ofrecer ruta:** ruta sugerida y ajustable, sentido (voy / salgo), hora, días, lugares y el tiempo máximo que acepta esperar.
5. **Buscar ride:** marcar destino u origen, hora, margen de hora y cuánto caminar; ver la lista ordenada y el mapa.
6. **Pedir y aceptar lugar:** el pasajero pide para una o varias fechas (para repetirlo); el conductor acepta o rechaza; los lugares se descuentan.
7. **Contacto y cancelación:** al aceptar, los dos ven el WhatsApp del otro; cualquiera puede cancelar con aviso.

## Flujo principal

Un ride pasa por cinco pasos, del registro al viaje; el contacto solo se comparte en el paso 4.

1. Alguien crea su lugar de trabajo en la app y comparte el código con sus compañeros (en el piloto, tú con tu sitio).
2. Cada compañero entra con Google o su correo y se une con el código o con su correo del trabajo; el administrador aprueba si hace falta.
3. Quien maneja publica su ruta (hora, días, lugares). Quien busca marca su punto y hora, y ve las coincidencias.
4. El pasajero pide lugar para un día; el conductor acepta. Ambos ven el WhatsApp del otro y el punto de subida o bajada.
5. Después del viaje, cualquiera puede reportar o bloquear a la otra persona.

Estados de una solicitud: pendiente → aceptada o rechazada → cancelada o completada.

## Cómo se emparejan las rutas

Como una punta del viaje siempre es el sitio, solo se compara la otra punta contra la ruta de quien maneja, igual que en el prototipo Rides del sitio.

1. **Filtro:** mismo sitio, mismo sentido (voy / salgo) y mismo día; la hora del pasajero, con su margen (±15, 30 o 60 min), tiene que caer entre la hora del conductor y esa hora más el tiempo máximo que el conductor acepta esperar.
2. **Distancia:** para cada ruta, el punto del camino más cercano al punto del pasajero (PostGIS `ST_Distance` y `ST_ClosestPoint` sobre la línea).
3. **"Te deja cerca":** esa distancia es menor o igual a lo que el pasajero acepta caminar (0.5 a 3 km).
4. **"Te acerca":** la distancia es mayor, pero el ride le ahorra al menos la mitad del camino desde el sitio.
5. **Orden:** primero "te deja cerca", de menor a mayor distancia; luego "te acerca".
6. **Lugares:** se ocultan rutas sin lugares libres para esa fecha.

Las rutas se guardan como líneas aproximadas: el conductor las dibuja o la app las sugiere con un servicio de rutas gratis, y nunca se guarda el domicilio exacto como punto.

## Modelo de datos

Seis tablas en Postgres con PostGIS; cada fila lleva `workplace_id` para que las reglas de acceso separen un lugar de trabajo de otro.

| Tabla | Campos principales | Para qué |
| --- | --- | --- |
| workplaces | id, nombre, ubicación (punto), código, modo de acceso (código + aprobación / dominio de correo), dominio permitido, creado\_por | Cada lugar de trabajo |
| workplace\_members | workplace\_id, user\_id, rol (admin / miembro), estado (pendiente / aprobado), invitado\_por | Quién entra a cada lugar |
| profiles | id (usuario), nombre, foto, turno | Datos de cada persona |
| profile\_contacts | user\_id, whatsapp | WhatsApp aparte; solo su dueño lo lee directo |
| routes | id, workplace\_id, driver\_id, sentido, hora, días, lugares, espera máxima (min), línea (LineString), zona, activa | Rutas ofrecidas |
| ride\_requests | id, route\_id, rider\_id, fecha, zona aproximada, estado | Solicitudes de lugar; se borran solas al pasar un tiempo |
| reports | id, workplace\_id, reporter\_id, reported\_id, motivo, bloqueo (sí/no) | Reportes y bloqueos |

El WhatsApp se entrega por una función del servidor solo si existe una solicitud aceptada entre las dos personas.

## Tecnología y costos

Todo corre en servicios con plan gratis, así que no hace falta dejar tu computadora prendida y el costo inicial es $0.

| Pieza | Propuesta | Costo |
| --- | --- | --- |
| Frontend | Vite + React + TypeScript, como PWA que se abre en el celular | Gratis |
| Mapa | Leaflet con mapas de OpenStreetMap | Gratis |
| Base de datos y registro | Supabase (Postgres + PostGIS + Auth con Google o enlace por correo) | Plan gratis |
| Sugerir ruta | OpenRouteService con llave gratis, o dibujarla a mano | Plan gratis |
| Alojamiento | Cloudflare Pages o Vercel, desplegado desde GitHub | Gratis |
| Código | Repositorio en GitHub | Gratis |
| Dominio propio | Opcional, después | Unos cientos de pesos al año |

Los límites de los planes gratis (proyectos de Supabase que se pausan sin uso, cuota diaria de rutas) se revisan al montar cada servicio; para un sitio piloto deberían bastar.

## Privacidad y seguridad

La regla base: nadie ve tu domicilio ni tu teléfono hasta que los dos aceptan el ride.

- **Sin contraseñas propias:** se entra con Google o un enlace por correo; la app nunca guarda contraseñas.
- **Solo compañeros:** cada lugar decide si se entra con código y aprobación o con correo de su dominio.
- **Lo mínimo de datos:** nombre, WhatsApp, zona y ruta; nunca el domicilio exacto. Las solicitudes viejas se borran solas.
- **Ubicación aproximada:** las rutas y puntos se muestran por zona; el punto exacto lo acuerdan por WhatsApp, de preferencia en un lugar público.
- **Contacto protegido:** el WhatsApp sale solo por solicitud aceptada, con reglas de acceso por fila (RLS) en Supabase.
- **Reportar y bloquear:** un bloqueo oculta a las dos personas entre sí; los reportes llegan al administrador del lugar, y solo los graves a ti.
- **Sin dinero:** la app no cobra ni maneja pagos; cualquier cooperación es acuerdo entre ellos.
- **Borrar cuenta:** cada quien puede borrar sus datos.
- **Aviso de privacidad y términos de uso:** como tú operas la versión en línea y guardas los datos, son necesarios antes de abrirla a otros lugares; no es asesoría legal.
- **Empresas:** la app no usa nombres ni logos de empresas; en el piloto las invitaciones van por canales personales, no por los del trabajo.

## Fases

Cuatro fases, cada una con una señal clara para pasar a la siguiente.

1. **Fase 0, decisiones:** cerrar las decisiones pendientes de abajo. Pasa cuando estén todas respondidas.
2. **Fase 1, MVP:** las siete funciones, con varios lugares desde el diseño, en el repositorio y con datos de prueba. Pasa cuando tú puedas crear tu sitio, ofrecer, buscar, pedir y aceptar de punta a punta en el celular.
3. **Fase 2, piloto en tu sitio:** 5 a 10 compañeros de confianza durante unas dos semanas. Pasa cuando haya rides reales y sepas qué falla.
4. **Fase 3, abrir a otros trabajos:** en tu versión en línea, con aviso de privacidad y términos, crear lugares sin ayuda, panel del administrador, rides recurrentes y avisos por correo o notificación.

## Lo que se le pasa a Claude Code

Cuando el plan esté cerrado, Claude Code recibe este documento (exportado a Markdown) y una lista de trabajo en orden.

- **Repositorio:** `TrueRideShare` en GitHub.
- **CLAUDE.md:** stack, comandos, convenciones y la regla de que el contacto solo sale por solicitud aceptada.
- **Primeras tareas:**
  1. Esqueleto Vite + React + TS con Leaflet y despliegue de prueba.
  2. Esquema de Supabase: tablas, PostGIS, reglas RLS y función de contacto.
  3. Crear lugar de trabajo y registro con Google o correo, unión por código o dominio, y aprobación.
  4. Ofrecer ruta (dibujarla en el mapa).
  5. Buscar ride con la función de emparejamiento en SQL.
  6. Pedir, aceptar, cancelar y mostrar contacto.
  7. Reportar, bloquear y borrar cuenta.
- **Pruebas:** pruebas de la función de emparejamiento con rutas de ejemplo y de las reglas RLS (que un usuario no vea el contacto de otro sin solicitud aceptada).

## Decisiones pendientes

Ya está decidido para quién es: cualquier persona en cualquier trabajo, con piloto en tu sitio, en una versión en línea que tú operas. Queda una decisión, con la recomendación al lado.

- [ ] **Cómo se entra a un lugar (decidido):** cada administrador elige código + aprobación o correo de su dominio.
- [ ] **Cómo se crea la ruta:** la app sugiere la ruta y el conductor la ajusta arrastrando puntos para sus atajos; solo se guardan zonas. Falta elegir el servicio: uno gratis (preferido) o Google Maps, gratis en el piloto pero con tarjeta registrada.
- [ ] **Rides por fecha o recurrentes:** decidido: por fecha, porque los horarios cambian; al pedir se pueden elegir varias fechas para repetirlo, y cada una se acepta aparte. La repetición automática sin fin queda para la fase 3.
- [ ] **Sitio y turnos:** decidido: la ubicación del sitio piloto no se publica; horarios variables, el más temprano a las 7 am y el más tarde a las 11 pm.

* [ ] **Cómo se abre la app (decidido):** una versión en línea que tú operas. Abrir el código con licencia AGPL queda como opción a decidir después.
