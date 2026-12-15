import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, ilike, or, sql } from "drizzle-orm";
import { Users } from "lucide-react";
import { Empty, PageHeader, Pill } from "@/components/ui";
import { db } from "@/db";
import { customerProfiles, shipments, users } from "@/db/schema";
import { dateOnly, money } from "@/lib/format";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Clientes" };

export default async function AdminCustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const q = ((await searchParams).q ?? "").trim().slice(0, 60);
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      status: users.status,
      createdAt: users.createdAt,
      businessName: customerProfiles.businessName,
      shipments: sql<number>`(select count(*) from ${shipments} where ${shipments.customerId} = ${users.id})::int`,
      spent: sql<number>`(select coalesce(sum(${shipments.agreedPrice}), 0) from ${shipments} where ${shipments.customerId} = ${users.id} and ${shipments.status} = 'delivered')::int`,
    })
    .from(customerProfiles)
    .innerJoin(users, eq(users.id, customerProfiles.userId))
    .where(q ? or(ilike(users.fullName, `%${q}%`), ilike(users.email, `%${q}%`), ilike(users.phone, `%${q}%`), ilike(customerProfiles.businessName, `%${q}%`)) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(300);

  return (
    <div className="fy-rise">
      <PageHeader title="Clientes" text={`${rows.length} cliente${rows.length === 1 ? "" : "s"} registrado${rows.length === 1 ? "" : "s"}${q ? ` con «${q}»` : ""}.`} />
      <form action="/admin/clientes" className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} className="input" placeholder="Buscar por nombre, correo, teléfono o comercio" aria-label="Buscar clientes" />
        <button type="submit" className="btn btn-navy">
          Buscar
        </button>
      </form>
      {rows.length === 0 ? (
        <Empty icon={<Users size={22} />} title="Todavía no hay clientes" text="Cuando alguien se registre para enviar va a aparecer en esta lista." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Contacto</th>
                <th>Envíos</th>
                <th>Gastado</th>
                <th>Alta</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="block font-semibold">{r.fullName}</span>
                    {r.businessName ? <span className="block text-xs text-navy/55">{r.businessName}</span> : null}
                  </td>
                  <td>
                    <span className="block">{r.email}</span>
                    <span className="block text-xs text-navy/55">{r.phone}</span>
                  </td>
                  <td>{r.shipments}</td>
                  <td>{money(r.spent)}</td>
                  <td className="whitespace-nowrap">{dateOnly(r.createdAt)}</td>
                  <td>{r.status === "active" ? <Pill tone="lime">Activo</Pill> : <Pill tone="danger">Suspendido</Pill>}</td>
                  <td>
                    <Link href={`/admin/clientes/${r.id}`} className="btn btn-outline btn-sm">
                      Ver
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
