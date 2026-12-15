import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { CreditCard, DollarSign, RefreshCw, ShieldAlert, ShieldCheck, Wallet } from "lucide-react";
import { ActionButton } from "@/components/client";
import { Tabs } from "@/components/tabs";
import { Empty, PageHeader, Pill, Stat } from "@/components/ui";
import { db } from "@/db";
import {
  driverBalances,
  paymentRefunds,
  payments,
  shipments,
  users,
} from "@/db/schema";
import {
  PAYMENT_STATUS_LABEL,
  shipmentCode,
  type PaymentStatus,
} from "@/lib/domain";
import { dateTime, money } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { getMpConfig } from "@/server/mercadopago";

export const metadata: Metadata = { title: "Gestión de Pagos" };

const TABS = [
  { key: "todos", label: "Todos" },
  { key: "aprobados", label: "Aprobados" },
  { key: "pendientes", label: "Pendientes" },
  { key: "en_proceso", label: "En proceso" },
  { key: "rechazados", label: "Rechazados" },
  { key: "reembolsados", label: "Reembolsos" },
  { key: "disputa", label: "En disputa" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const STATUS_MAP: Record<TabKey, PaymentStatus | null> = {
  todos: null,
  aprobados: "approved",
  pendientes: "pending",
  en_proceso: "in_process",
  rechazados: "rejected",
  reembolsados: "refunded",
  disputa: "in_dispute",
};

const STATUS_TONE: Record<PaymentStatus, "soft" | "lime" | "navy" | "warn" | "danger"> = {
  pending: "warn",
  in_process: "warn",
  approved: "lime",
  rejected: "danger",
  cancelled: "soft",
  refunded: "danger",
  in_dispute: "danger",
};

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = (sp.tab && TABS.some((t) => t.key === sp.tab) ? sp.tab : "todos") as TabKey;
  const qStr = (sp.q ?? "").trim().slice(0, 60);

  const mpConfig = getMpConfig();
  const drv = alias(users, "drv");
  const targetStatus = STATUS_MAP[tab];

  // Métricas financieras
  const [[metrics], [balancePending], [refundTotals]] = await Promise.all([
    db
      .select({
        totalApproved: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.status} = 'approved'), 0)::int`,
        totalCommissions: sql<number>`coalesce(sum(${payments.commissionAmount}) filter (where ${payments.status} = 'approved'), 0)::int`,
        pendingPaymentsCount: sql<number>`count(*) filter (where ${payments.status} in ('pending', 'in_process'))::int`,
        approvedCount: sql<number>`count(*) filter (where ${payments.status} = 'approved')::int`,
      })
      .from(payments),
    db
      .select({
        pendingSettlementAmount: sql<number>`coalesce(sum(${driverBalances.netAmount}) filter (where ${driverBalances.settlementStatus} = 'pending'), 0)::int`,
        pendingSettlementCount: sql<number>`count(*) filter (where ${driverBalances.settlementStatus} = 'pending')::int`,
      })
      .from(driverBalances),
    db
      .select({
        totalRefunded: sql<number>`coalesce(sum(${paymentRefunds.amount}), 0)::int`,
        refundsCount: sql<number>`count(*)::int`,
      })
      .from(paymentRefunds),
  ]);

  // Consulta de pagos con filtros y búsqueda
  const rows = await db
    .select({
      pay: payments,
      shipment: shipments,
      customerName: users.fullName,
      customerEmail: users.email,
      driverName: drv.fullName,
    })
    .from(payments)
    .innerJoin(shipments, eq(shipments.id, payments.shipmentId))
    .innerJoin(users, eq(users.id, payments.customerId))
    .leftJoin(drv, eq(drv.id, payments.driverId))
    .where(
      and(
        targetStatus ? eq(payments.status, targetStatus) : undefined,
        qStr
          ? or(
              ilike(users.fullName, `%${qStr}%`),
              ilike(users.email, `%${qStr}%`),
              ilike(drv.fullName, `%${qStr}%`),
              ilike(payments.externalPaymentId, `%${qStr}%`),
              ilike(payments.preferenceId, `%${qStr}%`),
              sql`cast(${payments.shipmentId} as text) = ${qStr.replace(/\D/g, "") || "-"}`,
              sql`cast(${payments.id} as text) = ${qStr.replace(/\D/g, "") || "-"}`,
            )
          : undefined,
      ),
    )
    .orderBy(desc(payments.createdAt))
    .limit(200);

  return (
    <div className="fy-rise space-y-6">
      <PageHeader
        title="Gestión de Pagos"
        text="Control de cobros con Mercado Pago Checkout Pro, comisiones de FleteYa, reembolsos y liquidaciones."
      />

      {/* Estado de conexión Mercado Pago */}
      <section className="card bg-navy text-white flex flex-wrap items-center justify-between gap-4 !p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#009EE3] text-white font-bold">
            MP
          </span>
          <div>
            <p className="font-bold text-sm">
              Mercado Pago Checkout Pro:{" "}
              {mpConfig.configured ? (
                <span className="text-lime font-bold">Configurado ({mpConfig.sandbox ? "Sandbox Activo" : "Producción"})</span>
              ) : (
                <span className="text-amber-300 font-bold">Modo Sandbox Integrado de Pruebas</span>
              )}
            </p>
            <p className="text-xs text-white/70">
              {mpConfig.configured
                ? `Webhooks oficiales activos · Firma HMAC: ${mpConfig.hasWebhookSecret ? "Verificada" : "Opcional"}`
                : "La plataforma cuenta con un simulador completo de Checkout Pro y Webhooks para pruebas. Para conectar tu cuenta de MP real, agregá MERCADO_PAGO_ACCESS_TOKEN a las variables de entorno."}
            </p>
          </div>
        </div>
        <a
          href="/api/webhooks/mercadopago"
          target="_blank"
          className="btn btn-sm bg-white/10 text-white hover:bg-white/20 text-xs"
        >
          Ver estado del Webhook
        </a>
      </section>

      {/* Tarjetas de métricas financieras */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Métricas de pagos">
        <Stat
          label="Facturación aprobada"
          value={money(metrics.totalApproved)}
          hint={`${metrics.approvedCount} cobro${metrics.approvedCount === 1 ? "" : "s"} aprobado${metrics.approvedCount === 1 ? "" : "s"}`}
        />
        <Stat
          label="Comisiones FleteYa (10%)"
          value={money(metrics.totalCommissions)}
          hint="Ingresos netos de la plataforma"
        />
        <Stat
          label="Saldos a liquidar"
          value={money(balancePending.pendingSettlementAmount)}
          hint={`${balancePending.pendingSettlementCount} servicio${balancePending.pendingSettlementCount === 1 ? "" : "s"} a repartidores`}
        />
        <Stat
          label="Reembolsos procesados"
          value={money(refundTotals.totalRefunded)}
          hint={`${refundTotals.refundsCount} reembolso${refundTotals.refundsCount === 1 ? "" : "s"}`}
        />
      </section>

      {/* Buscador de pagos */}
      <form action="/admin/pagos" className="flex gap-2">
        {tab !== "todos" ? <input type="hidden" name="tab" value={tab} /> : null}
        <input
          name="q"
          defaultValue={qStr}
          className="input"
          placeholder="Buscar por código de envío (FY-xxxxx), ID de Mercado Pago, cliente o repartidor"
          aria-label="Buscar pagos"
        />
        <button type="submit" className="btn btn-navy">
          Buscar
        </button>
      </form>

      {/* Pestañas de estado */}
      <Tabs
        base="/admin/pagos"
        current={tab}
        tabs={TABS.map((t) => ({
          key: t.key,
          label: t.label,
        }))}
      />

      {/* Tabla de operaciones */}
      {rows.length === 0 ? (
        <Empty
          icon={<CreditCard size={24} />}
          title="No hay pagos en esta lista"
          text={
            qStr
              ? `No se encontraron resultados para «${qStr}».`
              : "Las operaciones de pago se generan automáticamente cuando el cliente acepta una cotización."
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Operación</th>
                <th>Envío</th>
                <th>Cliente</th>
                <th>Repartidor</th>
                <th>Importe</th>
                <th>Comisión</th>
                <th>Neto Rep.</th>
                <th>ID Mercado Pago</th>
                <th>Estado</th>
                <th>Fecha</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ pay, shipment, customerName, driverName }) => {
                const code = shipmentCode(shipment.id);
                return (
                  <tr key={pay.id}>
                    <td>
                      <span className="font-mono text-xs font-bold text-navy/70">#{pay.id}</span>
                    </td>
                    <td>
                      <Link
                        href={`/admin/pedidos/${shipment.id}`}
                        className="font-display font-bold underline decoration-lime decoration-2 underline-offset-4"
                      >
                        {code}
                      </Link>
                    </td>
                    <td>
                      <span className="block font-semibold">{customerName}</span>
                    </td>
                    <td>
                      <span className="block">{driverName ?? <span className="text-navy/40">Sin asignar</span>}</span>
                    </td>
                    <td className="whitespace-nowrap font-bold">{money(pay.amount)}</td>
                    <td className="whitespace-nowrap text-xs text-navy/60">
                      {money(pay.commissionAmount)} ({pay.commissionPct}%)
                    </td>
                    <td className="whitespace-nowrap font-semibold text-navy">
                      {money(pay.driverNet)}
                    </td>
                    <td>
                      {pay.externalPaymentId ? (
                        <span className="font-mono text-xs bg-navy/5 px-2 py-1 rounded-md">
                          {pay.externalPaymentId}
                        </span>
                      ) : (
                        <span className="text-navy/40 text-xs">Pendiente</span>
                      )}
                    </td>
                    <td>
                      <Pill tone={STATUS_TONE[pay.status]}>
                        {PAYMENT_STATUS_LABEL[pay.status]}
                      </Pill>
                    </td>
                    <td className="whitespace-nowrap text-xs text-navy/55">
                      {dateTime(pay.createdAt)}
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/admin/pedidos/${shipment.id}`}
                          className="btn btn-outline btn-sm !py-1 !px-2.5 text-xs"
                        >
                          Ver
                        </Link>
                        {pay.status === "approved" ? (
                          <ActionButton
                            action="admin.refundPayment"
                            input={{ paymentId: pay.id }}
                            className="btn btn-danger btn-sm !py-1 !px-2 text-xs"
                            ask={{
                              field: "reason",
                              label: "Motivo del reembolso",
                              placeholder: "Ej. Envío cancelado por solicitud del cliente",
                              required: true,
                            }}
                            confirm={{
                              title: `¿Reembolsar pago #${pay.id}?`,
                              text: `Se procesará el reembolso de ${money(pay.amount)} al cliente y se retendrá el saldo del repartidor.`,
                              cta: "Confirmar Reembolso",
                              danger: true,
                            }}
                          >
                            Reembolsar
                          </ActionButton>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
