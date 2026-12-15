import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { PageHeader, Stat, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import { customerProfiles, driverProfiles, payments, shipmentStatusHistory, shipments, users } from "@/db/schema";
import { shipmentCode } from "@/lib/domain";
import { money, timeAgo } from "@/lib/format";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Dashboard" };

const ACTOR: Record<string, string> = { customer: "Cliente", driver: "Repartidor", admin: "Administración" };

export default async function AdminDashboard() {
  await requireAdmin();
  const [[c], [d], [s], [p], activity] = await Promise.all([
    db.select({ total: sql<number>`count(*)::int` }).from(customerProfiles),
    db
      .select({
        total: sql<number>`count(*)::int`,
        pending: sql<number>`count(*) filter (where ${driverProfiles.status} = 'pending')::int`,
        approved: sql<number>`count(*) filter (where ${driverProfiles.status} = 'approved')::int`,
        online: sql<number>`count(*) filter (where ${driverProfiles.status} = 'approved' and ${driverProfiles.isAvailable})::int`,
      })
      .from(driverProfiles),
    db
      .select({
        active: sql<number>`count(*) filter (where ${shipments.status} not in ('delivered','cancelled'))::int`,
        delivered: sql<number>`count(*) filter (where ${shipments.status} = 'delivered')::int`,
        cancelled: sql<number>`count(*) filter (where ${shipments.status} = 'cancelled')::int`,
      })
      .from(shipments),
    db
      .select({
        amount: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.status} = 'approved'), 0)::int`,
        commission: sql<number>`coalesce(sum(${payments.commissionAmount}) filter (where ${payments.status} = 'approved'), 0)::int`,
      })
      .from(payments),
    db
      .select({
        id: shipmentStatusHistory.id,
        shipmentId: shipmentStatusHistory.shipmentId,
        status: shipmentStatusHistory.status,
        note: shipmentStatusHistory.note,
        actorRole: shipmentStatusHistory.actorRole,
        createdAt: shipmentStatusHistory.createdAt,
        actorName: users.fullName,
      })
      .from(shipmentStatusHistory)
      .leftJoin(users, eq(users.id, shipmentStatusHistory.actorId))
      .orderBy(desc(shipmentStatusHistory.id))
      .limit(12),
  ]);

  return (
    <div className="fy-rise space-y-6">
      <PageHeader title="Dashboard" text="Estado general de la operación de FleteYa." />

      {d.pending > 0 ? (
        <Link href="/admin/repartidores?tab=pendientes" className="flex items-center justify-between gap-3 rounded-3xl bg-lime p-5 transition hover:brightness-95">
          <span>
            <span className="block font-display text-xl font-extrabold">
              {d.pending} repartidor{d.pending === 1 ? "" : "es"} esperando aprobación
            </span>
            <span className="text-sm text-navy/70">Revisá su documentación para habilitarlos.</span>
          </span>
          <span className="btn btn-navy btn-sm">Revisar</span>
        </Link>
      ) : null}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores">
        <Stat label="Clientes" value={c.total} />
        <Stat label="Repartidores" value={d.total} hint={`${d.approved} aprobados · ${d.online} conectados`} />
        <Stat label="Pendientes de aprobación" value={d.pending} />
        <Stat label="Envíos activos" value={s.active} />
        <Stat label="Envíos completados" value={s.delivered} />
        <Stat label="Envíos cancelados" value={s.cancelled} />
        <Stat label="Facturación aprobada" value={money(p.amount)} hint="Cobros con Mercado Pago" />
        <Stat label="Comisiones FleteYa" value={money(p.commission)} hint="10% sobre servicios" />
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 bg-white/70">
        <div>
          <h2 className="text-base font-bold">Gestión de Pagos y Liquidaciones</h2>
          <p className="text-xs text-navy/60">
            Monitoreá cobros con Mercado Pago Checkout Pro, operaciones aprobadas, pendientes y reembolsos.
          </p>
        </div>
        <Link href="/admin/pagos" className="btn btn-navy btn-sm">
          Ver panel de pagos
        </Link>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold">Actividad reciente</h2>
        {activity.length === 0 ? (
          <p className="card text-sm text-navy/60">Todavía no hay actividad. Los movimientos de cada envío van a aparecer acá en tiempo real.</p>
        ) : (
          <ul className="card divide-y divide-navy/6 !p-0">
            {activity.map((a) => (
              <li key={a.id}>
                <Link href={`/admin/pedidos/${a.shipmentId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5 hover:bg-navy/[0.03]">
                  <span className="font-display text-sm font-bold">{shipmentCode(a.shipmentId)}</span>
                  <StatusBadge status={a.status} />
                  <span className="min-w-0 flex-1 truncate text-sm text-navy/60">
                    {a.note ?? (a.actorRole ? `${ACTOR[a.actorRole] ?? ""}${a.actorName ? `: ${a.actorName}` : ""}` : "Sistema")}
                  </span>
                  <span className="text-xs text-navy/45">{timeAgo(a.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
