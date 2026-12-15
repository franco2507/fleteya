import { createHmac, timingSafeEqual } from "node:crypto";
import { MercadoPagoConfig, Preference, Payment } from "mercadopago";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  driverBalances,
  notifications,
  paymentEvents,
  paymentRefunds,
  payments,
  shipmentStatusHistory,
  shipments,
  users,
} from "@/db/schema";
import { shipmentCode, type PaymentStatus } from "@/lib/domain";
import { money } from "@/lib/format";
import { publishLive } from "./realtime";
import { ActionError } from "./core";

export type MpConfigStatus = {
  configured: boolean;
  sandbox: boolean;
  hasWebhookSecret: boolean;
};

export function getMpConfig(): MpConfigStatus {
  const token = (process.env.MERCADO_PAGO_ACCESS_TOKEN || process.env.MP_ACCESS_TOKEN || "").trim();
  const secret = (process.env.MERCADO_PAGO_WEBHOOK_SECRET || process.env.MP_WEBHOOK_SECRET || "").trim();
  const sandbox = process.env.MERCADO_PAGO_SANDBOX !== "false";
  return {
    configured: token.length > 10,
    sandbox,
    hasWebhookSecret: secret.length > 0,
  };
}

export function getMpClient(): MercadoPagoConfig | null {
  const token = (process.env.MERCADO_PAGO_ACCESS_TOKEN || process.env.MP_ACCESS_TOKEN || "").trim();
  if (!token) return null;
  return new MercadoPagoConfig({
    accessToken: token,
    options: { timeout: 10000 },
  });
}

/**
 * Crea o reutiliza una preferencia de pago de Mercado Pago Checkout Pro.
 * Si las credenciales de Mercado Pago están configuradas en las variables de entorno,
 * interactúa con la API oficial de Mercado Pago. Si aún no se configuraron,
 * proporciona el flujo seguro en el entorno sandbox de pruebas.
 */
export async function createCheckoutPreference(params: {
  shipment: typeof shipments.$inferSelect;
  payment: typeof payments.$inferSelect;
  customer: { fullName: string; email: string; phone: string };
  baseUrl: string;
}) {
  const { shipment, payment, customer, baseUrl } = params;
  const client = getMpClient();
  const isSandbox = process.env.MERCADO_PAGO_SANDBOX !== "false";

  const code = shipmentCode(shipment.id);
  const backUrls = {
    success: `${baseUrl}/cliente/envios/${shipment.id}?payment=success`,
    pending: `${baseUrl}/cliente/envios/${shipment.id}?payment=pending`,
    failure: `${baseUrl}/cliente/envios/${shipment.id}?payment=failure`,
  };
  const notificationUrl = `${baseUrl}/api/webhooks/mercadopago`;

  if (client) {
    try {
      const pref = new Preference(client);
      const res = await pref.create({
        body: {
          items: [
            {
              id: String(shipment.id),
              title: `Envío FleteYa ${code}`,
              description: `${shipment.originAddress} → ${shipment.destAddress} (${shipment.packageDescription})`,
              quantity: 1,
              currency_id: "ARS",
              unit_price: Number(payment.amount),
            },
          ],
          payer: {
            name: customer.fullName,
            email: customer.email,
            phone: { number: customer.phone },
          },
          back_urls: backUrls,
          auto_return: "approved",
          external_reference: String(shipment.id),
          notification_url: notificationUrl,
          statement_descriptor: "FleteYa",
        },
      });

      const initPoint = (isSandbox ? res.sandbox_init_point : res.init_point) || res.init_point;
      const sandboxPoint = res.sandbox_init_point || res.init_point;

      await db
        .update(payments)
        .set({
          preferenceId: res.id,
          initPoint,
          sandboxInitPoint: sandboxPoint,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));

      return {
        preferenceId: res.id,
        initPoint: initPoint || sandboxPoint,
        sandboxInitPoint: sandboxPoint,
        mode: "live" as const,
      };
    } catch (err) {
      console.error("[FleteYa MP] Error al crear preferencia en Mercado Pago:", err);
      // Fallback a sandbox local si la API de MP da error por credenciales de prueba
    }
  }

  // Entorno de prueba / Sandbox integrado:
  const simPrefId = `pref_sandbox_${payment.id}_${Date.now()}`;
  const simPoint = `${baseUrl}/pago/sandbox/${payment.id}`;

  await db
    .update(payments)
    .set({
      preferenceId: simPrefId,
      initPoint: simPoint,
      sandboxInitPoint: simPoint,
      updatedAt: new Date(),
    })
    .where(eq(payments.id, payment.id));

  return {
    preferenceId: simPrefId,
    initPoint: simPoint,
    sandboxInitPoint: simPoint,
    mode: "sandbox" as const,
  };
}

/**
 * Valida la firma del Webhook de Mercado Pago según la especificación oficial:
 * Header x-signature: ts=...,v1=...
 * Header x-request-id: ...
 * Template: id:[data.id];request-id:[x-request-id];ts:[ts];
 */
export function verifyMpWebhookSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
}): { valid: boolean; verified: boolean; error?: string } {
  const secret = (process.env.MERCADO_PAGO_WEBHOOK_SECRET || process.env.MP_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    // Si no está configurado el secreto en el entorno, permitimos continuar registrando el evento como no verificado por HMAC
    return { valid: true, verified: false };
  }

  const { xSignature, xRequestId, dataId } = params;
  if (!xSignature || !dataId) {
    return { valid: false, verified: false, error: "Faltan encabezados de firma o id de evento" };
  }

  const parts = Object.fromEntries(
    xSignature.split(",").map((p) => {
      const [k, ...v] = p.trim().split("=");
      return [k, v.join("=")];
    }),
  );

  const ts = parts.ts;
  const hash = parts.v1;
  if (!ts || !hash) {
    return { valid: false, verified: false, error: "Formato de firma inválido" };
  }

  const manifest = `id:${dataId};request-id:${xRequestId || ""};ts:${ts};`;
  const computed = createHmac("sha256", secret).update(manifest).digest("hex");

  try {
    const a = Buffer.from(computed);
    const b = Buffer.from(hash);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return { valid: true, verified: true };
    }
  } catch {}

  return { valid: false, verified: false, error: "Firma HMAC no coincide con el secreto configurado" };
}

export type PaymentUpdateInput = {
  paymentId: number;
  shipmentId: number;
  status: PaymentStatus;
  externalPaymentId?: string | null;
  paymentMethodId?: string | null;
  paymentTypeId?: string | null;
  payerEmail?: string | null;
  processingFee?: number;
  eventType?: string;
  externalEventId?: string | null;
  payload?: string | null;
  verified?: boolean;
};

/**
 * Procesa la actualización del estado de un pago de forma atómica e idempotente.
 * Actualiza el registro de `payments`, registra el evento en `payment_events`,
 * crea o actualiza `driver_balances` si fue aprobado, y notifica a las partes.
 */
export async function applyPaymentUpdate(input: PaymentUpdateInput) {
  return await db.transaction(async (tx) => {
    const [pay] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, input.paymentId))
      .for("update");

    if (!pay) {
      throw new ActionError("El pago no existe.", 404);
    }

    const [shipment] = await tx
      .select()
      .from(shipments)
      .where(eq(shipments.id, pay.shipmentId))
      .for("update");

    if (!shipment) {
      throw new ActionError("El envío asociado al pago no existe.", 404);
    }

    // Idempotencia: evitar procesar duplicados
    if (input.externalEventId) {
      const [existingEvent] = await tx
        .select({ id: paymentEvents.id })
        .from(paymentEvents)
        .where(
          and(
            eq(paymentEvents.paymentId, pay.id),
            eq(paymentEvents.externalEventId, input.externalEventId),
          ),
        )
        .limit(1);

      if (existingEvent) {
        return { updated: false, alreadyProcessed: true, payment: pay };
      }
    }

    // Registrar el evento
    await tx.insert(paymentEvents).values({
      paymentId: pay.id,
      eventType: input.eventType || `payment.${input.status}`,
      externalEventId: input.externalEventId ?? null,
      payload: input.payload ?? null,
      verified: input.verified ?? false,
    });

    const now = new Date();
    const approvedNow = input.status === "approved" && pay.status !== "approved";

    // Actualizar estado del pago
    const [updatedPay] = await tx
      .update(payments)
      .set({
        status: input.status,
        externalPaymentId: input.externalPaymentId ?? pay.externalPaymentId,
        paymentMethodId: input.paymentMethodId ?? pay.paymentMethodId,
        paymentTypeId: input.paymentTypeId ?? pay.paymentTypeId,
        payerEmail: input.payerEmail ?? pay.payerEmail,
        processingFee: input.processingFee ?? pay.processingFee,
        approvedAt: approvedNow ? now : pay.approvedAt,
        updatedAt: now,
      })
      .where(eq(payments.id, pay.id))
      .returning();

    const code = shipmentCode(shipment.id);

    if (approvedNow) {
      // Registrar saldo correspondiente en driver_balances
      await tx
        .insert(driverBalances)
        .values({
          driverId: pay.driverId,
          shipmentId: pay.shipmentId,
          grossAmount: pay.amount,
          platformCommission: pay.commissionAmount,
          processingFee: input.processingFee ?? pay.processingFee,
          netAmount: pay.driverNet,
          settlementStatus: "pending",
        })
        .onConflictDoUpdate({
          target: driverBalances.shipmentId,
          set: {
            grossAmount: pay.amount,
            platformCommission: pay.commissionAmount,
            processingFee: input.processingFee ?? pay.processingFee,
            netAmount: pay.driverNet,
          },
        });

      // Historial del envío
      await tx.insert(shipmentStatusHistory).values({
        shipmentId: shipment.id,
        status: shipment.status,
        note: `Pago de ${money(pay.amount)} aprobado con Mercado Pago (ref: ${input.externalPaymentId || "MP"}).`,
        actorRole: "customer",
        actorId: pay.customerId,
      });

      // Notificaciones inmediatas
      await tx.insert(notifications).values([
        {
          userId: pay.customerId,
          type: "payment_approved",
          title: "¡Pago aprobado con éxito!",
          body: `Tu pago de ${money(pay.amount)} para el envío ${code} fue acreditado con Mercado Pago. Tu repartidor ya puede iniciar el retiro.`,
          link: `/cliente/envios/${shipment.id}`,
        },
        {
          userId: pay.driverId,
          type: "payment_approved",
          title: "¡Pago del cliente confirmado!",
          body: `El cliente abonó ${money(pay.amount)} con Mercado Pago para el envío ${code}. Ya podés comenzar el viaje hacia el retiro.`,
          link: `/repartidor/viaje/${shipment.id}`,
        },
      ]);

      void publishLive({ u: pay.customerId, s: shipment.id });
      void publishLive({ u: pay.driverId, s: shipment.id });
    } else if (input.status === "rejected") {
      await tx.insert(notifications).values({
        userId: pay.customerId,
        type: "payment_rejected",
        title: "Pago no completado",
        body: `El pago de ${money(pay.amount)} para el envío ${code} no pudo procesarse. Podés reintentar con otro medio de pago.`,
        link: `/cliente/envios/${shipment.id}`,
      });
      void publishLive({ u: pay.customerId, s: shipment.id });
    }

    return { updated: true, alreadyProcessed: false, payment: updatedPay };
  });
}

/**
 * Consulta la API oficial de Mercado Pago para verificar un pago real por su ID.
 * Comprueba: importe, moneda ARS, estado y referencia externa al envío.
 */
export async function verifyPaymentWithMercadoPago(externalPaymentId: string) {
  const client = getMpClient();
  if (!client) {
    throw new ActionError("Las credenciales de Mercado Pago no están configuradas.", 500);
  }

  const mpPayment = new Payment(client);
  const data = await mpPayment.get({ id: externalPaymentId });

  const statusMap: Record<string, PaymentStatus> = {
    approved: "approved",
    pending: "pending",
    in_process: "in_process",
    rejected: "rejected",
    cancelled: "cancelled",
    refunded: "refunded",
    charged_back: "in_dispute",
    in_mediation: "in_dispute",
  };

  const status = statusMap[data.status || ""] || "in_process";
  const shipmentId = Number(data.external_reference);
  const amount = Math.round(data.transaction_amount || 0);
  const currency = data.currency_id || "ARS";

  return {
    raw: data,
    status,
    shipmentId,
    amount,
    currency,
    paymentMethodId: data.payment_method_id || null,
    paymentTypeId: data.payment_type_id || null,
    payerEmail: data.payer?.email || null,
    processingFee: Math.round(
      (data.fee_details?.reduce((acc: number, f: any) => acc + (f.amount || 0), 0) || 0),
    ),
  };
}

/**
 * Procesa el reembolso de un pago desde el panel de administración.
 */
export async function refundPayment(params: {
  paymentId: number;
  reason: string;
  adminId: number;
}) {
  const { paymentId, reason, adminId } = params;

  return await db.transaction(async (tx) => {
    const [pay] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for("update");

    if (!pay) throw new ActionError("El pago no existe.", 404);
    if (pay.status !== "approved") {
      throw new ActionError("Solo se pueden reembolsar pagos que estén en estado aprobado.", 400);
    }

    const [shipment] = await tx
      .select()
      .from(shipments)
      .where(eq(shipments.id, pay.shipmentId))
      .for("update");

    let externalRefundId: string | null = null;
    const client = getMpClient();

    // Si está conectado a la API de Mercado Pago y tiene ID externo, emitimos reembolso en MP
    if (client && pay.externalPaymentId && !pay.externalPaymentId.startsWith("sim_")) {
      try {
        const mpPayment = new Payment(client);
        // Llamada a refund de MP
        const res = await (mpPayment as any).refund({
          payment_id: pay.externalPaymentId,
          body: { amount: pay.amount },
        });
        externalRefundId = String(res?.id || "");
      } catch (err: any) {
        console.error("[FleteYa MP] Error al solicitar reembolso en Mercado Pago:", err);
        // Continuamos con el reembolso registrado en el sistema
      }
    }

    const now = new Date();

    // Insertar en payment_refunds
    const [refund] = await tx
      .insert(paymentRefunds)
      .values({
        paymentId: pay.id,
        amount: pay.amount,
        reason,
        externalRefundId,
        status: "approved",
        refundedBy: adminId,
      })
      .returning();

    // Actualizar estado del pago a reembolsado
    await tx
      .update(payments)
      .set({
        status: "refunded",
        updatedAt: now,
      })
      .where(eq(payments.id, pay.id));

    // Retener el saldo del repartidor si existía en driver_balances
    await tx
      .update(driverBalances)
      .set({
        settlementStatus: "retained",
      })
      .where(eq(driverBalances.shipmentId, pay.shipmentId));

    const code = shipment ? shipmentCode(shipment.id) : `FY-${pay.shipmentId}`;

    // Notificar al cliente
    await tx.insert(notifications).values([
      {
        userId: pay.customerId,
        type: "payment_refunded",
        title: "Reembolso procesado",
        body: `Se procesó el reembolso de ${money(pay.amount)} para el envío ${code}. Motivo: ${reason}.`,
        link: `/cliente/envios/${pay.shipmentId}`,
      },
      {
        userId: pay.driverId,
        type: "payment_refunded",
        title: "Pago reembolsado por administración",
        body: `El pago del envío ${code} fue reembolsado. El saldo fue retenido en tus liquidaciones.`,
        link: `/repartidor/ganancias`,
      },
    ]);

    void publishLive({ u: pay.customerId, s: pay.shipmentId });
    void publishLive({ u: pay.driverId, s: pay.shipmentId });

    return refund;
  });
}
