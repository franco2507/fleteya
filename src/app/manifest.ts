import type { MetadataRoute } from "next";

/**
 * Manifiesto de la app: permite instalar FleteYa en el celular con su ícono y abrirla a pantalla completa,
 * sin las barras del navegador. Es también la base para empaquetarla y publicarla en las tiendas.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FleteYa",
    short_name: "FleteYa",
    description: "Envíos urbanos en Córdoba Capital: cotizá, elegí repartidor y seguí tu paquete en tiempo real.",
    lang: "es-AR",
    dir: "ltr",
    // Al abrir la app instalada: si hay sesión va directo al panel de cada rol; si no, a la pantalla de ingreso.
    start_url: "/ingresar",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAF8F6",
    theme_color: "#0E1728",
    categories: ["business", "navigation", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
