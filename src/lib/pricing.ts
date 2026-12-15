import type { PackageSize, RequiredVehicle, ShipmentMode } from "./domain";

/** Parámetros de tarifa. Se guardan en platform_settings y se editan desde administración. */
export type PricingSettings = {
  basePrice: number;
  includedKm: number;
  pricePerExtraKm: number;
  includedKg: number;
  pricePerExtraKg: number;
  commissionPct: number;
  vehicleMultMoto: number;
  vehicleMultAuto: number;
  vehicleMultUtilitario: number;
  vehicleMultCamioneta: number;
  urgentSurchargePct: number;
  sizeSurchargeMedium: number;
  sizeSurchargeLarge: number;
  sizeSurchargeXl: number;
  nightSurchargePct: number;
  nightStartHour: number;
  nightEndHour: number;
};

export type PriceInput = {
  distanceKm: number;
  weightKg: number;
  vehicle?: RequiredVehicle;
  size?: PackageSize;
  mode?: ShipmentMode;
  /** Hora local (0-23) del retiro, para el recargo por horario. */
  hour?: number;
};

export type PriceLine = { label: string; amount: number };
export type PriceBreakdown = { total: number; extraKm: number; extraKg: number; lines: PriceLine[] };

const EPS = 1e-9;

function isNight(hour: number, start: number, end: number) {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/**
 * Precio de referencia (orientativo) de un envío.
 * Base + km adicionales (o fracción) + kg adicionales (o fracción), con ajustes opcionales
 * por tamaño, vehículo, urgencia y horario. Con los ajustes en valores neutros coincide con la regla base.
 */
export function calcPrice(s: PricingSettings, i: PriceInput): PriceBreakdown {
  const extraKm = Math.max(0, Math.ceil(i.distanceKm - s.includedKm - EPS));
  const extraKg = Math.max(0, Math.ceil(i.weightKg - s.includedKg - EPS));
  const lines: PriceLine[] = [{ label: `Base (hasta ${s.includedKm} km y ${s.includedKg} kg)`, amount: s.basePrice }];
  if (extraKm > 0) lines.push({ label: `${extraKm} km adicional${extraKm > 1 ? "es" : ""}`, amount: extraKm * s.pricePerExtraKm });
  if (extraKg > 0) lines.push({ label: `${extraKg} kg adicional${extraKg > 1 ? "es" : ""}`, amount: extraKg * s.pricePerExtraKg });

  const sizeFee =
    i.size === "medium" ? s.sizeSurchargeMedium : i.size === "large" ? s.sizeSurchargeLarge : i.size === "xl" ? s.sizeSurchargeXl : 0;
  if (sizeFee > 0) lines.push({ label: "Recargo por tamaño", amount: sizeFee });

  let subtotal = lines.reduce((a, l) => a + l.amount, 0);

  const mult =
    i.vehicle === "auto"
      ? s.vehicleMultAuto
      : i.vehicle === "utilitario"
        ? s.vehicleMultUtilitario
        : i.vehicle === "camioneta"
          ? (s.vehicleMultCamioneta ?? 1)
          : i.vehicle === "moto"
            ? s.vehicleMultMoto
            : Math.min(s.vehicleMultMoto, s.vehicleMultAuto, s.vehicleMultUtilitario, s.vehicleMultCamioneta ?? 1);
  if (Math.abs(mult - 1) > EPS) {
    const adj = Math.round(subtotal * (mult - 1));
    lines.push({ label: "Ajuste por tipo de vehículo", amount: adj });
    subtotal += adj;
  }

  let pct = 0;
  if (i.mode === "immediate" && s.urgentSurchargePct > 0) pct += s.urgentSurchargePct;
  const night = i.hour != null && s.nightSurchargePct > 0 && isNight(i.hour, s.nightStartHour, s.nightEndHour);
  if (i.mode === "immediate" && s.urgentSurchargePct > 0) {
    lines.push({ label: `Envío inmediato (+${s.urgentSurchargePct}%)`, amount: Math.round((subtotal * s.urgentSurchargePct) / 100) });
  }
  if (night) {
    pct += s.nightSurchargePct;
    lines.push({ label: `Horario nocturno (+${s.nightSurchargePct}%)`, amount: Math.round((subtotal * s.nightSurchargePct) / 100) });
  }

  const total = Math.max(0, Math.round((subtotal * (1 + pct / 100)) / 10) * 10);
  return { total, extraKm, extraKg, lines };
}

export function splitCommission(amount: number, commissionPct: number) {
  const commission = Math.round((amount * commissionPct) / 100);
  return { commission, net: amount - commission };
}
