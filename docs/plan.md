# True Ride Share: plan de la app

Dec 15, 2026

## Problema y usuarios

True Ride Share es una web app para que compañeros de un mismo lugar de trabajo compartan ride a la entrada o la salida. Está pensada para cualquier persona en cualquier trabajo; el piloto empieza en un solo lugar de trabajo.

- **Problema:** varios compañeros salen a la misma hora hacia zonas parecidas, y quien no maneja gasta en camión, taxi o app, a veces de noche.
- **Quien maneja:** ofrece su ruta de siempre, su hora y cuántos lugares tiene.
- **Quien busca:** pone a dónde va (o de dónde sale) y la hora, y ve quién lo deja cerca o lo acerca.
- **Administrador del lugar:** cualquiera puede crear su lugar de trabajo, elegir cómo se entra y aprobar a quien llega. No necesita tu permiso.
- **Tú, como dueño de la app:** no apruebas lugares ni personas; solo atiendes reportes graves y mantienes la app.
- **Fuera del alcance:** cobrar, calificaciones públicas como taxi, chat dentro de la app, o que la empresa tenga que contratarla.

## Funciones del MVP

El MVP ya soporta varios lugares de trabajo, pero se prueba solo en tu sitio; son ocho funciones.

1. **Crear lugar de trabajo:** nombre, ubicación aproximada y cómo se entra; la app genera el código y quien lo crea queda como administrador. El administrador puede borrarlo escribiendo su nombre para confirmar (se van sus miembros, rutas y solicitudes; las cuentas no).
2. **Registro:** entrar con Google o con un enlace al correo, y unirse a un lugar con su código (y aprobación del administrador) o con un correo del dominio que el lugar permita.
3. **Perfil:** nombre, foto opcional, turno habitual, WhatsApp (oculto hasta aceptar un ride).
4. **Ofrecer ruta:** marca su destino (una zona) y la ruta se genera sola; la puede cambiar con puntos de "paso por" o dibujarla a mano. Pone sentido (voy / salgo), hora de salida, días, lugares, lugares para pasajeros (2 por defecto, de 1 a 8; cada pasajero aceptado ocupa uno por fecha), tiempo máximo de espera y de 1 a 5 puntos de encuentro con nombre (ej. "Puerta del edificio", "Salida norte"). Máximo 5 rutas guardadas por persona.
5. **Buscar ride:** marca su destino (o uno guardado), elige si su tramo es en coche o caminando, hora, margen y cuánto caminar. La app genera su ruta, la compara con la de cada conductor y propone dónde bajarse; ve la lista ordenada por cuánto lo acerca.
6. **Pedir y aceptar lugar:** el pasajero puede mover el punto de bajada (ej. a una parada de camión), elige punto de encuentro, escribe un mensaje corto y pide para una o varias fechas; el conductor ve todo eso antes de aceptar o rechazar.
7. **Contacto y cancelación:** al aceptar, cada quien tiene un botón "Abrir WhatsApp" que abre la conversación con el otro (sin chat dentro de la app). Cualquiera puede cancelar.
8. **Calificación privada:** después del viaje, cada uno califica al otro (1 a 5 y comentario). Solo lo ve el administrador del lugar, que puede suspender a quien dé problemas.

## Flujo principal

Un ride pasa por cinco pasos, del registro al viaje; el contacto solo se comparte en el paso 4.

1. Alguien crea su lugar de trabajo en la app y comparte el código con sus compañeros (en el piloto, tú con tu sitio).
2. Cada compañero entra con Google o su correo y se une con el código o con su correo del trabajo; el administrador aprueba si hace falta.
3. Quien maneja publica su ruta (hora, días, lugares). Quien busca marca su punto y hora, y ve las coincidencias.
4. El pasajero pide lugar con su punto de bajada, punto de encuentro y un mensaje corto; el conductor lo revisa y acepta. Desde ahí los dos pueden abrir la conversación de WhatsApp.
5. Después del viaje, los dos califican en privado; cualquiera puede reportar o bloquear a la otra persona.

Estados de una solicitud: pendiente → aceptada o rechazada → cancelada o completada.

## Cómo se emparejan las rutas

Una punta del viaje siempre es el sitio, así que se comparan dos líneas que salen del mismo lugar: la del conductor y la del pasajero.

1. **Filtro:** mismo sitio, mismo sentido (voy / salgo) y mismo día; la hora del pasajero, con su margen (±15, 30 o 60 min), tiene que caer entre la hora del conductor y esa hora más el tiempo máximo que el conductor acepta esperar.
2. **Ruta del pasajero:** la app genera su camino del sitio a su destino (en coche o caminando; el servicio gratis no tiene transporte público). Se guarda en su navegador para no pedirla otra vez.
3. **Dónde se separan:** se recorre la ruta del pasajero desde el sitio, cada ~50 m, y se busca el primer punto que queda a más de 200 m de la ruta del conductor (tolerancia configurable, 25 a 1000 m). Ese es el punto de bajada propuesto. Lo que hay antes es el tramo compartido.
4. **Destino a pie de la ruta:** si el destino queda más cerca de la ruta del conductor que el punto donde se separan, se propone el punto de la ruta más cercano al destino.
5. **"Te deja cerca" / "Te acerca":** "cerca" si lo que falta desde el punto de bajada cabe en lo que acepta caminar (0.5 a 3 km); "te acerca" si le ahorra al menos la mitad del camino. Si no, no sale.
6. **Orden:** primero "te deja cerca", luego "te acerca", de lo que menos le falta a lo que más.
7. **Lugares:** se ocultan rutas sin lugares libres para esa fecha.
8. **Sin llave del servicio de rutas:** se dibuja a mano, y si el pasajero no tiene ruta se usa el punto de la ruta más cercano a su destino.

El pasajero puede mover el punto de bajada (hasta 1.5 km de la ruta), por ejemplo a una parada de camión que le sirva para el resto del tramo.

### Cuánto pesa una ruta

- Cada ruta se reduce a 80 puntos como máximo: ~1 a 1.5 KB en la base de datos.
- Máximo 5 rutas por conductor (la base lo impide si intenta guardar una sexta).
- En el navegador se guardan hasta 20 rutas generadas (~25 a 30 KB) y 5 destinos. Se usa el almacenamiento local, no cookies: las cookies tienen tope de 4 KB y viajan en cada petición.
- La línea completa del conductor no la ve nadie más: la comparación se hace en el servidor y al pasajero solo le llega el punto de bajada y las distancias.

## Modelo de datos

Ocho tablas en Postgres con PostGIS; cada fila lleva `workplace_id` para que las reglas de acceso separen un lugar de trabajo de otro.

| Tabla | Campos principales | Para qué |
| --- | --- | --- |
| workplaces | id, nombre, ubicación (punto), código, modo de acceso (código + aprobación / dominio de correo), dominio permitido, creado\_por | Cada lugar de trabajo |
| workplace\_members | workplace\_id, user\_id, rol (admin / miembro), estado (pendiente / aprobado), suspendido\_desde, invitado\_por | Quién entra a cada lugar |
| profiles | id (usuario), nombre, foto, turno | Datos de cada persona |
| profile\_contacts | user\_id, whatsapp | WhatsApp aparte; solo su dueño lo lee directo |
| routes | id, workplace\_id, driver\_id, sentido, hora, días, lugares, espera máxima (min), línea (LineString, oculta a los demás), zona, puntos de encuentro, activa | Rutas ofrecidas (máx. 5 por persona) |
| ride\_requests | id, route\_id, rider\_id, fecha, zona aproximada, punto de bajada, punto de encuentro, mensaje (280), estado | Solicitudes de lugar; se borran solas al pasar un tiempo |
| reports | id, workplace\_id, reporter\_id, reported\_id, motivo, bloqueo (sí/no) | Reportes y bloqueos |
| ride\_feedback | request\_id, autor, sobre quién, calificación 1 a 5, comentario | Calificación privada; solo la ve su autor y el administrador |

El WhatsApp se entrega por una función del servidor solo si existe una solicitud aceptada entre las dos personas, y la app lo usa para abrir la conversación (enlace wa.me), sin mostrarlo en pantalla.

## Tecnología y costos

Todo corre en servicios con plan gratis, así que no hace falta dejar tu computadora prendida y el costo inicial es $0.

| Pieza | Propuesta | Costo |
| --- | --- | --- |
| Frontend | Vite + React + TypeScript, como PWA que se abre en el celular | Gratis |
| Mapa | Leaflet con mapas de OpenStreetMap | Gratis |
| Base de datos y registro | Supabase (Postgres + PostGIS + Auth con Google o enlace por correo) | Plan gratis |
| Generar rutas | OpenRouteService con llave gratis (detrás de una interfaz, se puede cambiar), o dibujarla a mano | Plan gratis |
| Buscar direcciones | OpenRouteService (autocompletar, misma llave); sin llave, Nominatim de OpenStreetMap al presionar Buscar (máx. 1 por segundo) | Gratis |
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
- **Calificación privada y suspensión:** las calificaciones no son públicas; el administrador ve el promedio, las bajas y los reportes de cada miembro, y puede suspenderlo (sus rutas dejan de verse y no puede buscar ni pedir) o reactivarlo.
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
