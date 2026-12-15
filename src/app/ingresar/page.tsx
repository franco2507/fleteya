import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { LoginForm } from "@/components/auth-forms";
import { OpenInTab } from "@/components/open-in-tab";
import { InstallApp } from "@/components/pwa";
import { AuthShell, authLink } from "@/components/auth-shell";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSessionUser, homeFor, withSession } from "@/server/auth";

export const metadata: Metadata = { title: "Ingresar" };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(withSession(user, homeFor(user)));
  // Primer uso: si todavía no existe ningún administrador, se ofrece crearlo desde acá.
  const [admin] = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  return (
    <AuthShell
      title="Ingresá a FleteYa"
      text="Clientes, repartidores y administración entran por acá. Te llevamos a tu panel según tu cuenta."
      footer={
        <>
          <p>
            ¿No tenés cuenta?{" "}
            <Link href="/registro" className={authLink}>
              Registrate para enviar
            </Link>
          </p>
          <p>
            ¿Tenés moto, auto o utilitario?{" "}
            <Link href="/registro/repartidor" className={authLink}>
              Sumate como repartidor
            </Link>
          </p>
          <p className="text-xs">
            ¿Problemas para ingresar?{" "}
            <Link href="/diagnostico" className={authLink}>
              Diagnóstico de conexión
            </Link>
          </p>
        </>
      }
    >
      {!admin ? (
        <div className="mb-5 rounded-2xl bg-lime/50 p-4 text-sm" role="note">
          <p className="font-bold">Primer uso: todavía no hay un administrador</p>
          <p className="mt-1 text-navy/75">
            Esta instalación no tiene ninguna cuenta de administración creada. Creala para poder aprobar repartidores y gestionar la
            plataforma.
          </p>
          <Link href="/setup" className="btn btn-navy btn-sm mt-3">
            Crear el primer administrador
          </Link>
        </div>
      ) : null}
      <LoginForm />
      <OpenInTab className="mt-5" />
      <InstallApp className="mt-5" />
    </AuthShell>
  );
}
