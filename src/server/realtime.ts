import { Client } from "pg";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/*
 * Sincronización en tiempo real entre las apps (cliente, repartidor y administración).
 *
 * Cómo funciona: cuando una acción genera una notificación (nueva cotización, repartidor asignado, paquete
 * retirado, ubicación actualizada, etc.) el servidor publica un aviso en PostgreSQL (`pg_notify`). Si el aviso
 * se publica dentro de una transacción, PostgreSQL lo entrega recién cuando la transacción se confirma: nunca
 * se avisa de un cambio que no quedó guardado. Un único proceso escucha el canal y reenvía los avisos a las
 * conexiones abiertas de cada usuario por SSE (`/api/stream`).
 *
 * El aviso solo lleva el identificador del usuario y, cuando corresponde, el del envío: ningún dato personal.
 * El contenido real lo lee la app autenticada al refrescar la pantalla.
 */

export type LiveEvent = { u?: number; s?: number };
const CHANNEL = "fleteya_live";

/** Publica un aviso. Se usa fuera de una transacción (por ejemplo, al informar una ubicación). */
export async function publishLive(event: LiveEvent) {
  try {
    await db.execute(sql`select pg_notify(${CHANNEL}, ${JSON.stringify(event)})`);
  } catch {
    /* si la base no está disponible, las pantallas siguen actualizándose por sondeo */
  }
}

/** Publica un aviso dentro de una transacción: PostgreSQL lo entrega al confirmarse. */
export async function publishLiveWith(dbx: { execute: typeof db.execute }, event: LiveEvent) {
  try {
    await dbx.execute(sql`select pg_notify(${CHANNEL}, ${JSON.stringify(event)})`);
  } catch {
    /* idem */
  }
}

type Listener = (event: LiveEvent) => void;

const globalForLive = globalThis as typeof globalThis & {
  __fyLiveListeners?: Set<Listener>;
  __fyLiveClient?: Client | null;
  __fyLiveRetry?: ReturnType<typeof setTimeout> | null;
};
const listeners = (globalForLive.__fyLiveListeners ??= new Set<Listener>());

async function listenerClient() {
  if (globalForLive.__fyLiveClient) return;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return;
  const client = new Client({ connectionString });
  try {
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
  } catch (e) {
    console.error("[FleteYa] No se pudo abrir el canal en tiempo real:", e);
    void client.end().catch(() => {});
    return;
  }
  globalForLive.__fyLiveClient = client;
  client.on("notification", (msg) => {
    if (!msg.payload) return;
    let event: LiveEvent;
    try {
      event = JSON.parse(msg.payload) as LiveEvent;
    } catch {
      return;
    }
    for (const fn of listeners) {
      try {
        fn(event);
      } catch {
        /* un oyente con error no afecta a los demás */
      }
    }
  });
  const reconnect = () => {
    if (globalForLive.__fyLiveClient !== client) return;
    globalForLive.__fyLiveClient = null;
    if (listeners.size === 0 || globalForLive.__fyLiveRetry) return;
    globalForLive.__fyLiveRetry = setTimeout(() => {
      globalForLive.__fyLiveRetry = null;
      void listenerClient();
    }, 2000);
  };
  client.on("error", reconnect);
  client.on("end", reconnect);
}

/** Suscribe una conexión abierta (SSE). Devuelve la función para darla de baja. */
export function subscribeLive(fn: Listener) {
  listeners.add(fn);
  void listenerClient();
  return () => {
    listeners.delete(fn);
    const client = globalForLive.__fyLiveClient;
    if (listeners.size === 0 && client) {
      globalForLive.__fyLiveClient = null;
      void client.end().catch(() => {});
    }
  };
}

/** Cantidad de conexiones en tiempo real abiertas (para el diagnóstico). */
export const liveConnections = () => listeners.size;
