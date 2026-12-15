import { ActionError } from "./core";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const v = {
  str(val: unknown, label: string, o: { min?: number; max?: number } = {}): string {
    const s = typeof val === "string" ? val.trim() : "";
    const min = o.min ?? 1;
    const max = o.max ?? 200;
    if (s.length < min) {
      throw new ActionError(s.length === 0 ? `Completá el campo "${label}".` : `"${label}" debe tener al menos ${min} caracteres.`);
    }
    if (s.length > max) throw new ActionError(`"${label}" es demasiado largo (máximo ${max} caracteres).`);
    return s;
  },
  opt(val: unknown, max = 300): string | null {
    const s = typeof val === "string" ? val.trim() : "";
    return s ? s.slice(0, max) : null;
  },
  email(val: unknown): string {
    const s = String(val ?? "").trim().toLowerCase();
    if (s.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw new ActionError("Ingresá un correo electrónico válido.");
    return s;
  },
  phone(val: unknown, label = "Teléfono"): string {
    const raw = String(val ?? "").trim();
    const digits = raw.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) {
      throw new ActionError(`${label}: ingresá un número válido con código de área (ej. 351 555 1234).`);
    }
    return raw.slice(0, 25);
  },
  password(val: unknown, label = "La contraseña"): string {
    const s = typeof val === "string" ? val : "";
    if (s.length < 8) throw new ActionError(`${label} debe tener al menos 8 caracteres.`);
    if (s.length > 100) throw new ActionError(`${label} es demasiado larga.`);
    return s;
  },
  dni(val: unknown): string {
    const d = String(val ?? "").replace(/\D/g, "");
    if (d.length < 7 || d.length > 9) throw new ActionError("Ingresá un DNI válido (solo números).");
    return d;
  },
  num(val: unknown, label: string, o: { min?: number; max?: number } = {}): number {
    if (val == null || val === "") throw new ActionError(`Completá el campo "${label}".`);
    const n = typeof val === "number" ? val : Number(String(val).replace(",", "."));
    if (!Number.isFinite(n)) throw new ActionError(`"${label}" debe ser un número.`);
    if (o.min != null && n < o.min) throw new ActionError(`"${label}" debe ser como mínimo ${o.min}.`);
    if (o.max != null && n > o.max) throw new ActionError(`"${label}" debe ser como máximo ${o.max}.`);
    return n;
  },
  int(val: unknown, label: string, o: { min?: number; max?: number } = {}): number {
    return Math.round(v.num(val, label, o));
  },
  id(val: unknown, label = "el identificador"): number {
    const n = Number(val);
    if (!Number.isInteger(n) || n <= 0) throw new ActionError(`Falta ${label}.`);
    return n;
  },
  oneOf<T extends string>(val: unknown, label: string, list: readonly T[]): T {
    if (typeof val !== "string" || !list.includes(val as T)) throw new ActionError(`Elegí una opción válida para "${label}".`);
    return val as T;
  },
  uuid(val: unknown): string | null {
    return typeof val === "string" && UUID_RE.test(val) ? val : null;
  },
};
