import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { ConnectionDiagnostics } from "@/components/diagnostics";

export const metadata: Metadata = { title: "Diagnóstico de conexión", robots: { index: false, follow: false } };

/** Comprueba, en el navegador de quien la abre, si las cookies y la sesión funcionan y dónde se pierden. */
export default function DiagnosticsPage() {
  return (
    <AuthShell
      eyebrow="Diagnóstico"
      headline="¿Qué pasa entre tu navegador y FleteYa?"
      title="Diagnóstico de conexión"
      text="Probamos en este navegador y por esta conexión si las cookies de sesión van y vuelven. No se envía ningún dato personal."
    >
      <ConnectionDiagnostics />
    </AuthShell>
  );
}
