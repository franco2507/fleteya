import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Bike } from "lucide-react";
import { Tabs } from "@/components/tabs";
import { Avatar } from "@/components/avatar";
import { Empty, PageHeader, Pill, Stars } from "@/components/ui";
import { db } from "@/db";
import { driverProfiles, users, vehicles } from "@/db/schema";
import { DRIVER_STATUS_LABEL, VEHICLE_LABEL, type DriverStatus } from "@/lib/domain";
import { dateOnly } from "@/lib/format";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Repartidores" };

const TONE: Record<DriverStatus, "soft" | "lime" | "navy" | "warn" | "danger"> = {
  incomplete: "soft",
  pending: "lime",
  approved: "navy",
  rejected: "danger",
  suspended: "danger",
};
const FILTER: Record<string, DriverStatus[]> = {
  pendientes: ["pending"],
  aprobados: ["approved"],
  otros: ["incomplete", "rejected", "suspended"],
};

export default async function AdminDriversPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = sp.tab && FILTER[sp.tab] ? sp.tab : "todos";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const [rows, [counts]] = await Promise.all([
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        phone: users.phone,
        avatarFileId: users.avatarFileId,
        userStatus: users.status,
        createdAt: users.createdAt,
        status: driverProfiles.status,
        isAvailable: driverProfiles.isAvailable,
        ratingAvg: driverProfiles.ratingAvg,
        ratingCount: driverProfiles.ratingCount,
        tripsCount: driverProfiles.tripsCount,
        vehicleType: vehicles.type,
        vehiclePlate: vehicles.plate,
      })
      .from(driverProfiles)
      .innerJoin(users, eq(users.id, driverProfiles.userId))
      .leftJoin(vehicles, eq(vehicles.driverId, users.id))
      .where(
        and(
          tab === "todos" ? undefined : inArray(driverProfiles.status, FILTER[tab]),
          q
            ? or(
                ilike(users.fullName, `%${q}%`),
                ilike(users.email, `%${q}%`),
                ilike(users.phone, `%${q}%`),
                ilike(vehicles.plate, `%${q}%`),
                ilike(driverProfiles.dni, `%${q}%`),
              )
            : undefined,
        ),
      )
      .orderBy(sql`${driverProfiles.submittedAt} desc nulls last`, desc(users.createdAt))
      .limit(300),
    db.select({ pending: sql<number>`count(*) filter (where ${driverProfiles.status} = 'pending')::int` }).from(driverProfiles),
  ]);

  return (
    <div className="fy-rise">
      <PageHeader title="Repartidores" text="Aprobá documentación, suspendé cuentas y consultá el desempeño." />
      <form action="/admin/repartidores" className="mb-4 flex gap-2">
        {tab !== "todos" ? <input type="hidden" name="tab" value={tab} /> : null}
        <input name="q" defaultValue={q} className="input" placeholder="Buscar por nombre, correo, DNI o patente" aria-label="Buscar repartidores" />
        <button type="submit" className="btn btn-navy">
          Buscar
        </button>
      </form>
      <Tabs
        base="/admin/repartidores"
        current={tab}
        tabs={[
          { key: "todos", label: "Todos" },
          { key: "pendientes", label: "Pendientes", count: counts.pending },
          { key: "aprobados", label: "Aprobados" },
          { key: "otros", label: "Otros" },
        ]}
      />
      {rows.length === 0 ? (
        <Empty icon={<Bike size={22} />} title="No hay repartidores en esta lista" text="Los repartidores aparecen acá apenas crean su cuenta." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Repartidor</th>
                <th>Vehículo</th>
                <th>Estado</th>
                <th>Calificación</th>
                <th>Viajes</th>
                <th>Alta</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="flex items-center gap-2.5">
                      <Avatar name={r.fullName} fileId={r.avatarFileId} size={36} />
                      <span>
                        <span className="block font-semibold">{r.fullName}</span>
                        <span className="block text-xs text-navy/55">{r.phone}</span>
                      </span>
                    </span>
                  </td>
                  <td>
                    {r.vehicleType ? (
                      <>
                        <span className="block">{VEHICLE_LABEL[r.vehicleType]}</span>
                        <span className="block text-xs text-navy/55">{r.vehiclePlate}</span>
                      </>
                    ) : (
                      <span className="text-navy/45">Sin cargar</span>
                    )}
                  </td>
                  <td>
                    <span className="flex flex-wrap gap-1">
                      <Pill tone={TONE[r.status]}>{DRIVER_STATUS_LABEL[r.status]}</Pill>
                      {r.status === "approved" && r.isAvailable ? <Pill tone="lime">Conectado</Pill> : null}
                      {r.userStatus === "suspended" ? <Pill tone="danger">Cuenta suspendida</Pill> : null}
                    </span>
                  </td>
                  <td>
                    <Stars value={r.ratingAvg} count={r.ratingCount} />
                  </td>
                  <td>{r.tripsCount}</td>
                  <td className="whitespace-nowrap">{dateOnly(r.createdAt)}</td>
                  <td>
                    <Link href={`/admin/repartidores/${r.id}`} className={`btn btn-sm ${r.status === "pending" ? "btn-lime" : "btn-outline"}`}>
                      {r.status === "pending" ? "Revisar" : "Ver"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
