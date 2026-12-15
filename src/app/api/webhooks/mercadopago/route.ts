import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { payments, shipments } from "@/db/schema";
import {
  applyPaymentUpdate,
  getMpConfig,
  verifyMpWebhookSignature,
  verifyPaymentWithMercadoPago,
} from "@/server/mercadopago";
import type { PaymentStatus } from "@/lib/domain";

export const dynamic = "force-dynamic";

export async function GET() {
  const config = getMpConfig();
  return NextResponse.json({
    status: "ok",
    service: "FleteYa Mercado Pago Webhook",
    configured: config.configured,
    sandbox: config.sandbox,
    signatureVerification: config.hasWebhookSecret ? "enforced" : "optional_secret_missing",
  });
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const xSignature = req.headers.get("x-signature");
  const xRequestId = req.headers.get("x-request-id");

  let rawBodyText = "";
  let body: any = {};
  try {
    rawBodyText = await req.text();
    body = rawBodyText ? JSON.parse(rawBodyText) : {};
  } catch (err) {
    return NextResponse.json({ ok: false, error: "Cuerpo de solicitud inválido" }, { status: 400 });
  }

  // Mercado Pago envía el ID en data.id, en resource (URL) o en query params (?id=... &topic=payment)
  const dataId =
    String(
      body?.data?.id ||
        body?.id ||
        url.searchParams.get("data.id") ||
        url.searchParams.get("id") ||
        (typeof body?.resource === "string" ? body.resource.split("/").pop() : "") ||
        "",
    ).trim();

  const eventType = body?.action || body?.type || url.searchParams.get("topic") || "payment";

  // 1. Validar firma HMAC si MERCADO_PAGO_WEBHOOK_SECRET está configurado
  const sig = verifyMpWebhookSignature({
    xSignature,
    xRequestId,
    dataId,
  });

  if (!sig.valid) {
    console.warn("[FleteYa MP Webhook] Firma de webhook inválida:", sig.error);
    return NextResponse.json({ ok: false, error: sig.error || "Firma inválida" }, { status: 401 });
  }

  // Si no es un evento de pago (ej: merchant_order), respondemos 200 para confirmar recepción a MP
  if (eventType !== "payment" && !eventType.startsWith("payment.")) {
    return NextResponse.json({ ok: true, ignored: true, eventType });
  }

  if (!dataId) {
    return NextResponse.json({ ok: false, error: "Falta identificador de pago en la notificación" }, { status: 400 });
  }

  const externalEventId = `mp_${dataId}_${eventType}`;
  const config = getMpConfig();

  try {
    // 2. Si Mercado Pago está configurado con Access Token oficial:
    // Consultamos directamente a la API de Mercado Pago para verificar la veracidad del pago
    if (config.configured && !dataId.startsWith("sim_")) {
      const verified = await verifyPaymentWithMercadoPago(dataId);

      // Buscar el envío asociado
      const [shipment] = await db
        .select()
        .from(shipments)
        .where(eq(shipments.id, verified.shipmentId))
        .limit(1);

      if (!shipment) {
        console.warn(`[FleteYa MP Webhook] Envío #${verified.shipmentId} no encontrado para pago MP #${dataId}`);
        return NextResponse.json({ ok: false, error: "Envío no encontrado" }, { status: 404 });
      }

      // Buscar o asegurar el registro en payments
      let [pay] = await db
        .select()
        .from(payments)
        .where(eq(payments.shipmentId, shipment.id))
        .limit(1);

      if (!pay) {
        const commissionPct = 10;
        const commissionAmount = Math.round((shipment.agreedPrice! * commissionPct) / 100);
        const [newPay] = await db
          .insert(payments)
          .values({
            shipmentId: shipment.id,
            customerId: shipment.customerId,
            driverId: shipment.driverId!,
            amount: shipment.agreedPrice!,
            currency: "ARS",
            status: "pending",
            paymentProvider: "mercadopago",
            commissionPct,
            commissionAmount,
            driverNet: shipment.agreedPrice! - commissionAmount,
          })
          .returning();
        pay = newPay;
      }

      // Validar importe y moneda desde la base de datos
      if (verified.amount < pay.amount || verified.currency !== "ARS") {
        console.error(
          `[FleteYa MP Webhook] Discrepancia en pago #${dataId}: recibido ${verified.amount} ${verified.currency}, esperado ${pay.amount} ARS`,
        );
        return NextResponse.json({ ok: false, error: "Importe o moneda no coinciden" }, { status: 400 });
      }

      // Aplicar actualización de forma segura e idempotente
      const result = await applyPaymentUpdate({
        paymentId: pay.id,
        shipmentId: shipment.id,
        status: verified.status,
        externalPaymentId: dataId,
        paymentMethodId: verified.paymentMethodId,
        paymentTypeId: verified.paymentTypeId,
        payerEmail: verified.payerEmail,
        processingFee: verified.processingFee,
        eventType,
        externalEventId,
        payload: rawBodyText,
        verified: sig.verified,
      });

      return NextResponse.json({
        ok: true,
        action: "verified_with_mercadopago",
        status: verified.status,
        alreadyProcessed: result.alreadyProcessed,
      });
    }

    // 3. Modo Sandbox / Simulación local o de prueba:
    // Permite probar webhooks de forma segura en entornos de desarrollo y sandbox
    let targetShipmentId = Number(body?.shipmentId || body?.external_reference || url.searchParams.get("shipmentId"));
    let targetPaymentId = Number(body?.paymentId || url.searchParams.get("paymentId"));
    const simulatedStatus: PaymentStatus = body?.status || (url.searchParams.get("status") as PaymentStatus) || "approved";

    let pay = targetPaymentId
      ? (await db.select().from(payments).where(eq(payments.id, targetPaymentId)).limit(1))[0]
      : null;

    if (!pay && targetShipmentId) {
      pay = (await db.select().from(payments).where(eq(payments.shipmentId, targetShipmentId)).limit(1))[0];
    }

    if (pay) {
      const result = await applyPaymentUpdate({
        paymentId: pay.id,
        shipmentId: pay.shipmentId,
        status: simulatedStatus,
        externalPaymentId: dataId,
        paymentMethodId: body?.payment_method_id || "sandbox_card",
        paymentTypeId: body?.payment_type_id || "credit_card",
        payerEmail: body?.payer_email || "test_user@fleteya.test",
        processingFee: 0,
        eventType: `sandbox.${simulatedStatus}`,
        externalEventId,
        payload: rawBodyText,
        verified: false,
      });

      return NextResponse.json({
        ok: true,
        action: "sandbox_processed",
        status: simulatedStatus,
        alreadyProcessed: result.alreadyProcessed,
      });
    }

    return NextResponse.json({ ok: true, message: "Webhook recibido sin pago coincidente" });
  } catch (err: any) {
    console.error("[FleteYa MP Webhook] Error al procesar notificación:", err);
    return NextResponse.json({ ok: false, error: err.message || "Error interno al procesar webhook" }, { status: 500 });
  }
}
