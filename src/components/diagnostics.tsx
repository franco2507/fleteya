"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Info, X } from "lucide-react";
import { diagnose, sessionDiagnosis, type Cause, type Diagnosis } from "@/lib/client-api";
import { Spinner, softRefreshWorks } from "./client";

export const CAUSE_TEXT: Record<Cause, string> = {
  ok: "Las cookies funcionan correctamente en este navegador y por esta conexión.",
  browser:
    "Este navegador no acepta cookies en este contexto. Es lo habitual cuando la app se muestra embebida dentro de otra página (una vista previa) y el navegador bloquea las cookies de terceros.",
  "proxy-set-cookie":
    "El servidor envía la cookie de sesión, pero no llega al navegador: la conexión intermedia (el proxy de la vista previa) descarta el encabezado Set-Cookie.",
  "proxy-cookie":
    "El navegador guarda la cookie de sesión, pero no vuelve al servidor: la conexión intermedia (el proxy de la vista previa) descarta el encabezado Cookie.",
  "proxy-both":
    "Las cookies no pasan en ninguna de las dos direcciones: la conexión intermedia (el proxy de la vista previa) descarta los encabezados Set-Cookie y Cookie.",
};

/** Aviso breve en los formularios de acceso cuando la sesión va a funcionar sin cookies. */
export function TransportNote() {
  const [info, setInfo] = useState<Diagnosis | null>(null);
  useEffect(() => {
    let off = false;
    sessionDiagnosis()
      .then((d) => !off && setInfo(d))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  if (!info || info.transport !== "token") return null;
  return (
    <p role="note" className="rounded-xl bg-navy/5 px-3.5 py-2.5 text-xs leading-relaxed text-navy/70">
      <strong className="text-navy">Modo sin cookies activo.</strong> Acá las cookies no se conservan, así que FleteYa mantiene tu sesión
      con un token seguro. Podés ingresar normalmente.{" "}
      <Link href="/diagnostico" className="font-semibold underline decoration-lime decoration-2 underline-offset-2">
        Ver diagnóstico
      </Link>
    </p>
  );
}

type Row = { label: string; ok: boolean; note?: string; info?: boolean };

/** Diagnóstico completo de la conexión, ejecutado en este navegador. */
export function ConnectionDiagnostics() {
  const [d, setD] = useState<(Diagnosis & { softRefresh: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState(0);

  useEffect(() => {
    let off = false;
    Promise.all([diagnose(true), softRefreshWorks()])
      .then(([x, softRefresh]) => !off && setD({ ...x, softRefresh }))
      .catch((e) => !off && setError(e instanceof Error ? e.message : "No pudimos completar el diagnóstico."));
    return () => {
      off = true;
    };
  }, [run]);

  if (error) {
    return (
      <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
        {error}
      </p>
    );
  }
  if (!d) {
    return (
      <p className="flex items-center gap-2 text-sm text-navy/60">
        <Spinner /> Probando la conexión…
      </p>
    );
  }

  const rows: Row[] = [
    { label: "Conexión segura (HTTPS)", ok: d.https, info: true },
    {
      label: "La app está abierta en su propia pestaña",
      ok: !d.embedded,
      info: true,
      note: d.embedded ? "Está embebida dentro de otra página (vista previa)." : undefined,
    },
    { label: "El navegador acepta cookies creadas por la página", ok: d.jsCookie },
    { label: "La cookie que envía el servidor llega al navegador", ok: d.serverCookieVisible },
    { label: "Las cookies vuelven al servidor", ok: d.cookiesReturn },
    { label: "Los encabezados personalizados llegan al servidor", ok: d.customHeaders === true, info: true, note: "FleteYa no los necesita." },
    { label: "Actualización de datos sin recargar la página", ok: d.softRefresh, info: true, note: d.softRefresh ? undefined : "Las pantallas se actualizan recargando." },
    { label: "Almacenamiento local del navegador", ok: d.storage, info: true },
  ];
  const cookieMode = d.transport === "cookie";

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl p-4 text-sm ${d.cause === "ok" ? "bg-lime/50" : cookieMode ? "bg-red-50 text-red-800" : "bg-navy text-white"}`} role="status">
        <p className="font-bold">{d.cause === "ok" ? "Todo en orden" : cookieMode ? "Las cookies no funcionan y el modo sin cookies está deshabilitado" : "Las cookies no funcionan acá, pero podés ingresar igual"}</p>
        <p className="mt-1 opacity-90">{CAUSE_TEXT[d.cause]}</p>
        <p className="mt-2 font-semibold" data-testid="session-mode">
          Modo de sesión en uso: {cookieMode ? "cookie segura (httpOnly)" : "sin cookies (token de sesión)"}
        </p>
      </div>
      <ul className="divide-y divide-navy/6 rounded-2xl border border-navy/10">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start gap-3 px-3.5 py-2.5 text-sm">
            <span
              className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${r.ok ? "bg-lime text-navy" : r.info ? "bg-navy/10 text-navy/60" : "bg-red-100 text-red-700"}`}
              aria-label={r.ok ? "Sí" : "No"}
            >
              {r.ok ? <Check size={13} strokeWidth={3} /> : r.info ? <Info size={13} /> : <X size={13} strokeWidth={3} />}
            </span>
            <span>
              <span className="font-medium">{r.label}</span>
              <span className="text-navy/55"> · {r.ok ? "sí" : "no"}</span>
              {r.note ? <span className="block text-xs text-navy/55">{r.note}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => (setD(null), setRun((n) => n + 1))}>
          Volver a probar
        </button>
        <Link href="/ingresar" className="btn btn-navy btn-sm">
          Ir a ingresar
        </Link>
      </div>
    </div>
  );
}
