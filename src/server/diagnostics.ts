import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { diagnostics } from "@/db/schema";

/*
 * Diagnóstico de conexión: registra QUÉ encabezados y cookies llegan realmente al servidor, para poder
 * identificar la causa cuando un navegador, un proxy o una vista previa pierde algo en el camino.
 * No guarda valores de cookies, tokens, direcciones IP ni datos personales. Se guarda una muestra por cada
 * combinación distinta (un conjunto acotado), no un registro por pedido.
 */

const TRACKED = [
  "cookie",
  "origin",
  "referer",
  "user-agent",
  "accept-language",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "forwarded",
  "via",
  "sec-fetch-site",
  "sec-fetch-dest",
  "sec-fetch-mode",
  "sec-fetch-storage-access",
  "rsc",
  "x-fleteya-probe",
];
const KNOWN_COOKIES = ["fy_session", "fy_csrf", "fy_probe", "fy_probe_js"];
const SITE = ["same-origin", "same-site", "cross-site", "none"];
const DEST = ["document", "iframe", "empty", "image"];
const ENV_FLAGS = ["embedded", "https", "cookieEnabled", "storage", "serverCookieVisible", "jsCookie"];

const recent = new Map<string, number>();
const oneOf = (v: string | null, list: string[]) => (v == null ? "-" : list.includes(v) ? v : "otro");

/** Deja solo indicadores booleanos conocidos del informe que envía el navegador. */
export function cleanEnv(raw: unknown): Record<string, boolean> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Record<string, boolean> = {};
  for (const k of ENV_FLAGS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "boolean") out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

export const knownCookieNames = (cookieHeader: string | null) => {
  const names = new Set((cookieHeader ?? "").split(";").map((c) => c.split("=")[0].trim()));
  return KNOWN_COOKIES.filter((n) => names.has(n));
};

export async function noteRequest(kind: "page" | "probe", h: Headers, extra: Record<string, unknown> = {}) {
  try {
    const present = TRACKED.filter((k) => h.has(k));
    const cookieNames = knownCookieNames(h.get("cookie"));
    const site = oneOf(h.get("sec-fetch-site"), SITE);
    const dest = oneOf(h.get("sec-fetch-dest"), DEST);
    // La firma solo usa valores de conjuntos cerrados: la cantidad de filas posibles es acotada.
    const signature = createHash("sha256").update(JSON.stringify([present, cookieNames, site, dest, extra])).digest("hex").slice(0, 32);
    const key = `${kind}:${signature}`;
    const now = Date.now();
    if ((recent.get(key) ?? 0) > now - 60_000) return;
    if (recent.size > 500) recent.clear();
    recent.set(key, now);

    let refererOrigin: string | null = null;
    try {
      const r = h.get("referer");
      if (r) refererOrigin = new URL(r).origin; // sin ruta ni parámetros
    } catch {
      /* referer inválido */
    }
    const data = JSON.stringify({
      present,
      missing: TRACKED.filter((k) => !h.has(k)),
      allHeaderNames: [...h.keys()].filter((k) => !k.startsWith("x-middleware") && k !== "x-fy-url-session").slice(0, 60).map((k) => k.slice(0, 40)),
      cookies: cookieNames,
      site,
      dest,
      host: (h.get("host") ?? "").slice(0, 120),
      forwardedHost: (h.get("x-forwarded-host") ?? "").slice(0, 120) || null,
      forwardedProto: (h.get("x-forwarded-proto") ?? "").slice(0, 20) || null,
      origin: (h.get("origin") ?? "").slice(0, 120) || null,
      refererOrigin,
      storageAccess: (h.get("sec-fetch-storage-access") ?? "").slice(0, 20) || null,
      userAgent: (h.get("user-agent") ?? "").slice(0, 160),
      ...extra,
    });
    await db
      .insert(diagnostics)
      .values({ kind, signature, data })
      .onConflictDoUpdate({
        target: [diagnostics.kind, diagnostics.signature],
        set: { hits: sql`${diagnostics.hits} + 1`, data, updatedAt: new Date() },
      });
  } catch {
    /* el diagnóstico nunca debe afectar al pedido */
  }
}
