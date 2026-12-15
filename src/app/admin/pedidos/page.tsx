import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, ilike, notInArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Package } from "lucide-react";
import { Tabs } from "@/components/tabs";
import { Empty, PageHeader, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import { shipments, users } from "@/db/schema";
import { shipmentCode } from "@/lib/domain";
import { dateTime, money } from "@/lib/format";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Pedidos" };

const TABS = ["todos", "activos", "entregados", "cancelados"] as const;
type Tab = (typeof TABS)[number];

export default async function AdminShipmentsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "todos";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const drv = alias(users, "drv");
  const filter =
    tab === "activos"
      ? notInArray(shipments.status, ["delivered", "cancelled"])
      : tab === "entregados"
        ? eq(shipments.status, "delivered")
        : tab === "cancelados"
          ? eq(shipments.status, "cancelled")
          : undefined;
  const rows = await db
    .select({ s: shipments, customerName: users.fullName, driverName: drv.fullName })
    .from(shipments)
    .innerJoin(users, eq(users.id, shipments.customerId))
    .leftJoin(drv, eq(drv.id, shipments.driverId))
    .where(
      and(
        filter,
        q
          ? or(
              ilike(shipments.originAddress, `%${q}%`),
              ilike(shipments.destAddress, `%${q}%`),
              ilike(shipments.recipientName, `%${q}%`),
              ilike(shipments.packageDescription, `%${q}%`),
              ilike(users.fullName, `%${q}%`),
              ilike(drv.fullName, `%${q}%`),
              sql`cast(${shipments.id} as text) = ${String(Number(q.replace(/\D/g, "")) || 0)}`,
            )
          : undefined,
      ),
    )
    .orderBy(desc(shipments.createdAt))
    .limit(300);

  return (
    <div className="fy-rise">
      <PageHeader title="Pedidos" text="Todos los envíos de la plataforma, con su estado en tiempo real." />
      <form action="/admin/pedidos" className="mb-4 flex gap-2">
        {tab !== "todos" ? <input type="hidden" name="tab" value={tab} /> : null}
        <input name="q" defaultValue={q} className="input" placeholder="Buscar por código, dirección, cliente o repartidor" aria-label="Buscar pedidos" />
        <button type="submit" className="btn btn-navy">
          Buscar
        </button>
      </form>
      {q ? <p className="mb-3 text-sm text-navy/60">{rows.length} resultado{rows.length === 1 ? "" : "s"} para «{q}».</p> : null}
      <Tabs
        base="/admin/pedidos"
        current={tab}
        tabs={[
          { key: "todos", label: "Todos" },
          { key: "activos", label: "Activos" },
          { key: "entregados", label: "Entregados" },
          { key: "cancelados", label: "Cancelados" },
        ]}
      />
      {rows.length === 0 ? (
        <Empty icon={<Package size={22} />} title="No hay pedidos en esta lista" text="Los envíos aparecen acá apenas un cliente los publica." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Estado</th>
                <th>Origen y destino</th>
                <th>Cliente</th>
                <th>Repartidor</th>
                <th>Precio</th>
                <th>Publicado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s, customerName, driverName }) => (
                <tr key={s.id}>
                  <td>
                    <Link href={`/admin/pedidos/${s.id}`} className="font-display font-bold underline decoration-lime decoration-2 underline-offset-4">
                      {shipmentCode(s.id)}
                    </Link>
                  </td>
                  <td>
                    <StatusBadge status={s.status} short />
                  </td>
                  <td className="max-w-[260px]">
                    <span className="block truncate">{s.originAddress}</span>
                    <span className="block truncate text-xs text-navy/55">→ {s.destAddress}</span>
                  </td>
                  <td>{customerName}</td>
                  <td>{driverName ?? <span className="text-navy/45">Sin asignar</span>}</td>
                  <td className="whitespace-nowrap">
                    {s.agreedPrice != null ? money(s.agreedPrice) : <span className="text-navy/50">Ref. {money(s.referencePrice)}</span>}
                  </td>
                  <td className="whitespace-nowrap">{dateTime(s.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
