import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";
import { PwaSetup } from "@/components/pwa";
import { SessionBridge } from "@/components/session-bridge";
import { getSessionUser } from "@/server/auth";
import { noteRequest } from "@/server/diagnostics";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "FleteYa · Envíos en Córdoba Capital", template: "%s · FleteYa" },
  description:
    "FleteYa conecta personas y comercios que necesitan enviar paquetes con repartidores independientes en Córdoba Capital. Cotizá, elegí y seguí tu envío en tiempo real.",
  applicationName: "FleteYa",
  // App instalable: en iPhone se abre a pantalla completa desde el ícono de la pantalla de inicio.
  appleWebApp: { capable: true, title: "FleteYa", statusBarStyle: "default" },
  other: { "apple-mobile-web-app-capable": "yes" },
  // Evita que el teléfono convierta precios o códigos en enlaces de llamada; los contactos tienen sus propios botones.
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0E1728",
};

// El navegador puede ofrecer la instalación antes de que cargue la app: se guarda el aviso para usarlo después.
const CAPTURE_INSTALL = "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__fyInstall=e;});";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  // Registro de diagnóstico (qué encabezados y cookies llegan); no bloquea ni afecta a la página.
  void noteRequest("page", await headers());
  // data-fy-auth le indica al navegador cómo se autenticó esta página: por cookie, por token en la URL o sin sesión.
  return (
    <html lang="es-AR" data-fy-auth={user ? (user.urlToken ? "url" : "cookie") : "none"}>
      <body className="min-h-dvh bg-cream text-navy antialiased">
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_INSTALL }} />
        {children}
        <SessionBridge />
        <PwaSetup />
      </body>
    </html>
  );
}
