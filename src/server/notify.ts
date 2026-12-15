import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, users } from "@/db/schema";
import { publishLiveWith } from "./realtime";

/** Conexión normal o transacción en curso. */
export type DB = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export type Notice = { type: string; title: string; body: string; link?: string | null };

/**
 * Punto de integración para notificaciones push.
 * Para activarlas: generar claves VAPID, registrar un service worker que guarde la suscripción en
 * `push_subscriptions` y enviar aquí con la librería `web-push`. Sin claves configuradas no hace nada.
 */
async function dispatchPush(userIds: number[], n: Notice) {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;
  void userIds;
  void n;
}

export async function notify(dbx: DB, userIds: number | number[], n: Notice) {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])];
  if (ids.length === 0) return;
  await dbx.insert(notifications).values(
    ids.map((userId) => ({ userId, type: n.type, title: n.title, body: n.body, link: n.link ?? null })),
  );
  // Aviso en tiempo real: se entrega cuando la transacción se confirma.
  for (const userId of ids) await publishLiveWith(dbx, { u: userId });
  void dispatchPush(ids, n).catch(() => {});
}

export async function adminIds(dbx: DB) {
  const rows = await dbx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active")));
  return rows.map((r) => r.id);
}

export async function notifyAdmins(dbx: DB, n: Notice) {
  await notify(dbx, await adminIds(dbx), n);
}
