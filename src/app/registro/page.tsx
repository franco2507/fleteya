import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth-forms";
import { AuthShell, authLink } from "@/components/auth-shell";
import { getSessionUser, homeFor, withSession } from "@/server/auth";

export const metadata: Metadata = { title: "Crear cuenta" };

export default async function RegisterPage() {
  const user = await getSessionUser();
  if (user) redirect(withSession(user, homeFor(user)));
  return (
    <AuthShell
      title="Creá tu cuenta para enviar"
      text="Publicá envíos, compará cotizaciones y seguí cada paquete en el mapa."
      footer={
        <>
          <p>
            ¿Ya tenés cuenta?{" "}
            <Link href="/ingresar" className={authLink}>
              Ingresá
            </Link>
          </p>
          <p>
            ¿Querés repartir?{" "}
            <Link href="/registro/repartidor" className={authLink}>
              Registrate como repartidor
            </Link>
          </p>
        </>
      }
    >
      <RegisterForm role="customer" />
    </AuthShell>
  );
}
