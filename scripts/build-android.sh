#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/android"
if [ ! -f gradlew ]; then
  echo 'Falta el Gradle wrapper. Ejecutá gradle wrapper --gradle-version 8.14.3 primero.' >&2
  exit 1
fi
if [ -z "${ANDROID_HOME:-}" ]; then
  echo 'Configurá ANDROID_HOME con la ubicación del Android SDK (API 36 + Build Tools 36.0.0).' >&2
  exit 1
fi
chmod +x gradlew
if [ -n "${FLETEYA_APP_URL:-}" ]; then
  ./gradlew assembleDebug -PFLETEYA_APP_URL="$FLETEYA_APP_URL"
else
  ./gradlew assembleDebug
fi
mkdir -p "$ROOT/public/downloads"
cp app/build/outputs/apk/debug/app-debug.apk "$ROOT/public/downloads/fleteya-debug.apk"
(cd "$ROOT/public/downloads" && sha256sum fleteya-debug.apk > fleteya-debug.apk.sha256)
echo "APK lista: $ROOT/public/downloads/fleteya-debug.apk"
