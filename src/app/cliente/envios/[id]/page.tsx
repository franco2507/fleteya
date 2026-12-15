/* eslint-disable @next/next/no-img-element */
import { notFound } from "next/navigation";
import { CheckCircle2, MessageCircle, Phone, XCircle } from "lucide-react";
import { TripMap } from "@/components/MapView";
import { PackagePhotosGallery } from "@/components/package-photos";
import { DeliveryCode } from "@/components/delivery-code";
import { customerDeliveryCode } from "@/server/delivery-code";
import { ActionButton, LiveRefresh, ReportIncident } from "@/components/client";
import { RatingForm } from "@/components/client-forms";
import { Avatar, fileUrl } from "@/components/avatar";
import { PaymentCard, PaymentResultBanner } from "@/components/payment-button";
import { InfoRow, PageHeader, RouteLines, Stars, StatusBadge, Timeline } from "@/components/ui";
import { PAYMENT_STATUS_LABEL } from "@/lib/domain";
import {
  ACTIVE_STATUSES,
  CUSTOMER_CANCELLABLE,
  IN_PROGRESS_STATUSES,
  OPEN_STATUSES,
  SIZE_LABEL,
  STATUS_LABEL,
  VEHICLE_LABEL,
  shipmentCode,
} from "@/lib/domain";
import { dateTime, firstName, kg, km, money, timeAgo, whatsappLink } from "@/lib/format";
import { etaMinutes } from "@/lib/geo";
import { requireCustomer } from "@/server/auth";
import { getSettings, zoneOf } from "@/server/settings";
import { getShipmentDetail } from "@/server/shipments";

export default async function ClientShipmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ payment?: string }>;
}) {
  const user = await requireCustomer();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const d = await getShipmentDetail(id);
  if (!d || d.s.customerId !== user.id) notFound();
  const sp = searchParams ? await searchParams : {};
  const paymentResult = sp?.payment || null;
  const settings = await getSettings();
  const zone = zoneOf(settings);
  const { s, driver } = d;
  const deliveryCode = s.driverId && ACTIVE_STATUSES.includes(s.status) ? await customerDeliveryCode(id, user.id) : null;
  const photoUrl = s.deliveryPhotoFileId ? await fileUrl(s.deliveryPhotoFileId) : "";

  const open = OPEN_STATUSES.includes(s.status);
  const moving = IN_PROGRESS_STATUSES.includes(s.status);
  const live = ACTIVE_STATUSES.includes(s.status);
  const pending = d.quotes.filter((q) => q.status === "pending");
  const origin = { lat: s.originLat, lng: s.originLng };
  const dest = { lat: s.destLat, lng: s.destLng };
  const stopPts = d.stops.map((p) => ({ lat: p.lat, lng: p.lng }));
  const point = moving && d.lastPoint ? { lat: d.lastPoint.lat, lng: d.lastPoint.lng } : null;
  const eta = point ? etaMinutes(point, s.status === "to_pickup" ? origin : dest, driver?.vehicleType) : null;
  const cancelledBy = s.cancelledBy === "admin" ? "administración" : s.cancelledBy === "customer" ? "vos" : "el sistema";

  return (
    <div className="fy-rise space-y-5">
      <PaymentResultBanner result={paymentResult} />

      <PageHeader title={`Envío ${shipmentCode(s.id)}`} back={{ href: "/cliente/envios", label: "Mis envíos" }}>
        <StatusBadge status={s.status} />
      </PageHeader>

      {deliveryCode ? <DeliveryCode code={deliveryCode} phone={s.recipientPhone} shipmentCode={shipmentCode(s.id)} /> : null}

      {/* 1. Publicado: búsqueda y cotizaciones */}
      {open ? (
        <>
          <section className="card-navy fy-route-bg">
            <div className="flex items-center gap-3">
              <span className="fy-ping h-3 w-3 rounded-full bg-lime" />
              <p className="eyebrow text-lime">{STATUS_LABEL[s.status]}</p>
            </div>
            <h2 className="mt-3 text-2xl font-extrabold">
              {pending.length === 0
                ? "Tu pedido ya está publicado"
                : `Tenés ${pending.length} cotizaci${pending.length === 1 ? "ón" : "ones"} para comparar`}
            </h2>
            <p className="mt-2 text-sm text-white/65">
              {pending.length === 0
                ? s.mode === "scheduled" && s.scheduledAt
                  ? `Es un envío programado para el ${dateTime(s.scheduledAt)}. Los repartidores lo ven ${settings.scheduledLeadHours} h antes del retiro; si nadie cotiza, se te avisa acá.`
                  : "Los repartidores habilitados y conectados ya pueden verlo. Esta pantalla se actualiza sola cuando llegue una propuesta."
                : "Compará precio, tiempos y reputación. Al elegir una, el resto se cierra automáticamente."}
            </p>
            <p className="mt-4 text-sm text-white/65">
              Precio de referencia: <strong className="text-white">{money(s.referencePrice)}</strong>
              {s.instantAccept && s.customerPrice ? <> · aceptación directa habilitada a <strong className="text-white">{money(s.customerPrice)}</strong></> : null}
            </p>
          </section>

          <section className="card !p-4" aria-label="Recorrido del pedido publicado">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Recorrido del envío</h2>
              <span className="text-xs text-navy/55">Vista fija</span>
            </div>
            <TripMap key="published-route" zone={zone} origin={origin} dest={dest} stops={stopPts} readOnly className="h-72" />
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-navy/65" aria-label="Leyenda del mapa">
              <span className="flex items-center gap-1.5"><span className="grid h-5 w-5 place-items-center rounded-full bg-lime font-bold text-navy ring-1 ring-navy">A</span> Retiro</span>
              <span className="flex items-center gap-1.5"><span className="grid h-5 w-5 place-items-center rounded-full bg-navy font-bold text-white">B</span> Entrega</span>
              {stopPts.length > 0 ? <span>1–{stopPts.length}: paradas</span> : null}
            </div>
          </section>

          {pending.map((q) => (
            <article key={q.id} className="card">
              <div className="flex items-start gap-3">
                <Avatar name={q.driverName} fileId={q.driverAvatar} size={52} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{q.driverName}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-navy/60">
                    <Stars value={q.ratingAvg} count={q.ratingCount} />
                    <span>
                      {q.tripsCount} envío{q.tripsCount === 1 ? "" : "s"} realizado{q.tripsCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-navy/60">
                    {q.vehicleType ? VEHICLE_LABEL[q.vehicleType] : "Vehículo"}
                    {q.vehicleBrand ? ` · ${q.vehicleBrand} ${q.vehicleModel ?? ""}` : ""}
                  </p>
                </div>
                <p className="font-display text-2xl font-extrabold tracking-tight">{money(q.price)}</p>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-navy/5 p-3">
                  <p className="text-xs text-navy/55">Llega al retiro en</p>
                  <p className="font-bold">~{q.etaPickupMin} min</p>
                </div>
                <div className="rounded-xl bg-navy/5 p-3">
                  <p className="text-xs text-navy/55">Entrega estimada en</p>
                  <p className="font-bold">~{q.etaDeliveryMin} min</p>
                </div>
              </div>
              {q.message ? <p className="mt-3 rounded-xl bg-cream p-3 text-sm italic text-navy/75">“{q.message}”</p> : null}
              <div className="mt-4">
                <ActionButton
                  action="client.acceptQuote"
                  input={{ quoteId: q.id }}
                  className="btn btn-lime w-full"
                  confirm={{
                    title: `¿Elegir a ${firstName(q.driverName)}?`,
                    text: `El envío queda asignado por ${money(q.price)} y las demás cotizaciones se cierran automáticamente.`,
                    cta: "Sí, elegir esta propuesta",
                  }}
                >
                  Elegir esta propuesta
                </ActionButton>
              </div>
            </article>
          ))}
        </>
      ) : null}

      {/* 2. Asignado / en curso: seguimiento y pago */}
      {live && !open ? (
        <>
          {s.agreedPrice && d.payment ? (
            <PaymentCard
              shipmentId={s.id}
              amount={d.payment.amount}
              status={d.payment.status}
              externalPaymentId={d.payment.externalPaymentId}
            />
          ) : null}

          <TripMap zone={zone} origin={origin} dest={dest} stops={stopPts} driver={point} className="h-72" />
          <section className="card-navy">
            <p className="eyebrow text-lime">{STATUS_LABEL[s.status]}</p>
            {s.status === "assigned" ? (
              <p className="mt-2 text-lg font-semibold">
                {d.payment?.status !== "approved"
                  ? "Realizá el pago con Mercado Pago para confirmar el viaje y que tu repartidor inicie el retiro."
                  : s.mode === "scheduled" && s.scheduledAt
                    ? `Pago confirmado. Retiro programado para el ${dateTime(s.scheduledAt)}.`
                    : "Pago confirmado. Tu repartidor está preparándose para iniciar el viaje."}
              </p>
            ) : point && eta != null ? (
              <>
                <p className="mt-2 font-display text-3xl font-extrabold tracking-tight">
                  ~{eta} min <span className="text-lg font-semibold text-white/70">{s.status === "to_pickup" ? "para llegar al retiro" : "para llegar a destino"}</span>
                </p>
                <p className="mt-1 text-sm text-white/60">Tiempo estimado · ubicación recibida {timeAgo(d.lastPoint?.recordedAt)}</p>
              </>
            ) : (
              <p className="mt-2 text-lg font-semibold">Esperando la ubicación del repartidor…</p>
            )}
          </section>
        </>
      ) : null}

      {/* 3. Entregado */}
      {s.status === "delivered" ? (
        <section className="card">
          <div className="flex items-center gap-3">
            <CheckCircle2 size={28} />
            <div>
              <h2 className="text-xl font-bold">Envío entregado</h2>
              <p className="text-sm text-navy/60">{dateTime(s.deliveredAt)}</p>
            </div>
          </div>
          <div className="mt-3 divide-y divide-navy/6">
            <InfoRow label="Recibió">{s.deliveryReceiverName ?? "—"}</InfoRow>
            {s.deliveryCodeVerifiedAt ? <InfoRow label="Cierre seguro">Código de entrega verificado</InfoRow> : null}
            <InfoRow label="Precio acordado">{money(s.agreedPrice)}</InfoRow>
            <InfoRow label="Medio de cobro">
              {d.payment?.paymentProvider === "mercadopago" ? "Mercado Pago" : "Pago directo"}
            </InfoRow>
            <InfoRow label="Estado del pago">
              <span className="font-semibold text-navy">
                {d.payment ? PAYMENT_STATUS_LABEL[d.payment.status] : "Completado"}
              </span>
            </InfoRow>
            {d.payment?.externalPaymentId ? (
              <InfoRow label="ID Transacción MP">{d.payment.externalPaymentId}</InfoRow>
            ) : null}
            {d.payment?.approvedAt ? (
              <InfoRow label="Fecha de acreditación">{dateTime(d.payment.approvedAt)}</InfoRow>
            ) : null}
          </div>
          {s.deliveryPhotoFileId ? (
            <a href={photoUrl} target="_blank" rel="noreferrer" className="mt-3 block">
              <img src={photoUrl} alt="Foto de la entrega" className="max-h-72 w-full rounded-2xl object-cover" />
            </a>
          ) : (
            <p className="mt-3 text-sm text-navy/55">El repartidor no adjuntó foto de la entrega.</p>
          )}
        </section>
      ) : null}

      {s.status === "delivered" && driver ? (
        d.rating ? (
          <section className="card">
            <h2 className="text-lg font-bold">Tu calificación</h2>
            <div className="mt-2">
              <Stars value={d.rating.stars} size={18} />
            </div>
            {d.rating.comment ? <p className="mt-2 text-sm text-navy/70">“{d.rating.comment}”</p> : null}
          </section>
        ) : (
          <RatingForm shipmentId={s.id} driverName={firstName(driver.fullName)} />
        )
      ) : null}

      {/* 4. Cancelado */}
      {s.status === "cancelled" ? (
        <section className="card">
          <div className="flex items-center gap-3 text-red-700">
            <XCircle size={26} />
            <h2 className="text-xl font-bold">Envío cancelado</h2>
          </div>
          <p className="mt-2 text-sm text-navy/65">
            Cancelado por {cancelledBy} el {dateTime(s.cancelledAt)}.{s.cancelReason ? ` Motivo: ${s.cancelReason}` : ""}
          </p>
        </section>
      ) : null}

      {/* Repartidor asignado */}
      {driver ? (
        <section className="card">
          <p className="eyebrow text-navy/50">Tu repartidor</p>
          <div className="mt-3 flex items-center gap-3">
            <Avatar name={driver.fullName} fileId={driver.avatarFileId} size={56} />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold">{driver.fullName}</p>
              <div className="flex flex-wrap items-center gap-x-3 text-sm text-navy/60">
                <Stars value={driver.ratingAvg} count={driver.ratingCount} />
                <span>
                  {driver.tripsCount} envío{driver.tripsCount === 1 ? "" : "s"}
                </span>
              </div>
              <p className="text-sm text-navy/60">
                {driver.vehicleType ? VEHICLE_LABEL[driver.vehicleType] : ""} {driver.vehicleBrand} {driver.vehicleModel}
                {driver.vehiclePlate ? ` · ${driver.vehiclePlate}` : ""}
              </p>
            </div>
            <p className="font-display text-xl font-extrabold">{money(s.agreedPrice)}</p>
          </div>
          {live ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <a href={`tel:${driver.phone}`} className="btn btn-navy">
                <Phone size={17} /> Llamar
              </a>
              <a href={whatsappLink(driver.phone)} target="_blank" rel="noreferrer" className="btn btn-outline">
                <MessageCircle size={17} /> WhatsApp
              </a>
            </div>
          ) : null}
        </section>
      ) : null}

      {driver && s.status !== "cancelled" ? (
        <section className="card">
          <h2 className="mb-4 text-lg font-bold">Seguimiento</h2>
          <Timeline status={s.status} history={d.history} />
        </section>
      ) : null}

      {/* Datos del envío */}
      <section className="card">
        <h2 className="mb-3 text-lg font-bold">Datos del envío</h2>
        <RouteLines
          origin={`${s.originAddress}${s.originDetails ? ` · ${s.originDetails}` : ""}`}
          dest={`${s.destAddress}${s.destDetails ? ` · ${s.destDetails}` : ""}`}
          stops={d.stops.map((p) => `${p.address}${p.details ? ` · ${p.details}` : ""}`)}
        />
        <div className="mt-4 divide-y divide-navy/6 border-t border-navy/6">
          <InfoRow label="Recibe">
            {s.recipientName} · {s.recipientPhone}
          </InfoRow>
          <InfoRow label="Paquete">{s.packageDescription}</InfoRow>
          <InfoRow label="Peso">{kg(s.weightKg)}</InfoRow>
          <InfoRow label="Vehículo recomendado">
            {s.recommendedVehicle ? VEHICLE_LABEL[s.recommendedVehicle] : VEHICLE_LABEL[s.requiredVehicle]}
          </InfoRow>
          <InfoRow label="Retiro">{s.mode === "scheduled" ? `Programado: ${dateTime(s.scheduledAt)}` : "Inmediato"}</InfoRow>
          <InfoRow label="Distancia">
            {km(s.distanceKm)}
            {s.distanceSource === "estimate" ? " (estimada)" : ""}
          </InfoRow>
          <InfoRow label="Precio de referencia">{money(s.referencePrice)}</InfoRow>
          {s.agreedPrice != null ? <InfoRow label="Precio acordado">{money(s.agreedPrice)}</InfoRow> : null}
          {s.notes ? <InfoRow label="Observaciones">{s.notes}</InfoRow> : null}
          <InfoRow label="Publicado">{dateTime(s.createdAt)}</InfoRow>
        </div>
        {d.packagePhotos.length > 0 ? <div className="mt-4 border-t border-navy/8 pt-4"><PackagePhotosGallery photos={d.packagePhotos} /></div> : null}
      </section>

      <div className="flex flex-wrap items-start gap-2">
        {CUSTOMER_CANCELLABLE.includes(s.status) ? (
          <ActionButton
            action="client.cancelShipment"
            input={{ shipmentId: s.id }}
            className="btn btn-danger btn-sm"
            ask={{ field: "reason", label: "Motivo", placeholder: "Contanos por qué lo cancelás" }}
            confirm={{
              title: "¿Cancelar este envío?",
              text: driver ? "Tu repartidor asignado va a recibir un aviso de la cancelación." : "Se van a cerrar todas las cotizaciones recibidas.",
              cta: "Sí, cancelar envío",
              danger: true,
            }}
          >
            Cancelar envío
          </ActionButton>
        ) : null}
        {s.status !== "cancelled" ? <ReportIncident shipmentId={s.id} /> : null}
      </div>

      {live ? <LiveRefresh seconds={4} /> : null}
    </div>
  );
}
