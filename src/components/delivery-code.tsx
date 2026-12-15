"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, MessageCircle } from "lucide-react";

/** Only the customer receives this component with the plaintext code. */
export function DeliveryCode({ code, phone, shipmentCode }: { code: string; phone: string; shipmentCode: string }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = phone.replace(/\D/g, "").replace(/^0/, "");
  const wa = digits.startsWith("54") ? digits : `549${digits}`;
  const message = `FleteYa · Código de entrega del envío ${shipmentCode}: ${code}. Compartilo con el repartidor solo al recibir el paquete.`;
  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setError(null);
    } catch {
      setError("No se pudo copiar. Podés seleccionar el código y compartirlo manualmente.");
    }
  }
  return (
    <section className="card border-navy/10" aria-label="Código de entrega">
      <div className="flex items-center gap-2"><KeyRound size={19} /><h2 className="text-lg font-bold">Código de entrega</h2></div>
      <p className="mt-2 text-sm text-navy/65">Compartilo con quien recibe. El repartidor debe ingresarlo para confirmar la entrega; no lo des antes de recibir el paquete.</p>
      <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-navy p-4 text-white">
        <p className="select-all font-mono text-3xl font-extrabold tracking-[0.2em] text-lime" aria-label={`Código: ${code}`}>{code}</p>
        <button type="button" className="btn btn-sm bg-white/10 text-white hover:bg-white/20" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copiado" : "Copiar"}</button>
      </div>
      <a href={`https://wa.me/${wa}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline mt-3 w-full"><MessageCircle size={17} /> Compartir con quien recibe</a>
      {error ? <p className="mt-2 text-xs text-navy/60" role="status">{error}</p> : null}
    </section>
  );
}
