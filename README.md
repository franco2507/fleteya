# FleteYa

Plataforma de logística urbana para Córdoba Capital: clientes que publican envíos, repartidores independientes que cotizan y los
realizan, y un panel de administración. Tres interfaces separadas sobre una misma base de datos.

| Interfaz | Ruta | Quién entra |
| --- | --- | --- |
| Cliente | `/cliente` | Cuentas con perfil de cliente |
| Repartidor | `/repartidor` | Cuentas con perfil de repartidor (operan cuando administración las aprueba) |
| Administración | `/admin` | Cuentas con rol administrador |

## Primer uso

1. Crear el primer administrador en **`/setup`**. Mientras no exista ninguno, la pantalla de ingreso (`/ingresar`) muestra un
   aviso con el acceso directo. La pantalla se deshabilita sola en cuanto existe uno.
   Para instalaciones públicas, definir antes `ADMIN_SETUP_TOKEN` para que se exija ese código.
2. Los clientes se registran en `/registro`; los repartidores en `/registro/repartidor` (luego cargan vehículo y documentación).
3. Administración aprueba a cada repartidor desde **Repartidores**. Recién entonces puede conectarse y cotizar.

La base arranca vacía: no hay datos de ejemplo. Las tarifas iniciales ($4.500 base, 6 km y 5 kg incluidos, $1.200 por km y $300 por kg
adicionales, 15 % de comisión) se crean en el primer acceso y se editan desde **Administración → Tarifas**.

## Envíos programados

Un envío programado no se ofrece a los repartidores en el momento de publicarse: se habilita cuando falta poco para el
retiro (por defecto **2 horas** antes). Así nadie toma un envío lejano y lo deja esperando.

- El valor se cambia en **Administración → Tarifas → "Anticipación de pedidos programados"** (0 a 168 h), sin tocar código.
- Mientras no está habilitado, el repartidor no lo ve en sus pedidos y, si lo intenta por la API, recibe un mensaje con el
  día y la hora desde los que podrá cotizarlo.
- El retiro tampoco se puede confirmar antes del horario acordado (tolerancia de 15 minutos), aunque el repartidor ya tenga
  el envío asignado.
- El cliente ve en el detalle de su envío que es programado y desde cuándo se ofrece a los repartidores.

## Administración: búsqueda y pago visible

- **Pedidos, clientes y repartidores** tienen un buscador: código (`FY-00007`, `00007` o `7`), direcciones, nombre del
  cliente o del repartidor, descripción del paquete, correo, teléfono, DNI, comercio o patente. La búsqueda convive con las
  pestañas de estado.
- El cliente ve en el detalle del envío entregado cuánto pagó, que el pago es **directo al repartidor al recibir** y la fecha
  en que quedó registrado. El repartidor y administración siguen viendo el desglose con comisión y liquidación.

## Sincronización en tiempo real

Las tres apps comparten los mismos registros y se enteran de los cambios sin que la persona recargue:

1. Cada acción que genera una notificación (nueva cotización, repartidor asignado, paquete retirado, entrega,
   cancelación, ubicación del repartidor, alta de repartidor, etc.) publica un aviso con `pg_notify` dentro de la misma
   transacción. PostgreSQL lo entrega solo si la transacción se confirma: nunca se avisa de un cambio que no quedó guardado.
2. Un único proceso escucha el canal y reenvía cada aviso por SSE (`/api/stream`, `src/server/realtime.ts` +
   `src/components/live.tsx`). Un usuario solo recibe los avisos de envíos en los que participa; el aviso lleva únicamente
   identificadores, nunca datos personales. El contenido lo lee la app autenticada al refrescar.
3. El sondeo (`LiveRefresh`) queda como respaldo si el navegador o la red no permiten el canal. En modo sin cookies el
   canal se abre con el token de la sesión.

Medido en un navegador real, entre las dos apps:

| Acción de una app | Lo ve la otra en |
| --- | --- |
| Repartidor envía una cotización | 306 ms |
| Cliente elige una cotización | 314 ms |
| Repartidor cambia el estado del envío | 4 ms |
| Repartidor informa su ubicación | 300-310 ms |
| Cliente publica un envío (lo ve el repartidor) | 25 ms |

Con el canal desactivado en el navegador, las mismas acciones tardan ~3,3 s (lo que dura el sondeo): por eso el canal
importa y el sondeo se mantiene solo como red de seguridad. La ubicación tiene un freno de 2,5 s por repartidor para no
saturar la base.

**Con Supabase Realtime** esto se reemplaza por su canal, pero hoy **Supabase no está conectado** (ver más abajo): no hay
dependencias ni credenciales, y la app usa PostgreSQL con Drizzle. Esta implementación cubre la misma necesidad sin depender
de un servicio externo.

## Estado funcional (auditoría)

- **36 pantallas** de app + **5 rutas de API** (`/api/rpc`, `/api/stream`, `/api/files`, `/api/files/[id]`, `/api/geo`) y
  **33 acciones** de servidor. Las 33 están conectadas a la interfaz: 31 a botones o formularios y 2 (`auth.me`,
  `client.estimate`) a la lógica del cliente (verificación de sesión y cálculo de precio).
- **20 tablas** con **30 claves foráneas** y **29 índices únicos**; toda la información del circuito se guarda y se puede
  consultar desde las tres apps.
- **Sin datos simulados**: no hay mocks, ni precios, direcciones o repartidores inventados. Los mapas usan
  OpenStreetMap/Photon/OSRM en vivo y la ubicación del repartidor viene de su dispositivo.
- **Supabase no está conectado.** La app usa PostgreSQL con Drizzle (`DATABASE_URL`). Para pasar a Supabase:
  crear el proyecto, tomar la cadena de conexión (Session pooler), ponerla en `DATABASE_URL`, ejecutar
  `npx drizzle-kit push` y definir las variables de correo y `APP_URL`. La autenticación es propia (funciona igual sobre
  Supabase Postgres) y los archivos se guardan en la tabla `files` (se podrían mover a Supabase Storage). Supabase Realtime
  no es necesario: el canal propio ya funciona.

## App para celular

FleteYa es una app de teléfono. Las apps de cliente y de repartidor, la bienvenida y las pantallas de acceso tienen un único diseño:
una columna del ancho de un teléfono con navegación inferior. En una tablet o computadora se ve esa misma columna, centrada
(`.app-stage` / `.app-shell` en `globals.css`). El panel de administración es la excepción: es un panel de gestión con menú lateral,
que también se puede usar desde el teléfono.

**Instalable (PWA).** Desde el navegador del teléfono se instala con su ícono y se abre a pantalla completa, sin barras del navegador:

- `src/app/manifest.ts`: nombre, ícono, colores, orientación vertical y pantalla de inicio (`/ingresar`).
- Íconos en `public/icons/` (192, 512 y adaptable para Android), `src/app/apple-icon.png` (iPhone) y `src/app/icon.png`.
- `public/sw.js`: service worker mínimo. Muestra `public/offline.html` cuando no hay conexión y deja lista la recepción de
  notificaciones push. No guarda páginas ni datos de la app.
- `InstallApp` (`src/components/pwa.tsx`): invita a instalar. En Android abre el cuadro de instalación del navegador; en iPhone
  indica el paso manual (Compartir → Agregar a inicio). No aparece si ya está instalada ni dentro de una vista previa embebida.
- Durante un envío en curso, la app del repartidor pide mantener la pantalla encendida para que el seguimiento no se corte.

**Para que alguien la instale hace falta publicarla** en una dirección pública con HTTPS (un dominio propio). Desde una vista previa
privada no se puede instalar.

**Para publicarla en las tiendas** se empaqueta esta misma app, ya publicada en su dominio:

- Google Play: como TWA (con Bubblewrap o PWABuilder). Requiere cuenta de desarrollador de Google Play.
- App Store: con un contenedor nativo (por ejemplo Capacitor). Requiere cuenta del Apple Developer Program y una Mac para compilar.
- Un contenedor nativo es también lo que permite el seguimiento del repartidor con la pantalla apagada y las notificaciones push
  en iPhone sin que el usuario instale la app a mano.

## Navegación y cierre seguro del viaje

El repartidor abre Google Maps al comenzar el viaje hacia el retiro y, al confirmar que retiró el paquete, hacia la siguiente parada o la entrega. Los enlaces universales de Google Maps no requieren API key. Si el navegador bloquea la pestaña nueva, queda el botón manual de navegación en la pantalla del viaje.

Al asignar un envío se genera un código de entrega de 6 dígitos. Solo el cliente propietario puede verlo y compartirlo con quien recibe. El código se deriva con HMAC; no se guarda en texto plano. El repartidor debe ingresarlo para confirmar la entrega: 5 intentos incorrectos bloquean la validación durante 5 minutos. La fecha de verificación queda registrada en el envío. Para un despliegue propio se recomienda definir `DELIVERY_CODE_SECRET`; si no está configurado, se genera una clave privada persistente en la configuración de la plataforma.

## Fotografías del paquete

El paso «Paquete» exige al menos una foto (máximo tres) antes de continuar o publicar. Admite cámara y galería, reemplazo, eliminación y vista previa; las imágenes HEIC se convierten a JPEG en el navegador. El servidor verifica que cada archivo pertenezca al cliente y tenga propósito `package`. Solo el propietario, administración y repartidores aprobados compatibles pueden abrir las fotos.

El almacenamiento actual es la tabla `files` de PostgreSQL. Para usar un bucket privado de Supabase Storage, configurar `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y opcionalmente `SUPABASE_PACKAGE_BUCKET` (por defecto `package-photos`). El bucket se crea privado si no existe; los archivos se suben desde el servidor y las URLs firmadas vencen en 5 minutos. `FILE_SIGNING_SECRET` es opcional para las firmas locales de archivos. Sin credenciales de Supabase se conserva el almacenamiento privado existente, sin bloquear la carga de fotos.

## APK Android (descarga de prueba)

Ya existe un proyecto Android nativo ligero en `android/`. No duplica la web: abre el mismo backend Next.js en un WebView seguro, con permisos de cámara y ubicación, y enlaces a Google Maps y WhatsApp. La APK se genera con `bash scripts/build-android.sh` y queda en `public/downloads/fleteya-debug.apk`; la página `/descargar` ofrece el archivo y su checksum.

La APK de prueba no está publicada en Play Store. Requiere una dirección HTTPS pública de FleteYa; la vista previa privada de Arena no sirve como servidor. Si no se configura `FLETEYA_APP_URL` al compilar, la app pide la dirección al abrirse y la guarda en el teléfono. Ver `android/README.md` para instalación, firma de release y límites (sin seguimiento en segundo plano ni push nativo).

## Tecnología

- Next.js (App Router) + React, Tailwind CSS.
- PostgreSQL con Drizzle ORM (`src/db/schema.ts`). Aplicar el esquema: `npx drizzle-kit push`.
- Autenticación propia: contraseñas con scrypt, sesiones persistentes en base de datos y cookie `httpOnly`.
- Permisos en el servidor: cada acción (`src/server/actions/*`) valida sesión, rol y pertenencia de los datos.
  Todas las operaciones que modifican datos pasan por `/api/rpc`, protegido contra CSRF con un token.
- **Sin encabezados personalizados.** Acción, datos, token CSRF y el aviso de HTTPS viajan en el cuerpo del pedido, porque hay
  proxies y vistas previas que descartan los encabezados no estándar. (La primera versión usaba un encabezado propio y en esos
  entornos toda operación respondía "Solicitud no permitida".)
- Archivos (fotos de perfil, documentación, fotos de entrega) guardados en PostgreSQL y servidos por `/api/files/[id]` con control de acceso.
- Mapas: Leaflet + OpenStreetMap. Búsqueda de direcciones (Photon / Nominatim) y rutas por calles (OSRM) a través de `/api/geo`.
- Tiempo real: las pantallas se sincronizan con el servidor cada pocos segundos (4 s en seguimiento) y la ubicación del repartidor
  proviene del GPS de su dispositivo.

## Sesión e ingreso

La sesión tiene dos transportes. La app elige sola cuál usar en cada navegador.

**1. Cookie (normal).** Cookie `httpOnly` sin atributo `Domain` (queda atada al host que sirve la app, así que el dominio de
autenticación y el de la aplicación siempre coinciden). Con HTTPS se emite `Secure; SameSite=None; Partitioned`, para que también
funcione embebida dentro de otra página. En un dominio propio se puede usar `SESSION_COOKIE_SAMESITE=lax`.

**2. Sin cookies (respaldo automático).** Hay entornos donde las cookies no van y vuelven: un navegador que bloquea cookies de
terceros dentro de una vista previa embebida, o un proxy intermedio que descarta los encabezados `Set-Cookie` / `Cookie`. Antes de
iniciar sesión el navegador lo comprueba (el servidor envía una cookie y verifica si vuelve en el pedido siguiente). Si no vuelve:

- el servidor entrega un token de sesión en la respuesta del ingreso (32 bytes aleatorios; en la base solo se guarda su hash);
- el navegador lo envía en el cuerpo de cada operación y en la dirección de cada página (`?fy_s=…`);
- `src/proxy.ts` pasa ese parámetro a las páginas del servidor; `SessionBridge` lo agrega a enlaces e imágenes protegidas.

Seguridad de este modo: el servidor **ignora las cookies y no emite ninguna**, de modo que no hay credenciales "ambientales" y no
existe riesgo de CSRF (quien no conoce el token no puede actuar). Las sesiones sin cookies duran 7 días (30 las de cookie), se
invalidan al cerrar sesión, cambiar o restablecer la contraseña y al suspender la cuenta, y no son intercambiables con las de cookie.
Si existe una sesión por cookie válida, un token en la dirección se ignora. A otros sitios solo se les informa el origen
(`Referrer-Policy: strict-origin-when-cross-origin`), nunca la dirección completa. La contrapartida es que el token queda en la
dirección de la página (historial, capturas de pantalla, enlaces copiados): **quien reciba una dirección con `fy_s` entra a esa
sesión**. Por eso solo se usa cuando las cookies no funcionan, y se puede deshabilitar con `SESSION_URL_FALLBACK=off` (recomendado en
un dominio propio donde las cookies funcionan).

**Diagnóstico.** La página `/diagnostico` (enlazada desde la pantalla de ingreso) prueba en el navegador de quien la abre si las
cookies funcionan y, si no, dónde se pierden: el navegador no las acepta, no llegan desde el servidor (`Set-Cookie` descartado) o no
vuelven al servidor (`Cookie` descartado). Además, la tabla `diagnostics` guarda qué encabezados y cookies llegan realmente al
servidor (solo nombres e indicadores; sin valores, tokens ni direcciones IP), una fila por combinación distinta.
- Después de ingresar, la app verifica que el navegador haya guardado la sesión. Si la bloqueó, lo explica y ofrece abrir FleteYa en
  una pestaña propia, en lugar de volver en silencio a la pantalla de ingreso.
- CSRF (modo cookie): el navegador pide un token (`auth.csrf`) y lo envía en el cuerpo de cada operación y de cada subida de archivo.
  El token se deriva de un secreto en una cookie `httpOnly` y de la sesión actual; otro sitio puede provocar un pedido pero no puede
  leer el token. Si queda viejo (al ingresar o cambiar la contraseña) el cliente lo renueva y reintenta solo.
- Mensajes según el tipo de fallo, para poder diagnosticar: credenciales incorrectas, "el navegador no está guardando las cookies",
  "tus datos son correctos pero no se guardó la sesión", o "error inesperado (código N)" si responde algo que no es la app.
- Actualización automática: usa la actualización sin recarga de Next. Si el entorno descarta el encabezado que Next necesita, la
  app lo detecta y recarga la página con menor frecuencia, nunca mientras hay un formulario en pantalla.
- Protección contra fuerza bruta: 8 intentos **fallidos** por cuenta cada 10 minutos. Los ingresos correctos no cuentan.
- El administrador cambia sus datos y contraseña en **Administración → Mi cuenta**.

## Variables de entorno

| Variable | Obligatoria | Para qué |
| --- | --- | --- |
| `DATABASE_URL` | Sí | Conexión a PostgreSQL |
| `ADMIN_SETUP_TOKEN` | Recomendada | Código exigido en `/setup` para crear el primer administrador |
| `APP_URL` | Sí, si se activa el correo | URL pública fija para los enlaces de recuperación de contraseña. Sin ella se usa el host del pedido, lo que no es seguro en producción |
| `RESEND_API_KEY`, `EMAIL_FROM` | Para correo | Envío del correo de recuperación de contraseña mediante Resend |
| `SESSION_COOKIE_SAMESITE` | Opcional | `lax` para endurecer la cookie de sesión en un dominio propio |
| `SESSION_URL_FALLBACK` | Opcional | `off` deshabilita la sesión sin cookies (ver "Sesión e ingreso"). Por defecto está habilitada |
| `PHOTON_URL`, `NOMINATIM_URL`, `OSRM_URL` | Opcional | Servidores propios o comerciales de geocodificación y rutas |
| `GEO_USER_AGENT` | Opcional | Identificación ante los servicios de OpenStreetMap |
| `NEXT_PUBLIC_MAP_TILES_URL` | Opcional | Otro proveedor de mosaicos de mapa |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Futuro | Notificaciones push (ver más abajo) |

## Qué falta configurar para operar comercialmente

- **Correo**: sin `RESEND_API_KEY` y `EMAIL_FROM`, "Olvidé mi contraseña" no envía correos. Mientras tanto, un administrador puede
  generar un enlace de recuperación de un solo uso desde la ficha del cliente o repartidor (el enlace del propio administrador
  queda en el registro del servidor).
- **Pagos online**: hoy el cliente paga directamente al repartidor. Cada entrega genera un registro en `payments` con importe,
  comisión y neto, y administración registra las liquidaciones. La tabla ya tiene `method` y `external_ref` para conectar una
  pasarela (por ejemplo Mercado Pago).
- **Notificaciones push**: las notificaciones internas funcionan. Para push falta generar claves VAPID, registrar un service worker
  que guarde la suscripción en `push_subscriptions` y completar `dispatchPush` en `src/server/notify.ts`.
- **Mapas a escala**: los servicios públicos de OpenStreetMap, Photon y OSRM tienen límites de uso. Con volumen conviene apuntar las
  variables de mapas a servidores propios o contratados.
- **Seguimiento en segundo plano**: la ubicación se comparte mientras el repartidor tiene la app abierta en su teléfono. Durante un
  envío la app pide mantener la pantalla encendida, pero si el repartidor cambia de app o bloquea el teléfono el seguimiento se
  detiene. Para seguimiento con la pantalla apagada hace falta empaquetarla como app nativa (ver "App para celular").

## Ampliar a otras ciudades

La zona habilitada es un rectángulo geográfico editable en **Administración → Tarifas → Zona de cobertura**.
