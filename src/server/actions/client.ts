import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { driverProfiles, driverRatings, shipmentQuotes, shipmentStops, shipments, users, vehicles } from "@/db/schema";
import {
  CUSTOMER_CANCELLABLE,
  OPEN_STATUSES,
  PACKAGE_SIZES,
  VEHICLE_LABEL,
  VEHICLE_TYPES,
  canServe,
  recommendVehicle,
  shipmentCode,
  type PackageSize,
  type RequiredVehicle,
  type VehicleType,
} from "@/lib/domain";
import { firstName, fromLocalDateTime, localHour, money } from "@/lib/format";
import { haversineKm, inZone, validCoord, type Zone } from "@/lib/geo";
import { calcPrice } from "@/lib/pricing";
import { ActionError, asCustomer, type Handler, type Input } from "../core";
import { getRoute } from "../geo";
import { notify, notifyAdmins } from "../notify";
import { getSettings, pricingOf, vehicleLimitsOf, zoneOf } from "../settings";
import { addHistory, assignTx, cancelTx } from "../shipments";
import { v } from "../validate";
import { baseUrl } from "../auth";
import { files, payments } from "@/db/schema";
import { createCheckoutPreference, verifyPaymentWithMercadoPago, applyPaymentUpdate } from "../mercadopago";

function readPoint(raw: unknown, label: string, zone: Zone) {
  const o = (raw ?? {}) as Input;
  const p = { lat: typeof o.lat === "number" ? o.lat : NaN, lng: typeof o.lng === "number" ? o.lng : NaN };
  if (!validCoord(p)) throw new ActionError(`Marcá en el mapa la ubicación de ${label}.`);
  if (!inZone(zone, p)) {
    throw new ActionError(`La ubicación de ${label} está fuera de ${zone.name}. Por ahora FleteYa solo opera dentro de la ciudad.`);
  }
  return p;
}

/** Valida recorrido y paquete, calcula la distancia por calles y el precio de referencia. */
async function computeTrip(input: Input) {
  const settings = await getSettings();
  const zone = zoneOf(settings);
  const origin = readPoint(input.origin, "retiro", zone);
  const dest = readPoint(input.dest, "entrega", zone);
  const rawStops = Array.isArray(input.stops) ? input.stops : [];
  if (rawStops.length > 5) throw new ActionError("Podés agregar hasta 5 paradas intermedias.");
  const stops = rawStops.map((s, i) => readPoint(s, `la parada ${i + 1}`, zone));
  if (stops.length === 0 && haversineKm(origin, dest) < 0.05) {
    throw new ActionError("El retiro y la entrega no pueden ser el mismo punto.");
  }
  const limits = vehicleLimitsOf(settings);
  const weightKg = v.num(input.weightKg, "Peso del paquete", { min: 0.1, max: limits.camioneta });

  // Selección automática del vehículo según peso y límites configurados
  const recommendedVehicle: VehicleType = recommendVehicle(weightKg, limits);
  const requiredVehicle: RequiredVehicle = recommendedVehicle;
  const packageSize: PackageSize =
    recommendedVehicle === "moto"
      ? "small"
      : recommendedVehicle === "auto"
        ? "medium"
        : recommendedVehicle === "utilitario"
          ? "large"
          : "xl";

  const mode = v.oneOf(input.mode ?? "immediate", "Modalidad", ["immediate", "scheduled"] as const);
  let scheduledAt: Date | null = null;
  if (mode === "scheduled") {
    scheduledAt = fromLocalDateTime(String(input.scheduledDate ?? ""), String(input.scheduledTime ?? ""));
    if (!scheduledAt) throw new ActionError("Elegí la fecha y el horario del retiro.");
    if (scheduledAt.getTime() < Date.now() + 15 * 60_000) {
      throw new ActionError("El retiro programado debe ser al menos 15 minutos más tarde que ahora.");
    }
    if (scheduledAt.getTime() > Date.now() + 30 * 86400_000) {
      throw new ActionError("Podés programar envíos hasta con 30 días de anticipación.");
    }
  }
  const route = await getRoute([origin, ...stops, dest]);
  const price = calcPrice(pricingOf(settings), {
    distanceKm: route.distanceKm,
    weightKg,
    vehicle: requiredVehicle,
    size: packageSize,
    mode,
    hour: localHour(scheduledAt ?? new Date()),
  });
  return { origin, dest, stops, weightKg, packageSize, requiredVehicle, recommendedVehicle, mode, scheduledAt, route, price };
}

const estimate = asCustomer(async (input) => {
  const t = await computeTrip(input);
  return {
    distanceKm: t.route.distanceKm,
    durationMin: t.route.durationMin,
    source: t.route.source,
    geometry: t.route.geometry,
    price: t.price,
    recommendedVehicle: t.recommendedVehicle,
  };
});

const createShipment = asCustomer(async (input, user) => {
  const o = (input.origin ?? {}) as Input;
  const d = (input.dest ?? {}) as Input;
  const originAddress = v.str(o.address, "Dirección de retiro", { min: 3, max: 200 });
  const destAddress = v.str(d.address, "Dirección de entrega", { min: 3, max: 200 });
  const recipientName = v.str(input.recipientName, "Nombre de quien recibe", { min: 2, max: 80 });
  const recipientPhone = v.phone(input.recipientPhone, "Teléfono de contacto");
  const rawStops = (Array.isArray(input.stops) ? input.stops : []) as Input[];
  const stopAddresses = rawStops.map((s, i) => v.str(s.address, `Dirección de la parada ${i + 1}`, { min: 3, max: 200 }));
  const t = await computeTrip(input);
  const packageDescription = v.opt(input.packageDescription, 200) ?? `Paquete de ${t.weightKg} kg`;

  // Validación de fotografías del paquete (OBLIGATORIA: de 1 a 3 fotos)
  const rawPhotos = Array.isArray(input.packagePhotos) ? input.packagePhotos : [];
  const validPhotos: string[] = [];
  if (rawPhotos.length > 3) throw new ActionError("Podés subir un máximo de 3 fotografías del paquete.");
  for (const p of rawPhotos) {
    const u = v.uuid(p);
    if (!u) throw new ActionError("Una fotografía no es válida. Volvé a subirla.");
    if (!validPhotos.includes(u)) validPhotos.push(u);
  }

  if (validPhotos.length === 0) {
    throw new ActionError(
      "Es obligatorio subir al menos una fotografía del paquete para que los repartidores puedan verificar su forma y tamaño antes de cotizar.",
    );
  }
  if (validPhotos.length > 3) {
    throw new ActionError("Podés subir un máximo de 3 fotografías del paquete.");
  }

  // Verificar que los archivos existan en la tabla files y pertenezcan al usuario
  const foundFiles = await db
    .select({ id: files.id })
    .from(files)
    .where(and(inArray(files.id, validPhotos), eq(files.ownerId, user.id), eq(files.purpose, "package")));

  if (foundFiles.length !== validPhotos.length) {
    throw new ActionError("Una o más fotografías no se subieron correctamente. Volvé a cargarlas.");
  }

  const instantAccept = input.instantAccept === true;
  const customerPrice = instantAccept ? v.int(input.customerPrice, "Precio propuesto", { min: 500, max: 5_000_000 }) : null;

  const id = await db.transaction(async (tx) => {
    const [s] = await tx
      .insert(shipments)
      .values({
        customerId: user.id,
        status: "searching",
        mode: t.mode,
        scheduledAt: t.scheduledAt,
        originAddress,
        originDetails: v.opt(o.details, 160),
        originLat: t.origin.lat,
        originLng: t.origin.lng,
        destAddress,
        destDetails: v.opt(d.details, 160),
        destLat: t.dest.lat,
        destLng: t.dest.lng,
        recipientName,
        recipientPhone,
        packageDescription,
        weightKg: t.weightKg,
        packageSize: t.packageSize,
        requiredVehicle: t.requiredVehicle,
        recommendedVehicle: t.recommendedVehicle,
        packagePhotos: JSON.stringify(validPhotos),
        notes: v.opt(input.notes, 400),
        distanceKm: t.route.distanceKm,
        durationMin: t.route.durationMin,
        distanceSource: t.route.source,
        referencePrice: t.price.total,
        instantAccept,
        customerPrice,
      })
      .returning({ id: shipments.id });
    if (t.stops.length) {
      await tx.insert(shipmentStops).values(
        t.stops.map((p, i) => ({
          shipmentId: s.id,
          position: i + 1,
          address: stopAddresses[i],
          details: v.opt(rawStops[i]?.details, 160),
          lat: p.lat,
          lng: p.lng,
        })),
      );
    }
    await addHistory(tx, s.id, "searching", { id: user.id, role: "customer" });
    const code = shipmentCode(s.id);
    await notify(tx, user.id, {
      type: "shipment_published",
      title: "Pedido publicado",
      body: `Tu envío ${code} ya está visible para los repartidores. Te avisamos cuando lleguen cotizaciones.`,
      link: `/cliente/envios/${s.id}`,
    });
    // Aviso a repartidores aprobados, conectados y con vehículo compatible.
    const candidates = await tx
      .select({ id: driverProfiles.userId, type: vehicles.type })
      .from(driverProfiles)
      .innerJoin(vehicles, eq(vehicles.driverId, driverProfiles.userId))
      .innerJoin(users, eq(users.id, driverProfiles.userId))
      .where(and(eq(driverProfiles.status, "approved"), eq(driverProfiles.isAvailable, true), eq(users.status, "active")));
    const settings = await getSettings();
    const compatible = candidates.filter((c) => c.id !== user.id && canServe(c.type, t, vehicleLimitsOf(settings))).map((c) => c.id);
    await notify(tx, compatible, {
      type: "order_available",
      title: "Nuevo pedido disponible",
      body: `${originAddress} → ${destAddress} · ${t.route.distanceKm} km · referencia ${money(t.price.total)}.`,
      link: "/repartidor/pedidos",
    });
    await notifyAdmins(tx, {
      type: "shipment_created",
      title: "Nuevo envío",
      body: `${user.fullName} publicó ${code}: ${originAddress} → ${destAddress}.`,
      link: `/admin/pedidos/${s.id}`,
    });
    return s.id;
  });
  return { id };
});

const acceptQuote = asCustomer(async (input, user) => {
  const quoteId = v.id(input.quoteId, "la cotización");
  const [q0] = await db.select().from(shipmentQuotes).where(eq(shipmentQuotes.id, quoteId)).limit(1);
  if (!q0) throw new ActionError("La cotización no existe.", 404);
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, q0.shipmentId)).for("update");
    if (!s || s.customerId !== user.id) throw new ActionError("No encontramos ese envío.", 404);
    if (!OPEN_STATUSES.includes(s.status)) throw new ActionError("Este envío ya no está recibiendo cotizaciones.", 409);
    const [d] = await tx
      .select({ status: driverProfiles.status, userStatus: users.status, name: users.fullName })
      .from(driverProfiles)
      .innerJoin(users, eq(users.id, driverProfiles.userId))
      .where(eq(driverProfiles.userId, q0.driverId))
      .limit(1);
    if (!d || d.status !== "approved" || d.userStatus !== "active") {
      throw new ActionError("Ese repartidor ya no está habilitado. Elegí otra cotización.", 409);
    }
    // Paso atómico: solo se acepta si la cotización sigue pendiente.
    const [q] = await tx
      .update(shipmentQuotes)
      .set({ status: "accepted", updatedAt: new Date() })
      .where(and(eq(shipmentQuotes.id, quoteId), eq(shipmentQuotes.status, "pending")))
      .returning();
    if (!q) throw new ActionError("Esa cotización ya no está disponible. Elegí otra.", 409);
    await assignTx(tx, s, { driverId: q.driverId, price: q.price, quoteId: q.id, actor: { id: user.id, role: "customer" } });
    await notify(tx, user.id, {
      type: "driver_selected",
      title: "Repartidor seleccionado",
      body: `${firstName(d.name)} va a realizar tu envío ${shipmentCode(s.id)} por ${money(q.price)}.`,
      link: `/cliente/envios/${s.id}`,
    });
    return { shipmentId: s.id };
  });
});

const cancelShipment = asCustomer(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const reason = v.opt(input.reason, 240);
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s || s.customerId !== user.id) throw new ActionError("No encontramos ese envío.", 404);
    if (!CUSTOMER_CANCELLABLE.includes(s.status)) {
      throw new ActionError("El repartidor ya comenzó el servicio, por lo que el envío no se puede cancelar desde la app.", 409);
    }
    await cancelTx(tx, s, { id: user.id, role: "customer" }, reason);
    return {};
  });
});

const rate = asCustomer(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const stars = v.int(input.stars, "Calificación", { min: 1, max: 5 });
  const comment = v.opt(input.comment, 400);
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s || s.customerId !== user.id) throw new ActionError("No encontramos ese envío.", 404);
    if (s.status !== "delivered" || !s.driverId) throw new ActionError("Solo podés calificar envíos entregados.");
    const inserted = await tx
      .insert(driverRatings)
      .values({ shipmentId: s.id, driverId: s.driverId, customerId: user.id, stars, comment })
      .onConflictDoNothing()
      .returning({ id: driverRatings.id });
    if (inserted.length === 0) throw new ActionError("Ya calificaste este envío.", 409);
    const [agg] = await tx
      .select({ avg: sql<number>`coalesce(avg(${driverRatings.stars}), 0)::float`, count: sql<number>`count(*)::int` })
      .from(driverRatings)
      .where(eq(driverRatings.driverId, s.driverId));
    await tx.update(driverProfiles).set({ ratingAvg: agg.avg, ratingCount: agg.count }).where(eq(driverProfiles.userId, s.driverId));
    await notify(tx, s.driverId, {
      type: "rating_received",
      title: "Nueva calificación recibida",
      body: `Te calificaron con ${stars} estrella${stars === 1 ? "" : "s"} por el envío ${shipmentCode(s.id)}.`,
      link: "/repartidor/perfil",
    });
    return {};
  });
});

// Se exporta para reutilizar en el listado de cotizaciones del cliente.
export async function pendingQuoteCount(shipmentIds: number[]) {
  if (shipmentIds.length === 0) return new Map<number, number>();
  const rows = await db
    .select({ shipmentId: shipmentQuotes.shipmentId, n: sql<number>`count(*)::int` })
    .from(shipmentQuotes)
    .where(and(inArray(shipmentQuotes.shipmentId, shipmentIds), eq(shipmentQuotes.status, "pending")))
    .groupBy(shipmentQuotes.shipmentId);
  return new Map(rows.map((r) => [r.shipmentId, r.n]));
}

const createPaymentPreference = asCustomer(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const [s] = await db.select().from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
  if (!s || s.customerId !== user.id) throw new ActionError("No encontramos ese envío.", 404);
  if (!s.driverId || !s.agreedPrice) {
    throw new ActionError("El envío aún no tiene un repartidor y precio asignado.", 400);
  }

  const [existingPay] = await db.select().from(payments).where(eq(payments.shipmentId, s.id)).limit(1);
  let pay = existingPay;

  if (!pay) {
    const settings = await getSettings();
    const commissionPct = settings.commissionPct;
    const commissionAmount = Math.round((s.agreedPrice * commissionPct) / 100);
    const driverNet = s.agreedPrice - commissionAmount;

    const [created] = await db
      .insert(payments)
      .values({
        shipmentId: s.id,
        customerId: user.id,
        driverId: s.driverId,
        amount: s.agreedPrice,
        currency: "ARS",
        status: "pending",
        paymentProvider: "mercadopago",
        commissionPct,
        commissionAmount,
        driverNet,
      })
      .returning();
    pay = created;
  }

  if (pay.status === "approved") {
    return {
      status: "approved" as const,
      amount: pay.amount,
      alreadyApproved: true,
    };
  }

  const appBaseUrl = await baseUrl();
  const pref = await createCheckoutPreference({
    shipment: s,
    payment: pay,
    customer: { fullName: user.fullName, email: user.email, phone: user.phone },
    baseUrl: appBaseUrl,
  });

  return {
    status: pay.status,
    amount: pay.amount,
    preferenceId: pref.preferenceId,
    initPoint: pref.initPoint,
    sandboxInitPoint: pref.sandboxInitPoint,
    mode: pref.mode,
  };
});

const syncPayment = asCustomer(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const [s] = await db.select().from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
  if (!s || s.customerId !== user.id) throw new ActionError("No encontramos ese envío.", 404);

  const [pay] = await db.select().from(payments).where(eq(payments.shipmentId, s.id)).limit(1);
  if (!pay) return { status: "pending" as const };

  const externalId = typeof input.externalPaymentId === "string" ? input.externalPaymentId.trim() : null;

  if (externalId && !externalId.startsWith("sim_")) {
    try {
      const verified = await verifyPaymentWithMercadoPago(externalId);
      if (verified.shipmentId === s.id) {
        await applyPaymentUpdate({
          paymentId: pay.id,
          shipmentId: s.id,
          status: verified.status,
          externalPaymentId: externalId,
          paymentMethodId: verified.paymentMethodId,
          paymentTypeId: verified.paymentTypeId,
          payerEmail: verified.payerEmail,
          processingFee: verified.processingFee,
          eventType: "client.sync",
          externalEventId: `sync_${externalId}_${Date.now()}`,
          verified: true,
        });
      }
    } catch (e) {
      console.error("[FleteYa MP] Error al sincronizar pago con API de Mercado Pago:", e);
    }
  }

  const [current] = await db.select().from(payments).where(eq(payments.id, pay.id)).limit(1);
  return { status: current?.status ?? pay.status };
});

export const clientActions: Record<string, Handler> = {
  "client.estimate": estimate,
  "client.createShipment": createShipment,
  "client.acceptQuote": acceptQuote,
  "client.cancelShipment": cancelShipment,
  "client.rate": rate,
  "client.createPaymentPreference": createPaymentPreference,
  "client.syncPayment": syncPayment,
};
