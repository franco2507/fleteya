"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";

/**
 * Cuando FleteYa se muestra embebida dentro de otra página (una vista previa), ofrece abrirla en una pestaña
 * propia y muestra la dirección real que está usando el navegador. Fuera de una vista embebida no muestra nada.
 * - "Abrir" usa la dirección actual: en modo sin cookies incluye la sesión, así no hay que volver a ingresar.
 * - La dirección para copiar NO incluye la sesión, de modo que se puede compartir sin riesgo.
 */
export function OpenInTab({ className = "" }: { className?: string }) {
  const [info, setInfo] = useState<{ open: string; share: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let embedded = false;
    try {
      embedded = window.self !== window.top;
    } catch {
      embedded = true;
    }
    if (embedded) setInfo({ open: window.location.href, share: `${window.location.origin}/ingresar` });
  }, []);

  if (!info) return null;

  function copy() {
    const select = () => field.current?.select();
    if (!navigator.clipboard) return select();
    navigator.clipboard.writeText(info!.share).then(() => setCopied(true), select);
  }

  return (
    <div data-testid="open-in-tab" className={`rounded-2xl bg-navy/5 p-4 text-left text-sm ${className}`}>
      <p className="font-bold">Estás viendo FleteYa dentro de una vista previa</p>
      <p className="mt-0.5 text-navy/65">Podés abrirla en una pestaña propia de tu navegador.</p>
      <a
        href={info.open}
        target="_blank"
        rel="noopener"
        className="btn btn-navy btn-sm mt-3"
        onClick={(e) => {
          e.currentTarget.href = window.location.href;
        }}
      >
        Abrir en una pestaña nueva <ExternalLink size={14} />
      </a>
      <p className="mt-3 text-xs text-navy/60">Dirección para copiar o compartir (no incluye tu sesión):</p>
      <div className="mt-1 flex gap-2">
        <input
          ref={field}
          readOnly
          value={info.share}
          aria-label="Dirección de FleteYa"
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs text-navy"
        />
        <button type="button" className="btn btn-outline btn-sm" onClick={copy}>
          {copied ? "Copiada" : "Copiar"}
        </button>
      </div>
      <p className="mt-2 text-xs text-navy/55">Es la dirección de la vista previa: puede cambiar cuando el entorno se reinicia.</p>
    </div>
  );
}
