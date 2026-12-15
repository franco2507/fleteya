import Link from "next/link";
import type { ReactNode } from "react";
import { eq, sql } from "drizzle-orm";
import { AppNav, LiveRefresh, LogoutButton, NotificationBell, type NavItem } from "@/components/client";
import { LiveUpdates } from "@/components/live";
import { getBell } from "@/components/notifications";
import { Logo } from "@/components/ui";
import { db } from "@/db";
import { driverProfiles } from "@/db/schema";
import { requireAdmin } from "@/server/auth";

/** Panel privado de administración: exclusivo para cuentas con rol administrador. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAdmin();
  const [bell, [pending]] = await Promise.all([
    getBell(user.id),
    db.select({ n: sql<number>`count(*)::int` }).from(driverProfiles).where(eq(driverProfiles.status, "pending")),
  ]);
  const nav: NavItem[] = [
    { href: "/admin", label: "Dashboard", icon: "dashboard", exact: true },
    { href: "/admin/clientes", label: "Clientes", icon: "users" },
    { href: "/admin/repartidores", label: "Repartidores", icon: "bike", badge: pending.n },
    { href: "/admin/pedidos", label: "Pedidos", icon: "package" },
    { href: "/admin/pagos", label: "Pagos", icon: "wallet" },
    { href: "/admin/tarifas", label: "Tarifas", icon: "tag" },
    { href: "/admin/reportes", label: "Reportes", icon: "chart" },
    { href: "/admin/notificaciones", label: "Notificaciones", icon: "bell", badge: bell.unread },
    { href: "/admin/cuenta", label: "Mi cuenta", icon: "user" },
  ];
  return (
    <div className="min-h-dvh md:pl-64">
      <aside className="sticky top-0 z-30 bg-navy text-white md:fixed md:inset-y-0 md:left-0 md:flex md:w-64 md:flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <Link href="/admin" aria-label="FleteYa Administración">
            <Logo dark sub="Admin" />
          </Link>
          <NotificationBell href="/admin/notificaciones" unread={bell.unread} latest={bell.latest} dark />
        </div>
        <AppNav items={nav} variant="side" />
        <div className="mt-auto hidden space-y-3 p-4 md:block">
          <div className="rounded-2xl bg-white/8 p-3">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-white/55">{user.email}</p>
          </div>
          <LogoutButton className="btn w-full bg-white/10 text-white hover:bg-white/15" />
        </div>
      </aside>
      <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
        {children}
        <div className="mt-10 md:hidden">
          <LogoutButton />
        </div>
      </main>
      <LiveUpdates />
      <LiveRefresh seconds={15} />
    </div>
  );
}
