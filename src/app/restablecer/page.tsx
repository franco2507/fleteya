import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "@/components/auth-forms";
import { AuthShell, authLink } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Nueva contraseña" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell
      title="Creá una nueva contraseña"
      text="Por seguridad, al guardarla se cierran todas las sesiones abiertas de tu cuenta."
      footer={
        <p>
          <Link href="/ingresar" className={authLink}>
            Volver a ingresar
          </Link>
        </p>
      }
    >
      {token ? (
        <ResetForm token={token} />
      ) : (
        <div className="space-y-4">
          <p className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700">
            El enlace no es válido. Pedí uno nuevo desde “Olvidé mi contraseña”.
          </p>
          <Link href="/recuperar" className="btn btn-navy w-full">
            Pedir un enlace nuevo
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
