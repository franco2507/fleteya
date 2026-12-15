"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { withToken } from "@/lib/client-api";
import { editingSomething, softRefreshWorks } from "./client";

/**
 * Sincronización en tiempo real: escucha el canal del servidor y actualiza la pantalla cuando otro usuario
 * hace algo que la afecta (nueva cotización, repartidor asignado, cambio de estado, ubicación del repartidor,
 * etc.). No cambia el diseño: solo refresca los datos.
 *
 * Si el navegador o la conexión no permiten actualizar sin recargar la página, recarga con moderación y nunca
 * mientras hay un formulario o un cuadro de confirmación abierto. Si el canal no está disponible, no pasa nada:
 * las pantallas siguen actualizándose por sondeo (LiveRefresh).
 */
export function LiveUpdates() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "live" | "poll">("idle");

  useEffect(() => {
    if (typeof window === "undefined" || !("EventSource" in window)) return;
    let source: EventSource | null = null;
    let pending: ReturnType<typeof setTimeout> | null = null;
    let soft: boolean | null = null;
    let lastReload = 0;
    let closed = false;

    void softRefreshWorks().then((ok) => {
      soft = ok;
    });

    const refresh = () => {
      if (pending || closed) return;
      pending = setTimeout(() => {
        pending = null;
        if (closed) return;
        if (soft !== false) return router.refresh();
        if (Date.now() - lastReload < 10_000 || editingSomething()) return;
        lastReload = Date.now();
        window.location.reload();
      }, 200);
    };

    const connect = () => {
      if (closed) return;
      source = new EventSource(withToken("/api/stream"));
      source.addEventListener("ready", () => setState("live"));
      source.addEventListener("fy", refresh);
      source.onerror = () => {
        setState("poll");
        // EventSource reintenta solo; si el navegador no lo hace, se reconecta acá.
        if (source && source.readyState === EventSource.CLOSED && !closed) {
          source.close();
          setTimeout(connect, 5000);
        }
      };
    };
    connect();

    return () => {
      closed = true;
      if (pending) clearTimeout(pending);
      source?.close();
    };
  }, [router]);

  // El estado se expone solo para diagnóstico; no se muestra nada.
  void state;
  return null;
}
