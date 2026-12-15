import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ChevronRight, FileCheck2 } from "lucide-react";
import { ProfileForm } from "@/components/client-forms";
import { AvailabilityToggle } from "@/components/driver";
import { Avatar } from "@/components/avatar";
import { PageHeader, Stars, Stat } from "@/components/ui";
import { db } from "@/db";
import { driverRatings } from "@/db/schema";
import { VEHICLE_LABEL } from "@/lib/domain";
import { dateOnly } from "@/lib/format";
import { requireApprovedDriver } from "@/server/auth";
import { getDriverCard } from "@/server/shipments";

export const metadata: Metadata = { title: "Mi perfil" };

export default async function DriverProfilePage() {
  const user = await requireApprovedDriver();
  const [me, ratings] = await Promise.all([
    getDriverCard(user.id),
    db.select().from(driverRatings).where(eq(driverRatings.driverId, user.id)).orderBy(desc(driverRatings.createdAt)).limit(30),
  ]);
  if (!me) return null;

  return (
    <div className="fy-rise space-y-5">
      <PageHeader title="Mi perfil" />

      <section className="card-navy">
        <div className="flex items-center gap-4">
          <Avatar name={me.fullName} fileId={me.avatarFileId} size={64} className="!ring-white/20" />
          <div className="min-w-0 flex-1">
            <p className="text-xl font-bold">{me.fullName}</p>
            <p className="text-sm text-white/65">
              {me.vehicleType ? VEHICLE_LABEL[me.vehicleType] : "Sin vehículo"} · {me.vehicleBrand} {me.vehicleModel} · {me.vehiclePlate}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stat dark label="Viajes realizados" value={me.tripsCount} />
          <Stat
            dark
            label="Calificación"
            value={me.ratingCount > 0 ? me.ratingAvg.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"}
            hint={`${me.ratingCount} opinion${me.ratingCount === 1 ? "" : "es"}`}
          />
        </div>
        <div className="mt-4">
          <AvailabilityToggle available={me.isAvailable} compact />
        </div>
      </section>

      <Link href="/repartidor/alta" className="card flex items-center gap-3 !p-4 transition hover:shadow-lift">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-lime">
          <FileCheck2 size={20} />
        </span>
        <span className="flex-1">
          <span className="block font-bold">Vehículo y documentación</span>
          <span className="block text-sm text-navy/60">Modificá tu vehículo o actualizá tus documentos.</span>
        </span>
        <ChevronRight size={18} className="text-navy/40" />
      </Link>

      <Link href="/repartidor/historial" className="card flex items-center gap-3 !p-4 transition hover:shadow-lift">
        <span className="flex-1">
          <span className="block font-bold">Historial de envíos</span>
          <span className="block text-sm text-navy/60">Consultá todos tus servicios.</span>
        </span>
        <ChevronRight size={18} className="text-navy/40" />
      </Link>

      <section className="card">
        <h2 className="text-lg font-bold">Calificaciones recibidas</h2>
        {ratings.length === 0 ? (
          <p className="mt-2 text-sm text-navy/60">Todavía no recibiste calificaciones. Aparecen acá cuando un cliente opina sobre un envío entregado.</p>
        ) : (
          <ul className="mt-3 divide-y divide-navy/6">
            {ratings.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-center justify-between">
                  <Stars value={r.stars} />
                  <span className="text-xs text-navy/50">{dateOnly(r.createdAt)}</span>
                </div>
                {r.comment ? <p className="mt-1 text-sm text-navy/70">“{r.comment}”</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ProfileForm
        mode="driver"
        fullName={user.fullName}
        email={user.email}
        phone={user.phone}
        avatarFileId={user.avatarFileId}
        driverAddress={me.address}
        switchTo={user.isCustomer ? { href: "/cliente", label: "Cambiar a modo cliente" } : null}
      />
    </div>
  );
}
