import { Navigation } from "lucide-react";
import type { ShipmentStatus } from "@/lib/domain";

/** Shows only the current leg; Google Maps opens in a separate tab/app. */
export function TripNavigation({ status, pickupUrl, nextUrl, originAddress, nextAddress, nextLabel }: {
  status: ShipmentStatus; pickupUrl: string; nextUrl: string; originAddress: string; nextAddress: string; nextLabel: string;
}) {
  const pickup = status === "assigned" || status === "to_pickup";
  if (!pickup && status !== "picked_up" && status !== "in_transit") return null;
  return (
    <section className="card !p-4" aria-label="Navegación del viaje">
      <div className="flex items-center gap-2"><Navigation size={18} /><h2 className="text-lg font-bold">Navegación del viaje</h2></div>
      <p className="mt-1 text-xs text-navy/60">{pickup ? "1. Retiro → después, entrega" : "2. Paquete retirado → siguiente destino"}</p>
      <p className="mt-3 text-sm font-semibold">{pickup ? "Retiro" : nextLabel}: {pickup ? originAddress : nextAddress}</p>
      <a href={pickup ? pickupUrl : nextUrl} target="_blank" rel="noopener noreferrer" className="btn btn-navy mt-3 w-full"><Navigation size={17} /> Abrir Google Maps · {pickup ? "Retiro" : nextLabel}</a>
      <p className="mt-2 text-xs text-navy/55">Se abre Google Maps; podés volver a FleteYa para confirmar el estado del viaje.</p>
    </section>
  );
}
