import type { Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { AppNav, LiveRefresh, NotificationBell, type NavItem } from "@/components/client";
import { LiveUpdates } from "@/components/live";
import { getBell } from "@/components/notifications";
import { Logo } from "@/components/ui";
import { requireCustomer } from "@/server/auth";

// Color de la barra de estado del teléfono cuando la app está instalada.
export const viewport: Viewport = { themeColor: "#FAF8F6" };

const NAV: NavItem[] = [
  { href: "/cliente", label: "Inicio", icon: "home", exact: true },
  { href: "/cliente/enviar", label: "Enviar", icon: "send" },
  { href: "/cliente/tarifas", label: "Tarifas", icon: "tag" },
  { href: "/cliente/envios", label: "Mis envíos", icon: "package" },
  { href: "/cliente/perfil", label: "Perfil", icon: "user" },
];

/**
 * App del cliente: solo accesible para cuentas con perfil de cliente.
 * Es una app de teléfono: encabezado arriba, contenido en una columna y navegación inferior.
 */
export default async function ClientLayout({ children }: { children: ReactNode }) {
  const user = await requireCustomer();
  const bell = await getBell(user.id);
  return (
    <div className="app-stage">
      <div className="app-shell">
        <header className="sticky top-0 z-30 border-b border-navy/5 bg-cream/90 pt-[env(safe-area-inset-top)] backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-3 px-4">
            <Link href="/cliente" aria-label="FleteYa, inicio">
              <Logo />
            </Link>
            <div className="flex items-center gap-2.5">
              <NotificationBell href="/cliente/notificaciones" unread={bell.unread} latest={bell.latest} />
              <Link href="/cliente/perfil" aria-label="Mi perfil">
                <Avatar name={user.fullName} fileId={user.avatarFileId} />
              </Link>
            </div>
          </div>
        </header>
        <main className="px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-5">{children}</main>
        <AppNav items={NAV} />
        <LiveUpdates />
        <LiveRefresh seconds={15} />
      </div>
    </div>
  );
}
