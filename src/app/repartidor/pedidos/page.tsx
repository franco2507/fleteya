import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { ClipboardList, Inbox } from "lucide-react";
import { ActionButton, LiveRefresh } from "@/components/client";
import { AvailabilityToggle, OrderCard } from "@/components/driver";
import { Tabs } from "@/components/tabs";
import { Empty, PageHeader, Pill, RouteLines } from "@/components/ui";
import { db } from "@/db";
import { shipmentQuotes, shipments } from "@/db/schema";
import { QUOTE_STATUS_LABEL, VEHICLE_LABEL, shipmentCode } from "@/lib/domain";
import { money, timeAgo } from "@/lib/format";
import { requireApprovedDriver } from "@/server/auth";
import { listAvailableOrders } from "@/server/driver-data";
import { getSettings } from "@/server/settings";
import { getDriverCard } from "@/server/shipments";

export const metadata: Metadata = { title: "Pedidos" };

export default async function DriverOrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireApprovedDriver();
  const tab = (await searchParams).tab === "cotizaciones" ? "cotizaciones" : "disponibles";
  const [settings, me] = await Promise.all([getSettings(), getDriverCard(user.id)]);
  const available = Boolean(me?.isAvailable);

  const [orders, quotes, [pending]] = await Promise.all([
    tab === "disponibles" && available ? listAvailableOrders(user.id, me?.vehicleType ?? null, settings.scheduledLeadHours) : Promise.resolve([]),
    tab === "cotizaciones"
      ? db
          .select({
            q: shipmentQuotes,
            shipmentStatus: shipments.status,
            originAddress: shipments.originAddress,
            destAddress: shipments.destAddress,
            assignedTo: shipments.driverId,
          })
          .from(shipmentQuotes)
          .innerJoin(shipments, eq(shipments.id, shipmentQuotes.shipmentId))
          .where(eq(shipmentQuotes.driverId, user.id))
          .orderBy(desc(shipmentQuotes.updatedAt))
          .limit(100)
      : Promise.resolve([]),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(shipmentQuotes)
      .where(and(eq(shipmentQuotes.driverId, user.id), eq(shipmentQuotes.status, "pending"))),
  ]);

  return (
    <div className="fy-rise">
      <PageHeader
        title="Pedidos"
        text={me?.vehicleType ? `Ves los pedidos compatibles con tu ${VEHICLE_LABEL[me.vehicleType].toLowerCase()}.` : undefined}
      />
      <Tabs
        base="/repartidor/pedidos"
        current={tab}
        tabs={[
          { key: "disponibles", label: "Disponibles" },
          { key: "cotizaciones", label: "Mis cotizaciones", count: pending.n },
        ]}
      />

      {tab === "disponibles" ? (
        !available ? (
          <div className="card-navy">
            <h2 className="text-xl font-bold">Estás desconectado</h2>
            <p className="mb-4 mt-1 text-sm text-white/65">Conectate para ver los pedidos publicados y enviar cotizaciones.</p>
            <AvailabilityToggle available={false} />
          </div>
        ) : orders.length === 0 ? (
          <Empty icon={<Inbox size={22} />} title="No hay pedidos disponibles" text="Cuando un cliente publique un envío compatible con tu vehículo va a aparecer acá automáticamente." />
        ) : (
          <div className="space-y-3">
            {orders.map((o) => (
              <OrderCard key={`${o.id}-${o.myQuote?.id ?? 0}-${o.myQuote?.price ?? 0}`} order={o} commissionPct={settings.commissionPct} />
            ))}
          </div>
        )
      ) : quotes.length === 0 ? (
        <Empty icon={<ClipboardList size={22} />} title="Todavía no enviaste cotizaciones" text="Cotizá un pedido disponible y seguí acá su estado.">
          <Link href="/repartidor/pedidos" className="btn btn-navy">
            Ver pedidos disponibles
          </Link>
        </Empty>
      ) : (
        <div className="space-y-3">
          {quotes.map(({ q, originAddress, destAddress }) => (
            <article key={q.id} className="card !p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="font-display text-sm font-bold text-navy/70">{shipmentCode(q.shipmentId)}</span>
                <Pill tone={q.status === "pending" ? "lime" : q.status === "accepted" ? "navy" : "soft"}>{QUOTE_STATUS_LABEL[q.status]}</Pill>
              </div>
              <div className="mt-3">
                <RouteLines origin={originAddress} dest={destAddress} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-navy/6 pt-3">
                <span>
                  <span className="font-display text-lg font-extrabold">{money(q.price)}</span>
                  <span className="ml-2 text-xs text-navy/50">{timeAgo(q.updatedAt)}</span>
                </span>
                <span className="flex gap-2">
                  {q.status === "accepted" ? (
                    <Link href={`/repartidor/viaje/${q.shipmentId}`} className="btn btn-navy btn-sm">
                      Ver envío
                    </Link>
                  ) : null}
                  {q.status === "pending" ? (
                    <>
                      <Link href="/repartidor/pedidos" className="btn btn-outline btn-sm">
                        Modificar
                      </Link>
                      <ActionButton
                        action="driver.withdrawQuote"
                        input={{ quoteId: q.id }}
                        className="btn btn-ghost btn-sm"
                        confirm={{ title: "¿Retirar tu cotización?", text: "El cliente dejará de verla.", cta: "Retirar", danger: true }}
                      >
                        Retirar
                      </ActionButton>
                    </>
                  ) : null}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
      <LiveRefresh seconds={6} />
    </div>
  );
}
