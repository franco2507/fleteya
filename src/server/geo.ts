import {
  GEO_DEFAULTS,
  estimateRoute,
  mergePlaces,
  nominatimReverseUrl,
  nominatimSearchUrl,
  osrmUrl,
  parseNominatimReverse,
  parseNominatimSearch,
  parseOsrm,
  parsePhoton,
  photonUrl,
  type LatLng,
  type Place,
  type RouteResult,
  type Zone,
} from "@/lib/geo";

// Proveedores basados en OpenStreetMap. Se pueden reemplazar por instancias propias o comerciales
// compatibles definiendo PHOTON_URL, NOMINATIM_URL y OSRM_URL.
const PHOTON = (process.env.PHOTON_URL || GEO_DEFAULTS.photon).replace(/\/+$/, "");
const NOMINATIM = (process.env.NOMINATIM_URL || GEO_DEFAULTS.nominatim).replace(/\/+$/, "");
const OSRM = (process.env.OSRM_URL || GEO_DEFAULTS.osrm).replace(/\/+$/, "");
const UA = process.env.GEO_USER_AGENT || "FleteYa/1.0 (plataforma de envios urbanos, Cordoba AR)";

const store = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  if (store.size > 3000) store.clear();
  store.set(key, { at: Date.now(), value });
  return value;
}

async function getJson(url: string, ms = 6000): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(ms),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`geo ${res.status}`);
  return res.json();
}

// Nominatim admite como máximo 1 consulta por segundo: se encolan.
let chain: Promise<unknown> = Promise.resolve();
let last = 0;
function nominatim(url: string): Promise<unknown> {
  const run = async () => {
    const wait = last + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return getJson(url);
  };
  const p = chain.then(run, run);
  chain = p.catch(() => null);
  return p;
}

const HOUR = 3600_000;

export function searchPlaces(q: string, zone: Zone, full: boolean): Promise<Place[]> {
  const query = q.trim().slice(0, 120);
  return cached(`s:${full ? 1 : 0}:${query.toLowerCase()}`, 6 * HOUR, async () => {
    const tasks: Promise<Place[]>[] = [];
    if (full) tasks.push(nominatim(nominatimSearchUrl(NOMINATIM, query, zone)).then((j) => parseNominatimSearch(j, zone)));
    tasks.push(getJson(photonUrl(PHOTON, query, zone)).then((j) => parsePhoton(j, zone)));
    const settled = await Promise.allSettled(tasks);
    const ok = settled.filter((s): s is PromiseFulfilledResult<Place[]> => s.status === "fulfilled");
    if (ok.length === 0) throw new Error("geo unavailable");
    return mergePlaces(ok.map((s) => s.value));
  });
}

export function reversePlace(p: LatLng): Promise<string | null> {
  return cached(`r:${p.lat.toFixed(5)},${p.lng.toFixed(5)}`, 24 * HOUR, async () =>
    parseNominatimReverse(await nominatim(nominatimReverseUrl(NOMINATIM, p))),
  );
}

/** Ruta por calles. Nunca falla: si el ruteo no responde devuelve una estimación marcada como tal. */
export async function getRoute(points: LatLng[]): Promise<RouteResult> {
  const key = `d:${points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(";")}`;
  try {
    return await cached(key, 6 * HOUR, async () => {
      const r = parseOsrm(await getJson(osrmUrl(OSRM, points), 7000));
      if (!r) throw new Error("no route");
      return r;
    });
  } catch {
    return estimateRoute(points);
  }
}
