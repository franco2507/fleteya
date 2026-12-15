import type { Metadata } from "next";

export const metadata: Metadata = { title: "Estado", robots: { index: false, follow: false } };

/**
 * Página mínima que usa la app para comprobar si la actualización de datos sin recarga funciona
 * a través del proxy o la vista previa actual (ver LiveRefresh).
 */
export default function PingPage() {
  return null;
}
