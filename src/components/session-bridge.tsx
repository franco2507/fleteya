"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { activeUrlToken, recoverSession, sessionDiagnosis, withToken } from "@/lib/client-api";
import { URL_SESSION_PARAM } from "@/lib/session-url";

/** Páginas públicas desde las que se intenta recuperar una sesión sin cookies guardada en el navegador. */
const PUBLIC_PAGES = new Set(["/", "/ingresar", "/registro", "/registro/repartidor"]);

/**
 * Mantiene la sesión cuando la app funciona SIN cookies (ver src/lib/client-api.ts). En modo cookie no hace nada.
 * - Agrega el token de sesión a los enlaces internos y a las imágenes protegidas.
 * - Hace que los clics en enlaces naveguen con el token.
 * - Si la página se cargó sin el token (por ejemplo, al recargar la vista previa), recupera la sesión.
 */
export function SessionBridge() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let scheduled = false;
    const tokenize = () => {
      scheduled = false;
      const token = activeUrlToken();
      if (!token) return;
      const mark = `${URL_SESSION_PARAM}=${token}`;
      for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
        const raw = a.getAttribute("href") ?? "";
        if (!raw.startsWith("//") && !raw.includes(mark)) a.setAttribute("href", withToken(raw));
      }
      for (const img of document.querySelectorAll<HTMLImageElement>('img[src^="/api/files/"]')) {
        const raw = img.getAttribute("src") ?? "";
        if (!raw.includes(mark)) img.setAttribute("src", withToken(raw));
      }
    };
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(tokenize, 0);
    };
    tokenize();
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "src"] });

    const onClick = (e: MouseEvent) => {
      if (!activeUrlToken()) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const raw = a?.getAttribute("href") ?? "";
      if (!a || !raw.startsWith("/") || raw.startsWith("//")) return;
      const href = withToken(raw);
      if (href !== raw) a.setAttribute("href", href);
      // Clics con teclas, en pestaña nueva o a archivos: el navegador sigue el enlace (que ya lleva el token).
      const plain =
        e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && (!a.target || a.target === "_self") && !raw.startsWith("/api/") && !a.hasAttribute("download");
      if (!plain) return;
      e.preventDefault();
      e.stopPropagation();
      router.push(href);
    };
    window.addEventListener("click", onClick, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("click", onClick, true);
    };
  }, [router]);

  useEffect(() => {
    if (!PUBLIC_PAGES.has(pathname)) return;
    let off = false;
    void recoverSession().then((to) => {
      if (to && !off) window.location.replace(to);
      // Sin sesión que recuperar: se comprueba ahora si las cookies van y vuelven, para elegir el modo de sesión
      // antes de que la persona complete el formulario (y dejar registrado el resultado para el diagnóstico).
      else if (!to) void sessionDiagnosis().catch(() => {});
    });
    return () => {
      off = true;
    };
  }, [pathname]);

  return null;
}
