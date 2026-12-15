# FleteYa · APK Android

Esta carpeta contiene una app Android nativa ligera que abre la aplicación Next.js existente. No duplica las pantallas ni el backend. Requiere Android 7.0 (API 24) o superior; compila y apunta a Android 16 (API 36).

## Qué se necesita

- JDK 17 o superior (el SDK de Android debe estar instalado).
- Android SDK 36 y Build Tools 36.0.0.
- Una dirección **HTTPS pública** donde esté publicado el backend Next.js, accesible desde Internet.
- La APK de prueba puede descargarse e instalarse, pero no puede conectarse a la vista previa privada de Arena ni a `localhost` del servidor.

## Compilar

Desde la raíz del proyecto:

`bash scripts/build-android.sh`

El script genera `public/downloads/fleteya-debug.apk` y su SHA-256. También se puede ejecutar directamente `cd android && ./gradlew assembleDebug`.

Para crear una APK que abra directamente tu servidor, pasá `FLETEYA_APP_URL=https://tu-dominio` al script (o `-PFLETEYA_APP_URL=...` a Gradle). Sin ese valor, el primer inicio pide la dirección y la guarda en el teléfono. No se incluye ninguna credencial.

## Instalar

1. Descargar `fleteya-debug.apk` desde `/descargar` de la web o copiarla al teléfono.
2. Abrir el archivo y permitir la instalación desde esa fuente si Android lo solicita.
3. Ingresar la dirección HTTPS pública de FleteYa si la APK no fue preconfigurada.
4. Registrarse o ingresar normalmente.

La APK de prueba usa la firma debug de Android. Es instalable, pero **no se publica en Play Store**. Para una versión de producción se necesita un keystore privado y la cuenta de desarrollador de Google Play. Configurar `FLETEYA_KEYSTORE_FILE`, `FLETEYA_KEYSTORE_PASSWORD`, `FLETEYA_KEY_ALIAS`, `FLETEYA_KEY_PASSWORD` y ejecutar `./gradlew bundleRelease`. Guardar el keystore fuera del repositorio.

## Permisos y límites

- Internet y ubicación (solo cuando la app la solicita).
- Cámara y galería para las fotos del paquete y la entrega.
- Google Maps y WhatsApp se abren en sus aplicaciones externas.
- No hay seguimiento con la app cerrada: requiere un servicio de ubicación en primer plano nativo, que no está incluido en este wrapper.
- Las notificaciones push del teléfono tampoco están implementadas por esta APK.
- Las cookies y la sesión se conservan en el WebView. El servidor, la autenticación y la base de datos siguen siendo los existentes.
