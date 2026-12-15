// Formato de moneda, fechas y textos. Córdoba usa UTC-3 fijo (sin horario de verano).

const TZ = "America/Argentina/Cordoba";
const OFFSET_MS = -3 * 3600_000;

type D = Date | string | null | undefined;
const toDate = (d: D) => (d == null ? null : d instanceof Date ? d : new Date(d));

export const money = (n: number | null | undefined) =>
  n == null ? "—" : `$${Math.round(n).toLocaleString("es-AR")}`;

export const km = (n: number | null | undefined) =>
  n == null ? "—" : `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} km`;

export const kg = (n: number | null | undefined) =>
  n == null ? "—" : `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} kg`;

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-AR", { timeZone: TZ, ...opts });
const F_DATETIME = fmt({ day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const F_DATE = fmt({ day: "2-digit", month: "short", year: "numeric" });
const F_TIME = fmt({ hour: "2-digit", minute: "2-digit", hour12: false });
const F_DAY = fmt({ day: "2-digit", month: "2-digit" });

export const dateTime = (d: D) => {
  const x = toDate(d);
  return x ? `${F_DATETIME.format(x)} h` : "—";
};
export const dateOnly = (d: D) => {
  const x = toDate(d);
  return x ? F_DATE.format(x) : "—";
};
export const timeOnly = (d: D) => {
  const x = toDate(d);
  return x ? `${F_TIME.format(x)} h` : "—";
};
export const dayShort = (d: D) => {
  const x = toDate(d);
  return x ? F_DAY.format(x) : "—";
};

export function timeAgo(d: D, now = new Date()) {
  const x = toDate(d);
  if (!x) return "—";
  const s = Math.max(0, Math.round((now.getTime() - x.getTime()) / 1000));
  if (s < 10) return "recién";
  if (s < 60) return `hace ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.round(h / 24);
  if (days < 30) return `hace ${days} d`;
  return dateOnly(x);
}

export const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? "";
export const initials = (full: string) =>
  full
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

/** Inicio del día / semana (lunes) / mes en hora de Córdoba, como instante UTC. */
export function startOf(period: "day" | "week" | "month", now = new Date()) {
  const local = new Date(now.getTime() + OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  let d = local.getUTCDate();
  if (period === "month") d = 1;
  if (period === "week") d -= (local.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(y, m, d) - OFFSET_MS);
}

/** Hora local de Córdoba (0-23) para un instante dado. */
export const localHour = (d: Date) => new Date(d.getTime() + OFFSET_MS).getUTCHours();

/** Convierte fecha (YYYY-MM-DD) y hora (HH:mm) de Córdoba a un instante. */
export function fromLocalDateTime(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Fecha local de Córdoba en formato YYYY-MM-DD (para inputs de fecha). */
export function localDateInput(d = new Date()) {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function whatsappLink(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (!digits.startsWith("54")) digits = `549${digits}`;
  return `https://wa.me/${digits}`;
}
