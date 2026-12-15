import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ResetLinkButton } from "@/components/admin";
import { ActionButton } from "@/components/client";
import { Avatar } from "@/components/avatar";
import { InfoRow, PageHeader, Pill, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import { customerProfiles, driverProfiles, shipments, users } from "@/db/schema";
import { shipmentCode } from "@/lib/domain";
import { dateOnly, dateTime, money } from "@/lib/format";
import { requireAdmin } from "@/server/auth";

export default async function AdminCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [row] = await db
    .select({ u: users, c: customerProfiles, driverStatus: driverProfiles.status })
    .from(customerProfiles)
    .innerJoin(users, eq(users.id, customerProfiles.userId))
    .leftJoin(driverProfiles, eq(driverProfiles.userId, users.id))
    .where(eq(users.id, id))
    .limit(1);
  if (!row) notFound();
  const { u, c } = row;
  const list = await db.select().from(shipments).where(eq(shipments.customerId, id)).orderBy(desc(shipments.createdAt)).limit(200);
  const delivered = list.filter((s) => s.status === "delivered");
  const suspended = u.status === "suspended";

  return (
    <div className="fy-rise space-y-5">
      <PageHeader title={u.fullName} back={{ href: "/admin/clientes", label: "Clientes" }}>
        {suspended ? <Pill tone="danger">Cuenta suspendida</Pill> : <Pill tone="lime">Cuenta activa</Pill>}
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <section className="card">
          <div className="flex items-center gap-3">
            <Avatar name={u.fullName} fileId={u.avatarFileId} size={56} />
            <div>
              <p className="text-lg font-bold">{u.fullName}</p>
              <p className="text-sm text-navy/60">Cliente desde {dateOnly(u.createdAt)}</p>
            </div>
          </div>
          <div className="mt-3 divide-y divide-navy/6">
            <InfoRow label="Correo">{u.email}</InfoRow>
            <InfoRow label="Teléfono">{u.phone}</InfoRow>
            <InfoRow label="Comercio">{c.businessName ?? "—"}</InfoRow>
            <InfoRow label="Dirección habitual">{c.address ?? "—"}</InfoRow>
            <InfoRow label="Envíos">
              {list.length} ({delivered.length} entregados)
            </InfoRow>
            <InfoRow label="Total gastado">{money(delivered.reduce((a, s) => a + (s.agreedPrice ?? 0), 0))}</InfoRow>
            {row.driverStatus ? (
              <InfoRow label="También es repartidor">
                <Link href={`/admin/repartidores/${u.id}`} className="underline decoration-lime decoration-2 underline-offset-4">
                  Ver perfil de repartidor
                </Link>
              </InfoRow>
            ) : null}
          </div>
        </section>

        <section className="card space-y-4">
          <h2 className="text-lg font-bold">Acciones</h2>
          <div>
            <ActionButton
              action="admin.setUserStatus"
              input={{ userId: u.id, status: suspended ? "active" : "suspended" }}
              className={`btn btn-sm ${suspended ? "btn-lime" : "btn-danger"}`}
              confirm={
                suspended
                  ? { title: "¿Habilitar esta cuenta?", text: "El usuario va a poder ingresar nuevamente.", cta: "Habilitar cuenta" }
                  : { title: "¿Suspender esta cuenta?", text: "Se cierran sus sesiones y no podrá ingresar hasta que la habilites.", cta: "Suspender cuenta", danger: true }
              }
            >
              {suspended ? "Habilitar cuenta" : "Suspender cuenta"}
            </ActionButton>
          </div>
          <ResetLinkButton userId={u.id} />
        </section>
      </div>

      <section>
        <h2 className="mb-3 text-xl font-bold">Historial de envíos</h2>
        {list.length === 0 ? (
          <p className="card text-sm text-navy/60">Este cliente todavía no publicó envíos.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Estado</th>
                  <th>Recorrido</th>
                  <th>Precio</th>
                  <th>Fecha</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link href={`/admin/pedidos/${s.id}`} className="font-display font-bold underline decoration-lime decoration-2 underline-offset-4">
                        {shipmentCode(s.id)}
                      </Link>
                    </td>
                    <td>
                      <StatusBadge status={s.status} short />
                    </td>
                    <td className="max-w-xs">
                      <span className="block truncate">{s.originAddress}</span>
                      <span className="block truncate text-xs text-navy/55">→ {s.destAddress}</span>
                    </td>
                    <td>{s.agreedPrice != null ? money(s.agreedPrice) : <span className="text-navy/50">Ref. {money(s.referencePrice)}</span>}</td>
                    <td className="whitespace-nowrap">{dateTime(s.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
