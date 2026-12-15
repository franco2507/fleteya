import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { CreditCard, ShieldCheck, Wallet, ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { payments, shipments, users } from "@/db/schema";
import { shipmentCode } from "@/lib/domain";
import { money } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { applyPaymentUpdate } from "@/server/mercadopago";

export const dynamic = "force-dynamic";

export default async function SandboxCheckoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const paymentId = Number((await params).id);
  if (!Number.isInteger(paymentId) || paymentId <= 0) notFound();

  const [pay] = await db
    .select({
      payment: payments,
      shipment: shipments,
      customer: users,
    })
    .from(payments)
    .innerJoin(shipments, eq(shipments.id, payments.shipmentId))
    .innerJoin(users, eq(users.id, payments.customerId))
    .where(eq(payments.id, paymentId))
    .limit(1);

  if (!pay) notFound();
  if (pay.payment.customerId !== user.id && user.role !== "admin") {
    notFound();
  }

  const { payment, shipment, customer } = pay;
  const code = shipmentCode(shipment.id);

  async function handleSimulatedPayment(formData: FormData) {
    "use server";
    const status = (formData.get("simulated_status") as string) || "approved";
    const simPaymentId = `sim_${Date.now()}`;

    await applyPaymentUpdate({
      paymentId: payment.id,
      shipmentId: shipment.id,
      status: status as any,
      externalPaymentId: simPaymentId,
      paymentMethodId: "sandbox_mastercard",
      paymentTypeId: "credit_card",
      payerEmail: customer.email,
      processingFee: 0,
      eventType: `sandbox.${status}`,
      externalEventId: `evt_${simPaymentId}`,
      verified: true,
    });

    const returnUrl =
      status === "approved"
        ? `/cliente/envios/${shipment.id}?payment=success`
        : status === "rejected"
          ? `/cliente/envios/${shipment.id}?payment=failure`
          : `/cliente/envios/${shipment.id}?payment=pending`;

    redirect(returnUrl);
  }

  return (
    <div className="min-h-dvh bg-slate-50 text-navy p-4 flex items-center justify-center">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-lift border border-navy/10 space-y-6">
        {/* Encabezado Mercado Pago Checkout Pro */}
        <div className="flex items-center justify-between border-b border-navy/10 pb-4">
          <div className="flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#009EE3] text-white font-bold">
              MP
            </span>
            <div>
              <p className="font-bold text-base leading-tight">Mercado Pago</p>
              <p className="text-xs text-navy/60">Checkout Pro · Sandbox de Pruebas</p>
            </div>
          </div>
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#009EE3]">
            Modo Seguro
          </span>
        </div>

        {/* Detalle de compra */}
        <div className="rounded-2xl bg-cream p-4 space-y-2">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs uppercase tracking-wider text-navy/50 font-bold">Concepto</p>
              <p className="font-bold text-sm">Envío FleteYa {code}</p>
              <p className="text-xs text-navy/60">{shipment.originAddress} → {shipment.destAddress}</p>
            </div>
            <p className="font-display text-2xl font-extrabold text-navy">
              {money(payment.amount)}
            </p>
          </div>
          <div className="border-t border-navy/10 pt-2 flex justify-between text-xs text-navy/60">
            <span>Comprador:</span>
            <span className="font-semibold text-navy">{customer.fullName} ({customer.email})</span>
          </div>
        </div>

        {/* Selección de medios de pago simulados */}
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-wider text-navy/50 font-bold">Medio de pago</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border-2 border-[#009EE3] bg-blue-50/50 p-3 flex items-center gap-2 font-semibold">
              <CreditCard size={18} className="text-[#009EE3]" /> Tarjeta de Crédito
            </div>
            <div className="rounded-xl border border-navy/10 p-3 flex items-center gap-2 text-navy/70">
              <Wallet size={18} /> Dinero en Cuenta MP
            </div>
          </div>
        </div>

        {/* Botones de simulación de resultado para pruebas completas */}
        <div className="space-y-2 pt-2 border-t border-navy/10">
          <p className="text-xs text-navy/60 text-center mb-3">
            Simulador de Sandbox: Seleccioná el resultado que querés comprobar en el sistema:
          </p>

          <form action={handleSimulatedPayment}>
            <input type="hidden" name="simulated_status" value="approved" />
            <button
              type="submit"
              className="btn btn-lg w-full bg-[#009EE3] hover:bg-[#0089c7] text-white font-bold shadow-md"
            >
              <ShieldCheck size={20} /> Simular Pago Aprobado ({money(payment.amount)})
            </button>
          </form>

          <form action={handleSimulatedPayment}>
            <input type="hidden" name="simulated_status" value="in_process" />
            <button
              type="submit"
              className="btn btn-sm w-full bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold"
            >
              Simular Pago En Proceso
            </button>
          </form>

          <form action={handleSimulatedPayment}>
            <input type="hidden" name="simulated_status" value="rejected" />
            <button
              type="submit"
              className="btn btn-sm w-full bg-red-50 hover:bg-red-100 text-red-700 font-semibold"
            >
              Simular Pago Rechazado
            </button>
          </form>

          <a
            href={`/cliente/envios/${shipment.id}`}
            className="btn btn-ghost btn-sm w-full mt-2 text-navy/60"
          >
            <ArrowLeft size={16} /> Cancelar y volver al envío
          </a>
        </div>
      </div>
    </div>
  );
}
