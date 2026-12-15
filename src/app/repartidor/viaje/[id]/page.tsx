/* eslint-disable @next/next/no-img-element */
import { notFound } from "next/navigation";
import { Check, MessageCircle, Navigation, Phone } from "lucide-react";
import { TripMap } from "@/components/MapView";
import { PackagePhotosGallery } from "@/components/package-photos";
import { ActionButton, LiveRefresh, ReportIncident } from "@/components/client";
import { TripActions } from "@/components/driver";
import { TripNavigation } from "@/components/trip-navigation";
import { googleMapsDirections, nextNavigationTarget } from "@/lib/navigation";
import { Avatar, fileUrl } from "@/components/avatar";
import { InfoRow, PageHeader, Pill, Stars, StatusBadge, Timeline } from "@/components/ui";
import { ACTIVE_STATUSES, IN_PROGRESS_STATUSES, SIZE_LABEL, VEHICLE_LABEL, shipmentCode } from "@/lib/domain";
import { dateTime, kg, km, money, whatsappLink } from "@/lib/format";
import { splitCommission } from "@/lib/pricing";
import { requireApprovedDriver } from "@/server/auth";
import { getSettings, zoneOf } from "@/server/settings";
import { getShipmentDetail } from "@/server/shipments";


export default async function DriverTripPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireApprovedDriver();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const d = await getShipmentDetail(id);
  if (!d || d.s.driverId !== user.id) notFound();
  const settings = await getSettings();
  const zone = zoneOf(settings);
  const { s, customer } = d;
  const photoUrl = s.deliveryPhotoFileId ? await fileUrl(s.deliveryPhotoFileId) : "";
  const live = ACTIVE_STATUSES.includes(s.status);
  const moving = IN_PROGRESS_STATUSES.includes(s.status);
  const pickupUrl = googleMapsDirections({ lat: s.originLat, lng: s.originLng });
  const deliveryUrl = googleMapsDirections({ lat: s.destLat, lng: s.destLng });
  const nextTarget = nextNavigationTarget(d.stops.map((p) => ({ id: p.id, position: p.position, lat: p.lat, lng: p.lng, address: p.address, completedAt: p.completedAt })), { lat: s.destLat, lng: s.destLng, address: s.destAddress });
  const amount = s.agreedPrice ?? 0;
  const split = d.payment
    ? { commission: d.payment.commissionAmount, net: d.payment.driverNet, pct: d.payment.commissionPct }
    : { ...splitCommission(amount, settings.commissionPct), pct: settings.commissionPct };

  return (
    <div className="fy-rise space-y-5">
      <PageHeader title={`Envío ${shipmentCode(s.id)}`} back={{ href: "/repartidor", label: "Inicio" }}>
        <StatusBadge status={s.status} />
      </PageHeader>

      {live ? <TripNavigation status={s.status} pickupUrl={pickupUrl} nextUrl={nextTarget.url} originAddress={s.originAddress} nextAddress={nextTarget.address} nextLabel={nextTarget.label} /> : null}

      {live ? (
        <TripMap
          zone={zone}
          origin={{ lat: s.originLat, lng: s.originLng }}
          dest={{ lat: s.destLat, lng: s.destLng }}
          stops={d.stops.map((p) => ({ lat: p.lat, lng: p.lng }))}
          showMe
          className="h-72"
        />
      ) : null}

      {live ? (
        <section className="card-navy">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow text-lime">Precio acordado</p>
              <p className="mt-1 font-display text-4xl font-extrabold tracking-tight">{money(amount)}</p>
            </div>
            <p className="text-right text-sm text-white/65">
              Comisión {split.pct}%: {money(split.commission)}
              <br />
              <span className="font-semibold text-white">Recibís {money(split.net)}</span>
            </p>
          </div>
          {s.mode === "scheduled" && s.scheduledAt ? (
            <p className="mt-3 rounded-xl bg-white/8 px-3 py-2 text-sm">Retiro programado: {dateTime(s.scheduledAt)}</p>
          ) : null}
          <div className="mt-5">
            <TripActions
              shipmentId={s.id}
              status={s.status}
              recipientName={s.recipientName}
              paymentStatus={d.payment?.status}
              pickupNavigationUrl={pickupUrl}
              nextNavigationUrl={nextTarget.url}
            />
          </div>
          {moving ? <p className="mt-3 text-xs text-white/55">Mantené esta app abierta: tu ubicación se comparte con el cliente mientras dura el servicio.</p> : null}
        </section>
      ) : null}

      {s.status === "delivered" ? (
        <section className="card">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-lime">
              <Check size={20} strokeWidth={3} />
            </span>
            <div>
              <h2 className="text-xl font-bold">Envío entregado</h2>
              <p className="text-sm text-navy/60">
                {dateTime(s.deliveredAt)} · recibió {s.deliveryReceiverName}
              </p>
              {s.deliveryCodeVerifiedAt ? <p className="mt-1 text-xs font-semibold text-navy/65">Código de entrega verificado</p> : null}
            </div>
          </div>
          <div className="mt-3 divide-y divide-navy/6">
            <InfoRow label="Importe del servicio">{money(amount)}</InfoRow>
            <InfoRow label={`Comisión FleteYa (${split.pct}%)`}>− {money(split.commission)}</InfoRow>
            <InfoRow label="Tu ganancia neta">
              <span className="font-display text-lg font-extrabold">{money(split.net)}</span>
            </InfoRow>
            <InfoRow label="Liquidación">
              {d.payment?.settledAt != null || d.balance?.settlementStatus === "settled" ? (
                <Pill tone="navy">Liquidado</Pill>
              ) : (
                <Pill tone="lime">Pendiente de liquidación</Pill>
              )}
            </InfoRow>
            {d.rating ? (
              <InfoRow label="Calificación del cliente">
                <Stars value={d.rating.stars} />
                {d.rating.comment ? <span className="mt-1 block text-xs font-normal text-navy/60">“{d.rating.comment}”</span> : null}
              </InfoRow>
            ) : null}
          </div>
          {s.deliveryPhotoFileId ? (
            <a href={photoUrl} target="_blank" rel="noreferrer" className="mt-3 block">
              <img src={photoUrl} alt="Foto de la entrega" className="max-h-64 w-full rounded-2xl object-cover" />
            </a>
          ) : null}
        </section>
      ) : null}

      {s.status === "cancelled" ? (
        <section className="card">
          <h2 className="text-xl font-bold text-red-700">Envío cancelado</h2>
          <p className="mt-1 text-sm text-navy/65">
            {dateTime(s.cancelledAt)}
            {s.cancelReason ? ` · Motivo: ${s.cancelReason}` : ""}
          </p>
        </section>
      ) : null}

      {/* Retiro */}
      <section className="card">
        <p className="eyebrow text-navy/50">Retiro</p>
        <p className="mt-2 text-lg font-bold leading-snug">{s.originAddress}</p>
        {s.originDetails ? <p className="text-sm text-navy/65">{s.originDetails}</p> : null}
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-navy/5 p-3">
          <Avatar name={customer.fullName} fileId={customer.avatarFileId} size={44} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-navy/55">Cliente</p>
            <p className="font-semibold">{customer.fullName}</p>
          </div>
          {live ? (
            <span className="flex gap-2">
              <a href={`tel:${customer.phone}`} className="btn btn-navy btn-sm" aria-label="Llamar al cliente">
                <Phone size={16} />
              </a>
              <a href={whatsappLink(customer.phone)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm" aria-label="WhatsApp al cliente">
                <MessageCircle size={16} />
              </a>
            </span>
          ) : null}
        </div>
        {live && (s.status === "assigned" || s.status === "to_pickup") ? (
          <a href={pickupUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline mt-3 w-full">
            <Navigation size={17} /> Abrir Google Maps · Retiro
          </a>
        ) : null}
      </section>

      {/* Paradas */}
      {d.stops.length > 0 ? (
        <section className="card">
          <p className="eyebrow text-navy/50">Paradas intermedias</p>
          <ul className="mt-3 space-y-3">
            {d.stops.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-navy/5 p-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white font-display text-xs font-extrabold ring-2 ring-navy">{p.position}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{p.address}</span>
                  {p.details ? <span className="block text-xs text-navy/60">{p.details}</span> : null}
                </span>
                {p.completedAt ? (
                  <Pill tone="navy">Completada</Pill>
                ) : moving ? (
                  <ActionButton action="driver.completeStop" input={{ stopId: p.id }} navigationHref={nextNavigationTarget(d.stops.filter((stop) => stop.id !== p.id).map((stop) => ({ id: stop.id, position: stop.position, lat: stop.lat, lng: stop.lng, address: stop.address, completedAt: stop.completedAt })), { lat: s.destLat, lng: s.destLng, address: s.destAddress }).url} className="btn btn-outline btn-sm">
                    Marcar completada
                  </ActionButton>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Entrega */}
      <section className="card">
        <p className="eyebrow text-navy/50">Entrega</p>
        <p className="mt-2 text-lg font-bold leading-snug">{s.destAddress}</p>
        {s.destDetails ? <p className="text-sm text-navy/65">{s.destDetails}</p> : null}
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-navy/5 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-navy/55">Recibe</p>
            <p className="font-semibold">{s.recipientName}</p>
          </div>
          {live ? (
            <span className="flex gap-2">
              <a href={`tel:${s.recipientPhone}`} className="btn btn-navy btn-sm" aria-label="Llamar a quien recibe">
                <Phone size={16} />
              </a>
              <a href={whatsappLink(s.recipientPhone)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm" aria-label="WhatsApp a quien recibe">
                <MessageCircle size={16} />
              </a>
            </span>
          ) : null}
        </div>
        {live && (s.status === "picked_up" || s.status === "in_transit") ? (
          <a href={deliveryUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline mt-3 w-full">
            <Navigation size={17} /> Abrir Google Maps · Entrega
          </a>
        ) : null}
      </section>

      {/* Paquete */}
      <section className="card">
        <h2 className="mb-2 text-lg font-bold">Información del paquete</h2>
        <div className="divide-y divide-navy/6">
          <InfoRow label="Descripción">{s.packageDescription}</InfoRow>
          <InfoRow label="Peso">{kg(s.weightKg)}</InfoRow>
          <InfoRow label="Vehículo recomendado">
            {s.recommendedVehicle ? VEHICLE_LABEL[s.recommendedVehicle] : VEHICLE_LABEL[s.requiredVehicle]}
          </InfoRow>
          <InfoRow label="Distancia del recorrido">{km(s.distanceKm)}</InfoRow>
          {s.notes ? <InfoRow label="Observaciones">{s.notes}</InfoRow> : null}
        </div>
        {d.packagePhotos.length > 0 ? <div className="mt-4 border-t border-navy/8 pt-4"><PackagePhotosGallery photos={d.packagePhotos} /></div> : null}
      </section>

      {s.status !== "cancelled" ? (
        <section className="card">
          <h2 className="mb-4 text-lg font-bold">Estado del envío</h2>
          <Timeline status={s.status} history={d.history} />
        </section>
      ) : null}

      {s.status !== "cancelled" ? <ReportIncident shipmentId={s.id} /> : null}
      {live ? <LiveRefresh seconds={6} /> : null}
    </div>
  );
}
