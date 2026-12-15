import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, notInArray, sql } from "drizzle-orm";
import { PackageOpen } from "lucide-react";
import { Tabs } from "@/components/tabs";
import { Empty, PageHeader, Pill, ShipmentRow } from "@/components/ui";
import { db } from "@/db";
import { shipments, users } from "@/db/schema";
import { OPEN_STATUSES } from "@/lib/domain";
import { firstName } from "@/lib/format";
import { pendingQuoteCount } from "@/server/actions/client";
import { requireCustomer } from "@/server/auth";

export const metadata: Metadata = { title: "Mis envíos" };

const TABS = ["activos", "anteriores", "cancelados"] as const;
type Tab = (typeof TABS)[number];

export default async function ClientShipmentsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireCustomer();
  const sp = await searchParams;
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "activos";
  const filter =
    tab === "activos"
      ? notInArray(shipments.status, ["delivered", "cancelled"])
      : eq(shipments.status, tab === "anteriores" ? "delivered" : "cancelled");

  const [rows, [counts]] = await Promise.all([
    db
      .select({ s: shipments, driverName: users.fullName })
      .from(shipments)
      .leftJoin(users, eq(users.id, shipments.driverId))
      .where(and(eq(shipments.customerId, user.id), filter))
      .orderBy(desc(shipments.createdAt))
      .limit(100),
    db
      .select({ active: sql<number>`count(*) filter (where ${shipments.status} not in ('delivered','cancelled'))::int` })
      .from(shipments)
      .where(eq(shipments.customerId, user.id)),
  ]);
  const quotes = await pendingQuoteCount(rows.filter((r) => OPEN_STATUSES.includes(r.s.status)).map((r) => r.s.id));

  const empty: Record<Tab, { title: string; text: string }> = {
    activos: { title: "No tenés envíos en curso", text: "Publicá un pedido y seguilo desde acá hasta la entrega." },
    anteriores: { title: "Todavía no hay envíos entregados", text: "Los envíos completados quedan guardados con su precio, repartidor y comprobante." },
    cancelados: { title: "No hay envíos cancelados", text: "Si cancelás un pedido, lo vas a encontrar en esta lista." },
  };

  return (
    <div className="fy-rise">
      <PageHeader title="Mis envíos" text="Historial completo de tus pedidos." />
      <Tabs
        base="/cliente/envios"
        current={tab}
        tabs={[
          { key: "activos", label: "Activos", count: counts.active },
          { key: "anteriores", label: "Anteriores" },
          { key: "cancelados", label: "Cancelados" },
        ]}
      />
      {rows.length === 0 ? (
        <Empty icon={<PackageOpen size={22} />} title={empty[tab].title} text={empty[tab].text}>
          {tab === "activos" ? (
            <Link href="/cliente/enviar" className="btn btn-navy">
              Cotizar un envío
            </Link>
          ) : null}
        </Empty>
      ) : (
        <div className="space-y-3">
          {rows.map(({ s, driverName }) => (
            <ShipmentRow
              key={s.id}
              s={s}
              href={`/cliente/envios/${s.id}`}
              extra={
                quotes.get(s.id) ? (
                  <Pill tone="lime">{quotes.get(s.id)} cotiz.</Pill>
                ) : driverName ? (
                  <span className="text-xs text-navy/55">{firstName(driverName)}</span>
                ) : null
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
