"use client";

import { useState } from "react";
import { CheckCircle2, AlertCircle, Clock, CreditCard, ExternalLink } from "lucide-react";
import { money } from "@/lib/format";
import type { PaymentStatus } from "@/lib/domain";
import { Spinner, useAction, ErrorNote } from "./client";

export function PaymentCard({
  shipmentId,
  amount,
  status,
  externalPaymentId,
  isSandbox,
}: {
  shipmentId: number;
  amount: number;
  status: PaymentStatus;
  externalPaymentId?: string | null;
  isSandbox?: boolean;
}) {
  const { run, pending, error } = useAction();
  const [redirecting, setRedirecting] = useState(false);

  async function handlePay() {
    setRedirecting(true);
    const res = await run<{
      initPoint: string;
      sandboxInitPoint: string;
      mode: "live" | "sandbox";
      status: string;
      alreadyApproved?: boolean;
    }>("client.createPaymentPreference", { shipmentId });

    if (res?.alreadyApproved) {
      window.location.reload();
      return;
    }

    if (res?.initPoint) {
      // Redirigir a Mercado Pago Checkout Pro (o Sandbox si no hay access token configurado)
      window.location.href = res.initPoint;
    } else {
      setRedirecting(false);
    }
  }

  // Pago ya aprobado: mostrar tarjeta de confirmación
  if (status === "approved") {
    return (
      <section className="card bg-lime/20 border-lime/50">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-lime text-navy">
            <CheckCircle2 size={22} className="stroke-[2.5]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-base text-navy">Pago verificado con Mercado Pago</p>
            <p className="text-xs text-navy/70">
              Acreditado por {money(amount)} ARS
              {externalPaymentId ? ` · Transacción: ${externalPaymentId}` : ""}
            </p>
          </div>
        </div>
      </section>
    );
  }

  // Pago en proceso
  if (status === "in_process") {
    return (
      <section className="card bg-amber-50 border-amber-200">
        <div className="flex items-start gap-3 text-amber-900">
          <Clock size={20} className="shrink-0 mt-0.5 text-amber-600" />
          <div className="flex-1 text-sm">
            <p className="font-bold">Pago en proceso de acreditación</p>
            <p className="mt-0.5 text-xs text-amber-800">
              Mercado Pago está procesando el cobro de {money(amount)}. En cuanto se confirme, tu repartidor
              quedará habilitado automáticamente.
            </p>
          </div>
        </div>
      </section>
    );
  }

  // Pago pendiente o rechazado: botón de pago
  const isRejected = status === "rejected";

  return (
    <section className="card-navy fy-route-bg space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow text-lime">Pago del servicio</p>
          <h3 className="mt-1 text-xl font-bold">
            {isRejected ? "Pago no completado" : "Aboná tu envío de forma segura"}
          </h3>
          <p className="mt-1 text-xs text-white/70">
            {isRejected
              ? "El intento de pago anterior fue rechazado. Podés reintentar ahora con Mercado Pago."
              : "Tu repartidor comenzará el viaje hacia el retiro una vez confirmado el pago."}
          </p>
        </div>
        <div className="text-right shrink-0">
          <span className="block text-xs uppercase tracking-wider text-white/50 font-bold">Total</span>
          <span className="font-display text-2xl font-extrabold text-lime">{money(amount)}</span>
        </div>
      </div>

      <ErrorNote>{error}</ErrorNote>

      <button
        type="button"
        onClick={handlePay}
        disabled={pending || redirecting}
        className="btn btn-lime btn-lg w-full flex items-center justify-center gap-2 shadow-lift font-bold"
      >
        {pending || redirecting ? (
          <>
            <Spinner /> Conectando con Mercado Pago…
          </>
        ) : (
          <>
            <CreditCard size={20} /> Pagar {money(amount)} con Mercado Pago <ExternalLink size={16} />
          </>
        )}
      </button>

      <div className="flex items-center justify-between text-[11px] text-white/60 pt-1 border-t border-white/10">
        <span>Acepta tarjetas de crédito, débito y dinero en cuenta</span>
        <span className="font-semibold text-white/80">Checkout Pro Seguro</span>
      </div>
    </section>
  );
}

export function PaymentResultBanner({ result }: { result: string | null }) {
  if (!result) return null;

  if (result === "success") {
    return (
      <div className="rounded-2xl bg-lime/40 border border-lime p-4 flex items-center gap-3 text-sm font-semibold text-navy">
        <CheckCircle2 size={20} className="text-navy shrink-0" />
        <span>¡Gracias! Tu pago fue procesado. El repartidor ya puede comenzar el retiro.</span>
      </div>
    );
  }

  if (result === "pending") {
    return (
      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-center gap-3 text-sm font-semibold text-amber-900">
        <Clock size={20} className="text-amber-700 shrink-0" />
        <span>Tu pago está en proceso de verificación por Mercado Pago. Te notificaremos al confirmarse.</span>
      </div>
    );
  }

  if (result === "failure") {
    return (
      <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center gap-3 text-sm font-semibold text-red-800">
        <AlertCircle size={20} className="text-red-700 shrink-0" />
        <span>El pago no pudo completarse. Podés reintentar con otro medio de pago a continuación.</span>
      </div>
    );
  }

  return null;
}
