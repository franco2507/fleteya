"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { installState, isEmbedded, isIos, isMobileDevice, isStandalone, promptInstall, startPwa, subscribeInstall } from "@/lib/pwa";

/** Activa la instalación como app y el service worker. Se monta una sola vez, en el layout raíz. */
export function PwaSetup() {
  useEffect(() => {
    startPwa();
  }, []);
  return null;
}

type View = "hidden" | "prompt" | "ios" | "manual" | "done";

/**
 * Invita a instalar FleteYa en el teléfono. No aparece si la app ya está instalada, si se muestra embebida
 * dentro de otra página, ni en computadoras donde el navegador no ofrece instalación.
 * - Android / Chrome: botón que abre el cuadro de instalación del navegador.
 * - iPhone: no existe ese cuadro; se indica el paso manual ("Agregar a inicio").
 */
export function InstallApp({ className = "" }: { className?: string }) {
  const [view, setView] = useState<View>("hidden");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    startPwa();
    const compute = () => {
      if (isEmbedded() || isStandalone()) return setView("hidden");
      const s = installState();
      setView(s.installed ? "done" : s.canPrompt ? "prompt" : isIos() ? "ios" : isMobileDevice() ? "manual" : "hidden");
    };
    compute();
    const off = subscribeInstall(compute);
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener("change", compute);
    return () => {
      off();
      mq.removeEventListener("change", compute);
    };
  }, []);

  if (view === "hidden") return null;

  return (
    <div data-testid="install-app" data-view={view} className={`rounded-2xl bg-navy p-4 text-left text-sm text-white ${className}`}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lime text-navy">
          <Smartphone size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{view === "done" ? "FleteYa quedó instalada" : "Instalá FleteYa en tu celular"}</p>
          <p className="mt-0.5 text-white/70">
            {view === "done"
              ? "Buscá el ícono de FleteYa en la pantalla de inicio de tu teléfono."
              : view === "prompt"
                ? "Se abre a pantalla completa y con su propio ícono, como cualquier app."
                : view === "ios"
                  ? "Tocá el botón Compartir del navegador y elegí «Agregar a inicio»."
                  : "Abrí el menú del navegador (⋮) y elegí «Instalar app» o «Agregar a pantalla de inicio»."}
          </p>
        </div>
      </div>
      {view === "prompt" ? (
        <button
          type="button"
          className="btn btn-lime mt-3 w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await promptInstall().catch(() => null);
            setBusy(false);
          }}
        >
          Instalar app
        </button>
      ) : null}
    </div>
  );
}
