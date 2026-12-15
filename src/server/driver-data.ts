import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { shipmentDismissals, shipmentQuotes, shipmentStops, shipments } from "@/db/schema";
import { OPEN_STATUSES, canServe, shipmentCode, type VehicleType } from "@/lib/domain";
import { dateTime } from "@/lib/format";
import { getSettings, vehicleLimitsOf } from "./settings";

/**
 * Pedidos abiertos que un repartidor puede cotizar: compatibles con su vehículo, no rechazados por él
 * y que no sean propios. Solo expone datos necesarios para cotizar (sin contactos ni referencias privadas).
 * Incluye las fotografías del paquete para que el repartidor evalúe su volumen y forma antes de cotizar.
 */
export async function listAvailableOrders(driverId: number, vehicleType: VehicleType | null, leadHours = 2) {
  if (!vehicleType) return [];
  const settings = await getSettings();
  const limits = vehicleLimitsOf(settings);

  const rows = await db
    .select({ s: shipments, dismissed: shipmentDismissals.driverId, quote: shipmentQuotes })
    .from(shipments)
    .leftJoin(shipmentDismissals, and(eq(shipmentDismissals.shipmentId, shipments.id), eq(shipmentDismissals.driverId, driverId)))
    .leftJoin(shipmentQuotes, and(eq(shipmentQuotes.shipmentId, shipments.id), eq(shipmentQuotes.driverId, driverId)))
    .where(and(inArray(shipments.status, OPEN_STATUSES), ne(shipments.customerId, driverId)))
    .orderBy(desc(shipments.createdAt))
    .limit(150);

  const limit = Date.now() + leadHours * 3_600_000;
  const soonEnough = (s: { mode: string; scheduledAt: Date | null }) =>
    s.mode !== "scheduled" || !s.scheduledAt || s.scheduledAt.getTime() <= limit;
  const list = rows.filter(
    (r) =>
      !r.dismissed &&
      soonEnough(r.s) &&
      canServe(vehicleType, r.s, limits) &&
      (!r.quote || r.quote.status === "pending" || r.quote.status === "withdrawn"),
  );
  const ids = list.map((r) => r.s.id);
  const stopCounts = ids.length
    ? await db
        .select({ shipmentId: shipmentStops.shipmentId, n: sql<number>`count(*)::int` })
        .from(shipmentStops)
        .where(inArray(shipmentStops.shipmentId, ids))
        .groupBy(shipmentStops.shipmentId)
    : [];
  const stops = new Map(stopCounts.map((c) => [c.shipmentId, c.n]));
  return list.map(({ s, quote }) => {
    let photos: string[] = [];
    try {
      if (s.packagePhotos) {
        const parsed = JSON.parse(s.packagePhotos);
        if (Array.isArray(parsed)) photos = parsed.filter((x): x is string => typeof x === "string");
      }
    } catch {}

    return {
      id: s.id,
      code: shipmentCode(s.id),
      originAddress: s.originAddress,
      destAddress: s.destAddress,
      originLat: s.originLat,
      originLng: s.originLng,
      stops: stops.get(s.id) ?? 0,
      distanceKm: s.distanceKm,
      durationMin: s.durationMin,
      weightKg: s.weightKg,
      packageSize: s.packageSize,
      requiredVehicle: s.requiredVehicle,
      recommendedVehicle: s.recommendedVehicle,
      packagePhotos: photos,
      packageDescription: s.packageDescription,
      notes: s.notes,
      referencePrice: s.referencePrice,
      instantAccept: s.instantAccept,
      customerPrice: s.customerPrice,
      whenLabel: s.mode === "scheduled" && s.scheduledAt ? `Programado: ${dateTime(s.scheduledAt)}` : "Retiro inmediato",
      myQuote:
        quote && quote.status === "pending"
          ? { id: quote.id, price: quote.price, etaPickupMin: quote.etaPickupMin, etaDeliveryMin: quote.etaDeliveryMin, message: quote.message }
          : null,
    };
  });
}
export type AvailableOrder = Awaited<ReturnType<typeof listAvailableOrders>>[number];

/** Texto para explicar desde cuándo se puede cotizar un envío programado. */
export const scheduledHint = (scheduledAt: Date, leadHours: number) =>
  `Se habilita para repartidores ${leadHours} h antes del retiro.`;
