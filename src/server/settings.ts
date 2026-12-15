import { eq } from "drizzle-orm";
import { db } from "@/db";
import { platformSettings } from "@/db/schema";
import type { Zone } from "@/lib/geo";
import type { PricingSettings } from "@/lib/pricing";
import type { VehicleLimits } from "@/lib/domain";

export type Settings = typeof platformSettings.$inferSelect;

/** Lee la configuración. La primera vez crea la fila con las tarifas iniciales definidas para FleteYa. */
export async function getSettings(): Promise<Settings> {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.id, 1)).limit(1);
  if (row) return row;
  await db.insert(platformSettings).values({ id: 1 }).onConflictDoNothing();
  const [created] = await db.select().from(platformSettings).where(eq(platformSettings.id, 1)).limit(1);
  return created;
}

export const zoneOf = (s: Settings): Zone => ({
  name: s.zoneName,
  minLat: s.zoneMinLat,
  maxLat: s.zoneMaxLat,
  minLng: s.zoneMinLng,
  maxLng: s.zoneMaxLng,
});

export const pricingOf = (s: Settings): PricingSettings => ({
  basePrice: s.basePrice,
  includedKm: s.includedKm,
  pricePerExtraKm: s.pricePerExtraKm,
  includedKg: s.includedKg,
  pricePerExtraKg: s.pricePerExtraKg,
  commissionPct: s.commissionPct,
  vehicleMultMoto: s.vehicleMultMoto,
  vehicleMultAuto: s.vehicleMultAuto,
  vehicleMultUtilitario: s.vehicleMultUtilitario,
  vehicleMultCamioneta: s.vehicleMultCamioneta ?? 1.35,
  urgentSurchargePct: s.urgentSurchargePct,
  sizeSurchargeMedium: s.sizeSurchargeMedium,
  sizeSurchargeLarge: s.sizeSurchargeLarge,
  sizeSurchargeXl: s.sizeSurchargeXl,
  nightSurchargePct: s.nightSurchargePct,
  nightStartHour: s.nightStartHour,
  nightEndHour: s.nightEndHour,
});

export const vehicleLimitsOf = (s: Settings): VehicleLimits => ({
  moto: s.weightLimitMoto ?? 5,
  auto: s.weightLimitAuto ?? 30,
  utilitario: s.weightLimitUtilitario ?? 300,
  camioneta: s.weightLimitCamioneta ?? 1500,
});
