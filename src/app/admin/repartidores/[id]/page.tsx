import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, sql } from "drizzle-orm";
import { ExternalLink } from "lucide-react";
import { ResetLinkButton } from "@/components/admin";
import { ActionButton } from "@/components/client";
import { Avatar } from "@/components/avatar";
import { InfoRow, PageHeader, Pill, Stars, Stat, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import { driverBalances, driverDocuments, driverRatings, payments, shipments } from "@/db/schema";
import { DOC_LABEL, DOC_TYPES, DRIVER_STATUS_LABEL, VEHICLE_LABEL, requiredDocs, shipmentCode } from "@/lib/domain";
import { dateOnly, dateTime, money, timeAgo } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { getDriverCard } from "@/server/shipments";

export default async function AdminDriverPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const d = await getDriverCard(id);
  if (!d) notFound();

  const [docs, [pay], ratings, trips] = await Promise.all([
    db.select().from(driverDocuments).where(eq(driverDocuments.driverId, id)),
    db
      .select({
        gross: sql<number>`coalesce(sum(${driverBalances.grossAmount}), 0)::int`,
        commission: sql<number>`coalesce(sum(${driverBalances.platformCommission}), 0)::int`,
        pending: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.settlementStatus} = 'pending'), 0)::int`,
        pendingCount: sql<number>`count(*) filter (where ${driverBalances.settlementStatus} = 'pending')::int`,
        settled: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.settlementStatus} = 'settled'), 0)::int`,
      })
      .from(driverBalances)
      .where(eq(driverBalances.driverId, id)),
    db.select().from(driverRatings).where(eq(driverRatings.driverId, id)).orderBy(desc(driverRatings.createdAt)).limit(10),
    db.select().from(shipments).where(eq(shipments.driverId, id)).orderBy(desc(shipments.updatedAt)).limit(30),
  ]);
  const byType = new Map(docs.map((x) => [x.type, x]));
  const required = requiredDocs(d.vehicleType ?? null);
  const suspendedUser = d.userStatus === "suspended";

  return (
    <div className="fy-rise space-y-5">
      <PageHeader title={d.fullName} back={{ href: "/admin/repartidores", label: "Repartidores" }}>
        <span className="flex flex-wrap gap-1.5">
          <Pill tone={d.status === "approved" ? "navy" : d.status === "pending" ? "lime" : d.status === "incomplete" ? "soft" : "danger"}>
            {DRIVER_STATUS_LABEL[d.status]}
          </Pill>
          {suspendedUser ? <Pill tone="danger">Cuenta suspendida</Pill> : null}
        </span>
      </PageHeader>

      {/* Decisión */}
      <section className="card">
        <h2 className="text-lg font-bold">Habilitación</h2>
        <p className="mt-1 text-sm text-navy/60">
          {d.status === "pending"
            ? `Solicitud enviada ${timeAgo(d.submittedAt)}. Revisá los datos y la documentación antes de decidir.`
            : d.status === "incomplete"
              ? "El repartidor todavía no completó vehículo y documentación."
              : d.status === "approved"
                ? "Habilitado para recibir pedidos."
                : `Motivo registrado: ${d.rejectionReason ?? "sin detalle"}`}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {d.status === "pending" ? (
            <>
              <ActionButton
                action="admin.reviewDriver"
                input={{ driverId: id, decision: "approve" }}
                className="btn btn-lime"
                confirm={{ title: `¿Aprobar a ${d.fullName}?`, text: "Va a poder conectarse y recibir pedidos de inmediato.", cta: "Aprobar repartidor" }}
              >
                Aprobar documentación
              </ActionButton>
              <ActionButton
                action="admin.reviewDriver"
                input={{ driverId: id, decision: "reject" }}
                className="btn btn-danger"
                ask={{ field: "reason", label: "Motivo del rechazo", placeholder: "Ej. la foto de la licencia no se lee", required: true }}
                confirm={{ title: "Rechazar solicitud", text: "El repartidor verá el motivo y podrá corregir y reenviar.", cta: "Rechazar", danger: true }}
              >
                Rechazar solicitud
              </ActionButton>
            </>
          ) : null}
          {d.status === "approved" ? (
            <ActionButton
              action="admin.reviewDriver"
              input={{ driverId: id, decision: "suspend" }}
              className="btn btn-danger"
              ask={{ field: "reason", label: "Motivo de la suspensión", placeholder: "Opcional" }}
              confirm={{ title: "¿Suspender a este repartidor?", text: "Dejará de recibir pedidos hasta que lo habilites nuevamente.", cta: "Suspender", danger: true }}
            >
              Suspender repartidor
            </ActionButton>
          ) : null}
          {d.status === "suspended" || d.status === "rejected" ? (
            <ActionButton
              action="admin.reviewDriver"
              input={{ driverId: id, decision: "reactivate" }}
              className="btn btn-lime"
              confirm={{ title: "¿Habilitar a este repartidor?", text: "Volverá a poder conectarse y recibir pedidos.", cta: "Habilitar" }}
            >
              Habilitar repartidor
            </ActionButton>
          ) : null}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card">
          <div className="flex items-center gap-3">
            <Avatar name={d.fullName} fileId={d.avatarFileId} size={64} />
            <div>
              <p className="text-lg font-bold">{d.fullName}</p>
              <p className="text-sm text-navy/60">Registrado el {dateOnly(d.createdAt)}</p>
            </div>
          </div>
          <div className="mt-3 divide-y divide-navy/6">
            <InfoRow label="DNI">{d.dni}</InfoRow>
            <InfoRow label="Correo">{d.email}</InfoRow>
            <InfoRow label="Teléfono">{d.phone}</InfoRow>
            <InfoRow label="Dirección">{d.address}</InfoRow>
            <InfoRow label="Vehículo">
              {d.vehicleType ? `${VEHICLE_LABEL[d.vehicleType]} · ${d.vehicleBrand} ${d.vehicleModel}` : "Sin cargar"}
            </InfoRow>
            <InfoRow label="Patente">{d.vehiclePlate ?? "—"}</InfoRow>
            <InfoRow label="Disponibilidad">{d.isAvailable ? "Conectado" : "Desconectado"}</InfoRow>
            <InfoRow label="Última ubicación">{d.lastLocationAt ? timeAgo(d.lastLocationAt) : "Sin datos"}</InfoRow>
          </div>
        </section>

        <section className="card">
          <h2 className="text-lg font-bold">Documentación</h2>
          <ul className="mt-3 space-y-2">
            {DOC_TYPES.map((t) => {
              const doc = byType.get(t);
              return (
                <li key={t} className="flex items-center justify-between gap-3 rounded-2xl bg-navy/5 p-3">
                  <span>
                    <span className="block text-sm font-semibold">{DOC_LABEL[t]}</span>
                    <span className="block text-xs text-navy/55">
                      {doc ? `Subido ${timeAgo(doc.updatedAt)}` : required.includes(t) ? "Falta cargar (obligatorio)" : "No cargado"}
                    </span>
                  </span>
                  {doc ? (
                    <span className="flex items-center gap-2">
                      <Pill tone={doc.status === "approved" ? "navy" : doc.status === "rejected" ? "danger" : "lime"}>
                        {doc.status === "approved" ? "Aprobado" : doc.status === "rejected" ? "Rechazado" : "A revisar"}
                      </Pill>
                      <a href={`/api/files/${doc.fileId}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                        Abrir <ExternalLink size={14} />
                      </a>
                    </span>
                  ) : (
                    <Pill tone="warn">Pendiente</Pill>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Viajes realizados" value={d.tripsCount} />
        <Stat label="Calificación" value={d.ratingCount ? d.ratingAvg.toFixed(1).replace(".", ",") : "—"} hint={`${d.ratingCount} opiniones`} />
        <Stat label="Facturado" value={money(pay.gross)} hint={`Comisión: ${money(pay.commission)}`} />
        <Stat label="Liquidado" value={money(pay.settled)} />
      </section>

      <section className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold">Liquidaciones</h2>
          <p className="text-sm text-navy/60">
            {pay.pendingCount > 0
              ? `${pay.pendingCount} servicio${pay.pendingCount === 1 ? "" : "s"} pendiente${pay.pendingCount === 1 ? "" : "s"} por ${money(pay.pending)} (neto del repartidor).`
              : "No hay servicios pendientes de liquidación."}
          </p>
        </div>
        {pay.pendingCount > 0 ? (
          <ActionButton
            action="admin.settlePayments"
            input={{ driverId: id }}
            className="btn btn-navy"
            confirm={{
              title: "¿Registrar liquidación?",
              text: `Se marcan como liquidados ${pay.pendingCount} servicio(s) por ${money(pay.pending)}. Esta acción deja constancia; no mueve dinero.`,
              cta: "Registrar liquidación",
            }}
          >
            Registrar liquidación
          </ActionButton>
        ) : null}
      </section>

      <section className="card space-y-4">
        <h2 className="text-lg font-bold">Cuenta de acceso</h2>
        <div>
          <ActionButton
            action="admin.setUserStatus"
            input={{ userId: id, status: suspendedUser ? "active" : "suspended" }}
            className={`btn btn-sm ${suspendedUser ? "btn-lime" : "btn-danger"}`}
            confirm={
              suspendedUser
                ? { title: "¿Habilitar el acceso?", text: "El usuario va a poder ingresar nuevamente.", cta: "Habilitar acceso" }
                : { title: "¿Bloquear el acceso?", text: "Se cierran sus sesiones y no podrá ingresar a FleteYa.", cta: "Bloquear acceso", danger: true }
            }
          >
            {suspendedUser ? "Habilitar acceso a la cuenta" : "Bloquear acceso a la cuenta"}
          </ActionButton>
        </div>
        <ResetLinkButton userId={id} />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-lg font-bold">Últimas calificaciones</h2>
          {ratings.length === 0 ? (
            <p className="mt-2 text-sm text-navy/60">Sin calificaciones todavía.</p>
          ) : (
            <ul className="mt-2 divide-y divide-navy/6">
              {ratings.map((r) => (
                <li key={r.id} className="py-2.5">
                  <div className="flex items-center justify-between">
                    <Stars value={r.stars} />
                    <span className="text-xs text-navy/50">
                      {shipmentCode(r.shipmentId)} · {dateOnly(r.createdAt)}
                    </span>
                  </div>
                  {r.comment ? <p className="mt-1 text-sm text-navy/70">“{r.comment}”</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="text-lg font-bold">Envíos asignados</h2>
          {trips.length === 0 ? (
            <p className="mt-2 text-sm text-navy/60">Todavía no tuvo envíos asignados.</p>
          ) : (
            <ul className="mt-2 divide-y divide-navy/6">
              {trips.map((s) => (
                <li key={s.id}>
                  <Link href={`/admin/pedidos/${s.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:opacity-80">
                    <span className="font-display text-sm font-bold">{shipmentCode(s.id)}</span>
                    <StatusBadge status={s.status} short />
                    <span className="flex-1 text-right text-sm">{money(s.agreedPrice)}</span>
                    <span className="text-xs text-navy/50">{dateTime(s.updatedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
