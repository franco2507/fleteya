import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth-forms";
import { AuthShell, authLink } from "@/components/auth-shell";
import { getSessionUser, homeFor, withSession } from "@/server/auth";

export const metadata: Metadata = { title: "Registro de repartidores" };

export default async function DriverRegisterPage() {
  const user = await getSessionUser();
  if (user) redirect(withSession(user, user.isCustomer && !user.isDriver ? "/cliente/repartidor" : homeFor(user)));
  return (
    <AuthShell
      eyebrow="FleteYa Repartidor"
      headline="Tu vehículo, tus horarios, tu precio."
      title="Sumate como repartidor"
      text="Paso 1 de 2: creá tu cuenta. Después cargás vehículo y documentación para que administración te habilite."
      footer={
        <>
          <p>
            ¿Ya tenés cuenta?{" "}
            <Link href="/ingresar" className={authLink}>
              Ingresá
            </Link>
          </p>
          <p>
            ¿Solo querés enviar paquetes?{" "}
            <Link href="/registro" className={authLink}>
              Registrate como cliente
            </Link>
          </p>
        </>
      }
    >
      <RegisterForm role="driver" />
    </AuthShell>
  );
}
