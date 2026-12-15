import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { BadgeCheck, Clock3, FileWarning, ShieldAlert } from "lucide-react";
import { LogoutButton } from "@/components/client";
import { OnboardingForm } from "@/components/driver";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { driverDocuments } from "@/db/schema";
import type { DocType, DriverStatus } from "@/lib/domain";
import { requireDriver } from "@/server/auth";
import { getDriverCard } from "@/server/shipments";

export const metadata: Metadata = { title: "Vehículo y documentación" };

const BANNER: Record<DriverStatus, { icon: typeof Clock3; title: string; text: string; cls: string }> = {
  incomplete: {
    icon: FileWarning,
    title: "Completá tu registro",
    text: "Cargá tu foto, los datos del vehículo y la documentación. Cuando esté todo, la solicitud se envía a administración.",
    cls: "bg-navy text-white",
  },
  pending: {
    icon: Clock3,
    title: "Solicitud en revisión",
    text: "Administración está revisando tus datos. Te avisamos por notificación apenas te habiliten. Hasta entonces no vas a recibir pedidos.",
    cls: "bg-lime text-navy",
  },
  rejected: {
    icon: ShieldAlert,
    title: "Tu solicitud necesita correcciones",
    text: "Corregí lo indicado y volvé a guardar para enviarla nuevamente.",
    cls: "bg-red-50 text-red-800",
  },
  suspended: {
    icon: ShieldAlert,
    title: "Cuenta de repartidor suspendida",
    text: "No podés recibir pedidos. Contactá al soporte de FleteYa para más información.",
    cls: "bg-red-50 text-red-800",
  },
  approved: {
    icon: BadgeCheck,
    title: "Cuenta habilitada",
    text: "Podés actualizar tu vehículo o tu documentación cuando lo necesites. Administración recibe un aviso para revisarla.",
    cls: "bg-navy text-white",
  },
};

export default async function DriverOnboardingPage() {
  const user = await requireDriver();
  const [me, docs] = await Promise.all([
    getDriverCard(user.id),
    db.select({ type: driverDocuments.type, fileId: driverDocuments.fileId }).from(driverDocuments).where(eq(driverDocuments.driverId, user.id)),
  ]);
  if (!me) return null;
  const b = BANNER[me.status];
  const approved = me.status === "approved";
  const documents: Partial<Record<DocType, string>> = {};
  for (const d of docs) documents[d.type] = d.fileId;

  return (
    <div className="fy-rise space-y-5">
      <PageHeader
        title={approved ? "Vehículo y documentación" : "Alta de repartidor"}
        back={approved ? { href: "/repartidor/perfil", label: "Mi perfil" } : undefined}
      />
      <section className={`rounded-3xl p-5 ${b.cls}`} role="status">
        <div className="flex items-start gap-3">
          <b.icon size={24} className="mt-0.5 shrink-0" />
          <div>
            <h2 className="text-xl font-bold">{b.title}</h2>
            <p className="mt-1 text-sm opacity-80">{b.text}</p>
            {me.rejectionReason && (me.status === "rejected" || me.status === "suspended") ? (
              <p className="mt-2 rounded-xl bg-white/70 px-3 py-2 text-sm font-semibold text-red-800">Motivo: {me.rejectionReason}</p>
            ) : null}
          </div>
        </div>
      </section>

      {me.status !== "suspended" ? (
        <OnboardingForm
          status={me.status}
          initial={{
            dni: me.dni,
            address: me.address,
            avatarFileId: me.avatarFileId,
            vehicle:
              me.vehicleType && me.vehicleBrand && me.vehicleModel && me.vehiclePlate
                ? { type: me.vehicleType, brand: me.vehicleBrand, model: me.vehicleModel, plate: me.vehiclePlate }
                : null,
            documents,
          }}
        />
      ) : null}

      {!approved ? (
        <div className="card space-y-3">
          {user.isCustomer ? (
            <Link href="/cliente" className="btn btn-outline w-full">
              Volver al modo cliente
            </Link>
          ) : null}
          <LogoutButton />
        </div>
      ) : null}
    </div>
  );
}
