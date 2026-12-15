import type { SessionUser } from "./auth";

/** Error controlado: su mensaje se muestra tal cual al usuario. */
export class ActionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type Input = Record<string, unknown>;
export type Ctx = {
  user: SessionUser | null;
  ip: string;
  /** El navegador informó que está usando HTTPS (define los atributos de las cookies). */
  https: boolean;
  /** Inicia la sesión del usuario con el transporte del pedido actual (cookie, o token si no hay cookies). */
  startSession: (userId: number) => Promise<void>;
  /** Cierra la sesión del pedido actual. */
  endSession: () => Promise<void>;
};
export type Handler = (input: Input, ctx: Ctx) => Promise<unknown>;
type AuthedFn = (input: Input, user: SessionUser, ctx: Ctx) => Promise<unknown>;

function authed(fn: AuthedFn, check?: (u: SessionUser) => boolean): Handler {
  return async (input, ctx) => {
    if (!ctx.user) throw new ActionError("Tu sesión venció. Volvé a ingresar.", 401);
    if (check && !check(ctx.user)) throw new ActionError("No tenés permiso para realizar esta acción.", 403);
    return fn(input, ctx.user, ctx);
  };
}

export const asUser = (fn: AuthedFn) => authed(fn);
export const asCustomer = (fn: AuthedFn) => authed(fn, (u) => u.isCustomer);
export const asDriver = (fn: AuthedFn) => authed(fn, (u) => u.isDriver);
export const asApprovedDriver = (fn: AuthedFn) => authed(fn, (u) => u.isDriver && u.driverStatus === "approved");
export const asAdmin = (fn: AuthedFn) => authed(fn, (u) => u.role === "admin");

// Límite de intentos en memoria (por proceso). Suficiente para frenar fuerza bruta básica.
const buckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    if (buckets.size > 5000) buckets.clear();
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  b.count += 1;
  if (b.count > max) {
    const min = Math.max(1, Math.ceil((b.resetAt - now) / 60_000));
    throw new ActionError(`Demasiados intentos. Esperá ${min} min y volvé a probar.`, 429);
  }
}

/**
 * Protección contra fuerza bruta de contraseñas: solo cuentan los intentos FALLIDOS y el contador se limpia
 * cuando la contraseña es correcta. Así, ingresar y salir muchas veces nunca bloquea a una cuenta legítima.
 */
export function failGuard(key: string, max: number, windowMs: number) {
  const k = `fail:${key}`;
  return {
    check() {
      const now = Date.now();
      const b = buckets.get(k);
      if (b && b.resetAt >= now && b.count >= max) {
        const min = Math.max(1, Math.ceil((b.resetAt - now) / 60_000));
        throw new ActionError(`Demasiados intentos fallidos. Esperá ${min} min y volvé a probar.`, 429);
      }
    },
    fail() {
      const now = Date.now();
      const b = buckets.get(k);
      if (!b || b.resetAt < now) {
        if (buckets.size > 5000) buckets.clear();
        buckets.set(k, { count: 1, resetAt: now + windowMs });
      } else {
        b.count += 1;
      }
    },
    clear() {
      buckets.delete(k);
    },
  };
}

/** Si el proxy no informa la IP, el contador se comparte entre todos: se usa un tope más amplio. */
export const sharedLimit = (ctx: Ctx, n: number) => (ctx.ip === "local" ? n * 6 : n);
