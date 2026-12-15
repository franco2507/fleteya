import type { Metadata } from "next";
import { ShipmentWizard } from "@/components/shipment-wizard";
import { PageHeader } from "@/components/ui";
import { localDateInput } from "@/lib/format";
import { requireCustomer } from "@/server/auth";
import { getSettings, vehicleLimitsOf, zoneOf } from "@/server/settings";

export const metadata: Metadata = { title: "Nuevo envío" };

export default async function NewShipmentPage() {
  await requireCustomer();
  const settings = await getSettings();
  const zone = zoneOf(settings);
  return (
    <div className="fy-rise">
      <PageHeader title="Nuevo envío" text={`Envíos dentro de ${zone.name}. El recuadro punteado del mapa marca la zona habilitada.`} />
      <ShipmentWizard zone={zone} minDate={localDateInput()} vehicleLimits={vehicleLimitsOf(settings)} />
    </div>
  );
}
