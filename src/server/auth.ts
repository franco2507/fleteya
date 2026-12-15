import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { customerProfiles, driverProfiles, passwordResets, sessions, users } from "@/db/schema";
import type { DriverStatus, Role } from "@/lib/domain";
import { URL_SESSION_HEADER, URL_SESSION_PARAM, validUrlToken } from "@/lib/session-url";

/*
 * La sesión puede viajar de dos maneras:
 *
 * 1) COOKIE (normal): cookie httpOnly `fy_session`. Los pedidos que modifican datos exigen además un token CSRF.
 *
 * 2) SIN COOKIES (respaldo automático): cuando el navegador o la vista previa no devuelven las cookies
 *    (cookies de terceros bloqueadas en un iframe, o un proxy que descarta Set-Cookie / Cookie), el navegador
 *    guarda un token de sesión y lo envía en el cuerpo de cada pedido y en la URL (`?fy_s=`) de cada página.
 *    No depende de cookies ni de encabezados. Como no hay credenciales "ambientales", no existe riesgo de CSRF:
 *    quien no conoce el token no puede actuar. En este modo el servidor ignora las cookies y no emite ninguna.
 *    Se puede deshabilitar con SESSION_URL_FALLBACK=off.
 */

const COOKIE = "fy_session";
const CSRF_COOKIE = "fy_csrf";
const PROBE_COOKIE = "fy_probe";
const SESSION_DAYS = 30;
const URL_SESSION_DAYS = 7;

export type SessionUser = {
  id: number;
  role: Role;
  fullName: string;
  email: string;
  phone: string;
  avatarFileId: string | null;
  isCustomer: boolean;
  isDriver: boolean;
  driverStatus: DriverStatus | null;
  /** Token de la sesión cuando funciona sin cookies; null si la sesión es por cookie. */
  urlToken: string | null;
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
// Cada tipo de sesión se guarda con identificadores de espacios distintos:
// el valor de una cookie nunca sirve como token de URL, ni al revés.
const cookieSessionId = (token: string) => sha(token);
const urlSessionId = (token: string) => sha(`url:${token}`);

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `s1$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [ver, saltHex, keyHex] = stored.split("$");
  if (ver !== "s1" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const key = await scryptAsync(password, Buffer.from(saltHex, "hex"));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export const urlSessionsEnabled = () => (process.env.SESSION_URL_FALLBACK ?? "").trim().toLowerCase() !== "off";

/**
 * ¿El navegador está usando HTTPS? La fuente principal es lo que informa el propio navegador en el cuerpo
 * del pedido (`hint`), porque los proxies pueden descartar encabezados. Como respaldo se miran los encabezados.
 */
async function isHttps(hint?: boolean) {
  if (hint) return true;
  const h = await headers();
  if ((h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https") return true;
  if ((h.get("origin") ?? "").startsWith("https://")) return true;
  return (h.get("referer") ?? "").startsWith("https://");
}

/**
 * Atributos de las cookies de FleteYa. No llevan `Domain`: quedan atadas al mismo host que sirve la app,
 * así que el dominio de autenticación y el de la aplicación coinciden siempre.
 * Con HTTPS se emiten Secure + SameSite=None + Partitioned (CHIPS), para que también funcionen cuando la app
 * se muestra embebida dentro de otra página. En un dominio propio se puede usar SESSION_COOKIE_SAMESITE=lax.
 */
async function sessionCookie(maxAge: number, httpsHint?: boolean) {
  const https = await isHttps(httpsHint);
  const pref = (process.env.SESSION_COOKIE_SAMESITE ?? "").toLowerCase();
  let sameSite: "lax" | "strict" | "none" = pref === "lax" || pref === "strict" || pref === "none" ? pref : https ? "none" : "lax";
  if (sameSite === "none" && !https) sameSite = "lax";
  return { httpOnly: true, secure: https, sameSite, path: "/", maxAge, partitioned: sameSite === "none" };
}

// ---------- Sesión por cookie ----------
export async function createSession(userId: number, httpsHint?: boolean) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.insert(sessions).values({ id: cookieSessionId(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, await sessionCookie(SESSION_DAYS * 86400, httpsHint));
}

export async function destroySession(httpsHint?: boolean) {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, cookieSessionId(token)));
  // Se borra con los mismos atributos con los que se creó (necesario para cookies particionadas).
  jar.set(COOKIE, "", await sessionCookie(0, httpsHint));
}

// ---------- Sesión sin cookies ----------
/** Crea una sesión sin cookies y devuelve su token (solo se guarda su hash). */
export async function createUrlSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + URL_SESSION_DAYS * 86400_000);
  await db.insert(sessions).values({ id: urlSessionId(token), userId, expiresAt });
  return token;
}

export async function destroyUrlSession(token: unknown) {
  if (validUrlToken(token)) await db.delete(sessions).where(eq(sessions.id, urlSessionId(token)));
}

async function userBySessionId(id: string): Promise<Omit<SessionUser, "urlToken"> | null> {
  const rows = await db
    .select({
      id: users.id,
      role: users.role,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      status: users.status,
      avatarFileId: users.avatarFileId,
      expiresAt: sessions.expiresAt,
      driverStatus: driverProfiles.status,
      customerUserId: customerProfiles.userId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(driverProfiles, eq(driverProfiles.userId, users.id))
    .leftJoin(customerProfiles, eq(customerProfiles.userId, users.id))
    .where(eq(sessions.id, id))
    .limit(1);
  const r = rows[0];
  if (!r || r.expiresAt.getTime() < Date.now() || r.status !== "active") return null;
  return {
    id: r.id,
    role: r.role,
    fullName: r.fullName,
    email: r.email,
    phone: r.phone,
    avatarFileId: r.avatarFileId,
    isCustomer: r.customerUserId != null,
    isDriver: r.driverStatus != null,
    driverStatus: r.driverStatus ?? null,
  };
}

/** Usuario de una sesión sin cookies a partir de su token explícito. No mira cookies. */
export async function userFromUrlToken(token: unknown): Promise<SessionUser | null> {
  if (!urlSessionsEnabled() || !validUrlToken(token)) return null;
  const u = await userBySessionId(urlSessionId(token));
  return u ? { ...u, urlToken: token } : null;
}

/**
 * Usuario de la página o ruta actual. Primero la cookie; si no hay una sesión por cookie válida, el token
 * que llegó en la URL (lo deja src/proxy.ts en un encabezado interno).
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const cookieToken = (await cookies()).get(COOKIE)?.value;
  if (cookieToken) {
    const u = await userBySessionId(cookieSessionId(cookieToken));
    if (u) return { ...u, urlToken: null };
  }
  return userFromUrlToken((await headers()).get(URL_SESSION_HEADER));
});

function tokenIn(url: string | null) {
  if (!url) return null;
  try {
    const t = new URL(url, "http://local").searchParams.get(URL_SESSION_PARAM);
    return validUrlToken(t) ? t : null;
  } catch {
    return null;
  }
}

/**
 * Usuario para rutas de la API que se piden por GET (archivos, mapas). Además de la cookie y del token en la
 * URL, acepta el token de la página que hace el pedido (Referer): así las imágenes cargan en modo sin cookies.
 */
export async function getRequestUser(req: Request): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (user) return user;
  return (await userFromUrlToken(tokenIn(req.url))) ?? (await userFromUrlToken(tokenIn(req.headers.get("referer"))));
}

/** Agrega el token de sesión a una ruta interna cuando la sesión funciona sin cookies. */
export function withSession(u: Pick<SessionUser, "urlToken"> | null, path: string) {
  if (!u?.urlToken) return path;
  const [base, hash] = path.split("#");
  return `${base}${base.includes("?") ? "&" : "?"}${URL_SESSION_PARAM}=${u.urlToken}${hash ? `#${hash}` : ""}`;
}

// ---------- Protección CSRF (solo aplica a la sesión por cookie) ----------
// El token viaja en el CUERPO de cada pedido (no en un encabezado: los proxies pueden descartarlos).
// Se deriva de un secreto guardado en una cookie httpOnly y de la sesión actual, y solo se entrega en una
// respuesta que otro sitio no puede leer. Un sitio ajeno puede hacer que el navegador envíe las cookies,
// pero no puede conocer el token, así que sus pedidos se rechazan.
const csrfTokenFor = (secret: string, sessionToken: string) => sha(`fy-csrf:${secret}:${sessionToken}`);

/**
 * Devuelve el token CSRF del navegador actual (crea el secreto la primera vez) e informa si la cookie del
 * secreto ya había vuelto en este pedido: es la comprobación de que las cookies van y vuelven.
 */
export async function issueCsrfToken(httpsHint?: boolean) {
  const jar = await cookies();
  let secret = jar.get(CSRF_COOKIE)?.value ?? "";
  const returned = secret.length >= 20;
  const attrs = await sessionCookie(SESSION_DAYS * 86400, httpsHint);
  if (!returned) {
    secret = randomBytes(24).toString("base64url");
    jar.set(CSRF_COOKIE, secret, attrs);
  }
  // Marca visible para la página (sin datos): permite saber si el encabezado Set-Cookie llega al navegador.
  if (!jar.get(PROBE_COOKIE)) jar.set(PROBE_COOKIE, "1", { ...attrs, httpOnly: false });
  return { token: csrfTokenFor(secret, jar.get(COOKIE)?.value ?? ""), cookies: returned };
}

export async function verifyCsrfToken(token: unknown) {
  const jar = await cookies();
  const secret = jar.get(CSRF_COOKIE)?.value ?? "";
  if (secret.length < 20 || typeof token !== "string") return false;
  const expected = Buffer.from(csrfTokenFor(secret, jar.get(COOKIE)?.value ?? ""));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// ---------- Accesos por rol ----------
export function homeFor(u: Pick<SessionUser, "role" | "isCustomer" | "isDriver">) {
  if (u.role === "admin") return "/admin";
  if (u.role === "driver" || (!u.isCustomer && u.isDriver)) return "/repartidor";
  return "/cliente";
}

export async function requireUser() {
  const u = await getSessionUser();
  if (!u) redirect("/ingresar");
  return u;
}
export async function requireCustomer() {
  const u = await requireUser();
  if (!u.isCustomer) redirect(withSession(u, homeFor(u)));
  return u;
}
export async function requireDriver() {
  const u = await requireUser();
  if (!u.isDriver) redirect(withSession(u, homeFor(u)));
  return u;
}
/** Repartidor aprobado; si aún no lo está, se lo lleva a completar el alta. */
export async function requireApprovedDriver() {
  const u = await requireDriver();
  if (u.driverStatus !== "approved") redirect(withSession(u, "/repartidor/alta"));
  return u;
}
export async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "admin") redirect(withSession(u, homeFor(u)));
  return u;
}

export async function createResetToken(userId: number, minutes: number) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(passwordResets).values({ userId, tokenHash: sha(token), expiresAt: new Date(Date.now() + minutes * 60_000) });
  return token;
}
export const hashToken = sha;

export async function baseUrl() {
  const fixed = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (fixed) return fixed;
  const h = await headers();
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim();
  return `${proto}://${host}`;
}
