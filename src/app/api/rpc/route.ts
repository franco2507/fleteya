import { NextResponse } from "next/server";
import { adminActions } from "@/server/actions/admin";
import { authActions } from "@/server/actions/auth";
import { clientActions } from "@/server/actions/client";
import { driverActions } from "@/server/actions/driver";
import {
  createSession,
  createUrlSession,
  destroySession,
  destroyUrlSession,
  getSessionUser,
  issueCsrfToken,
  urlSessionsEnabled,
  userFromUrlToken,
  verifyCsrfToken,
} from "@/server/auth";
import { ActionError, type Ctx, type Handler } from "@/server/core";
import { cleanEnv, knownCookieNames, noteRequest } from "@/server/diagnostics";

export const dynamic = "force-dynamic";

const actions: Record<string, Handler> = { ...authActions, ...clientActions, ...driverActions, ...adminActions };

/** Acciones de solo lectura que no necesitan token CSRF (no modifican nada). */
const CSRF_EXEMPT = new Set(["auth.me"]);

const NO_STORE = { "Cache-Control": "no-store" };
const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const fail = (error: string, status: number, code?: string) => reply({ ok: false, error, ...(code ? { code } : {}) }, status);

/**
 * Punto único para todas las operaciones que modifican datos.
 *
 * Todo lo que el servidor necesita viaja en el CUERPO del pedido. No se depende de encabezados personalizados
 * (hay proxies y vistas previas que los descartan) y, si hace falta, tampoco de cookies:
 *
 * - Modo cookie (normal): sesión en cookie httpOnly + token CSRF en el cuerpo.
 * - Modo sin cookies (`mode: "token"`): el token de sesión viaja en el cuerpo. El servidor IGNORA las cookies
 *   y no emite ninguna, así que un sitio ajeno no puede usar la sesión de nadie ni dejarle una sesión puesta.
 *
 * Además, cada acción valida rol y pertenencia de los datos.
 */
export async function POST(req: Request) {
  let body: { action?: unknown; input?: unknown; csrf?: unknown; https?: unknown; mode?: unknown; session?: unknown; env?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    return fail("Solicitud inválida.", 400);
  }
  if (!body || typeof body !== "object") return fail("Solicitud inválida.", 400);
  const name = typeof body.action === "string" ? body.action : "";
  const https = body.https === true;
  const tokenMode = body.mode === "token" && urlSessionsEnabled();

  try {
    // Entrega el token CSRF y, de paso, comprueba si las cookies van y vuelven (ver diagnose() en client-api).
    if (name === "auth.csrf") {
      const { token, cookies } = await issueCsrfToken(https);
      void noteRequest("probe", req.headers, { cookiesReturn: cookies, env: cleanEnv(body.env) });
      return reply({
        ok: true,
        data: {
          token,
          cookies,
          urlFallback: urlSessionsEnabled(),
          received: { cookies: knownCookieNames(req.headers.get("cookie")), customHeader: req.headers.get("x-fleteya-probe") === "1" },
        },
      });
    }

    const handler = Object.hasOwn(actions, name) ? actions[name] : null;
    if (!handler) return fail("Acción desconocida.", 404);

    let user: Ctx["user"];
    if (tokenMode) {
      user = await userFromUrlToken(body.session);
    } else {
      if (!CSRF_EXEMPT.has(name) && !(await verifyCsrfToken(body.csrf))) {
        return fail("No pudimos verificar tu navegador. Recargá la página e intentá de nuevo.", 403, "csrf");
      }
      user = await getSessionUser();
    }

    const input = body.input && typeof body.input === "object" && !Array.isArray(body.input) ? (body.input as Record<string, unknown>) : {};
    const ip =
      (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || (req.headers.get("x-real-ip") ?? "").trim() || "local";

    // En modo sin cookies la sesión nueva (o su cierre) se informa en la respuesta, nunca en una cookie.
    const sessionOut: { token?: string | null } = {};
    const sessionIn = body.session;
    const ctx: Ctx = {
      user,
      ip,
      https,
      startSession: async (userId) => {
        if (tokenMode) sessionOut.token = await createUrlSession(userId);
        else await createSession(userId, https);
      },
      endSession: async () => {
        if (tokenMode) {
          await destroyUrlSession(sessionIn);
          sessionOut.token = null;
        } else {
          await destroySession(https);
        }
      },
    };
    const data = await handler(input, ctx);
    return reply({ ok: true, data: data ?? {}, ...("token" in sessionOut ? { session: sessionOut.token } : {}) });
  } catch (e) {
    if (e instanceof ActionError) return fail(e.message, e.status);
    console.error(`[FleteYa] Error en acción ${name}:`, e);
    return fail("Ocurrió un error inesperado. Intentá de nuevo en unos segundos.", 500);
  }
}
