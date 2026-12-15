import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { Wallet } from "lucide-react";
import { Empty, PageHeader, Pill, Stat } from "@/components/ui";
import { db } from "@/db";
import { driverBalances, payments, shipments } from "@/db/schema";
import { SETTLEMENT_STATUS_LABEL, shipmentCode } from "@/lib/domain";
import { dateTime, money, startOf } from "@/lib/format";
import { requireApprovedDriver } from "@/server/auth";

export const metadata: Metadata = { title: "Finanzas y Ganancias" };

export default async function DriverEarningsPage() {
  const user = await requireApprovedDriver();
  const day = startOf("day").toISOString();
  const week = startOf("week").toISOString();
  const month = startOf("month").toISOString();

  const [[t], rows] = await Promise.all([
    db
      .select({
        day: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.createdAt} >= ${day}::timestamptz), 0)::int`,
        week: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.createdAt} >= ${week}::timestamptz), 0)::int`,
        month: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.createdAt} >= ${month}::timestamptz), 0)::int`,
        gross: sql<number>`coalesce(sum(${driverBalances.grossAmount}), 0)::int`,
        commission: sql<number>`coalesce(sum(${driverBalances.platformCommission}), 0)::int`,
        net: sql<number>`coalesce(sum(${driverBalances.netAmount}), 0)::int`,
        pending: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.settlementStatus} = 'pending'), 0)::int`,
        settled: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.settlementStatus} = 'settled'), 0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(driverBalances)
      .where(eq(driverBalances.driverId, user.id)),
    db
      .select({
        b: driverBalances,
        pay: payments,
        originAddress: shipments.originAddress,
        destAddress: shipments.destAddress,
      })
      .from(driverBalances)
      .innerJoin(shipments, eq(shipments.id, driverBalances.shipmentId))
      .leftJoin(payments, eq(payments.shipmentId, driverBalances.shipmentId))
      .where(eq(driverBalances.driverId, user.id))
      .orderBy(desc(driverBalances.createdAt))
      .limit(100),
  ]);

  return (
    <div className="fy-rise space-y-5">
      <PageHeader title="Ganancias" text="Tu ganancia neta es el importe del servicio menos la comisión de la plataforma." />

      <section className="card-navy fy-route-bg">
        <p className="eyebrow text-lime">Ganancia neta</p>
        <dl className="mt-4 grid gap-2">
          {(
            [
              ["Hoy", t.day],
              ["Esta semana", t.week],
              ["Este mes", t.month],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 rounded-2xl bg-white/8 px-4 py-3">
              <dt className="text-sm text-white/60">{label}</dt>
              <dd className="font-display text-2xl font-bold tracking-tight">{money(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid gap-3">
        <Stat label="Dinero generado" value={money(t.gross)} hint={`${t.count} servicio${t.count === 1 ? "" : "s"} · importe bruto`} />
        <Stat label="Comisiones FleteYa" value={money(t.commission)} hint="Descontadas del bruto" />
        <Stat label="Ganancia neta total" value={money(t.net)} hint="Lo que te corresponde" />
      </section>

      <section className="grid gap-3">
        <div className="card !p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-navy/55">Pendiente de liquidación</p>
            <Pill tone="lime">Pendiente</Pill>
          </div>
          <p className="mt-1 font-display text-3xl font-extrabold tracking-tight">{money(t.pending)}</p>
          <p className="mt-1 text-xs text-navy/55">Servicios cuya liquidación con FleteYa todavía no fue registrada.</p>
        </div>
        <div className="card !p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-navy/55">Liquidado</p>
            <Pill tone="navy">Liquidado</Pill>
          </div>
          <p className="mt-1 font-display text-3xl font-extrabold tracking-tight">{money(t.settled)}</p>
          <p className="mt-1 text-xs text-navy/55">Servicios ya cerrados por administración.</p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold">Historial de servicios</h2>
        {rows.length === 0 ? (
          <Empty icon={<Wallet size={22} />} title="Todavía no tenés servicios cobrados" text="Cada envío entregado aparece acá con su importe, comisión y ganancia neta.">
            <Link href="/repartidor/pedidos" className="btn btn-navy">
              Ver pedidos disponibles
            </Link>
          </Empty>
        ) : (
          <div className="space-y-3">
            {rows.map(({ b, pay, originAddress, destAddress }) => (
              <Link key={b.id} href={`/repartidor/viaje/${b.shipmentId}`} className="card block !p-4 transition hover:shadow-lift">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-sm font-bold text-navy/70">{shipmentCode(b.shipmentId)}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-navy/50">{dateTime(b.createdAt)}</span>
                    <Pill tone={b.settlementStatus === "settled" ? "navy" : b.settlementStatus === "retained" ? "danger" : "lime"}>
                      {SETTLEMENT_STATUS_LABEL[b.settlementStatus]}
                    </Pill>
                  </span>
                </div>
                <p className="mt-2 truncate text-sm text-navy/65">
                  {originAddress} → {destAddress}
                </p>
                <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-navy/6 pt-3 text-sm">
                  <div>
                    <dt className="text-xs text-navy/50">Importe cobrado</dt>
                    <dd className="font-semibold">{money(b.grossAmount)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-navy/50">Comisión FleteYa</dt>
                    <dd className="font-semibold text-red-700">− {money(b.platformCommission)}</dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-xs text-navy/50">Tu neto</dt>
                    <dd className="font-display text-lg font-extrabold text-navy">{money(b.netAmount)}</dd>
                  </div>
                </dl>
                {b.settledAt ? (
                  <p className="mt-2 text-xs text-navy/50">Liquidado el {dateTime(b.settledAt)}</p>
                ) : null}
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="card bg-navy/5 border-navy/10">
        <h3 className="font-bold text-sm text-navy">Liquidaciones y Marketplace Split</h3>
        <p className="mt-1 text-xs text-navy/70 leading-relaxed">
          Los pagos de los clientes son procesados de forma segura con Mercado Pago. Tus ganancias quedan registradas
          inmediatamente al completar cada entrega. La plataforma liquida periódicamente los saldos pendientes. Próximamente
          se habilitará la acreditación automática en tu cuenta de Mercado Pago mediante la modalidad Marketplace Split con OAuth.
        </p>
      </section>
    </div>
  );
}
