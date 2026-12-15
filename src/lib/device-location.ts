// Ubicación del dispositivo: un único observador de GPS por pestaña, compartido por el mapa y por el
// emisor de ubicación del repartidor. Quien se suscribe más tarde recibe enseguida la última posición
// conocida, sin depender de que el dispositivo emita una nueva.

export type DevicePosition = { lat: number; lng: number; accuracy: number | null; heading: number | null; speed: number | null };
export type DeviceLocationError = "denied" | "unavailable" | "unsupported";

type Sub = { onPosition: (p: DevicePosition) => void; onError?: (e: DeviceLocationError) => void };

const subs = new Set<Sub>();
let watchId: number | null = null;
let last: DevicePosition | null = null;
let lastError: DeviceLocationError | null = null;

const fin = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? n : null);

function start() {
  if (watchId != null) return;
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    lastError = "unsupported";
    subs.forEach((s) => s.onError?.("unsupported"));
    return;
  }
  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      const c = pos.coords;
      last = { lat: c.latitude, lng: c.longitude, accuracy: fin(c.accuracy), heading: fin(c.heading), speed: fin(c.speed) };
      lastError = null;
      const current = last;
      subs.forEach((s) => s.onPosition(current));
    },
    (err) => {
      const code: DeviceLocationError = err.code === err.PERMISSION_DENIED ? "denied" : "unavailable";
      lastError = code;
      subs.forEach((s) => s.onError?.(code));
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 },
  );
}

/** Se suscribe a la posición real del dispositivo. Devuelve la función para cancelar la suscripción. */
export function watchDevicePosition(onPosition: Sub["onPosition"], onError?: Sub["onError"]) {
  const sub: Sub = { onPosition, onError };
  subs.add(sub);
  if (watchId != null) {
    if (last) onPosition(last);
    else if (lastError) onError?.(lastError);
  } else {
    start();
  }
  return () => {
    subs.delete(sub);
    if (subs.size === 0) {
      if (watchId != null && typeof navigator !== "undefined") navigator.geolocation.clearWatch(watchId);
      watchId = null;
      last = null;
      lastError = null;
    }
  };
}
