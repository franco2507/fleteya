import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { ArrowRight, ChevronRight } from "lucide-react";
import { AvailabilityToggle, OrdersMap } from "@/components/driver";
import { Pill, RouteLines, Stat, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import { payments, shipments } from "@/db/schema";
import { IN_PROGRESS_STATUSES, shipmentCode } from "@/lib/domain";
import { firstName, km, money, startOf } from "@/lib/format";
import { requireApprovedDriver } from "@/server/auth";
import { listAvailableOrders } from "@/server/driver-data";
import { getSettings, zoneOf } from "@/server/settings";
import { getDriverCard } from "@/server/shipments";

export default async function DriverHome() {
  const user = await requireApprovedDriver();
  const [settings, me] = await Promise.all([getSettings(), getDriverCard(user.id)]);
  const zone = zoneOf(settings);
  const day = startOf("day").toISOString();
  const month = startOf("month").toISOString();
  const available = Boolean(me?.isAvailable);

  const [[earn], trips, orders] = await Promise.all([
    db
      .select({
        today: sql<number>`coalesce(sum(${payments.driverNet}) filter (where ${payments.createdAt} >= ${day}::timestamptz), 0)::int`,
        month: sql<number>`coalesce(sum(${payments.driverNet}) filter (where ${payments.createdAt} >= ${month}::timestamptz), 0)::int`,
      })
      .from(payments)
      .where(eq(payments.driverId, user.id)),
    db
      .select()
      .from(shipments)
      .where(and(eq(shipments.driverId, user.id), inArray(shipments.status, ["assigned", ...IN_PROGRESS_STATUSES])))
      .orderBy(desc(shipments.assignedAt)),
    available ? listAvailableOrders(user.id, me?.vehicleType ?? null, settings.scheduledLeadHours) : Promise.resolve([]),
  ]);

  return (
    <div className="fy-rise space-y-6">
      <section className="card-navy fy-route-bg">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-white/60">
            Hola, <span className="font-semibold text-white">{firstName(user.fullName)}</span>
          </p>
          <span className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ${available ? "bg-lime text-navy" : "bg-white/10 text-white/70"}`}>
            <span className={`h-2 w-2 rounded-full ${available ? "fy-ping bg-navy" : "bg-white/40"}`} />
            {available ? "Disponible" : "No disponible"}
          </span>
        </div>
        <h1 className="mt-3 text-[30px] font-extrabold leading-tight">{available ? "Estás recibiendo pedidos" : "Estás desconectado"}</h1>
        <p className="mt-2 text-sm text-white/65">
          {available
            ? "Los clientes pueden recibir tus cotizaciones. Desconectate cuando termines tu jornada."
            : "Conectate para ver los pedidos compatibles con tu vehículo y enviar cotizaciones."}
        </p>
        <div className="mt-5">
          <AvailabilityToggle available={available} />
        </div>
      </section>

      {trips.length > 0 ? (
        <section>
          <h2 className="mb-3 text-xl font-bold">Tus envíos en curso</h2>
          <div className="space-y-3">
            {trips.map((s) => (
              <Link key={s.id} href={`/repartidor/viaje/${s.id}`} className="card block border-navy/15 !p-4 transition hover:shadow-lift">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-sm font-bold text-navy/70">{shipmentCode(s.id)}</span>
                  <StatusBadge status={s.status} />
                </div>
                <div className="mt-3">
                  <RouteLines origin={s.originAddress} dest={s.destAddress} />
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-navy/6 pt-3">
                  <span className="font-display text-lg font-extrabold">{money(s.agreedPrice)}</span>
                  <span className="flex items-center gap-1 text-sm font-semibold">
                    Continuar <ChevronRight size={16} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid grid-cols-2 gap-3" aria-label="Resumen">
        <Stat label="Ganancias de hoy" value={money(earn.today)} hint="Neto, sin comisión" />
        <Stat label="Ganancias del mes" value={money(earn.month)} hint="Neto, sin comisión" />
        <Stat label="Viajes realizados" value={me?.tripsCount ?? 0} />
        <Stat
          label="Calificación promedio"
          value={me && me.ratingCount > 0 ? me.ratingAvg.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"}
          hint={me && me.ratingCount > 0 ? `${me.ratingCount} calificaci${me.ratingCount === 1 ? "ón" : "ones"}` : "Aún sin calificaciones"}
        />
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold">Mapa de {zone.name}</h2>
          <Pill tone={orders.length ? "lime" : "soft"}>
            {available ? `${orders.length} pedido${orders.length === 1 ? "" : "s"} disponible${orders.length === 1 ? "" : "s"}` : "Desconectado"}
          </Pill>
        </div>
        <OrdersMap zone={zone} orders={orders.map((o) => ({ id: o.id, lat: o.originLat, lng: o.originLng }))} />
      </section>

      {available ? (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-bold">Pedidos disponibles</h2>
            <Link href="/repartidor/pedidos" className="text-sm font-semibold underline decoration-lime decoration-2 underline-offset-4">
              Ver todos
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="card text-sm text-navy/60">No hay pedidos compatibles con tu vehículo en este momento. Esta pantalla se actualiza sola.</p>
          ) : (
            <div className="space-y-3">
              {orders.slice(0, 3).map((o) => (
                <Link key={o.id} href="/repartidor/pedidos" className="card block !p-4 transition hover:shadow-lift">
                  <div className="flex items-center justify-between gap-3">
                    <Pill tone={o.whenLabel.startsWith("Programado") ? "navy" : "lime"}>{o.whenLabel}</Pill>
                    <span className="font-display text-lg font-extrabold">{money(o.referencePrice)}</span>
                  </div>
                  <div className="mt-3">
                    <RouteLines origin={o.originAddress} dest={o.destAddress} />
                  </div>
                  <p className="mt-3 flex items-center justify-between border-t border-navy/6 pt-3 text-sm text-navy/60">
                    {km(o.distanceKm)} · {o.packageDescription}
                    <span className="flex items-center gap-1 font-semibold text-navy">
                      {o.myQuote ? "Cotizado" : "Cotizar"} <ArrowRight size={15} />
                    </span>
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
