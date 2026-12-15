import type { VehicleType } from "./domain";

/** Identificadores de fotos del paquete (los envíos anteriores pueden no tener ninguno). */
export function parsePackagePhotos(raw: string | null | undefined): string[] {
  try {
    const value: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 3);
  } catch {
    return [];
  }
}

export const vehiclePhotoHint: Record<VehicleType, string> = {
  moto: "Ideal para paquetes compactos que entren en un baúl o mochila.",
  auto: "El repartidor revisará si el paquete entra en el baúl o asiento trasero.",
  utilitario: "Para cargas más pesadas; el repartidor revisará el espacio necesario.",
  camioneta: "Para cargas grandes; el repartidor confirmará la capacidad y sujeción.",
};
