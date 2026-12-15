import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { SettingsForm } from "@/components/admin";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { users } from "@/db/schema";
import { dateTime } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { getSettings, pricingOf } from "@/server/settings";

export const metadata: Metadata = { title: "Tarifas" };

export default async function AdminPricingPage() {
  await requireAdmin();
  const s = await getSettings();
  const [by] = s.updatedBy ? await db.select({ name: users.fullName }).from(users).where(eq(users.id, s.updatedBy)).limit(1) : [];
  return (
    <div className="fy-rise">
      <PageHeader
        title="Tarifas"
        text={`Valores que se usan para calcular el precio de referencia y la comisión.${by ? ` Última modificación: ${dateTime(s.updatedAt)} por ${by.name}.` : ""}`}
      />
      <SettingsForm
        initial={{
          ...pricingOf(s),
          scheduledLeadHours: s.scheduledLeadHours,
          weightLimitMoto: s.weightLimitMoto ?? 5,
          weightLimitAuto: s.weightLimitAuto ?? 30,
          weightLimitUtilitario: s.weightLimitUtilitario ?? 300,
          weightLimitCamioneta: s.weightLimitCamioneta ?? 1500,
          zoneName: s.zoneName,
          zoneMinLat: s.zoneMinLat,
          zoneMaxLat: s.zoneMaxLat,
          zoneMinLng: s.zoneMinLng,
          zoneMaxLng: s.zoneMaxLng,
        }}
      />
    </div>
  );
}
