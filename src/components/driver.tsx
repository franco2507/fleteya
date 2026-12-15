"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MapPinOff, Radio } from "lucide-react";
import { rpc } from "@/lib/client-api";
import { watchDevicePosition, type DeviceLocationError, type DevicePosition } from "@/lib/device-location";
import {
  DOC_LABEL,
  DOC_TYPES,
  SIZE_LABEL,
  VEHICLE_LABEL,
  VEHICLE_TYPES,
  requiredDocs,
  type DocType,
  type DriverStatus,
  type PaymentStatus,
  type ShipmentStatus,
  type VehicleType,
} from "@/lib/domain";
import { kg, km, money } from "@/lib/format";
import type { Zone } from "@/lib/geo";
import { splitCommission } from "@/lib/pricing";
import type { AvailableOrder } from "@/server/driver-data";
import MapView, { type MapMarker } from "./MapView";
import { ActionButton, ErrorNote, FileUpload, Modal, Spinner, useAction, useGentleRefresh, useNav } from "./client";
import { PackagePhotosGallery } from "./package-photos";
import { Pill, RouteLines } from "./ui";

/** Conectarse / desconectarse para recibir pedidos. */
export function AvailabilityToggle({ available, compact }: { available: boolean; compact?: boolean }) {
  const router = useNav();
  const { run, pending, error } = useAction();
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        aria-pressed={available}
        className={`btn ${compact ? "" : "btn-lg"} w-full ${available ? "bg-white/10 text-white hover:bg-white/15" : "btn-lime"}`}
        onClick={async () => {
          const res = await run("driver.setAvailability", { available: !available });
          if (res) router.refresh();
        }}
      >
        {pending ? <Spinner /> : null}
        {available ? "Desconectarme" : "Conectarme y recibir pedidos"}
      </button>
      {error ? <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p> : null}
    </div>
  );
}

/** Mapa con los retiros de los pedidos disponibles y la posición del propio repartidor. */
export function OrdersMap({ zone, orders }: { zone: Zone; orders: { id: number; lat: number; lng: number }[] }) {
  const router = useNav();
  const markers = useMemo<MapMarker[]>(
    () => orders.map((o) => ({ id: `o${o.id}`, kind: "order", lat: o.lat, lng: o.lng, label: "$", title: "Pedido disponible" })),
    [orders],
  );
  return <MapView zone={zone} markers={markers} showMe className="h-64" onMarkerClick={() => router.push("/repartidor/pedidos")} />;
}

/** Pedido disponible: permite cotizar, modificar el precio, aceptar el precio del cliente o rechazarlo. */
export function OrderCard({ order, commissionPct }: { order: AvailableOrder; commissionPct: number }) {
  const router = useNav();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const q = order.myQuote;
  const [price, setPrice] = useState(String(q?.price ?? order.referencePrice));
  const [etaPickup, setEtaPickup] = useState(String(q?.etaPickupMin ?? 15));
  const [etaDelivery, setEtaDelivery] = useState(String(q?.etaDeliveryMin ?? order.durationMin + 25));
  const [message, setMessage] = useState(q?.message ?? "");
  const net = splitCommission(Number(price) || 0, commissionPct).net;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await run("driver.quote", { shipmentId: order.id, price, etaPickupMin: etaPickup, etaDeliveryMin: etaDelivery, message });
    if (res) {
      setOpen(false);
      router.refresh();
    }
  }

  return (
    <article className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-display text-sm font-bold text-navy/70">{order.code}</span>
          <Pill tone={order.whenLabel.startsWith("Programado") ? "navy" : "lime"}>{order.whenLabel}</Pill>
        </div>
        <span className="text-right">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-navy/50">Precio orientativo</span>
          <span className="font-display text-xl font-extrabold">{money(order.referencePrice)}</span>
        </span>
      </div>
      <div className="mt-3">
        <RouteLines origin={order.originAddress} dest={order.destAddress} stops={Array.from({ length: order.stops }, () => "Parada intermedia")} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Pill>{km(order.distanceKm)}</Pill>
        <Pill>{kg(order.weightKg)}</Pill>
        <Pill tone="lime">
          {order.recommendedVehicle ? `Recomendado: ${VEHICLE_LABEL[order.recommendedVehicle]}` : VEHICLE_LABEL[order.requiredVehicle]}
        </Pill>
        {order.packageSize ? <Pill>{SIZE_LABEL[order.packageSize]}</Pill> : null}
      </div>
      <p className="mt-3 text-sm text-navy/70">
        {order.packageDescription}
        {order.notes ? ` · ${order.notes}` : ""}
      </p>

      {/* Fotografías del paquete para inspección visual del repartidor */}
      {order.packagePhotos && order.packagePhotos.length > 0 ? (
        <div className="mt-3 pt-3 border-t border-navy/8">
          <PackagePhotosGallery
            photos={order.packagePhotos}
            title="Fotos del paquete cargadas por el cliente"
            subtitle="Tocar para ampliar e inspeccionar dimensiones"
          />
        </div>
      ) : null}

      {q && !open ? (
        <div className="mt-4 rounded-2xl bg-lime/40 p-3.5">
          <p className="text-sm font-bold">Tu cotización: {money(q.price)}</p>
          <p className="text-xs text-navy/65">
            Retiro en ~{q.etaPickupMin} min · entrega en ~{q.etaDeliveryMin} min · esperando respuesta del cliente
          </p>
        </div>
      ) : null}

      {open ? (
        <form onSubmit={submit} className="mt-4 space-y-3 rounded-2xl bg-navy/5 p-4">
          <label className="block">
            <span className="label">Precio que querés cobrar ($)</span>
            <input className="input" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />
            <span className="hint block">
              Comisión FleteYa {commissionPct}% · recibís <strong>{money(net)}</strong>
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">Llego al retiro en (min)</span>
              <input className="input" inputMode="numeric" value={etaPickup} onChange={(e) => setEtaPickup(e.target.value.replace(/\D/g, ""))} />
            </label>
            <label className="block">
              <span className="label">Entrego en (min)</span>
              <input className="input" inputMode="numeric" value={etaDelivery} onChange={(e) => setEtaDelivery(e.target.value.replace(/\D/g, ""))} />
            </label>
          </div>
          <label className="block">
            <span className="label">Mensaje para el cliente (opcional)</span>
            <input className="input" value={message} maxLength={240} placeholder="Ej. tengo baúl térmico, estoy a 5 cuadras…" onChange={(e) => setMessage(e.target.value)} />
          </label>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cerrar
            </button>
            <button type="submit" className="btn btn-lime flex-1" disabled={pending}>
              {pending ? <Spinner /> : null}
              {q ? "Actualizar cotización" : "Enviar cotización"}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={`btn flex-1 ${q ? "btn-outline" : "btn-lime"}`} onClick={() => setOpen(true)}>
            {q ? "Modificar precio" : "Cotizar"}
          </button>
          {order.instantAccept && order.customerPrice ? (
            <ActionButton
              action="driver.acceptOffer"
              input={{ shipmentId: order.id }}
              className="btn btn-navy flex-1"
              redirectTo={`/repartidor/viaje/${order.id}`}
              confirm={{
                title: `¿Tomar el pedido por ${money(order.customerPrice)}?`,
                text: "El cliente habilitó la aceptación directa: el envío queda asignado a vos en el momento.",
                cta: "Sí, tomar pedido",
              }}
            >
              Aceptar {money(order.customerPrice)}
            </ActionButton>
          ) : null}
          {q ? (
            <ActionButton
              action="driver.withdrawQuote"
              input={{ quoteId: q.id }}
              className="btn btn-ghost"
              confirm={{ title: "¿Retirar tu cotización?", text: "El cliente dejará de verla. Podés volver a cotizar mientras el pedido siga abierto.", cta: "Retirar", danger: true }}
            >
              Retirar
            </ActionButton>
          ) : (
            <ActionButton
              action="driver.dismiss"
              input={{ shipmentId: order.id }}
              className="btn btn-ghost"
              confirm={{ title: "¿Rechazar este pedido?", text: "Dejará de aparecer en tu lista de pedidos disponibles.", cta: "Rechazar pedido", danger: true }}
            >
              Rechazar
            </ActionButton>
          )}
        </div>
      )}
    </article>
  );
}

const NEXT_STEP: Partial<Record<ShipmentStatus, { to: string; label: string; title: string; text: string }>> = {
  assigned: {
    to: "to_pickup",
    label: "Comenzar viaje hacia el retiro",
    title: "¿Salís hacia el retiro?",
    text: "El cliente va a recibir un aviso y podrá ver tu ubicación en el mapa durante el servicio.",
  },
  to_pickup: {
    to: "picked_up",
    label: "Confirmar paquete retirado",
    title: "¿Ya tenés el paquete?",
    text: "Confirmá solo cuando el paquete esté en tu poder.",
  },
  picked_up: {
    to: "in_transit",
    label: "Comenzar traslado",
    title: "¿Comenzás el traslado a destino?",
    text: "El cliente verá que el paquete está en camino.",
  },
};

/** Acciones del viaje: cada una actualiza el estado para el cliente y administración. */
export function TripActions({
  shipmentId,
  status,
  recipientName,
  paymentStatus,
  pickupNavigationUrl,
  nextNavigationUrl,
}: {
  shipmentId: number;
  status: ShipmentStatus;
  recipientName: string;
  paymentStatus?: PaymentStatus | null;
  pickupNavigationUrl?: string;
  nextNavigationUrl?: string;
}) {
  const router = useNav();
  const { run, pending, error, setError } = useAction();
  const [open, setOpen] = useState(false);
  const [receiver, setReceiver] = useState(recipientName);
  const [photo, setPhoto] = useState<string | null>(null);
  const [deliveryCode, setDeliveryCode] = useState("");
  const step = NEXT_STEP[status];

  // Si está asignado y el pago de Mercado Pago aún no está aprobado, se bloquea el inicio y se explica con claridad
  if (status === "assigned" && paymentStatus !== "approved") {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl bg-white/10 p-4 text-center">
          <p className="text-xs uppercase tracking-wider text-amber-300 font-bold">Esperando confirmación de pago</p>
          <p className="mt-1 text-sm text-white/80">
            El cliente debe completar el pago de este envío con Mercado Pago. En cuanto el pago se apruebe en el sistema,
            se activará el botón para comenzar el viaje hacia el retiro.
          </p>
        </div>
        <button type="button" disabled className="btn btn-lime btn-lg w-full opacity-40 cursor-not-allowed">
          Comenzar viaje hacia el retiro
        </button>
      </div>
    );
  }

  if (step) {
    return (
      <ActionButton
        action="driver.advance"
        input={{ shipmentId, to: step.to }}
        className="btn btn-lime btn-lg w-full"
        navigationHref={status === "assigned" ? pickupNavigationUrl : nextNavigationUrl}
        confirm={{ title: step.title, text: status === "assigned" ? `${step.text} Al confirmar se abre Google Maps hacia el retiro.` : status === "to_pickup" ? `${step.text} Después se abrirá Google Maps hacia la siguiente parada o entrega.` : step.text, cta: "Confirmar" }}
      >
        {step.label}
      </ActionButton>
    );
  }
  if (status !== "in_transit") return null;

  async function deliver(e: FormEvent) {
    e.preventDefault();
    if (receiver.trim().length < 2) return setError("Indicá el nombre de quien recibió el paquete.");
    if (!/^\d{6}$/.test(deliveryCode)) return setError("Ingresá el código de entrega de 6 dígitos que te da el cliente.");
    const res = await run("driver.deliver", { shipmentId, receiverName: receiver, photoFileId: photo, deliveryCode });
    if (res) {
      setOpen(false);
      router.refresh();
    }
  }

  return (
    <>
      <button type="button" className="btn btn-lime btn-lg w-full" onClick={() => (setError(null), setOpen(true))}>
        Confirmar entrega
      </button>
      <Modal open={open} onClose={() => !pending && setOpen(false)} title="Confirmar entrega">
        <form onSubmit={deliver} className="mt-4 space-y-4">
          <label className="block">
            <span className="label">Nombre de quien recibió</span>
            <input className="input" value={receiver} maxLength={80} onChange={(e) => setReceiver(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Código de entrega <span className="text-red-700">*</span></span>
            <input className="input text-center font-mono text-xl tracking-[0.25em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-required="true" value={deliveryCode} onChange={(e) => setDeliveryCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" aria-label="Código de entrega" />
            <span className="hint block">Pedile al cliente o a quien recibe el código de 6 dígitos. Sin él no se puede cerrar el viaje.</span>
          </label>
          <FileUpload label="Foto de la entrega (opcional)" purpose="delivery" value={photo} onChange={setPhoto} accept="image/*" capture="environment" hint="Sacá una foto del paquete entregado" />
          <p className="text-xs text-navy/55">Se registran la fecha y la hora, y el cliente recibe el aviso al instante.</p>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex flex-col-reverse gap-2">
            <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => setOpen(false)}>
              Volver
            </button>
            <button type="submit" className="btn btn-lime" disabled={pending}>
              {pending ? <Spinner /> : null} Marcar como entregado
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

/**
 * Envía periódicamente la ubicación real del dispositivo mientras hay un envío en curso.
 * Funciona con la app abierta en el teléfono del repartidor y con su permiso de ubicación.
 */
export function LocationReporter({ active }: { active: boolean }) {
  const [state, setState] = useState<"idle" | "ok" | DeviceLocationError>("idle");
  const lastSent = useRef(0);
  const lastPos = useRef<DevicePosition | null>(null);

  useEffect(() => {
    if (!active) return;
    const send = () => {
      if (!lastPos.current) return;
      lastSent.current = Date.now();
      rpc("driver.location", { ...lastPos.current }).catch(() => {});
    };
    const stop = watchDevicePosition(
      (p) => {
        lastPos.current = p;
        setState("ok");
        if (Date.now() - lastSent.current >= 5000) send();
      },
      // Un fallo momentáneo de señal no borra el estado si ya veníamos compartiendo la ubicación.
      (e) => setState((cur) => (cur === "ok" && e === "unavailable" ? cur : e)),
    );
    // Si el repartidor está detenido, se reenvía la última posición conocida para mantener el seguimiento vigente.
    const keepAlive = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - lastSent.current >= 15_000) send();
    }, 5000);
    // Mantiene la pantalla encendida mientras hay un envío en curso: si el teléfono se bloquea, el navegador deja
    // de informar la ubicación. Si el dispositivo no lo permite, no hace nada.
    type ScreenLock = { release: () => Promise<void> };
    let screenLock: ScreenLock | null = null;
    let finished = false;
    const keepAwake = () => {
      const api = (navigator as unknown as { wakeLock?: { request: (type: "screen") => Promise<ScreenLock> } }).wakeLock;
      if (!api || document.visibilityState !== "visible") return;
      api.request("screen").then(
        (lock) => {
          if (finished) void lock.release().catch(() => {});
          else screenLock = lock;
        },
        () => {},
      );
    };
    keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      stop();
      clearInterval(keepAlive);
      finished = true;
      document.removeEventListener("visibilitychange", keepAwake);
      void screenLock?.release().catch(() => {});
      lastPos.current = null;
      setState("idle");
    };
  }, [active]);

  if (!active || state === "idle") return null;
  if (state === "ok") {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 flex justify-center px-3">
        <span className="flex items-center gap-2 whitespace-nowrap rounded-full bg-navy px-3.5 py-2 text-xs font-semibold text-white shadow-lift">
          <Radio size={14} className="text-lime" /> Compartiendo tu ubicación con el cliente
        </span>
      </div>
    );
  }
  return (
    <div className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md rounded-2xl bg-red-50 p-3.5 text-sm font-medium text-red-800 shadow-lift" role="alert">
      <span className="flex items-start gap-2.5">
        <MapPinOff size={18} className="mt-0.5 shrink-0" />
        {state === "denied"
          ? "Tenés un envío en curso y la ubicación está bloqueada. Activá el permiso de ubicación del navegador para que el cliente pueda seguirte."
          : state === "unavailable"
            ? "No pudimos obtener tu ubicación. Activá el GPS del teléfono para que el cliente pueda seguir el envío en el mapa."
            : "Este dispositivo no permite compartir la ubicación. El cliente no podrá seguir el envío en el mapa."}
      </span>
    </div>
  );
}

type OnboardingInitial = {
  dni: string;
  address: string;
  avatarFileId: string | null;
  vehicle: { type: VehicleType; brand: string; model: string; plate: string } | null;
  documents: Partial<Record<DocType, string>>;
};

/** Alta y actualización de vehículo y documentación del repartidor. */
export function OnboardingForm({ initial, status }: { initial: OnboardingInitial; status: DriverStatus }) {
  const refresh = useGentleRefresh();
  const { run, pending, error } = useAction();
  const [dni, setDni] = useState(initial.dni);
  const [address, setAddress] = useState(initial.address);
  const [avatar, setAvatar] = useState<string | null>(initial.avatarFileId);
  const [vehicle, setVehicle] = useState(initial.vehicle ?? { type: "moto" as VehicleType, brand: "", model: "", plate: "" });
  const [docs, setDocs] = useState<Partial<Record<DocType, string>>>(initial.documents);
  const [result, setResult] = useState<{ status: DriverStatus; missing: string[]; needsPhoto: boolean } | null>(null);
  const required = requiredDocs(vehicle.type);
  const firstTime = status === "incomplete" || status === "rejected";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setResult(null);
    const res = await run<{ status: DriverStatus; missing: string[]; needsPhoto: boolean }>("driver.saveOnboarding", {
      dni,
      address,
      avatarFileId: avatar,
      vehicle,
      documents: docs,
    });
    if (res) {
      setResult(res);
      refresh();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const pendingItems = result ? [...(result.needsPhoto ? ["Foto de perfil"] : []), ...result.missing] : [];

  return (
    <form onSubmit={submit} className="space-y-5">
      {result ? (
        <div className={`rounded-2xl p-4 text-sm font-medium ${pendingItems.length ? "bg-amber-50 text-amber-900" : "bg-lime/50"}`} role="status">
          {pendingItems.length
            ? `Guardamos tus datos. Para enviar la solicitud todavía falta: ${pendingItems.join(", ")}.`
            : result.status === "pending"
              ? "¡Listo! Tu solicitud fue enviada. Administración va a revisarla y te avisamos por notificación."
              : "Cambios guardados."}
        </div>
      ) : null}

      <section className="card space-y-4">
        <h2 className="text-lg font-bold">Tus datos</h2>
        <FileUpload label="Foto de perfil" purpose="avatar" value={avatar} onChange={setAvatar} accept="image/*" capture="user" hint="Obligatoria · la ven los clientes al elegirte" round />
        <div className="grid gap-4">
          <label className="block">
            <span className="label">DNI</span>
            <input className="input" inputMode="numeric" value={dni} onChange={(e) => setDni(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Dirección</span>
            <input className="input" value={address} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} />
          </label>
        </div>
      </section>

      <section className="card space-y-4">
        <h2 className="text-lg font-bold">Vehículo</h2>
        <fieldset>
          <legend className="label">Tipo de vehículo</legend>
          <div className="flex flex-wrap gap-2">
            {VEHICLE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={vehicle.type === t}
                onClick={() => setVehicle({ ...vehicle, type: t })}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${vehicle.type === t ? "bg-navy text-white" : "bg-navy/6 hover:bg-navy/10"}`}
              >
                {VEHICLE_LABEL[t]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4">
          <label className="block">
            <span className="label">Marca</span>
            <input className="input" value={vehicle.brand} placeholder="Ej. Honda" onChange={(e) => setVehicle({ ...vehicle, brand: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Modelo</span>
            <input className="input" value={vehicle.model} placeholder="Ej. Wave 110" onChange={(e) => setVehicle({ ...vehicle, model: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Patente</span>
            <input className="input uppercase" value={vehicle.plate} placeholder="Ej. A123BCD" onChange={(e) => setVehicle({ ...vehicle, plate: e.target.value })} />
          </label>
        </div>
      </section>

      <section className="card space-y-3">
        <div>
          <h2 className="text-lg font-bold">Documentación</h2>
          <p className="text-sm text-navy/60">Subí una foto clara o un PDF de cada documento. Solo vos y administración pueden verlos.</p>
        </div>
        {DOC_TYPES.map((t) => (
          <FileUpload
            key={t}
            label={`${DOC_LABEL[t]}${required.includes(t) ? "" : " (opcional)"}`}
            purpose="document"
            value={docs[t] ?? null}
            onChange={(id) => setDocs((d) => ({ ...d, [t]: id }))}
            accept="image/*,application/pdf"
          />
        ))}
      </section>

      <ErrorNote>{error}</ErrorNote>
      <button type="submit" className="btn btn-lime btn-lg w-full" disabled={pending}>
        {pending ? <Spinner /> : null}
        {firstTime ? "Guardar y enviar para aprobación" : "Guardar cambios"}
      </button>
    </form>
  );
}
