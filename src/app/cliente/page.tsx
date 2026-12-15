import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { ArrowRight, Bike, PackageOpen } from "lucide-react";
import { Empty, Pill, ShipmentRow, Stat } from "@/components/ui";
import { db } from "@/db";
import { shipments } from "@/db/schema";
import { OPEN_STATUSES } from "@/lib/domain";
import { firstName, money, startOf } from "@/lib/format";
import { pendingQuoteCount } from "@/server/actions/client";
import { requireCustomer } from "@/server/auth";

export default async function ClientHome() {
  const user = await requireCustomer();
  const monthStart = startOf("month").toISOString();
  const [[stats], recent] = await Promise.all([
    db
      .select({
        active: sql<number>`count(*) filter (where ${shipments.status} not in ('delivered','cancelled'))::int`,
        delivered: sql<number>`count(*) filter (where ${shipments.status} = 'delivered')::int`,
        monthSpend: sql<number>`coalesce(sum(${shipments.agreedPrice}) filter (where ${shipments.status} = 'delivered' and ${shipments.deliveredAt} >= ${monthStart}::timestamptz), 0)::int`,
      })
      .from(shipments)
      .where(eq(shipments.customerId, user.id)),
    db.select().from(shipments).where(eq(shipments.customerId, user.id)).orderBy(desc(shipments.createdAt)).limit(5),
  ]);
  const quotes = await pendingQuoteCount(recent.filter((s) => OPEN_STATUSES.includes(s.status)).map((s) => s.id));

  return (
    <div className="fy-rise space-y-6">
      <p className="text-navy/60">
        Hola, <span className="font-semibold text-navy">{firstName(user.fullName)}</span>
      </p>

      <section className="card-navy fy-route-bg relative overflow-hidden">
        <p className="eyebrow text-lime">Nuevo envío</p>
        <h1 className="mt-3 max-w-[14ch] text-[34px] font-extrabold leading-[1.02]">¿A dónde va el próximo envío?</h1>
        <p className="mt-3 max-w-md text-sm text-white/65">Marcá retiro y entrega, recibí cotizaciones de repartidores y elegí la mejor.</p>
        <Link href="/cliente/enviar" className="btn btn-lime btn-lg mt-6 w-full">
          Cotizar un envío <ArrowRight size={18} />
        </Link>
      </section>

      <section className="grid grid-cols-2 gap-3" aria-label="Resumen">
        <Stat label="Envíos activos" value={stats.active} />
        <Stat label="Entregados" value={stats.delivered} />
        <div className="col-span-2">
          <Stat label="Gasto del mes" value={money(stats.monthSpend)} />
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold">Envíos recientes</h2>
          {recent.length > 0 ? (
            <Link href="/cliente/envios" className="text-sm font-semibold underline decoration-lime decoration-2 underline-offset-4">
              Ver todos
            </Link>
          ) : null}
        </div>
        {recent.length === 0 ? (
          <Empty icon={<PackageOpen size={22} />} title="Todavía no hiciste envíos" text="Cuando publiques tu primer pedido vas a poder seguirlo desde acá.">
            <Link href="/cliente/enviar" className="btn btn-navy">
              Crear mi primer envío
            </Link>
          </Empty>
        ) : (
          <div className="space-y-3">
            {recent.map((s) => (
              <ShipmentRow
                key={s.id}
                s={s}
                href={`/cliente/envios/${s.id}`}
                extra={quotes.get(s.id) ? <Pill tone="lime">{quotes.get(s.id)} cotiz.</Pill> : null}
              />
            ))}
          </div>
        )}
      </section>

      <section className="card flex flex-col gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-navy text-lime">
          <Bike size={22} />
        </span>
        <div className="flex-1">
          <h2 className="text-lg font-bold">{user.isDriver ? "Tu modo repartidor" : "¿Tenés moto, auto o utilitario?"}</h2>
          <p className="text-sm text-navy/60">
            {user.isDriver
              ? "Cambiá a la aplicación de repartidor para ver pedidos y tus ganancias."
              : "Sumate como repartidor de FleteYa y generá ingresos con tus propios horarios."}
          </p>
        </div>
        <Link href={user.isDriver ? "/repartidor" : "/cliente/repartidor"} className="btn btn-outline">
          {user.isDriver ? "Ir al modo repartidor" : "Convertirme en repartidor"}
        </Link>
      </section>
    </div>
  );
}
