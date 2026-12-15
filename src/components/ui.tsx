// Componentes visuales sin estado: se usan tanto en páginas de servidor como en componentes cliente.
import Link from "next/link";
import type { ReactNode } from "react";
import { Check, ChevronRight, Star, X } from "lucide-react";
import { STATUS_LABEL, STATUS_SHORT, TRACK_STEPS, shipmentCode, type ShipmentStatus } from "@/lib/domain";
import { dateTime, money } from "@/lib/format";

export function Logo({ dark, sub, className = "" }: { dark?: boolean; sub?: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className={`font-display text-[22px] font-extrabold leading-none tracking-tight ${dark ? "text-white" : "text-navy"}`}>
        Flete<span className="ml-0.5 inline-block rounded-lg bg-lime px-1.5 py-0.5 text-navy">Ya</span>
      </span>
      {sub ? (
        <span className={`eyebrow rounded-full px-2 py-1 !text-[10px] ${dark ? "bg-white/10 text-white/80" : "bg-navy/5 text-navy/70"}`}>
          {sub}
        </span>
      ) : null}
    </span>
  );
}

const TONE: Record<ShipmentStatus, string> = {
  searching: "bg-lime text-navy",
  quoting: "bg-lime text-navy",
  assigned: "bg-navy text-white",
  to_pickup: "bg-navy text-white",
  picked_up: "bg-navy text-white",
  in_transit: "bg-navy text-white",
  delivered: "bg-navy/8 text-navy",
  cancelled: "bg-red-50 text-red-700",
};

export function StatusBadge({ status, short }: { status: ShipmentStatus; short?: boolean }) {
  const live = status !== "delivered" && status !== "cancelled";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[status]}`}>
      {status === "delivered" ? <Check size={13} strokeWidth={3} /> : status === "cancelled" ? <X size={13} strokeWidth={3} /> : null}
      {live ? <span className={`h-1.5 w-1.5 rounded-full ${status === "searching" || status === "quoting" ? "bg-navy" : "bg-lime"}`} /> : null}
      {short ? STATUS_SHORT[status] : STATUS_LABEL[status]}
    </span>
  );
}

export function Pill({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "lime" | "navy" | "warn" | "danger" }) {
  const cls = {
    soft: "bg-navy/6 text-navy/80",
    lime: "bg-lime text-navy",
    navy: "bg-navy text-white",
    warn: "bg-amber-50 text-amber-800",
    danger: "bg-red-50 text-red-700",
  }[tone];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{children}</span>;
}

export function Stars({ value, count, size = 14 }: { value: number; count?: number; size?: number }) {
  if (count === 0) return <span className="text-xs text-navy/55">Sin calificaciones aún</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold">
      <Star size={size} className="fill-navy text-navy" />
      {value.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
      {count != null ? <span className="font-normal text-navy/55">({count})</span> : null}
    </span>
  );
}

export function Stat({ label, value, hint, dark }: { label: string; value: ReactNode; hint?: string; dark?: boolean }) {
  return (
    <div className={dark ? "rounded-2xl bg-white/8 p-4" : "card !p-4"}>
      <p className={`text-xs font-medium ${dark ? "text-white/60" : "text-navy/55"}`}>{label}</p>
      <p className="mt-1 font-display text-2xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{value}</p>
      {hint ? <p className={`mt-1.5 text-xs ${dark ? "text-white/50" : "text-navy/50"}`}>{hint}</p> : null}
    </div>
  );
}

export function Empty({ icon, title, text, children }: { icon?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 !py-10 text-center">
      {icon ? <span className="grid h-12 w-12 place-items-center rounded-2xl bg-navy/5 text-navy/70">{icon}</span> : null}
      <p className="font-display text-lg font-bold">{title}</p>
      {text ? <p className="max-w-sm text-sm text-navy/60">{text}</p> : null}
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}

export function PageHeader({ title, text, back, children }: { title: string; text?: string; back?: { href: string; label: string }; children?: ReactNode }) {
  return (
    <div className="mb-5">
      {back ? (
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-navy/60 hover:text-navy">
          ← {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-extrabold">{title}</h1>
          {text ? <p className="mt-1 text-sm text-navy/60">{text}</p> : null}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Origen → paradas → destino con conector punteado. */
export function RouteLines({
  origin,
  dest,
  stops = [],
  dark,
}: {
  origin: string;
  dest: string;
  stops?: string[];
  dark?: boolean;
}) {
  const sub = dark ? "text-white/55" : "text-navy/50";
  const rows = [
    { tag: "Retiro (Punto A)", text: origin, dot: dark ? "bg-lime" : "bg-lime ring-2 ring-navy" },
    ...stops.map((s, i) => ({ tag: `Parada ${i + 1}`, text: s, dot: dark ? "bg-white/50" : "bg-navy/40" })),
    { tag: "Entrega (Punto B)", text: dest, dot: dark ? "bg-white" : "bg-navy ring-2 ring-white/30" },
  ];
  return (
    <ol className="relative space-y-3">
      <span className={`absolute bottom-3 left-[5px] top-3 border-l-2 border-dotted ${dark ? "border-white/25" : "border-navy/20"}`} aria-hidden />
      {rows.map((r, i) => (
        <li key={i} className="relative flex gap-3">
          <span className={`relative z-10 mt-1.5 h-3 w-3 shrink-0 rounded-full ${r.dot}`} />
          <span className="min-w-0">
            <span className={`block text-[11px] font-semibold uppercase tracking-wider ${sub}`}>{r.tag}</span>
            <span className="block text-sm font-medium leading-snug">{r.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export type ShipmentListItem = {
  id: number;
  status: ShipmentStatus;
  originAddress: string;
  destAddress: string;
  createdAt: Date;
  referencePrice: number;
  agreedPrice: number | null;
};

export function ShipmentRow({ s, href, extra }: { s: ShipmentListItem; href: string; extra?: ReactNode }) {
  return (
    <Link href={href} className="card group block !p-4 transition hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex items-center justify-between gap-3">
        <span className="font-display text-sm font-bold tracking-tight text-navy/70">{shipmentCode(s.id)}</span>
        <StatusBadge status={s.status} />
      </div>
      <div className="mt-3">
        <RouteLines origin={s.originAddress} dest={s.destAddress} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-navy/6 pt-3 text-sm">
        <span className="text-navy/55">{dateTime(s.createdAt)}</span>
        <span className="flex items-center gap-2">
          {extra}
          <span className="font-display font-bold">
            {s.agreedPrice != null ? money(s.agreedPrice) : <span className="font-sans text-xs font-medium text-navy/55">Ref. {money(s.referencePrice)}</span>}
          </span>
          <ChevronRight size={16} className="text-navy/40 transition group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

/** Progreso del envío desde la asignación hasta la entrega, con la hora real de cada paso. */
export function Timeline({ status, history }: { status: ShipmentStatus; history: { status: ShipmentStatus; createdAt: Date }[] }) {
  const at = new Map<ShipmentStatus, Date>();
  for (const h of history) if (!at.has(h.status)) at.set(h.status, h.createdAt);
  const idx = TRACK_STEPS.indexOf(status);
  return (
    <ol className="space-y-0">
      {TRACK_STEPS.map((st, i) => {
        const done = idx >= i;
        const current = idx === i && status !== "delivered";
        return (
          <li key={st} className="relative flex gap-3 pb-5 last:pb-0">
            {i < TRACK_STEPS.length - 1 ? (
              <span className={`absolute left-[11px] top-6 h-full w-0.5 ${idx > i ? "bg-navy" : "bg-navy/10"}`} aria-hidden />
            ) : null}
            <span
              className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                done ? "bg-navy text-lime" : "bg-navy/8 text-navy/30"
              } ${current ? "fy-ping" : ""}`}
            >
              {done ? <Check size={13} strokeWidth={3.5} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
            </span>
            <span className="-mt-0.5">
              <span className={`block text-sm ${done ? "font-semibold" : "text-navy/45"}`}>{STATUS_LABEL[st]}</span>
              {at.get(st) ? <span className="block text-xs text-navy/50">{dateTime(at.get(st))}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint ? <span className="hint block">{hint}</span> : null}
    </label>
  );
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="shrink-0 text-navy/55">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}
