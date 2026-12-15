import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { PageHeader, Stars, Stat } from "@/components/ui";
import { db } from "@/db";
import { driverProfiles, payments, shipments, users, vehicles } from "@/db/schema";
import { STATUS_LABEL, VEHICLE_LABEL, type ShipmentStatus } from "@/lib/domain";
import { km, money } from "@/lib/format";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Reportes" };

const TZ = "America/Argentina/Cordoba";
type Day = { label: string; created: number; delivered: number; revenue: number };

function Bars({ data, pick, format }: { data: Day[]; pick: (d: Day) => number; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map(pick));
  return (
    <div className="overflow-x-auto">
      <div className="flex h-44 min-w-[420px] items-end gap-1.5" role="img" aria-label="Gráfico de barras de los últimos 14 días">
      {data.map((d) => {
        const v = pick(d);
        return (
          <div key={d.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${format(v)}`}>
            <span className="text-[10px] font-semibold text-navy/60">{v > 0 ? format(v) : ""}</span>
            <span className={`w-full rounded-t-lg ${v > 0 ? "bg-navy" : "bg-navy/10"}`} style={{ height: `${Math.max(3, (v / max) * 78)}%` }} />
            <span className="text-[10px] text-navy/50">{d.label}</span>
          </div>
        );
      })}
      </div>
    </div>
  );
}

export default async function AdminReportsPage() {
  await requireAdmin();
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();

  const [dailyRes, [sh], [pay], byStatus, topDrivers, byVehicle] = await Promise.all([
    db.execute(sql`
      with days as (
        select generate_series((now() at time zone ${TZ})::date - 13, (now() at time zone ${TZ})::date, interval '1 day')::date as day
      )
      select to_char(d.day, 'DD/MM') as label,
        (select count(*) from shipments s where (s.created_at at time zone ${TZ})::date = d.day)::int as created,
        (select count(*) from shipments s where s.status = 'delivered' and (s.delivered_at at time zone ${TZ})::date = d.day)::int as delivered,
        (select coalesce(sum(p.amount), 0) from payments p where p.status = 'approved' and (p.created_at at time zone ${TZ})::date = d.day)::int as revenue
      from days d
      order by d.day
    `),
    db
      .select({
        created: sql<number>`count(*) filter (where ${shipments.createdAt} >= ${since}::timestamptz)::int`,
        delivered: sql<number>`count(*) filter (where ${shipments.status} = 'delivered' and ${shipments.deliveredAt} >= ${since}::timestamptz)::int`,
        cancelled: sql<number>`count(*) filter (where ${shipments.status} = 'cancelled' and ${shipments.cancelledAt} >= ${since}::timestamptz)::int`,
        avgKm: sql<number | null>`avg(${shipments.distanceKm}) filter (where ${shipments.createdAt} >= ${since}::timestamptz)::float`,
        avgMinutes: sql<number | null>`(extract(epoch from avg(${shipments.deliveredAt} - ${shipments.assignedAt}) filter (where ${shipments.status} = 'delivered' and ${shipments.deliveredAt} >= ${since}::timestamptz)) / 60)::float`,
      })
      .from(shipments),
    db
      .select({
        revenue: sql<number>`coalesce(sum(${payments.amount}), 0)::int`,
        commission: sql<number>`coalesce(sum(${payments.commissionAmount}), 0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(payments)
      .where(sql`${payments.createdAt} >= ${since}::timestamptz`),
    db
      .select({ status: shipments.status, n: sql<number>`count(*)::int` })
      .from(shipments)
      .groupBy(shipments.status),
    db
      .select({
        id: users.id,
        name: users.fullName,
        trips: sql<number>`count(${payments.id})::int`,
        gross: sql<number>`coalesce(sum(${payments.amount}), 0)::int`,
        net: sql<number>`coalesce(sum(${payments.driverNet}), 0)::int`,
        ratingAvg: driverProfiles.ratingAvg,
        ratingCount: driverProfiles.ratingCount,
      })
      .from(payments)
      .innerJoin(users, eq(users.id, payments.driverId))
      .innerJoin(driverProfiles, eq(driverProfiles.userId, users.id))
      .groupBy(users.id, users.fullName, driverProfiles.ratingAvg, driverProfiles.ratingCount)
      .orderBy(desc(sql`count(${payments.id})`))
      .limit(10),
    db
      .select({ type: vehicles.type, n: sql<number>`count(*)::int`, amount: sql<number>`coalesce(sum(${payments.amount}), 0)::int` })
      .from(payments)
      .innerJoin(vehicles, eq(vehicles.driverId, payments.driverId))
      .groupBy(vehicles.type),
  ]);

  const daily = dailyRes.rows as unknown as Day[];
  const closed = sh.delivered + sh.cancelled;
  const cancelRate = closed > 0 ? Math.round((sh.cancelled / closed) * 100) : null;
  const totalStatus = byStatus.reduce((a, r) => a + r.n, 0);

  return (
    <div className="fy-rise space-y-6">
      <PageHeader title="Reportes" text="Actividad, facturación y rendimiento. Datos reales de la plataforma." />

      <section>
        <h2 className="mb-3 text-xl font-bold">Últimos 30 días</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Envíos publicados" value={sh.created} />
          <Stat label="Envíos entregados" value={sh.delivered} />
          <Stat label="Tasa de cancelación" value={cancelRate == null ? "—" : `${cancelRate}%`} hint={`${sh.cancelled} cancelados`} />
          <Stat label="Facturación" value={money(pay.revenue)} hint={`Comisiones: ${money(pay.commission)}`} />
          <Stat label="Ticket promedio" value={pay.count ? money(pay.revenue / pay.count) : "—"} />
          <Stat label="Distancia promedio" value={sh.avgKm != null ? km(Math.round(sh.avgKm * 10) / 10) : "—"} />
          <Stat label="Tiempo medio de servicio" value={sh.avgMinutes != null ? `${Math.round(sh.avgMinutes)} min` : "—"} hint="Desde la asignación hasta la entrega" />
          <Stat label="Comisiones FleteYa" value={money(pay.commission)} />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-lg font-bold">Envíos publicados por día</h2>
          <p className="mb-4 text-sm text-navy/55">Últimos 14 días</p>
          <Bars data={daily} pick={(d) => d.created} format={(n) => String(n)} />
        </section>
        <section className="card">
          <h2 className="text-lg font-bold">Facturación por día</h2>
          <p className="mb-4 text-sm text-navy/55">Últimos 14 días</p>
          <Bars data={daily} pick={(d) => d.revenue} format={(n) => (n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${n}`)} />
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 text-lg font-bold">Envíos por estado</h2>
          {totalStatus === 0 ? (
            <p className="text-sm text-navy/60">Todavía no hay envíos registrados.</p>
          ) : (
            <ul className="space-y-2.5">
              {byStatus
                .sort((a, b) => b.n - a.n)
                .map((r) => (
                  <li key={r.status}>
                    <div className="flex justify-between text-sm">
                      <span>{STATUS_LABEL[r.status as ShipmentStatus]}</span>
                      <span className="font-semibold">{r.n}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-navy/8">
                      <div className={`h-2 rounded-full ${r.status === "cancelled" ? "bg-red-400" : "bg-navy"}`} style={{ width: `${(r.n / totalStatus) * 100}%` }} />
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="mb-3 text-lg font-bold">Entregas por tipo de vehículo</h2>
          {byVehicle.length === 0 ? (
            <p className="text-sm text-navy/60">Todavía no hay entregas completadas.</p>
          ) : (
            <ul className="divide-y divide-navy/6">
              {byVehicle.map((v) => (
                <li key={v.type} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-semibold">{VEHICLE_LABEL[v.type]}</span>
                  <span className="text-navy/65">
                    {v.n} entrega{v.n === 1 ? "" : "s"} · {money(v.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <h2 className="mb-3 text-xl font-bold">Rendimiento de repartidores</h2>
        {topDrivers.length === 0 ? (
          <p className="card text-sm text-navy/60">Cuando haya envíos entregados vas a ver acá el ranking de repartidores.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Repartidor</th>
                  <th>Entregas</th>
                  <th>Facturado</th>
                  <th>Neto</th>
                  <th>Calificación</th>
                </tr>
              </thead>
              <tbody>
                {topDrivers.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/admin/repartidores/${t.id}`} className="font-semibold underline decoration-lime decoration-2 underline-offset-4">
                        {t.name}
                      </Link>
                    </td>
                    <td>{t.trips}</td>
                    <td>{money(t.gross)}</td>
                    <td>{money(t.net)}</td>
                    <td>
                      <Stars value={t.ratingAvg} count={t.ratingCount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
