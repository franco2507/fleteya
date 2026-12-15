import type { Metadata } from "next";
import { and, desc, eq, inArray } from "drizzle-orm";
import { History } from "lucide-react";
import { Tabs } from "@/components/tabs";
import { Empty, PageHeader, ShipmentRow } from "@/components/ui";
import { db } from "@/db";
import { shipments } from "@/db/schema";
import { IN_PROGRESS_STATUSES } from "@/lib/domain";
import { requireApprovedDriver } from "@/server/auth";

export const metadata: Metadata = { title: "Historial" };

const TABS = ["completados", "en-curso", "cancelados"] as const;
type Tab = (typeof TABS)[number];

export default async function DriverHistoryPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireApprovedDriver();
  const sp = await searchParams;
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "completados";
  const filter =
    tab === "completados"
      ? eq(shipments.status, "delivered")
      : tab === "cancelados"
        ? eq(shipments.status, "cancelled")
        : inArray(shipments.status, ["assigned", ...IN_PROGRESS_STATUSES]);
  const rows = await db
    .select()
    .from(shipments)
    .where(and(eq(shipments.driverId, user.id), filter))
    .orderBy(desc(shipments.updatedAt))
    .limit(100);

  return (
    <div className="fy-rise">
      <PageHeader title="Historial" text="Todos los envíos que te fueron asignados." />
      <Tabs
        base="/repartidor/historial"
        current={tab}
        tabs={[
          { key: "completados", label: "Completados" },
          { key: "en-curso", label: "En curso" },
          { key: "cancelados", label: "Cancelados" },
        ]}
      />
      {rows.length === 0 ? (
        <Empty
          icon={<History size={22} />}
          title={tab === "completados" ? "Todavía no completaste envíos" : tab === "en-curso" ? "No tenés envíos en curso" : "No tenés envíos cancelados"}
          text="Los envíos asignados a vos quedan registrados acá con todos sus datos."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((s) => (
            <ShipmentRow key={s.id} s={s} href={`/repartidor/viaje/${s.id}`} />
          ))}
        </div>
      )}
    </div>
  );
}
