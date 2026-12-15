import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { ProfileForm } from "@/components/client-forms";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { customerProfiles } from "@/db/schema";
import { requireCustomer } from "@/server/auth";

export const metadata: Metadata = { title: "Mi perfil" };

export default async function ClientProfilePage() {
  const user = await requireCustomer();
  const [profile] = await db.select().from(customerProfiles).where(eq(customerProfiles.userId, user.id)).limit(1);
  return (
    <div className="fy-rise">
      <PageHeader title="Mi perfil" text="Tus datos de contacto y de acceso." />
      <ProfileForm
        mode="customer"
        fullName={user.fullName}
        email={user.email}
        phone={user.phone}
        avatarFileId={user.avatarFileId}
        businessName={profile?.businessName}
        address={profile?.address}
        switchTo={
          user.isDriver
            ? { href: "/repartidor", label: "Cambiar a modo repartidor" }
            : { href: "/cliente/repartidor", label: "Convertirme en repartidor" }
        }
      />
    </div>
  );
}
