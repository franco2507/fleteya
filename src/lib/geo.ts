/* eslint-disable @typescript-eslint/no-explicit-any */
// Utilidades geográficas puras (se usan en servidor y navegador).

export type LatLng = { lat: number; lng: number };
export type Zone = { name: string; minLat: number; maxLat: number; minLng: number; maxLng: number };
export type Place = { label: string; lat: number; lng: number };
export type RouteResult = {
  distanceKm: number;
  durationMin: number;
  source: "osrm" | "estimate";
  geometry: [number, number][];
};

/** Ejido de Córdoba Capital: cuadrado de 24 km de lado centrado en Plaza San Martín. */
export const DEFAULT_ZONE: Zone = {
  name: "Córdoba Capital",
  minLat: -31.5247,
  maxLat: -31.3089,
  minLng: -64.3097,
  maxLng: -64.0571,
};

export const GEO_DEFAULTS = {
  photon: "https://photon.komoot.io",
  nominatim: "https://nominatim.openstreetmap.org",
  osrm: "https://router.project-osrm.org",
};

export const zoneCenter = (z: Zone): LatLng => ({ lat: (z.minLat + z.maxLat) / 2, lng: (z.minLng + z.maxLng) / 2 });

export const validCoord = (p: { lat: unknown; lng: unknown }): p is LatLng =>
  typeof p.lat === "number" &&
  typeof p.lng === "number" &&
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180;

export const inZone = (z: Zone, p: LatLng) =>
  p.lat >= z.minLat && p.lat <= z.maxLat && p.lng >= z.minLng && p.lng <= z.maxLng;

export function haversineKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Estimación cuando el servicio de ruteo no responde: línea recta x 1,3 (trazado urbano). */
export function estimateRoute(points: LatLng[]): RouteResult {
  let straight = 0;
  for (let i = 1; i < points.length; i++) straight += haversineKm(points[i - 1], points[i]);
  const dist = straight * 1.3;
  return {
    distanceKm: round1(dist),
    durationMin: Math.max(3, Math.round((dist / 24) * 60)),
    source: "estimate",
    geometry: points.map((p) => [p.lat, p.lng]),
  };
}

/** Minutos estimados entre dos puntos según el vehículo (velocidad urbana promedio). */
export function etaMinutes(from: LatLng, to: LatLng, vehicle?: string | null) {
  const speed = vehicle === "moto" ? 28 : vehicle === "utilitario" ? 20 : 23;
  return Math.max(1, Math.round(((haversineKm(from, to) * 1.3) / speed) * 60));
}

function uniq(parts: (string | null | undefined)[]) {
  const out: string[] = [];
  for (const p of parts) {
    const t = p?.trim();
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

// ---------- Photon (búsqueda mientras se escribe) ----------
export function photonUrl(base: string, q: string, z: Zone) {
  const c = zoneCenter(z);
  const p = new URLSearchParams({
    q,
    limit: "6",
    lat: String(c.lat),
    lon: String(c.lng),
    bbox: `${z.minLng},${z.minLat},${z.maxLng},${z.maxLat}`,
  });
  return `${base}/api/?${p.toString()}`;
}

export function parsePhoton(json: any, z: Zone): Place[] {
  const feats: any[] = Array.isArray(json?.features) ? json.features : [];
  const out: Place[] = [];
  for (const f of feats) {
    const c = f?.geometry?.coordinates;
    const pr = f?.properties ?? {};
    if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") continue;
    const p = { lat: c[1], lng: c[0] };
    if (!inZone(z, p)) continue;
    const main = pr.street ? (pr.housenumber ? `${pr.street} ${pr.housenumber}` : pr.name && pr.name !== pr.street ? `${pr.name}, ${pr.street}` : pr.street) : pr.name;
    const label = uniq([main, pr.district ?? pr.locality, pr.city]).join(", ");
    if (label) out.push({ label, ...p });
  }
  return out;
}

// ---------- Nominatim (búsqueda completa y geocodificación inversa) ----------
export function nominatimSearchUrl(base: string, q: string, z: Zone) {
  const p = new URLSearchParams({
    q,
    format: "jsonv2",
    addressdetails: "1",
    limit: "6",
    countrycodes: "ar",
    viewbox: `${z.minLng},${z.maxLat},${z.maxLng},${z.minLat}`,
    bounded: "1",
    "accept-language": "es",
  });
  return `${base}/search?${p.toString()}`;
}

function nominatimLabel(item: any): string | null {
  const a = item?.address ?? {};
  const road = a.road ?? a.pedestrian ?? a.footway ?? a.path;
  const main = road ? (a.house_number ? `${road} ${a.house_number}` : road) : item?.name;
  const label = uniq([item?.name && item.name !== road ? item.name : null, main, a.suburb ?? a.neighbourhood ?? a.quarter, a.city ?? a.town ?? a.village]).join(", ");
  if (label) return label;
  const dn: string | undefined = item?.display_name;
  return dn ? dn.split(",").slice(0, 3).join(",").trim() : null;
}

export function parseNominatimSearch(json: any, z: Zone): Place[] {
  const items: any[] = Array.isArray(json) ? json : [];
  const out: Place[] = [];
  for (const it of items) {
    const p = { lat: Number(it?.lat), lng: Number(it?.lon) };
    if (!validCoord(p) || !inZone(z, p)) continue;
    const label = nominatimLabel(it);
    if (label) out.push({ label, ...p });
  }
  return out;
}

export function nominatimReverseUrl(base: string, pt: LatLng) {
  const p = new URLSearchParams({
    format: "jsonv2",
    lat: String(pt.lat),
    lon: String(pt.lng),
    zoom: "18",
    addressdetails: "1",
    "accept-language": "es",
  });
  return `${base}/reverse?${p.toString()}`;
}

export const parseNominatimReverse = (json: any): string | null => (json?.error ? null : nominatimLabel(json));

// ---------- OSRM (rutas y distancias por calle) ----------
export function osrmUrl(base: string, points: LatLng[]) {
  const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  return `${base}/route/v1/driving/${coords}?overview=full&geometries=geojson`;
}

export function parseOsrm(json: any): RouteResult | null {
  const r = json?.code === "Ok" ? json?.routes?.[0] : null;
  if (!r || typeof r.distance !== "number") return null;
  const coords: any[] = r.geometry?.coordinates ?? [];
  return {
    distanceKm: round1(r.distance / 1000),
    durationMin: Math.max(1, Math.round((r.duration ?? 0) / 60)),
    source: "osrm",
    geometry: coords.filter((c) => Array.isArray(c)).map((c) => [c[1], c[0]] as [number, number]),
  };
}

export function mergePlaces(lists: Place[][], limit = 7): Place[] {
  const out: Place[] = [];
  for (const list of lists) {
    for (const p of list) {
      const dup = out.some((o) => o.label.toLowerCase() === p.label.toLowerCase() || haversineKm(o, p) < 0.02);
      if (!dup) out.push(p);
      if (out.length >= limit) return out;
    }
  }
  return out;
}
