import { and, asc, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  driverBalances,
  driverProfiles,
  driverRatings,
  paymentEvents,
  paymentRefunds,
  payments,
  platformSettings,
  shipmentQuotes,
  shipmentStatusHistory,
  shipmentStops,
  shipmentTracking,
  shipments,
  users,
  vehicles,
} from "@/db/schema";
import { shipmentCode, type Role, type ShipmentStatus } from "@/lib/domain";
import { money } from "@/lib/format";
import { parsePackagePhotos } from "@/lib/package-photos";
import { notify, type DB } from "./notify";
import { ensureDeliveryCode } from "./delivery-code";

export type ShipmentRow = typeof shipments.$inferSelect;
export type Actor = { id: number; role: Role };

export async function addHistory(tx: DB, shipmentId: number, status: ShipmentStatus, actor: Actor | null, note?: string | null) {
  await tx.insert(shipmentStatusHistory).values({
    shipmentId,
    status,
    note: note ?? null,
    actorId: actor?.id ?? null,
    actorRole: actor?.role ?? null,
  });
}

/** Asigna el envío a un repartidor y cierra automáticamente el resto de las cotizaciones. */
export async function assignTx(tx: DB, s: ShipmentRow, o: { driverId: number; price: number; quoteId: number; actor: Actor }) {
  const now = new Date();
  await ensureDeliveryCode(tx, s);
  await tx
    .update(shipments)
    .set({ driverId: o.driverId, agreedPrice: o.price, acceptedQuoteId: o.quoteId, status: "assigned", assignedAt: now, updatedAt: now })
    .where(eq(shipments.id, s.id));
  const losers = await tx
    .update(shipmentQuotes)
    .set({ status: "closed", updatedAt: now })
    .where(and(eq(shipmentQuotes.shipmentId, s.id), eq(shipmentQuotes.status, "pending"), ne(shipmentQuotes.id, o.quoteId)))
    .returning({ driverId: shipmentQuotes.driverId });
  // Obtener porcentaje de comisión configurado históricamente (default 10%)
  const [settings] = await tx
    .select({ commissionPct: platformSettings.commissionPct })
    .from(platformSettings)
    .where(eq(platformSettings.id, 1))
    .limit(1);
  const commissionPct = settings?.commissionPct ?? 10;
  const commissionAmount = Math.round((o.price * commissionPct) / 100);
  const driverNet = o.price - commissionAmount;

  // Generar o actualizar operación de pago asociada al envío
  await tx
    .insert(payments)
    .values({
      shipmentId: s.id,
      customerId: s.customerId,
      driverId: o.driverId,
      amount: o.price,
      currency: "ARS",
      status: "pending",
      paymentProvider: "mercadopago",
      commissionPct,
      commissionAmount,
      driverNet,
      processingFee: 0,
    })
    .onConflictDoUpdate({
      target: payments.shipmentId,
      set: {
        customerId: s.customerId,
        driverId: o.driverId,
        amount: o.price,
        commissionPct,
        commissionAmount,
        driverNet,
        status: "pending",
        paymentProvider: "mercadopago",
        updatedAt: now,
      },
    });

  await addHistory(tx, s.id, "assigned", o.actor);
  const code = shipmentCode(s.id);
  await notify(tx, o.driverId, {
    type: "quote_accepted",
    title: "¡Te asignaron un envío!",
    body: `El pedido ${code} quedó a tu cargo por ${money(o.price)}. Esperando pago del cliente para iniciar el viaje.`,
    link: `/repartidor/viaje/${s.id}`,
  });
  await notify(
    tx,
    losers.map((l) => l.driverId),
    {
      type: "quote_closed",
      title: "Pedido asignado a otro repartidor",
      body: `El pedido ${code} ya fue tomado y tu cotización se cerró.`,
      link: "/repartidor/pedidos?tab=cotizaciones",
    },
  );
}

/** Cancela un envío, cierra cotizaciones abiertas y avisa a todos los involucrados. */
export async function cancelTx(tx: DB, s: ShipmentRow, actor: Actor, reason: string | null) {
  const now = new Date();
  await tx
    .update(shipments)
    .set({ status: "cancelled", cancelledAt: now, cancelledBy: actor.role, cancelReason: reason, updatedAt: now })
    .where(eq(shipments.id, s.id));
  const closed = await tx
    .update(shipmentQuotes)
    .set({ status: "closed", updatedAt: now })
    .where(and(eq(shipmentQuotes.shipmentId, s.id), eq(shipmentQuotes.status, "pending")))
    .returning({ driverId: shipmentQuotes.driverId });

  // Si había un pago pendiente, se cancela
  await tx
    .update(payments)
    .set({ status: "cancelled", updatedAt: now })
    .where(and(eq(payments.shipmentId, s.id), eq(payments.status, "pending")));

  await addHistory(tx, s.id, "cancelled", actor, reason);
  const code = shipmentCode(s.id);
  const who = actor.role === "admin" ? "por administración" : "por el cliente";
  const why = reason ? ` Motivo: ${reason}` : "";
  if (s.driverId) {
    await notify(tx, s.driverId, {
      type: "shipment_cancelled",
      title: "Pedido cancelado",
      body: `El envío ${code} que tenías asignado fue cancelado ${who}.${why}`,
      link: `/repartidor/viaje/${s.id}`,
    });
  }
  await notify(
    tx,
    closed.map((c) => c.driverId).filter((id) => id !== s.driverId),
    {
      type: "shipment_cancelled",
      title: "Pedido cancelado",
      body: `El pedido ${code} que cotizaste fue cancelado ${who}.`,
      link: "/repartidor/pedidos?tab=cotizaciones",
    },
  );
  await notify(tx, s.customerId, {
    type: "shipment_cancelled",
    title: "Pedido cancelado",
    body: actor.role === "admin" ? `Tu envío ${code} fue cancelado por administración.${why}` : `Cancelaste el envío ${code}.`,
    link: `/cliente/envios/${s.id}`,
  });
}

export async function getDriverCard(userId: number) {
  const [r] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      phone: users.phone,
      email: users.email,
      avatarFileId: users.avatarFileId,
      userStatus: users.status,
      createdAt: users.createdAt,
      status: driverProfiles.status,
      dni: driverProfiles.dni,
      address: driverProfiles.address,
      rejectionReason: driverProfiles.rejectionReason,
      isAvailable: driverProfiles.isAvailable,
      ratingAvg: driverProfiles.ratingAvg,
      ratingCount: driverProfiles.ratingCount,
      tripsCount: driverProfiles.tripsCount,
      submittedAt: driverProfiles.submittedAt,
      lastLat: driverProfiles.lastLat,
      lastLng: driverProfiles.lastLng,
      lastLocationAt: driverProfiles.lastLocationAt,
      vehicleType: vehicles.type,
      vehicleBrand: vehicles.brand,
      vehicleModel: vehicles.model,
      vehiclePlate: vehicles.plate,
    })
    .from(users)
    .innerJoin(driverProfiles, eq(driverProfiles.userId, users.id))
    .leftJoin(vehicles, eq(vehicles.driverId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  return r ?? null;
}
export type DriverCard = NonNullable<Awaited<ReturnType<typeof getDriverCard>>>;

/** Envío completo con paradas, historial, cotizaciones, última posición, pago y calificación. */
export async function getShipmentDetail(id: number) {
  const [s] = await db.select().from(shipments).where(eq(shipments.id, id)).limit(1);
  if (!s) return null;
  const [stops, history, quotes, points, ratingRows, paymentRows, customerRows, driver] = await Promise.all([
    db.select().from(shipmentStops).where(eq(shipmentStops.shipmentId, id)).orderBy(asc(shipmentStops.position)),
    db
      .select()
      .from(shipmentStatusHistory)
      .where(eq(shipmentStatusHistory.shipmentId, id))
      .orderBy(asc(shipmentStatusHistory.createdAt), asc(shipmentStatusHistory.id)),
    db
      .select({
        id: shipmentQuotes.id,
        driverId: shipmentQuotes.driverId,
        price: shipmentQuotes.price,
        etaPickupMin: shipmentQuotes.etaPickupMin,
        etaDeliveryMin: shipmentQuotes.etaDeliveryMin,
        message: shipmentQuotes.message,
        status: shipmentQuotes.status,
        createdAt: shipmentQuotes.createdAt,
        driverName: users.fullName,
        driverAvatar: users.avatarFileId,
        ratingAvg: driverProfiles.ratingAvg,
        ratingCount: driverProfiles.ratingCount,
        tripsCount: driverProfiles.tripsCount,
        vehicleType: vehicles.type,
        vehicleBrand: vehicles.brand,
        vehicleModel: vehicles.model,
      })
      .from(shipmentQuotes)
      .innerJoin(users, eq(users.id, shipmentQuotes.driverId))
      .innerJoin(driverProfiles, eq(driverProfiles.userId, shipmentQuotes.driverId))
      .leftJoin(vehicles, eq(vehicles.driverId, shipmentQuotes.driverId))
      .where(eq(shipmentQuotes.shipmentId, id))
      .orderBy(asc(shipmentQuotes.price), asc(shipmentQuotes.id)),
    db.select().from(shipmentTracking).where(eq(shipmentTracking.shipmentId, id)).orderBy(desc(shipmentTracking.recordedAt)).limit(1),
    db.select().from(driverRatings).where(eq(driverRatings.shipmentId, id)).limit(1),
    db.select().from(payments).where(eq(payments.shipmentId, id)).limit(1),
    db
      .select({ id: users.id, fullName: users.fullName, phone: users.phone, email: users.email, avatarFileId: users.avatarFileId })
      .from(users)
      .where(eq(users.id, s.customerId))
      .limit(1),
    s.driverId ? getDriverCard(s.driverId) : Promise.resolve(null),
  ]);
  const { deliveryCodeSalt: _codeSalt, deliveryCodeAttempts: _codeAttempts, deliveryCodeLockedUntil: _codeLocked, ...publicShipment } = s;
  void _codeSalt; void _codeAttempts; void _codeLocked;
  return {
    s: publicShipment,
    stops,
    history,
    quotes,
    lastPoint: points[0] ?? null,
    rating: ratingRows[0] ?? null,
    payment: paymentRows[0] ?? null,
    packagePhotos: parsePackagePhotos(s.packagePhotos),
    customer: customerRows[0],
    driver,
    refunds: paymentRows[0] ? await db.select().from(paymentRefunds).where(eq(paymentRefunds.paymentId, paymentRows[0].id)) : [],
    balance: await db.select().from(driverBalances).where(eq(driverBalances.shipmentId, id)).limit(1).then((r) => r[0] ?? null),
  };
}
export type ShipmentDetail = NonNullable<Awaited<ReturnType<typeof getShipmentDetail>>>;
