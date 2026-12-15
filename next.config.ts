import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        // A otros sitios (mosaicos del mapa, enlaces externos) solo se les envía el origen, nunca la ruta
        // ni los parámetros de la URL. Importante porque en modo sin cookies la sesión viaja en la URL.
        headers: [{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }],
      },
      {
        // El service worker no se guarda en caché: así cada teléfono recibe su versión más reciente.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
