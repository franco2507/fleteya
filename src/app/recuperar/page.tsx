import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "@/components/auth-forms";
import { AuthShell, authLink } from "@/components/auth-shell";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function ForgotPage() {
  return (
    <AuthShell
      title="Recuperá tu contraseña"
      text="Ingresá el correo de tu cuenta y te enviamos un enlace para crear una nueva."
      footer={
        <p>
          <Link href="/ingresar" className={authLink}>
            Volver a ingresar
          </Link>
        </p>
      }
    >
      <ForgotForm />
    </AuthShell>
  );
}
