import { getRequestUser } from "@/server/auth";
import { subscribeLive, type LiveEvent } from "@/server/realtime";

export const dynamic = "force-dynamic";

/**
 * Canal de actualizaciones en tiempo real para la sesión actual (Server-Sent Events).
 * Cada conexión recibe únicamente los avisos de su propio usuario. Si se corta, el navegador reconecta solo
 * y, mientras tanto, las pantallas siguen actualizándose por sondeo.
 */
export async function GET(req: Request) {
  const user = await getRequestUser(req);
  if (!user) return new Response("No autorizado", { status: 401 });

  const encoder = new TextEncoder();
  let close = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const write = (chunk: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          open = false;
        }
      };
      const send = (event: string, data: unknown) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      // Al reconectar, el navegador espera 3 segundos.
      write("retry: 3000\n\n");
      send("ready", { user: user.id, at: Date.now() });

      const unsubscribe = subscribeLive((event: LiveEvent) => {
        if (event.u === user.id) send("fy", { type: "update", shipmentId: event.s ?? null });
      });
      // Comentario periódico para que la conexión no se cierre por inactividad.
      const ping = setInterval(() => write(": ping\n\n"), 20_000);
      // Las conexiones se renuevan cada 5 minutos desde el navegador.
      const timer = setTimeout(() => {
        send("bye", { reason: "renew" });
        stop();
      }, 5 * 60_000);

      close = () => {
        clearInterval(ping);
        clearTimeout(timer);
        unsubscribe();
        open = false;
        try {
          controller.close();
        } catch {
          /* ya estaba cerrado */
        }
      };
      const stop = () => close();
      req.signal.addEventListener("abort", stop, { once: true });
    },
    cancel() {
      close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
