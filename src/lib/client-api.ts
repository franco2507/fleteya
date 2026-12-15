// Utilidades del navegador: llamadas a acciones, sesión (con o sin cookies), subida de archivos y mapas.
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
} from "./geo";
import type { FilePurpose } from "./domain";
import { URL_SESSION_PARAM } from "./session-url";

/** Error de una acción. `code` distingue el tipo de fallo ("cookies", "network", "csrf"…). */
export class RpcError extends Error {
  code: string | null;
  constructor(message: string, code: string | null = null) {
    super(message);
    this.code = code;
  }
}

const OFFLINE = "No hay conexión. Revisá tu internet e intentá de nuevo.";
export const COOKIES_BLOCKED =
  "El navegador no está guardando las cookies de FleteYa, y sin ellas no podemos mantener tu sesión. Habilitá las cookies para este sitio o abrí FleteYa en una pestaña propia.";

type Json = { ok?: boolean; data?: unknown; error?: string; code?: string; session?: string | null };
type Reply = { status: number; json: Json | null };

const inBrowser = () => typeof window !== "undefined";
const usingHttps = () => inBrowser() && window.location.protocol === "https:";
const unexpected = (r: Reply) => r.json?.error ?? `Ocurrió un error inesperado (código ${r.status}). Intentá de nuevo en unos segundos.`;

// Todo viaja en el cuerpo del pedido: no se usan encabezados personalizados porque algunos proxies los descartan.
async function post(payload: Record<string, unknown>, extraHeaders?: Record<string, string>): Promise<Reply> {
  let res: Response;
  try {
    res = await fetch("/api/rpc", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...extraHeaders },
      body: JSON.stringify({ ...payload, https: usingHttps() }),
    });
  } catch {
    throw new RpcError(OFFLINE, "network");
  }
  return { status: res.status, json: await res.json().catch(() => null) };
}

/* ------------------------------------------------------------------------------------------------------------
 * Sesión sin cookies
 *
 * Si las cookies no van y vuelven (cookies de terceros bloqueadas dentro de una vista previa, o un proxy que
 * descarta Set-Cookie / Cookie), la sesión se mantiene con un token que el navegador envía en el cuerpo de cada
 * pedido y en la URL (`?fy_s=`) de cada página. La elección es automática; ver diagnose().
 * ---------------------------------------------------------------------------------------------------------- */

const STORE_KEY = "fy_url_session";
const RECOVER_KEY = "fy_recover_at";
let memoryToken: string | null = null;
let forcedToken = false;

function stores(): Storage[] {
  const out: Storage[] = [];
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const s = window[name];
      s.getItem(STORE_KEY); // algunos navegadores lanzan un error al acceder cuando el almacenamiento está bloqueado
      out.push(s);
    } catch {
      /* almacenamiento bloqueado */
    }
  }
  return out;
}
function readStored(key = STORE_KEY): string | null {
  for (const s of stores()) {
    try {
      const v = s.getItem(key);
      if (v) return v;
    } catch {
      /* se prueba el siguiente */
    }
  }
  return null;
}
function writeStored(value: string | null, key = STORE_KEY) {
  for (const s of stores()) {
    try {
      if (value) s.setItem(key, value);
      else s.removeItem(key);
    } catch {
      /* sin espacio o bloqueado */
    }
  }
}
export function storageWorks(): boolean {
  if (!inBrowser()) return false;
  writeStored("1", "fy_storage_test");
  const ok = readStored("fy_storage_test") === "1";
  writeStored(null, "fy_storage_test");
  return ok;
}

/** Cómo autenticó el servidor la página actual (lo informa el layout raíz en <html data-fy-auth>). */
function pageAuth(): "cookie" | "url" | "none" {
  const v = inBrowser() ? document.documentElement.dataset.fyAuth : undefined;
  return v === "cookie" || v === "url" ? v : "none";
}
const tokenInUrl = () => (inBrowser() ? new URLSearchParams(window.location.search).get(URL_SESSION_PARAM) : null);

/** Token de sesión activo cuando la app funciona sin cookies (null si la sesión es por cookie o no hay sesión). */
export function activeUrlToken(): string | null {
  if (!inBrowser() || pageAuth() === "cookie") return null;
  if (!memoryToken && pageAuth() === "url") memoryToken = tokenInUrl();
  return memoryToken;
}

function appendToken(href: string, token: string) {
  const u = new URL(href, window.location.origin);
  u.searchParams.set(URL_SESSION_PARAM, token);
  return u.pathname + u.search + u.hash;
}

/** Agrega el token de sesión a una ruta interna cuando la app funciona sin cookies. En modo cookie no cambia nada. */
export function withToken(href: string): string {
  const token = activeUrlToken();
  if (!token || !href.startsWith("/") || href.startsWith("//")) return href;
  return appendToken(href, token);
}

function setUrlToken(token: string | null) {
  memoryToken = token;
  writeStored(token);
  // Si la dirección actual lleva un token (por ejemplo, tras cambiar la contraseña), se actualiza.
  const u = new URL(window.location.href);
  if (u.searchParams.has(URL_SESSION_PARAM)) {
    if (token) u.searchParams.set(URL_SESSION_PARAM, token);
    else u.searchParams.delete(URL_SESSION_PARAM);
    window.history.replaceState(null, "", u.pathname + u.search + u.hash);
  }
}

// ---------- Diagnóstico: ¿las cookies van y vuelven? ¿dónde se pierden? ----------
export type Cause = "ok" | "browser" | "proxy-set-cookie" | "proxy-cookie" | "proxy-both";
export type Diagnosis = {
  https: boolean;
  /** La app se muestra embebida dentro de otra página (iframe). */
  embedded: boolean;
  cookieEnabled: boolean;
  storage: boolean;
  /** El navegador acepta cookies creadas por la propia página. */
  jsCookie: boolean;
  /** La cookie que envió el servidor (Set-Cookie) llegó al navegador. */
  serverCookieVisible: boolean;
  /** Las cookies vuelven al servidor en el pedido siguiente. */
  cookiesReturn: boolean;
  /** Los encabezados personalizados llegan al servidor (solo en el diagnóstico completo). */
  customHeaders: boolean | null;
  /** El servidor permite la sesión sin cookies. */
  urlFallback: boolean;
  cause: Cause;
  transport: "cookie" | "token";
};

type CsrfData = { token: string; cookies: boolean; urlFallback: boolean; received: { cookies: string[]; customHeader: boolean } };
let csrfValue: string | null = null;

async function csrfCall(env?: Record<string, unknown>, extraHeaders?: Record<string, string>): Promise<CsrfData> {
  const r = await post({ action: "auth.csrf", ...(env ? { env } : {}) }, extraHeaders);
  const d = r.json?.data as CsrfData | undefined;
  if (!r.json?.ok || !d || typeof d.token !== "string") throw new RpcError(unexpected(r));
  csrfValue = d.token;
  return d;
}

/**
 * Comprueba en este navegador y por esta conexión si las cookies funcionan, y si no, dónde se pierden:
 * 1) el servidor envía dos cookies (una visible para la página); 2) la página crea una propia;
 * 3) un segundo pedido informa cuáles volvieron al servidor.
 */
export async function diagnose(full = false): Promise<Diagnosis> {
  const https = usingHttps();
  let embedded = false;
  try {
    embedded = window.self !== window.top;
  } catch {
    embedded = true;
  }
  await csrfCall();
  let serverCookieVisible = false;
  let jsCookie = false;
  try {
    serverCookieVisible = document.cookie.includes("fy_probe=1");
    document.cookie = `fy_probe_js=1; Path=/; Max-Age=3600${https ? "; Secure; SameSite=None; Partitioned" : "; SameSite=Lax"}`;
    jsCookie = document.cookie.includes("fy_probe_js=1");
  } catch {
    /* el navegador no permite acceder a las cookies en este contexto */
  }
  const storage = storageWorks();
  const second = await csrfCall({ embedded, https, cookieEnabled: navigator.cookieEnabled, storage, serverCookieVisible, jsCookie });
  const cookiesReturn = second.cookies;
  const jsReturned = second.received.cookies.includes("fy_probe_js");
  const cause: Cause = cookiesReturn
    ? "ok"
    : !jsCookie
      ? "browser"
      : serverCookieVisible
        ? "proxy-cookie"
        : jsReturned
          ? "proxy-set-cookie"
          : "proxy-both";
  let customHeaders: boolean | null = null;
  if (full) {
    try {
      customHeaders = (await csrfCall(undefined, { "x-fleteya-probe": "1" })).received.customHeader;
    } catch {
      customHeaders = false;
    }
  }
  return {
    https,
    embedded,
    cookieEnabled: navigator.cookieEnabled,
    storage,
    jsCookie,
    serverCookieVisible,
    cookiesReturn,
    customHeaders,
    urlFallback: second.urlFallback,
    cause,
    transport: cookiesReturn || !second.urlFallback ? "cookie" : "token",
  };
}

let probePromise: Promise<Diagnosis> | null = null;
function probe(): Promise<Diagnosis> {
  if (!probePromise) {
    const p = diagnose();
    probePromise = p;
    p.catch(() => {
      if (probePromise === p) probePromise = null;
    });
  }
  return probePromise;
}

/** Resultado del diagnóstico en páginas donde todavía no hay sesión (null si ya hay una sesión activa). */
export async function sessionDiagnosis(): Promise<Diagnosis | null> {
  if (!inBrowser() || pageAuth() !== "none" || memoryToken) return null;
  return probe();
}

async function transport(): Promise<"cookie" | "token"> {
  if (forcedToken) return "token";
  const auth = pageAuth();
  if (auth === "cookie") return "cookie";
  if (auth === "url" || memoryToken) return "token";
  return (await probe()).transport;
}

async function csrfToken(fresh = false): Promise<string> {
  if (fresh || !csrfValue) await csrfCall();
  return csrfValue as string;
}

export async function rpc<T = Record<string, unknown>>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  if ((await transport()) === "token") {
    const r = await post({ action, input, mode: "token", session: activeUrlToken() });
    // El servidor informa en la respuesta la sesión nueva (ingreso, cambio de contraseña) o su cierre.
    if (r.json && "session" in r.json) setUrlToken(r.json.session ?? null);
    if (r.json?.ok) return r.json.data as T;
    throw new RpcError(unexpected(r), r.json?.code ?? null);
  }
  for (let attempt = 0; ; attempt++) {
    const csrf = await csrfToken(attempt > 0);
    const r = await post({ action, input, csrf });
    if (r.json?.ok) return r.json.data as T;
    if (r.json?.code === "csrf") {
      // El token quedó viejo (por ejemplo, al iniciar sesión o cambiar la contraseña): se pide otro y se reintenta.
      // El primer intento se rechazó antes de ejecutar nada, así que reintentar es seguro.
      if (attempt === 0) continue;
      // Con un token recién pedido sigue fallando: las cookies dejaron de volver. Si todavía no hay sesión y el
      // servidor lo permite, se pasa al modo sin cookies; si no, se informa.
      if (pageAuth() === "none" && (await probe().catch(() => null))?.urlFallback) {
        forcedToken = true;
        return rpc<T>(action, input);
      }
      throw new RpcError(COOKIES_BLOCKED, "cookies");
    }
    throw new RpcError(unexpected(r), r.json?.code ?? null);
  }
}

/**
 * Termina un ingreso o registro: confirma que la sesión quedó establecida y recién entonces redirige.
 * Si la cookie de sesión no volvió al servidor, vuelve a ingresar en modo sin cookies con los mismos datos.
 */
export async function finishSignIn(redirect: string, creds?: { email: string; password: string }) {
  if (memoryToken) {
    window.location.assign(withToken(redirect));
    return;
  }
  const me = await rpc<{ authenticated: boolean }>("auth.me").catch(() => null);
  if (!me || me.authenticated) {
    window.location.assign(redirect);
    return;
  }
  const fallback = (await probe().catch(() => null))?.urlFallback ?? false;
  if (!fallback || !creds) throw new RpcError(COOKIES_BLOCKED, "cookies");
  forcedToken = true;
  const again = await rpc<{ redirect: string }>("auth.login", creds);
  window.location.assign(withToken(again.redirect));
}

/**
 * Si esta página se cargó sin la sesión en la URL pero el navegador conserva una sesión sin cookies vigente
 * (por ejemplo, al recargar la vista previa desde el inicio), devuelve la dirección a la que hay que volver.
 */
export async function recoverSession(): Promise<string | null> {
  if (!inBrowser() || pageAuth() === "cookie") return null;
  const inUrl = tokenInUrl();
  if (inUrl) {
    if (pageAuth() === "none") {
      // La dirección trae una sesión vencida o inválida: se descarta.
      if (readStored() === inUrl) writeStored(null);
      if (memoryToken === inUrl) memoryToken = null;
      const u = new URL(window.location.href);
      u.searchParams.delete(URL_SESSION_PARAM);
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
    return null;
  }
  const stored = memoryToken ?? readStored();
  if (!stored) return null;
  const last = Number(readStored(RECOVER_KEY) ?? 0);
  if (Date.now() - last < 8000) return null; // evita ciclos si la recuperación no funcionara
  const r = await post({ action: "auth.me", mode: "token", session: stored }).catch(() => null);
  if (!r?.json?.ok) return null;
  const d = r.json.data as { authenticated?: boolean; redirect?: string | null } | undefined;
  if (!d?.authenticated || !d.redirect) {
    writeStored(null);
    memoryToken = null;
    return null;
  }
  memoryToken = stored;
  writeStored(String(Date.now()), RECOVER_KEY);
  return appendToken(d.redirect, stored);
}

/** Reduce fotos grandes antes de subirlas (máx. 1600 px, JPEG) para que carguen rápido con datos móviles. */
async function compressImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.82));
}

export async function uploadFile(file: File, purpose: FilePurpose): Promise<string> {
  // iPhone puede devolver HEIC desde la galería; se convierte a JPEG en el navegador antes de subir.
  if (/image\/(heic|heif)/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    try {
      const { default: convert } = await import("heic2any");
      const output = await convert({ blob: file, toType: "image/jpeg", quality: 0.85 });
      const converted = Array.isArray(output) ? output[0] : output;
      file = new File([converted], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
    } catch {
      throw new RpcError("No pudimos convertir esta foto HEIC. Elegí una versión JPG o PNG desde la galería.");
    }
  }
  let blob: Blob = file;
  let name = file.name;
  if (file.type.startsWith("image/")) {
    try {
      blob = await compressImage(file);
      if (blob !== file) name = name.replace(/\.[^.]+$/, "") + ".jpg";
    } catch {
      blob = file;
    }
  }
  const tokenMode = (await transport()) === "token";
  for (let attempt = 0; ; attempt++) {
    const fd = new FormData();
    fd.append("file", blob, name);
    fd.append("purpose", purpose);
    if (tokenMode) {
      fd.append("mode", "token");
      fd.append("session", activeUrlToken() ?? "");
    } else {
      fd.append("csrf", await csrfToken(attempt > 0));
    }
    let res: Response;
    try {
      res = await fetch("/api/files", { method: "POST", body: fd, credentials: "same-origin" });
    } catch {
      throw new RpcError("No hay conexión. No pudimos subir el archivo.", "network");
    }
    const json = await res.json().catch(() => null);
    if (json?.ok) return json.data.id as string;
    if (json?.code === "csrf") {
      if (attempt === 0) continue;
      throw new RpcError(COOKIES_BLOCKED, "cookies");
    }
    throw new RpcError(json?.error ?? `No pudimos subir el archivo (código ${res.status}). Intentá de nuevo.`);
  }
}

// ---------- Mapas: se consulta primero al servidor (con caché) y, si no responde, directo al proveedor ----------
async function proxy<T>(params: Record<string, string>): Promise<T> {
  const res = await fetch(withToken(`/api/geo?${new URLSearchParams(params).toString()}`));
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw new Error("geo");
  return json.data as T;
}

async function direct(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("geo");
  return res.json();
}

export async function searchPlaces(q: string, zone: Zone, full: boolean): Promise<Place[]> {
  try {
    return await proxy<Place[]>({ op: "search", q, ...(full ? { full: "1" } : {}) });
  } catch {
    const lists: Place[][] = [];
    if (full) {
      lists.push(
        await direct(nominatimSearchUrl(GEO_DEFAULTS.nominatim, q, zone))
          .then((j) => parseNominatimSearch(j, zone))
          .catch(() => []),
      );
    }
    lists.push(await direct(photonUrl(GEO_DEFAULTS.photon, q, zone)).then((j) => parsePhoton(j, zone)));
    return mergePlaces(lists);
  }
}

export async function reversePlace(p: LatLng): Promise<string | null> {
  try {
    return (await proxy<{ label: string | null }>({ op: "reverse", lat: String(p.lat), lng: String(p.lng) })).label;
  } catch {
    return parseNominatimReverse(await direct(nominatimReverseUrl(GEO_DEFAULTS.nominatim, p)));
  }
}

export async function fetchRoute(points: LatLng[]): Promise<RouteResult> {
  try {
    const r = await proxy<RouteResult>({ op: "route", pts: points.map((p) => `${p.lat},${p.lng}`).join(";") });
    if (r.source === "osrm") return r;
  } catch {
    /* se intenta directo */
  }
  try {
    const r = parseOsrm(await direct(osrmUrl(GEO_DEFAULTS.osrm, points)));
    if (r) return r;
  } catch {
    /* se usa estimación */
  }
  return estimateRoute(points);
}
