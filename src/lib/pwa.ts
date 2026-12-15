// Instalación de FleteYa como app en el teléfono: captura el aviso de instalación del navegador y registra el
// service worker (pantalla sin conexión y base para notificaciones push).

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    /** Aviso de instalación capturado por el script del layout raíz antes de que cargue la app. */
    __fyInstall?: Event | null;
  }
}

let deferred: InstallEvent | null = null;
let installed = false;
let started = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/** La app se muestra dentro de otra página (por ejemplo, una vista previa). Desde ahí no se puede instalar. */
export function isEmbedded() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** La app ya se abrió instalada: a pantalla completa, sin las barras del navegador. */
export function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export const isMobileDevice = () => isIos() || /Android/i.test(navigator.userAgent);

export function startPwa() {
  if (started || typeof window === "undefined") return;
  started = true;
  if (window.__fyInstall) deferred = window.__fyInstall as InstallEvent;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // se ofrece con nuestro propio botón
    deferred = e as InstallEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    notify();
  });
  // Solo en la pestaña propia: dentro de una vista embebida no se registra nada.
  if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator && window.isSecureContext && !isEmbedded()) {
    const register = () => void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }
}

export function subscribeInstall(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const installState = () => ({ canPrompt: deferred !== null, installed });

/** Muestra el cuadro de instalación del navegador. El aviso solo se puede usar una vez. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferred;
  if (!event) return "unavailable";
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "accepted") installed = true;
  notify();
  return outcome;
}
