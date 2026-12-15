/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { TripMap } from "@/components/MapView";
import { PackagePhotosGallery } from "@/components/package-photos";
import { ActionButton, LiveRefresh } from "@/components/client";
import { Avatar, fileUrl } from "@/components/avatar";
import { InfoRow, PageHeader, Pill, RouteLines, Stars, StatusBadge } from "@/components/ui";
import {
  ACTIVE_STATUSES,
  IN_PROGRESS_STATUSES,
  QUOTE_STATUS_LABEL,
  SIZE_LABEL,
  STATUS_LABEL,
  VEHICLE_LABEL,
  shipmentCode,
} from "@/lib/domain";
import { dateTime, kg, km, money, timeAgo } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { getSettings, zoneOf } from "@/server/settings";
import { getShipmentDetail } from "@/server/shipments";

const ACTOR: Record<string, string> = { customer: "Cliente", driver: "Repartidor", admin: "Administración" };

export default async function AdminShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const d = await getShipmentDetail(id);
  if (!d) notFound();
  const zone = zoneOf(await getSettings());
  const { s, customer, driver } = d;
  const photoUrl = s.deliveryPhotoFileId ? await fileUrl(s.deliveryPhotoFileId) : "";
  const live = ACTIVE_STATUSES.includes(s.status);
  const point = IN_PROGRESS_STATUSES.includes(s.status) && d.lastPoint ? { lat: d.lastPoint.lat, lng: d.lastPoint.lng } : null;

  return (
    <div className="fy-rise space-y-5">
      <PageHeader title={`Pedido ${shipmentCode(s.id)}`} text={`Publicado el ${dateTime(s.createdAt)}`} back={{ href: "/admin/pedidos", label: "Pedidos" }}>
        <StatusBadge status={s.status} />
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0 space-y-5">
          <TripMap
            zone={zone}
            origin={{ lat: s.originLat, lng: s.originLng }}
            dest={{ lat: s.destLat, lng: s.destLng }}
            stops={d.stops.map((p) => ({ lat: p.lat, lng: p.lng }))}
            driver={point}
            className="h-72 lg:h-96"
          />
          {IN_PROGRESS_STATUSES.includes(s.status) ? (
            <p className="text-sm text-navy/60">
              {d.lastPoint ? `Última ubicación del repartidor recibida ${timeAgo(d.lastPoint.recordedAt)}.` : "El repartidor todavía no informó su ubicación."}
            </p>
          ) : null}

          <section className="card">
            <h2 className="mb-3 text-lg font-bold">Recorrido y paquete</h2>
            <RouteLines
              origin={`${s.originAddress}${s.originDetails ? ` · ${s.originDetails}` : ""}`}
              dest={`${s.destAddress}${s.destDetails ? ` · ${s.destDetails}` : ""}`}
              stops={d.stops.map((p) => `${p.address}${p.details ? ` · ${p.details}` : ""}${p.completedAt ? " (completada)" : ""}`)}
            />
            <div className="mt-4 divide-y divide-navy/6 border-t border-navy/6">
              <InfoRow label="Recibe">
                {s.recipientName} · {s.recipientPhone}
              </InfoRow>
              <InfoRow label="Paquete">{s.packageDescription}</InfoRow>
              <InfoRow label="Peso del paquete">{kg(s.weightKg)}</InfoRow>
              <InfoRow label="Vehículo recomendado">
                {s.recommendedVehicle ? VEHICLE_LABEL[s.recommendedVehicle] : VEHICLE_LABEL[s.requiredVehicle]}
              </InfoRow>
              <InfoRow label="Modalidad">{s.mode === "scheduled" ? `Programado: ${dateTime(s.scheduledAt)}` : "Inmediato"}</InfoRow>
              <InfoRow label="Distancia">
                {km(s.distanceKm)} · {s.durationMin} min{s.distanceSource === "estimate" ? " (estimada)" : ""}
              </InfoRow>
              <InfoRow label="Precio de referencia">{money(s.referencePrice)}</InfoRow>
              {s.instantAccept ? <InfoRow label="Aceptación directa">{money(s.customerPrice)}</InfoRow> : null}
              <InfoRow label="Precio acordado">{s.agreedPrice != null ? money(s.agreedPrice) : "—"}</InfoRow>
              {s.notes ? <InfoRow label="Observaciones">{s.notes}</InfoRow> : null}
            </div>
        {d.packagePhotos.length > 0 ? <div className="mt-4 border-t border-navy/8 pt-4"><PackagePhotosGallery photos={d.packagePhotos} /></div> : null}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-bold">Cotizaciones ({d.quotes.length})</h2>
            {d.quotes.length === 0 ? (
              <p className="card text-sm text-navy/60">Este pedido todavía no recibió cotizaciones.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Repartidor</th>
                      <th>Precio</th>
                      <th>Retiro / entrega</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.quotes.map((q) => (
                      <tr key={q.id}>
                        <td>
                          <Link href={`/admin/repartidores/${q.driverId}`} className="font-semibold underline decoration-lime decoration-2 underline-offset-4">
                            {q.driverName}
                          </Link>
                          <span className="block text-xs text-navy/55">{q.vehicleType ? VEHICLE_LABEL[q.vehicleType] : ""}</span>
                        </td>
                        <td className="font-semibold">{money(q.price)}</td>
                        <td className="whitespace-nowrap">
                          ~{q.etaPickupMin} / ~{q.etaDeliveryMin} min
                        </td>
                        <td>
                          <Pill tone={q.status === "accepted" ? "navy" : q.status === "pending" ? "lime" : "soft"}>{QUOTE_STATUS_LABEL[q.status]}</Pill>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-5">
          <section className="card">
            <p className="eyebrow text-navy/50">Cliente</p>
            <Link href={`/admin/clientes/${customer.id}`} className="mt-3 flex items-center gap-3 hover:opacity-80">
              <Avatar name={customer.fullName} fileId={customer.avatarFileId} size={44} />
              <span>
                <span className="block font-bold">{customer.fullName}</span>
                <span className="block text-sm text-navy/60">
                  {customer.phone} · {customer.email}
                </span>
              </span>
            </Link>
          </section>

          <section className="card">
            <p className="eyebrow text-navy/50">Repartidor asignado</p>
            {driver ? (
              <Link href={`/admin/repartidores/${driver.id}`} className="mt-3 flex items-center gap-3 hover:opacity-80">
                <Avatar name={driver.fullName} fileId={driver.avatarFileId} size={44} />
                <span>
                  <span className="block font-bold">{driver.fullName}</span>
                  <span className="block text-sm text-navy/60">
                    {driver.vehicleType ? VEHICLE_LABEL[driver.vehicleType] : ""} · {driver.vehiclePlate} · {driver.phone}
                  </span>
                  <Stars value={driver.ratingAvg} count={driver.ratingCount} />
                </span>
              </Link>
            ) : (
              <p className="mt-2 text-sm text-navy/60">Todavía no se asignó un repartidor.</p>
            )}
          </section>

          {s.status === "delivered" ? (
            <section className="card">
              <h2 className="text-lg font-bold">Entrega y pago</h2>
              <div className="mt-2 divide-y divide-navy/6">
                <InfoRow label="Entregado">{dateTime(s.deliveredAt)}</InfoRow>
                <InfoRow label="Recibió">{s.deliveryReceiverName ?? "—"}</InfoRow>
                {d.payment ? (
                  <>
                    <InfoRow label="Importe">{money(d.payment.amount)}</InfoRow>
                    <InfoRow label="Estado del pago">
                      <span className="font-semibold text-navy">{d.payment.status === "approved" ? "Aprobado (Mercado Pago)" : d.payment.status === "refunded" ? "Reembolsado" : d.payment.status}</span>
                    </InfoRow>
                    {d.payment.externalPaymentId ? <InfoRow label="ID Mercado Pago">{d.payment.externalPaymentId}</InfoRow> : null}
                    <InfoRow label={`Comisión FleteYa (${d.payment.commissionPct}%)`}>{money(d.payment.commissionAmount)}</InfoRow>
                    <InfoRow label="Neto repartidor">{money(d.payment.driverNet)}</InfoRow>
                    <InfoRow label="Liquidación al repartidor">
                      {d.payment.settledAt || d.balance?.settlementStatus === "settled"
                        ? `Liquidado el ${dateTime(d.payment.settledAt || d.balance?.settledAt)}`
                        : "Pendiente de liquidación"}
                    </InfoRow>
                  </>
                ) : null}
                {d.rating ? (
                  <InfoRow label="Calificación">
                    <Stars value={d.rating.stars} />
                    {d.rating.comment ? <span className="mt-1 block text-xs font-normal text-navy/60">“{d.rating.comment}”</span> : null}
                  </InfoRow>
                ) : null}
              </div>
              {s.deliveryPhotoFileId ? (
                <a href={photoUrl} target="_blank" rel="noreferrer" className="mt-3 block">
                  <img src={photoUrl} alt="Foto de la entrega" className="max-h-60 w-full rounded-2xl object-cover" />
                </a>
              ) : null}
            </section>
          ) : null}

          {s.status === "cancelled" ? (
            <section className="card">
              <h2 className="text-lg font-bold text-red-700">Cancelado</h2>
              <p className="mt-1 text-sm text-navy/65">
                {dateTime(s.cancelledAt)} · por {ACTOR[s.cancelledBy ?? ""] ?? "sistema"}
                {s.cancelReason ? ` · Motivo: ${s.cancelReason}` : ""}
              </p>
            </section>
          ) : null}

          <section className="card">
            <h2 className="mb-3 text-lg font-bold">Historial de estados</h2>
            <ol className="space-y-3">
              {d.history.map((h) => (
                <li key={h.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-navy" />
                  <span>
                    <span className="block font-semibold">{STATUS_LABEL[h.status]}</span>
                    {h.note ? <span className="block text-navy/70">{h.note}</span> : null}
                    <span className="block text-xs text-navy/50">
                      {dateTime(h.createdAt)}
                      {h.actorRole ? ` · ${ACTOR[h.actorRole]}` : " · Sistema"}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {live ? (
            <section className="card">
              <h2 className="text-lg font-bold">Intervención</h2>
              <p className="mb-3 mt-1 text-sm text-navy/60">Cancelá el envío solo cuando corresponda. Cliente y repartidor reciben el aviso con el motivo.</p>
              <ActionButton
                action="admin.cancelShipment"
                input={{ shipmentId: s.id }}
                className="btn btn-danger"
                ask={{ field: "reason", label: "Motivo de la cancelación", placeholder: "Se informa al cliente y al repartidor", required: true }}
                confirm={{ title: `¿Cancelar ${shipmentCode(s.id)}?`, text: "Esta acción no se puede deshacer.", cta: "Cancelar envío", danger: true }}
              >
                Cancelar envío
              </ActionButton>
            </section>
          ) : null}
        </div>
      </div>
      {live ? <LiveRefresh seconds={6} /> : null}
    </div>
  );
}
