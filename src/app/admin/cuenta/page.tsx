import type { Metadata } from "next";
import { ProfileForm } from "@/components/client-forms";
import { PageHeader } from "@/components/ui";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Mi cuenta" };

/** Datos y contraseña del propio administrador. */
export default async function AdminAccountPage() {
  const user = await requireAdmin();
  return (
    <div className="fy-rise max-w-2xl">
      <PageHeader title="Mi cuenta" text="Tus datos de acceso al panel de administración." />
      <ProfileForm mode="admin" fullName={user.fullName} email={user.email} phone={user.phone} avatarFileId={user.avatarFileId} />
    </div>
  );
}
