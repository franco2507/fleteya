import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  driverBalances,
  driverDocuments,
  driverProfiles,
  files,
  payments,
  shipmentDismissals,
  shipmentQuotes,
  shipmentStops,
  shipmentTracking,
  shipments,
  users,
  vehicles,
} from "@/db/schema";
import {
  DOC_LABEL,
  DOC_TYPES,
  IN_PROGRESS_STATUSES,
  OPEN_STATUSES,
  VEHICLE_TYPES,
  canServe,
  requiredDocs,
  shipmentCode,
  type ShipmentStatus,
} from "@/lib/domain";
import { dateTime, firstName, money } from "@/lib/format";
import { validCoord } from "@/lib/geo";
import { splitCommission } from "@/lib/pricing";
import { ActionError, asApprovedDriver, asDriver, type Handler, type Input } from "../core";
import { notify, notifyAdmins } from "../notify";
import { publishLive } from "../realtime";
import { getSettings, vehicleLimitsOf } from "../settings";
import { addHistory, assignTx } from "../shipments";
import { v } from "../validate";
import { checkDeliveryCode } from "../delivery-code";

async function driverContext(userId: number) {
  const [r] = await db
    .select({ isAvailable: driverProfiles.isAvailable, status: driverProfiles.status, vehicleType: vehicles.type })
    .from(driverProfiles)
    .leftJoin(vehicles, eq(vehicles.driverId, driverProfiles.userId))
    .where(eq(driverProfiles.userId, userId))
    .limit(1);
  if (!r || !r.vehicleType) throw new ActionError("Primero cargá los datos de tu vehículo.");
  return { isAvailable: r.isAvailable, vehicleType: r.vehicleType };
}

/** Alta y actualización de datos, vehículo y documentación del repartidor. */
const saveOnboarding = asDriver(async (input, user) => {
  const dni = v.dni(input.dni);
  const address = v.str(input.address, "Dirección", { min: 5, max: 160 });
  const veh = (input.vehicle ?? {}) as Input;
  const type = v.oneOf(veh.type, "Tipo de vehículo", VEHICLE_TYPES);
  const brand = v.str(veh.brand, "Marca", { min: 2, max: 40 });
  const model = v.str(veh.model, "Modelo", { min: 1, max: 40 });
  const plate = v.str(veh.plate, "Patente", { min: 5, max: 10 }).toUpperCase().replace(/[\s-]+/g, "");
  const docsIn = (input.documents ?? {}) as Input;
  const avatar = v.uuid(input.avatarFileId);

  return db.transaction(async (tx) => {
    const [profile] = await tx.select().from(driverProfiles).where(eq(driverProfiles.userId, user.id)).for("update");
    if (!profile) throw new ActionError("No encontramos tu perfil de repartidor.", 404);
    if (profile.status === "suspended") throw new ActionError("Tu cuenta de repartidor está suspendida. Contactá al soporte.", 403);

    let changedDocs = 0;
    for (const t of DOC_TYPES) {
      const fid = v.uuid(docsIn[t]);
      if (!fid) continue;
      const [cur] = await tx
        .select({ fileId: driverDocuments.fileId })
        .from(driverDocuments)
        .where(and(eq(driverDocuments.driverId, user.id), eq(driverDocuments.type, t)))
        .limit(1);
      if (cur?.fileId === fid) continue;
      const [f] = await tx
        .select({ id: files.id })
        .from(files)
        .where(and(eq(files.id, fid), eq(files.ownerId, user.id), eq(files.purpose, "document")))
        .limit(1);
      if (!f) throw new ActionError(`El archivo de "${DOC_LABEL[t]}" no es válido. Volvé a subirlo.`);
      await tx
        .insert(driverDocuments)
        .values({ driverId: user.id, type: t, fileId: fid })
        .onConflictDoUpdate({
          target: [driverDocuments.driverId, driverDocuments.type],
          set: { fileId: fid, status: "pending", updatedAt: new Date() },
        });
      changedDocs++;
    }

    if (avatar) {
      const [f] = await tx
        .select({ id: files.id })
        .from(files)
        .where(and(eq(files.id, avatar), eq(files.ownerId, user.id), eq(files.purpose, "avatar")))
        .limit(1);
      if (!f) throw new ActionError("La foto de perfil no es válida. Volvé a subirla.");
      await tx.update(users).set({ avatarFileId: avatar, updatedAt: new Date() }).where(eq(users.id, user.id));
    }

    const [prevVehicle] = await tx.select().from(vehicles).where(eq(vehicles.driverId, user.id)).limit(1);
    const vehicleChanged = !prevVehicle || prevVehicle.type !== type || prevVehicle.plate !== plate;
    await tx
      .insert(vehicles)
      .values({ driverId: user.id, type, brand, model, plate })
      .onConflictDoUpdate({ target: vehicles.driverId, set: { type, brand, model, plate, updatedAt: new Date() } });

    const docs = await tx.select({ type: driverDocuments.type }).from(driverDocuments).where(eq(driverDocuments.driverId, user.id));
    const have = new Set(docs.map((d) => d.type));
    const missing = requiredDocs(type).filter((t) => !have.has(t));
    const [u] = await tx.select({ avatarFileId: users.avatarFileId }).from(users).where(eq(users.id, user.id)).limit(1);
    const needsPhoto = !u?.avatarFileId;
    const complete = missing.length === 0 && !needsPhoto;

    let status = profile.status;
    if ((profile.status === "incomplete" || profile.status === "rejected") && complete) status = "pending";
    const submitted = status === "pending" && profile.status !== "pending";
    await tx
      .update(driverProfiles)
      .set({
        dni,
        address,
        status,
        submittedAt: submitted ? new Date() : profile.submittedAt,
        rejectionReason: submitted ? null : profile.rejectionReason,
      })
      .where(eq(driverProfiles.userId, user.id));

    if (submitted) {
      await notifyAdmins(tx, {
        type: "driver_docs_pending",
        title: "Nueva documentación pendiente",
        body: `${user.fullName} envió su documentación y espera aprobación.`,
        link: `/admin/repartidores/${user.id}`,
      });
    } else if (profile.status === "approved" && (changedDocs > 0 || vehicleChanged)) {
      await notifyAdmins(tx, {
        type: "driver_docs_pending",
        title: "Documentación actualizada",
        body: `${user.fullName} actualizó ${vehicleChanged ? "su vehículo" : "su documentación"}. Conviene revisarla.`,
        link: `/admin/repartidores/${user.id}`,
      });
    }
    return { status, missing: missing.map((t) => DOC_LABEL[t]), needsPhoto };
  });
});

const setAvailability = asApprovedDriver(async (input, user) => {
  const available = input.available === true;
  if (available) await driverContext(user.id);
  await db.update(driverProfiles).set({ isAvailable: available }).where(eq(driverProfiles.userId, user.id));
  return { available };
});

const quote = asApprovedDriver(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el pedido");
  const price = v.int(input.price, "Precio", { min: 500, max: 5_000_000 });
  const etaPickupMin = v.int(input.etaPickupMin, "Tiempo de llegada al retiro", { min: 1, max: 600 });
  const etaDeliveryMin = v.int(input.etaDeliveryMin, "Tiempo de entrega", { min: 1, max: 1440 });
  const message = v.opt(input.message, 240);
  const me = await driverContext(user.id);
  if (!me.isAvailable) throw new ActionError("Conectate para poder cotizar pedidos.");
  const settings = await getSettings();
  const limits = vehicleLimitsOf(settings);
  const { scheduledLeadHours } = settings;

  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s) throw new ActionError("El pedido no existe.", 404);
    if (s.customerId === user.id) throw new ActionError("No podés cotizar tus propios envíos.");
    if (!OPEN_STATUSES.includes(s.status)) throw new ActionError("Este pedido ya fue asignado o cancelado.", 409);
    if (!canServe(me.vehicleType, s, limits)) throw new ActionError("Tu vehículo no tiene la capacidad de carga para este pedido.");
    const opensAt = s.mode === "scheduled" && s.scheduledAt ? s.scheduledAt.getTime() - scheduledLeadHours * 3_600_000 : 0;
    if (opensAt > Date.now()) {
      throw new ActionError(
        `Es un envío programado para el ${dateTime(s.scheduledAt)}. Se habilita para cotizar el ${dateTime(new Date(opensAt))}.`,
        409,
      );
    }
    const [existing] = await tx
      .select()
      .from(shipmentQuotes)
      .where(and(eq(shipmentQuotes.shipmentId, s.id), eq(shipmentQuotes.driverId, user.id)))
      .limit(1);
    const now = new Date();
    if (existing) {
      if (existing.status !== "pending" && existing.status !== "withdrawn") {
        throw new ActionError("Tu cotización para este pedido ya está cerrada.", 409);
      }
      await tx
        .update(shipmentQuotes)
        .set({ price, etaPickupMin, etaDeliveryMin, message, status: "pending", updatedAt: now })
        .where(eq(shipmentQuotes.id, existing.id));
    } else {
      await tx.insert(shipmentQuotes).values({ shipmentId: s.id, driverId: user.id, price, etaPickupMin, etaDeliveryMin, message });
    }
    if (s.status === "searching") {
      await tx.update(shipments).set({ status: "quoting", updatedAt: now }).where(eq(shipments.id, s.id));
      await addHistory(tx, s.id, "quoting", null);
    }
    await tx
      .delete(shipmentDismissals)
      .where(and(eq(shipmentDismissals.shipmentId, s.id), eq(shipmentDismissals.driverId, user.id)));
    const updated = existing?.status === "pending";
    await notify(tx, s.customerId, {
      type: "quote_received",
      title: updated ? "Cotización actualizada" : "Nueva cotización recibida",
      body: `${firstName(user.fullName)} cotizó ${money(price)} para tu envío ${shipmentCode(s.id)}.`,
      link: `/cliente/envios/${s.id}`,
    });
    return { updated };
  });
});

const withdrawQuote = asApprovedDriver(async (input, user) => {
  const quoteId = v.id(input.quoteId, "la cotización");
  const [q0] = await db
    .select()
    .from(shipmentQuotes)
    .where(and(eq(shipmentQuotes.id, quoteId), eq(shipmentQuotes.driverId, user.id)))
    .limit(1);
  if (!q0) throw new ActionError("La cotización no existe.", 404);
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, q0.shipmentId)).for("update");
    const done = await tx
      .update(shipmentQuotes)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(and(eq(shipmentQuotes.id, quoteId), eq(shipmentQuotes.status, "pending")))
      .returning({ id: shipmentQuotes.id });
    if (done.length === 0) throw new ActionError("La cotización ya no se puede retirar.", 409);
    if (s && s.status === "quoting") {
      const [left] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(shipmentQuotes)
        .where(and(eq(shipmentQuotes.shipmentId, s.id), eq(shipmentQuotes.status, "pending")));
      if (left.n === 0) {
        await tx.update(shipments).set({ status: "searching", updatedAt: new Date() }).where(eq(shipments.id, s.id));
        await addHistory(tx, s.id, "searching", null, "Sin cotizaciones vigentes");
      }
    }
    return {};
  });
});

const dismiss = asApprovedDriver(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el pedido");
  const [s] = await db.select({ id: shipments.id }).from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
  if (!s) throw new ActionError("El pedido no existe.", 404);
  await db.insert(shipmentDismissals).values({ shipmentId, driverId: user.id }).onConflictDoNothing();
  return {};
});

/** El repartidor acepta directamente el precio propuesto por el cliente (si el cliente habilitó esa modalidad). */
const acceptOffer = asApprovedDriver(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el pedido");
  const me = await driverContext(user.id);
  if (!me.isAvailable) throw new ActionError("Conectate para poder tomar pedidos.");
  const settings = await getSettings();
  const limits = vehicleLimitsOf(settings);
  const { scheduledLeadHours } = settings;
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s) throw new ActionError("El pedido no existe.", 404);
    if (s.customerId === user.id) throw new ActionError("No podés tomar tus propios envíos.");
    if (!OPEN_STATUSES.includes(s.status)) throw new ActionError("Este pedido ya fue asignado a otro repartidor o cancelado.", 409);
    if (!s.instantAccept || !s.customerPrice) throw new ActionError("Este pedido no admite aceptación directa. Enviá una cotización.");
    if (!canServe(me.vehicleType, s, limits)) throw new ActionError("Tu vehículo no tiene la capacidad de carga para este pedido.");
    if (s.mode === "scheduled" && s.scheduledAt && s.scheduledAt.getTime() - scheduledLeadHours * 3_600_000 > Date.now()) {
      throw new ActionError(`Es un envío programado para el ${dateTime(s.scheduledAt)}. Se habilita ${scheduledLeadHours} h antes del retiro.`, 409);
    }
    const now = new Date();
    const values = { price: s.customerPrice, etaPickupMin: 15, etaDeliveryMin: s.durationMin + 20, status: "accepted" as const, updatedAt: now };
    const [q] = await tx
      .insert(shipmentQuotes)
      .values({ shipmentId: s.id, driverId: user.id, ...values })
      .onConflictDoUpdate({ target: [shipmentQuotes.shipmentId, shipmentQuotes.driverId], set: values })
      .returning({ id: shipmentQuotes.id });
    await assignTx(tx, s, { driverId: user.id, price: s.customerPrice, quoteId: q.id, actor: { id: user.id, role: "driver" } });
    await notify(tx, s.customerId, {
      type: "driver_selected",
      title: "Repartidor seleccionado",
      body: `${firstName(user.fullName)} aceptó tu precio de ${money(s.customerPrice)} para el envío ${shipmentCode(s.id)}.`,
      link: `/cliente/envios/${s.id}`,
    });
    return { shipmentId: s.id };
  });
});

const NEXT: Partial<Record<ShipmentStatus, ShipmentStatus>> = {
  assigned: "to_pickup",
  to_pickup: "picked_up",
  picked_up: "in_transit",
};
const ADVANCE_NOTICE: Partial<Record<ShipmentStatus, { title: string; body: (n: string, c: string) => string }>> = {
  to_pickup: { title: "Repartidor en camino", body: (n, c) => `${n} está yendo a retirar tu envío ${c}. Ya podés seguirlo en el mapa.` },
  picked_up: { title: "Paquete retirado", body: (n, c) => `${n} ya retiró el paquete del envío ${c}.` },
  in_transit: { title: "En camino a destino", body: (n, c) => `Tu envío ${c} está viajando hacia el destino.` },
};

const advance = asApprovedDriver(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const to = v.oneOf(input.to, "estado", ["to_pickup", "picked_up", "in_transit"] as const);
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s || s.driverId !== user.id) throw new ActionError("No encontramos ese envío entre tus asignados.", 404);
    if (NEXT[s.status] !== to) throw new ActionError("El envío cambió de estado. Actualizá la pantalla e intentá de nuevo.", 409);

    // Validación crítica: el repartidor no puede comenzar el viaje al retiro si el pago no está aprobado en el backend
    if (to === "to_pickup") {
      const [pay] = await tx
        .select({ status: payments.status, amount: payments.amount })
        .from(payments)
        .where(eq(payments.shipmentId, s.id))
        .limit(1);

      if (!pay || pay.status !== "approved") {
        throw new ActionError(
          "El cliente aún no completó el pago del envío con Mercado Pago. Podrás comenzar el viaje cuando el pago esté confirmado.",
          400,
        );
      }
    }

    // Un retiro programado no se puede confirmar mucho antes del horario acordado.
    if (to === "picked_up" && s.mode === "scheduled" && s.scheduledAt && Date.now() < s.scheduledAt.getTime() - 15 * 60_000) {
      throw new ActionError(`El retiro está programado para el ${dateTime(s.scheduledAt)}. Todavía no podés confirmarlo.`, 409);
    }
    const now = new Date();
    await tx
      .update(shipments)
      .set({ status: to, updatedAt: now, pickedUpAt: to === "picked_up" ? now : s.pickedUpAt })
      .where(eq(shipments.id, s.id));
    await addHistory(tx, s.id, to, { id: user.id, role: "driver" });
    const n = ADVANCE_NOTICE[to]!;
    await notify(tx, s.customerId, {
      type: `shipment_${to}`,
      title: n.title,
      body: n.body(firstName(user.fullName), shipmentCode(s.id)),
      link: `/cliente/envios/${s.id}`,
    });
    return { status: to };
  });
});

const completeStop = asApprovedDriver(async (input, user) => {
  const stopId = v.id(input.stopId, "la parada");
  const [row] = await db
    .select({ stop: shipmentStops, driverId: shipments.driverId, status: shipments.status })
    .from(shipmentStops)
    .innerJoin(shipments, eq(shipments.id, shipmentStops.shipmentId))
    .where(eq(shipmentStops.id, stopId))
    .limit(1);
  if (!row || row.driverId !== user.id) throw new ActionError("No encontramos esa parada.", 404);
  if (!IN_PROGRESS_STATUSES.includes(row.status)) throw new ActionError("Solo podés marcar paradas durante el viaje.");
  await db
    .update(shipmentStops)
    .set({ completedAt: new Date() })
    .where(and(eq(shipmentStops.id, stopId), isNull(shipmentStops.completedAt)));
  return {};
});

const deliver = asApprovedDriver(async (input, user) => {
  const shipmentId = v.id(input.shipmentId, "el envío");
  const receiverName = v.str(input.receiverName, "Nombre de quien recibió", { min: 2, max: 80 });
  const photoId = v.uuid(input.photoFileId);
  const settings = await getSettings();
  const result = await db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for("update");
    if (!s || s.driverId !== user.id) throw new ActionError("No encontramos ese envío entre tus asignados.", 404);
    if (s.status !== "in_transit") throw new ActionError("Para confirmar la entrega el envío debe estar en camino a destino.", 409);
    if (photoId) {
      const [f] = await tx
        .select({ id: files.id })
        .from(files)
        .where(and(eq(files.id, photoId), eq(files.ownerId, user.id), eq(files.purpose, "delivery")))
        .limit(1);
      if (!f) throw new ActionError("La foto de entrega no es válida. Volvé a subirla.");
    }
    const codeError = await checkDeliveryCode(tx, s, input.deliveryCode);
    if (codeError) return codeError;
    const now = new Date();
    const amount = s.agreedPrice ?? 0;
    const [pay] = await tx.select().from(payments).where(eq(payments.shipmentId, s.id)).limit(1);
    const commissionPct = pay?.commissionPct ?? settings.commissionPct;
    const commission = pay?.commissionAmount ?? Math.round((amount * commissionPct) / 100);
    const net = pay?.driverNet ?? (amount - commission);

    await tx
      .update(shipments)
      .set({ status: "delivered", deliveredAt: now, deliveryReceiverName: receiverName, deliveryPhotoFileId: photoId, deliveryCodeVerifiedAt: now, deliveryCodeAttempts: 0, deliveryCodeLockedUntil: null, updatedAt: now })
      .where(eq(shipments.id, s.id));

    // Si por alguna razón histórica no existiera el registro de pago, se asegura
    if (!pay) {
      await tx
        .insert(payments)
        .values({
          shipmentId: s.id,
          customerId: s.customerId,
          driverId: user.id,
          amount,
          commissionPct,
          commissionAmount: commission,
          driverNet: net,
          status: "approved",
          paymentProvider: "mercadopago",
        })
        .onConflictDoNothing();
    }

    // Registrar o confirmar saldo pendiente de liquidación en driver_balances
    await tx
      .insert(driverBalances)
      .values({
        driverId: user.id,
        shipmentId: s.id,
        grossAmount: amount,
        platformCommission: commission,
        processingFee: pay?.processingFee ?? 0,
        netAmount: net,
        settlementStatus: "pending",
      })
      .onConflictDoUpdate({
        target: driverBalances.shipmentId,
        set: {
          grossAmount: amount,
          platformCommission: commission,
          netAmount: net,
        },
      });

    await tx
      .update(driverProfiles)
      .set({ tripsCount: sql`${driverProfiles.tripsCount} + 1` })
      .where(eq(driverProfiles.userId, user.id));
    await addHistory(tx, s.id, "delivered", { id: user.id, role: "driver" }, `Recibió: ${receiverName} · Código de entrega verificado`);
    await notify(tx, s.customerId, {
      type: "shipment_delivered",
      title: "Paquete entregado",
      body: `Tu envío ${shipmentCode(s.id)} fue entregado a ${receiverName}. Calificá a tu repartidor.`,
      link: `/cliente/envios/${s.id}`,
    });
    return { net };
  });
  if ("error" in result) throw new ActionError(result.error, result.status);
  return result;
});

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** Posición real informada por el dispositivo del repartidor. */
const location = asApprovedDriver(async (input, user) => {
  const p = { lat: num(input.lat) ?? NaN, lng: num(input.lng) ?? NaN };
  if (!validCoord(p)) throw new ActionError("Ubicación inválida.");
  const now = new Date();
  const [prof] = await db
    .select({ at: driverProfiles.lastLocationAt })
    .from(driverProfiles)
    .where(eq(driverProfiles.userId, user.id))
    .limit(1);
  if (prof?.at && now.getTime() - prof.at.getTime() < 2500) return { tracking: 0 };
  await db.update(driverProfiles).set({ lastLat: p.lat, lastLng: p.lng, lastLocationAt: now }).where(eq(driverProfiles.userId, user.id));
  const active = await db
    .select({ id: shipments.id, customerId: shipments.customerId })
    .from(shipments)
    .where(and(eq(shipments.driverId, user.id), inArray(shipments.status, IN_PROGRESS_STATUSES)));
  if (active.length) {
    await db.insert(shipmentTracking).values(
      active.map((a) => ({
        shipmentId: a.id,
        driverId: user.id,
        lat: p.lat,
        lng: p.lng,
        accuracy: num(input.accuracy),
        heading: num(input.heading),
        speed: num(input.speed),
        recordedAt: now,
      })),
    );
  }
  // Aviso inmediato: el cliente mueve el repartidor en el mapa sin esperar el sondeo.
  for (const a of active) {
    void publishLive({ u: a.customerId, s: a.id });
    void publishLive({ u: user.id, s: a.id });
  }
  return { tracking: active.length };
});

export const driverActions: Record<string, Handler> = {
  "driver.saveOnboarding": saveOnboarding,
  "driver.setAvailability": setAvailability,
  "driver.quote": quote,
  "driver.withdrawQuote": withdrawQuote,
  "driver.dismiss": dismiss,
  "driver.acceptOffer": acceptOffer,
  "driver.advance": advance,
  "driver.completeStop": completeStop,
  "driver.deliver": deliver,
  "driver.location": location,
};
