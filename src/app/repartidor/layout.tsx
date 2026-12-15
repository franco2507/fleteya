import Link from "next/link";
import type { ReactNode } from "react";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Avatar } from "@/components/avatar";
import { AppNav, LiveRefresh, NotificationBell, type NavItem } from "@/components/client";
import { LiveUpdates } from "@/components/live";
import { LocationReporter } from "@/components/driver";
import { getBell } from "@/components/notifications";
import { Logo } from "@/components/ui";
import { db } from "@/db";
import { shipments } from "@/db/schema";
import { IN_PROGRESS_STATUSES } from "@/lib/domain";
import { requireDriver } from "@/server/auth";

const NAV: NavItem[] = [
  { href: "/repartidor", label: "Inicio", icon: "home", exact: true },
  { href: "/repartidor/pedidos", label: "Pedidos", icon: "orders" },
  { href: "/repartidor/ganancias", label: "Ganancias", icon: "wallet" },
  { href: "/repartidor/historial", label: "Historial", icon: "history" },
  { href: "/repartidor/perfil", label: "Perfil", icon: "user" },
];

/**
 * App del repartidor: independiente de la del cliente y solo para cuentas con perfil de repartidor.
 * Es una app de teléfono: encabezado arriba, contenido en una columna y navegación inferior.
 */
export default async function DriverLayout({ children }: { children: ReactNode }) {
  const user = await requireDriver();
  const approved = user.driverStatus === "approved";
  const [bell, [moving]] = await Promise.all([
    getBell(user.id),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(shipments)
      .where(and(eq(shipments.driverId, user.id), inArray(shipments.status, IN_PROGRESS_STATUSES))),
  ]);
  return (
    <div className="app-stage">
      <div className="app-shell">
        <header className="sticky top-0 z-30 bg-navy pt-[env(safe-area-inset-top)] text-white">
          <div className="flex h-16 items-center justify-between gap-3 px-4">
            <Link href={approved ? "/repartidor" : "/repartidor/alta"} aria-label="FleteYa Repartidor, inicio">
              <Logo dark sub="Repartidor" />
            </Link>
            <div className="flex items-center gap-2.5">
              <NotificationBell href="/repartidor/notificaciones" unread={bell.unread} latest={bell.latest} dark />
              <Link href={approved ? "/repartidor/perfil" : "/repartidor/alta"} aria-label="Mi perfil">
                <Avatar name={user.fullName} fileId={user.avatarFileId} className="!ring-white/20" />
              </Link>
            </div>
          </div>
        </header>
        <main className="px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-5">{children}</main>
        {approved ? <AppNav items={NAV} /> : null}
        {approved ? <LocationReporter active={(moving?.n ?? 0) > 0} /> : null}
        <LiveUpdates />
        <LiveRefresh seconds={12} />
      </div>
    </div>
  );
}
