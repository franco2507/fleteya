import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { driverBalances, driverDocuments, driverProfiles, payments, platformSettings, sessions, shipments, users, vehicles } from "@/db/schema";
import { DOC_LABEL, requiredDocs } from "@/lib/domain";
import { money } from "@/lib/format";
import { createResetToken } from "../auth";
import { ActionError, asAdmin, type Handler } from "../core";
import { notify } from "../notify";
import { getSettings } from "../settings";
import { cancelTx } from "../shipments";
import { v } from "../validate";
import { refundPayment } from "../mercadopago";

const reviewDriver = asAdmin(async (input, admin) => {
  const driverId = v.id(input.driverId, "el repartidor");
  const decision = v.oneOf(input.decision, "decisión", ["approve", "reject", "suspend", "reactivate"] as const);
  const reason = v.opt(input.reason, 300);
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(driverProfiles).where(eq(driverProfiles.userId, driverId)).for("update");
    if (!p) throw new ActionError("El repartidor no existe.", 404);
    const now = new Date();
    if (decision === "approve" || decision === "reactivate") {
      if (decision === "approve" && p.status !== "pending") throw new ActionError("Solo se pueden aprobar solicitudes pendientes.");
      if (decision === "reactivate" && p.status !== "suspended" && p.status !== "rejected") {
        throw new ActionError("Este repartidor no está suspendido ni rechazado.");
      }
      const [veh] = await tx.select().from(vehicles).where(eq(vehicles.driverId, driverId)).limit(1);
      const docs = await tx.select({ type: driverDocuments.type }).from(driverDocuments).where(eq(driverDocuments.driverId, driverId));
      const have = new Set(docs.map((d) => d.type));
      const missing = requiredDocs(veh?.type ?? null).filter((t) => !have.has(t));
      if (!veh || missing.length) {
        throw new ActionError(
          `No se puede habilitar: falta ${!veh ? "el vehículo" : missing.map((t) => DOC_LABEL[t]).join(", ")}.`,
        );
      }
      await tx
        .update(driverProfiles)
        .set({ status: "approved", rejectionReason: null, reviewedAt: now, reviewedBy: admin.id })
        .where(eq(driverProfiles.userId, driverId));
      await tx.update(driverDocuments).set({ status: "approved", updatedAt: now }).where(eq(driverDocuments.driverId, driverId));
      await notify(tx, driverId, {
        type: "driver_approved",
        title: decision === "approve" ? "¡Tu cuenta fue aprobada!" : "Tu cuenta fue habilitada nuevamente",
        body: "Ya podés conectarte y empezar a recibir pedidos.",
        link: "/repartidor",
      });
    } else if (decision === "reject") {
      if (p.status !== "pending") throw new ActionError("Solo se pueden rechazar solicitudes pendientes.");
      if (!reason) throw new ActionError("Indicá el motivo del rechazo para que el repartidor pueda corregirlo.");
      await tx
        .update(driverProfiles)
        .set({ status: "rejected", rejectionReason: reason, isAvailable: false, reviewedAt: now, reviewedBy: admin.id })
        .where(eq(driverProfiles.userId, driverId));
      await tx.update(driverDocuments).set({ status: "rejected", updatedAt: now }).where(eq(driverDocuments.driverId, driverId));
      await notify(tx, driverId, {
        type: "driver_rejected",
        title: "Tu solicitud necesita correcciones",
        body: `Motivo: ${reason}. Actualizá tus datos y volvé a enviarla.`,
        link: "/repartidor/alta",
      });
    } else {
      if (p.status !== "approved") throw new ActionError("Solo se pueden suspender repartidores aprobados.");
      await tx
        .update(driverProfiles)
        .set({ status: "suspended", rejectionReason: reason, isAvailable: false, reviewedAt: now, reviewedBy: admin.id })
        .where(eq(driverProfiles.userId, driverId));
      await notify(tx, driverId, {
        type: "driver_suspended",
        title: "Tu cuenta de repartidor fue suspendida",
        body: reason ? `Motivo: ${reason}` : "Contactá al soporte de FleteYa para más información.",
        link: "/repartidor/alta",
      });
    }
    return {};
  });
});

const setUserStatus = asAdmin(async (input, admin) => {
  const userId = v.id(input.userId, "el usuario");
  const status = v.oneOf(input.status, "estado", ["active", "suspended"] as const);
  if (userId === admin.id) throw new ActionError("No podés suspender tu propia cuenta.");
  const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new ActionError("El usuario no existe.", 404);
  if (u.role === "admin") throw new ActionError("No se puede suspender a otro administrador desde aquí.");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, userId));
    if (status === "suspended") {
      await tx.delete(sessions).where(eq(sessions.userId, userId));
      await tx.update(driverProfiles).set({ isAvailable: false }).where(eq(driverProfiles.userId, userId));
    }
  });
  return {};
});

const cancelShipment = asAdmin(async (input, admin) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const reason = v.str(input.reason, "Motivo de la cancelación", { min: 3, max: 240 });
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s) throw new ActionError("El envío no existe.", 404);
    if (s.status === "delivered" || s.status === "cancelled") throw new ActionError("Este envío ya finalizó.", 409);
    await cancelTx(tx, s, { id: admin.id, role: "admin" }, reason);
    return {};
  });
});

const updateSettings = asAdmin(async (input, admin) => {
  await getSettings();
  const zone = {
    zoneName: v.str(input.zoneName, "Nombre de la zona", { min: 2, max: 60 }),
    zoneMinLat: v.num(input.zoneMinLat, "Latitud sur", { min: -90, max: 90 }),
    zoneMaxLat: v.num(input.zoneMaxLat, "Latitud norte", { min: -90, max: 90 }),
    zoneMinLng: v.num(input.zoneMinLng, "Longitud oeste", { min: -180, max: 180 }),
    zoneMaxLng: v.num(input.zoneMaxLng, "Longitud este", { min: -180, max: 180 }),
  };
  if (zone.zoneMinLat >= zone.zoneMaxLat || zone.zoneMinLng >= zone.zoneMaxLng) {
    throw new ActionError("Los límites de la zona no son válidos: el sur/oeste debe ser menor que el norte/este.");
  }
  await db
    .update(platformSettings)
    .set({
      basePrice: v.int(input.basePrice, "Precio base", { min: 0, max: 1_000_000 }),
      includedKm: v.num(input.includedKm, "Kilómetros incluidos", { min: 0, max: 200 }),
      pricePerExtraKm: v.int(input.pricePerExtraKm, "Precio por km adicional", { min: 0, max: 100_000 }),
      includedKg: v.num(input.includedKg, "Peso incluido", { min: 0, max: 1500 }),
      pricePerExtraKg: v.int(input.pricePerExtraKg, "Precio por kg adicional", { min: 0, max: 100_000 }),
      commissionPct: v.num(input.commissionPct, "Comisión de la plataforma", { min: 0, max: 60 }),
      scheduledLeadHours: v.int(input.scheduledLeadHours, "Anticipación de los pedidos programados", { min: 0, max: 168 }),
      weightLimitMoto: v.num(input.weightLimitMoto, "Límite peso moto", { min: 1, max: 50 }),
      weightLimitAuto: v.num(input.weightLimitAuto, "Límite peso auto", { min: 5, max: 200 }),
      weightLimitUtilitario: v.num(input.weightLimitUtilitario, "Límite peso utilitario", { min: 50, max: 2000 }),
      weightLimitCamioneta: v.num(input.weightLimitCamioneta, "Límite peso camioneta", { min: 100, max: 10000 }),
      vehicleMultMoto: v.num(input.vehicleMultMoto, "Multiplicador moto", { min: 0.5, max: 5 }),
      vehicleMultAuto: v.num(input.vehicleMultAuto, "Multiplicador auto", { min: 0.5, max: 5 }),
      vehicleMultUtilitario: v.num(input.vehicleMultUtilitario, "Multiplicador utilitario", { min: 0.5, max: 5 }),
      vehicleMultCamioneta: v.num(input.vehicleMultCamioneta ?? 1.35, "Multiplicador camioneta", { min: 0.5, max: 5 }),
      urgentSurchargePct: v.num(input.urgentSurchargePct, "Recargo por envío inmediato", { min: 0, max: 200 }),
      sizeSurchargeMedium: v.int(input.sizeSurchargeMedium, "Recargo tamaño mediano", { min: 0, max: 1_000_000 }),
      sizeSurchargeLarge: v.int(input.sizeSurchargeLarge, "Recargo tamaño grande", { min: 0, max: 1_000_000 }),
      sizeSurchargeXl: v.int(input.sizeSurchargeXl, "Recargo tamaño muy grande", { min: 0, max: 1_000_000 }),
      nightSurchargePct: v.num(input.nightSurchargePct, "Recargo nocturno", { min: 0, max: 200 }),
      nightStartHour: v.int(input.nightStartHour, "Inicio horario nocturno", { min: 0, max: 23 }),
      nightEndHour: v.int(input.nightEndHour, "Fin horario nocturno", { min: 0, max: 23 }),
      ...zone,
      updatedAt: new Date(),
      updatedBy: admin.id,
    })
    .where(eq(platformSettings.id, 1));
  return {};
});

/** Registra como liquidados todos los servicios pendientes de un repartidor. */
const settlePayments = asAdmin(async (input, admin) => {
  const driverId = v.id(input.driverId, "el repartidor");
  const now = new Date();
  return db.transaction(async (tx) => {
    // Liquidar registros en driver_balances
    const doneBalances = await tx
      .update(driverBalances)
      .set({ settlementStatus: "settled", settledAt: now, settledBy: admin.id })
      .where(and(eq(driverBalances.driverId, driverId), eq(driverBalances.settlementStatus, "pending")))
      .returning({ net: driverBalances.netAmount });

    // Liquidar pagos asociados
    const donePayments = await tx
      .update(payments)
      .set({ settledAt: now, settledBy: admin.id, updatedAt: now })
      .where(and(eq(payments.driverId, driverId), eq(payments.status, "approved")))
      .returning({ net: payments.driverNet });

    const count = Math.max(doneBalances.length, donePayments.length);
    if (count === 0) throw new ActionError("Este repartidor no tiene servicios pendientes de liquidación.");

    const total = doneBalances.length > 0
      ? doneBalances.reduce((a, r) => a + r.net, 0)
      : donePayments.reduce((a, r) => a + r.net, 0);

    await notify(tx, driverId, {
      type: "payout_settled",
      title: "Liquidación registrada",
      body: `Se registraron como liquidados ${count} servicio${count === 1 ? "" : "s"} por ${money(total)}.`,
      link: "/repartidor/ganancias",
    });
    return { count, total };
  });
});

/** Procesa el reembolso de un pago aprobado a través de Mercado Pago. */
const adminRefundPayment = asAdmin(async (input, admin) => {
  const paymentId = v.id(input.paymentId, "el pago");
  const reason = v.str(input.reason, "Motivo del reembolso", { min: 3, max: 200 });
  const refund = await refundPayment({ paymentId, reason, adminId: admin.id });
  return { refundId: refund.id, amount: refund.amount };
});

/** Genera un enlace de un solo uso para que un usuario cree una nueva contraseña (válido 60 min). */
const resetLink = asAdmin(async (input) => {
  const userId = v.id(input.userId, "el usuario");
  const [u] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new ActionError("El usuario no existe.", 404);
  if (u.role === "admin") throw new ActionError("Los administradores recuperan su acceso por correo.");
  const token = await createResetToken(userId, 60);
  return { path: `/restablecer?token=${token}` };
});

// Utilidad para reportes: total de un período.
export async function revenueSince(since: Date | null) {
  const [r] = await db
    .select({
      amount: sql<number>`coalesce(sum(${payments.amount}), 0)::int`,
      commission: sql<number>`coalesce(sum(${payments.commissionAmount}), 0)::int`,
      count: sql<number>`count(*)::int`,
    })
    .from(payments)
    .where(since ? sql`${payments.createdAt} >= ${since}` : undefined);
  return r;
}

export const adminActions: Record<string, Handler> = {
  "admin.reviewDriver": reviewDriver,
  "admin.setUserStatus": setUserStatus,
  "admin.cancelShipment": cancelShipment,
  "admin.updateSettings": updateSettings,
  "admin.settlePayments": settlePayments,
  "admin.refundPayment": adminRefundPayment,
  "admin.resetLink": resetLink,
};
