// Tipos y constantes de dominio compartidos por cliente, repartidor y administración.

export type Role = "customer" | "driver" | "admin";
export type UserStatus = "active" | "suspended";
export type DriverStatus = "incomplete" | "pending" | "approved" | "rejected" | "suspended";
export type ShipmentStatus =
  | "searching"
  | "quoting"
  | "assigned"
  | "to_pickup"
  | "picked_up"
  | "in_transit"
  | "delivered"
  | "cancelled";
export type ShipmentMode = "immediate" | "scheduled";
export type VehicleType = "moto" | "auto" | "utilitario" | "camioneta";
export type RequiredVehicle = VehicleType | "any";
export type PackageSize = "small" | "medium" | "large" | "xl";
export type QuoteStatus = "pending" | "accepted" | "closed" | "withdrawn";
export type DocType = "dni_front" | "dni_back" | "license" | "vehicle_registration" | "insurance";
export type DocStatus = "pending" | "approved" | "rejected";
export type PaymentStatus =
  | "pending"
  | "in_process"
  | "approved"
  | "rejected"
  | "cancelled"
  | "refunded"
  | "in_dispute";
export type SettlementStatus = "pending" | "settled" | "retained";
export type RefundStatus = "pending" | "approved" | "rejected";
export type FilePurpose = "avatar" | "document" | "delivery" | "package";

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: "Pendiente",
  in_process: "En proceso",
  approved: "Aprobado",
  rejected: "Rechazado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
  in_dispute: "En disputa",
};

export const SETTLEMENT_STATUS_LABEL: Record<SettlementStatus, string> = {
  pending: "Pendiente de liquidación",
  settled: "Liquidado",
  retained: "Retenido",
};

export const REFUND_STATUS_LABEL: Record<RefundStatus, string> = {
  pending: "En revisión",
  approved: "Reembolsado",
  rejected: "Rechazado",
};

export const STATUS_LABEL: Record<ShipmentStatus, string> = {
  searching: "Buscando repartidor",
  quoting: "Recibiendo cotizaciones",
  assigned: "Repartidor seleccionado",
  to_pickup: "Repartidor en camino al retiro",
  picked_up: "Paquete retirado",
  in_transit: "En camino a destino",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

export const STATUS_SHORT: Record<ShipmentStatus, string> = {
  searching: "Buscando",
  quoting: "Cotizando",
  assigned: "Asignado",
  to_pickup: "Al retiro",
  picked_up: "Retirado",
  in_transit: "En camino",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

export const TRACK_STEPS: ShipmentStatus[] = ["assigned", "to_pickup", "picked_up", "in_transit", "delivered"];
export const OPEN_STATUSES: ShipmentStatus[] = ["searching", "quoting"];
export const IN_PROGRESS_STATUSES: ShipmentStatus[] = ["to_pickup", "picked_up", "in_transit"];
export const ACTIVE_STATUSES: ShipmentStatus[] = [...OPEN_STATUSES, "assigned", ...IN_PROGRESS_STATUSES];
export const CUSTOMER_CANCELLABLE: ShipmentStatus[] = [...OPEN_STATUSES, "assigned"];

export const VEHICLE_TYPES: VehicleType[] = ["moto", "auto", "utilitario", "camioneta"];
export const VEHICLE_LABEL: Record<RequiredVehicle, string> = {
  moto: "Moto",
  auto: "Auto",
  utilitario: "Utilitario",
  camioneta: "Camioneta",
  any: "Cualquier vehículo",
};

export const PACKAGE_SIZES: PackageSize[] = ["small", "medium", "large", "xl"];
export const SIZE_LABEL: Record<PackageSize, string> = {
  small: "Chico",
  medium: "Mediano",
  large: "Grande",
  xl: "Muy grande",
};
export const SIZE_HINT: Record<PackageSize, string> = {
  small: "Sobre, documentos o algo que entra en una mochila",
  medium: "Caja de hasta 40 cm de lado",
  large: "Bulto de hasta 1 metro",
  xl: "Muebles, electrodomésticos o varios bultos",
};

export type VehicleLimits = {
  moto: number;
  auto: number;
  utilitario: number;
  camioneta: number;
};

/**
 * Límites iniciales de peso:
 * MOTO: Hasta 5 kg.
 * AUTO: Más de 5 kg y hasta 30 kg.
 * UTILITARIO: Más de 30 kg y hasta 300 kg.
 * CAMIONETA: Más de 300 kg (hasta 1500 kg o según capacidad configurada).
 * Estos valores pueden modificarse dinámicamente desde el panel de administración.
 */
export const DEFAULT_VEHICLE_LIMITS: VehicleLimits = {
  moto: 5,
  auto: 30,
  utilitario: 300,
  camioneta: 1500,
};

/** Capacidad máxima en kg que soporta cada vehículo según los límites configurados. */
export function vehicleMaxKg(vehicle: VehicleType, limits: VehicleLimits = DEFAULT_VEHICLE_LIMITS): number {
  return limits[vehicle] ?? DEFAULT_VEHICLE_LIMITS[vehicle];
}

/** Recomienda automáticamente el vehículo adecuado según el peso del paquete. */
export function recommendVehicle(weightKg: number, limits: VehicleLimits = DEFAULT_VEHICLE_LIMITS): VehicleType {
  if (weightKg <= limits.moto) return "moto";
  if (weightKg <= limits.auto) return "auto";
  if (weightKg <= limits.utilitario) return "utilitario";
  return "camioneta";
}

/** Información explicativa sobre el vehículo recomendado. */
export function vehicleRecommendationDetails(type: VehicleType, weightKg: number, limits: VehicleLimits = DEFAULT_VEHICLE_LIMITS) {
  switch (type) {
    case "moto":
      return {
        label: "Moto",
        badgeColor: "bg-lime text-navy",
        rangeText: `Hasta ${limits.moto} kg`,
        explanation: `Según el peso declarado de ${weightKg} kg, el paquete califica para Moto (hasta ${limits.moto} kg). Los repartidores podrán verificar tus fotografías antes de cotizar para confirmar que no sea un bulto voluminoso.`,
      };
    case "auto":
      return {
        label: "Auto",
        badgeColor: "bg-blue-100 text-navy",
        rangeText: `Más de ${limits.moto} kg y hasta ${limits.auto} kg`,
        explanation: `Por el peso declarado de ${weightKg} kg, recomendamos Auto (hasta ${limits.auto} kg) para transportarlo en baúl o asiento trasero. Los repartidores inspeccionarán las fotografías antes de enviar sus cotizaciones.`,
      };
    case "utilitario":
      return {
        label: "Utilitario",
        badgeColor: "bg-amber-100 text-navy",
        rangeText: `Más de ${limits.auto} kg y hasta ${limits.utilitario} kg`,
        explanation: `Por pesar ${weightKg} kg, recomendamos un Utilitario o Furgón con amplio espacio de carga (hasta ${limits.utilitario} kg). Las fotografías permitirán al repartidor comprobar que la carga quepa correctamente.`,
      };
    case "camioneta":
      return {
        label: "Camioneta",
        badgeColor: "bg-purple-100 text-purple-900",
        rangeText: `Más de ${limits.utilitario} kg (hasta ${limits.camioneta} kg)`,
        explanation: `Con un peso de ${weightKg} kg, se requiere una Camioneta o Pick-up de gran porte (hasta ${limits.camioneta} kg). Los repartidores revisarán tus fotos para preparar la sujeción adecuada.`,
      };
  }
}

/** Capacidad de carga y compatibilidad con pedidos previos. */
export const VEHICLE_LIMITS: Record<VehicleType, { maxKg: number; sizes: PackageSize[] }> = {
  moto: { maxKg: 5, sizes: ["small", "medium"] },
  auto: { maxKg: 30, sizes: ["small", "medium", "large"] },
  utilitario: { maxKg: 300, sizes: ["small", "medium", "large", "xl"] },
  camioneta: { maxKg: 1500, sizes: ["small", "medium", "large", "xl"] },
};

export function vehicleFits(vehicle: VehicleType, weightKg: number, size?: PackageSize, limits: VehicleLimits = DEFAULT_VEHICLE_LIMITS) {
  const max = vehicleMaxKg(vehicle, limits);
  if (weightKg > max) return false;
  return true;
}

/**
 * Valida la capacidad de carga real del vehículo del repartidor para el envío.
 * Un repartidor puede servir el pedido si su vehículo soporta el peso y es compatible con el vehículo requerido/recomendado.
 */
export function canServe(
  vehicle: VehicleType,
  s: { requiredVehicle?: RequiredVehicle; weightKg: number; packageSize?: PackageSize | null; recommendedVehicle?: VehicleType | null },
  limits: VehicleLimits = DEFAULT_VEHICLE_LIMITS,
) {
  const capacity = vehicleMaxKg(vehicle, limits);
  if (s.weightKg > capacity) return false;
  if (s.requiredVehicle && s.requiredVehicle !== "any" && s.requiredVehicle !== vehicle) {
    return false;
  }
  return true;
}

export const DOC_TYPES: DocType[] = ["dni_front", "dni_back", "license", "vehicle_registration", "insurance"];
export const DOC_LABEL: Record<DocType, string> = {
  dni_front: "DNI (frente)",
  dni_back: "DNI (dorso)",
  license: "Licencia de conducir",
  vehicle_registration: "Cédula del vehículo",
  insurance: "Seguro del vehículo",
};

/** Documentación obligatoria según el vehículo. Punto único para ajustar requisitos a futuro. */
export function requiredDocs(vehicle: VehicleType | null): DocType[] {
  void vehicle;
  return ["dni_front", "dni_back", "license", "vehicle_registration", "insurance"];
}

export const DRIVER_STATUS_LABEL: Record<DriverStatus, string> = {
  incomplete: "Registro incompleto",
  pending: "Pendiente de aprobación",
  approved: "Aprobado",
  rejected: "Rechazado",
  suspended: "Suspendido",
};

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  pending: "Esperando respuesta",
  accepted: "Aceptada",
  closed: "Cerrada",
  withdrawn: "Retirada",
};

export const shipmentCode = (id: number) => `FY-${String(id).padStart(5, "0")}`;
