import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { SetupForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { db } from "@/db";
import { users } from "@/db/schema";

export const metadata: Metadata = { title: "Instalación" };

/** Alta del primer administrador. Queda deshabilitada en cuanto existe uno. */
export default async function SetupPage() {
  const [admin] = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  return (
    <AuthShell
      eyebrow="Instalación"
      headline="Configurá el panel de administración."
      title={admin ? "La plataforma ya está configurada" : "Crear el primer administrador"}
      text={
        admin
          ? "Ya existe una cuenta de administración. Esta pantalla quedó deshabilitada."
          : "Esta pantalla solo está disponible hasta que se cree la primera cuenta de administración."
      }
    >
      {admin ? (
        <Link href="/ingresar" className="btn btn-navy w-full">
          Ir a ingresar
        </Link>
      ) : (
        <SetupForm needsToken={Boolean(process.env.ADMIN_SETUP_TOKEN)} />
      )}
    </AuthShell>
  );
}
