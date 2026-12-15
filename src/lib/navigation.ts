import type { LatLng } from "./geo";

/** Google Maps universal links: no API key, opens the app when installed or Maps in a browser. */
export function googleMapsDirections(destination: LatLng): string {
  const params = new URLSearchParams({
    api: "1",
    destination: `${destination.lat},${destination.lng}`,
    travelmode: "driving",
    dir_action: "navigate",
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export type NavigationStop = LatLng & { id: number; position?: number; address: string; completedAt: Date | null };

/** Next leg after pickup: intermediate stops in order, then the delivery address. */
export function nextNavigationTarget(stops: NavigationStop[], destination: LatLng & { address: string }) {
  const next = [...stops].sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id)).find((s) => !s.completedAt);
  return next
    ? { url: googleMapsDirections(next), address: next.address, label: "Siguiente parada" }
    : { url: googleMapsDirections(destination), address: destination.address, label: "Entrega" };
}
