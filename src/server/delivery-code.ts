import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { platformSettings, shipments } from "@/db/schema";
import { ACTIVE_STATUSES } from "@/lib/domain";
import type { DB } from "./notify";

const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60_000;
export const CODE_FORMAT = /^\d{6}$/;

type ShipmentCodeFields = {
  id: number;
  deliveryCodeSalt: string | null;
  deliveryCodeAttempts: number;
  deliveryCodeLockedUntil: Date | null;
};

/** An environment secret takes precedence; otherwise a private, persistent key is generated once. */
async function codeKey(tx: DB) {
  const env = process.env.DELIVERY_CODE_SECRET?.trim();
  if (env) return createHash("sha256").update(env).digest();
  await tx.insert(platformSettings).values({ id: 1 }).onConflictDoNothing();
  const [row] = await tx.select({ key: platformSettings.deliveryCodeKey }).from(platformSettings).where(eq(platformSettings.id, 1)).for("update");
  if (row?.key) return Buffer.from(row.key, "hex");
  const key = randomBytes(32);
  await tx.update(platformSettings).set({ deliveryCodeKey: key.toString("hex") }).where(eq(platformSettings.id, 1));
  return key;
}

/** The PIN is derived from a per-shipment salt; neither plaintext nor a reversible code is stored. */
function derive(key: Buffer, shipmentId: number, salt: string) {
  const hash = createHmac("sha256", key).update(`fleteya-delivery:${shipmentId}:${salt}`).digest();
  return String(100000 + (hash.readUInt32BE(0) % 900000));
}

export async function ensureDeliveryCode(tx: DB, s: ShipmentCodeFields) {
  if (s.deliveryCodeSalt) return s.deliveryCodeSalt;
  const salt = randomBytes(24).toString("hex");
  await tx.update(shipments).set({ deliveryCodeSalt: salt }).where(eq(shipments.id, s.id));
  return salt;
}

/** Only the owner may retrieve the PIN. Also backfills active shipments created before this feature. */
export async function customerDeliveryCode(shipmentId: number, customerId: number): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s || s.customerId !== customerId || !s.driverId || !ACTIVE_STATUSES.includes(s.status)) return null;
    const salt = await ensureDeliveryCode(tx, s);
    return derive(await codeKey(tx), s.id, salt);
  });
}

/** Atomic failure counter; returning an error (instead of throwing) lets the caller commit failed attempts. */
export async function checkDeliveryCode(tx: DB, s: ShipmentCodeFields, value: unknown): Promise<{ error: string; status: number } | null> {
  if (typeof value !== "string" || !CODE_FORMAT.test(value)) return { error: "Ingresá el código de entrega de 6 dígitos que te da el cliente.", status: 400 };
  const now = new Date();
  if (s.deliveryCodeLockedUntil && s.deliveryCodeLockedUntil.getTime() > now.getTime()) {
    const min = Math.max(1, Math.ceil((s.deliveryCodeLockedUntil.getTime() - now.getTime()) / 60_000));
    return { error: `Demasiados intentos. Volvé a intentarlo en ${min} min.`, status: 429 };
  }
  const attempts = s.deliveryCodeLockedUntil ? 0 : s.deliveryCodeAttempts;
  const salt = await ensureDeliveryCode(tx, s);
  const expected = derive(await codeKey(tx), s.id, salt);
  if (timingSafeEqual(Buffer.from(expected), Buffer.from(value))) {
    await tx.update(shipments).set({ deliveryCodeAttempts: 0, deliveryCodeLockedUntil: null }).where(eq(shipments.id, s.id));
    return null;
  }
  const count = attempts + 1;
  const locked = count >= MAX_ATTEMPTS;
  await tx.update(shipments).set({ deliveryCodeAttempts: count, deliveryCodeLockedUntil: locked ? new Date(now.getTime() + LOCK_MS) : null }).where(eq(shipments.id, s.id));
  return locked
    ? { error: "Demasiados intentos. Esperá 5 minutos antes de volver a intentarlo.", status: 429 }
    : { error: `Código incorrecto. Te quedan ${MAX_ATTEMPTS - count} intento${MAX_ATTEMPTS - count === 1 ? "" : "s"}. Pedile al cliente que lo revise.`, status: 400 };
}
