import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  DocStatus,
  DocType,
  DriverStatus,
  FilePurpose,
  PackageSize,
  PaymentStatus,
  QuoteStatus,
  RefundStatus,
  RequiredVehicle,
  Role,
  SettlementStatus,
  ShipmentMode,
  ShipmentStatus,
  UserStatus,
  VehicleType,
} from "../lib/domain";

const bytea = customType<{ data: Buffer }>({
  dataType() {
    return "bytea";
  },
});
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------- Usuarios y acceso ----------
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  role: text("role").$type<Role>().notNull().default("customer"),
  fullName: text("full_name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull(),
  passwordHash: text("password_hash").notNull(),
  status: text("status").$type<UserStatus>().notNull().default("active"),
  avatarFileId: uuid("avatar_file_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256 del token de la cookie
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const passwordResets = pgTable("password_resets", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: integer("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").$type<FilePurpose>().notNull(),
    storagePath: text("storage_path"),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("files_owner_idx").on(t.ownerId)],
);

// ---------- Perfiles ----------
export const customerProfiles = pgTable("customer_profiles", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  businessName: text("business_name"),
  address: text("address"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const driverProfiles = pgTable("driver_profiles", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  dni: text("dni").notNull(),
  address: text("address").notNull(),
  status: text("status").$type<DriverStatus>().notNull().default("incomplete"),
  rejectionReason: text("rejection_reason"),
  isAvailable: boolean("is_available").notNull().default(false),
  ratingAvg: doublePrecision("rating_avg").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  tripsCount: integer("trips_count").notNull().default(0),
  lastLat: doublePrecision("last_lat"),
  lastLng: doublePrecision("last_lng"),
  lastLocationAt: ts("last_location_at"),
  submittedAt: ts("submitted_at"),
  reviewedAt: ts("reviewed_at"),
  reviewedBy: integer("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const vehicles = pgTable(
  "vehicles",
  {
    id: serial("id").primaryKey(),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<VehicleType>().notNull(),
    brand: text("brand").notNull(),
    model: text("model").notNull(),
    plate: text("plate").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("vehicles_driver_uq").on(t.driverId)],
);

export const driverDocuments = pgTable(
  "driver_documents",
  {
    id: serial("id").primaryKey(),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<DocType>().notNull(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    status: text("status").$type<DocStatus>().notNull().default("pending"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("driver_documents_uq").on(t.driverId, t.type)],
);

// ---------- Envíos ----------
export const shipments = pgTable(
  "shipments",
  {
    id: serial("id").primaryKey(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => users.id),
    driverId: integer("driver_id").references(() => users.id),
    status: text("status").$type<ShipmentStatus>().notNull().default("searching"),
    mode: text("mode").$type<ShipmentMode>().notNull().default("immediate"),
    scheduledAt: ts("scheduled_at"),
    originAddress: text("origin_address").notNull(),
    originDetails: text("origin_details"),
    originLat: doublePrecision("origin_lat").notNull(),
    originLng: doublePrecision("origin_lng").notNull(),
    destAddress: text("dest_address").notNull(),
    destDetails: text("dest_details"),
    destLat: doublePrecision("dest_lat").notNull(),
    destLng: doublePrecision("dest_lng").notNull(),
    recipientName: text("recipient_name").notNull(),
    recipientPhone: text("recipient_phone").notNull(),
    packageDescription: text("package_description").notNull(),
    weightKg: doublePrecision("weight_kg").notNull(),
    packageSize: text("package_size").$type<PackageSize>().default("medium"),
    requiredVehicle: text("required_vehicle").$type<RequiredVehicle>().notNull().default("any"),
    recommendedVehicle: text("recommended_vehicle").$type<VehicleType>(),
    packagePhotos: text("package_photos"),
    notes: text("notes"),
    distanceKm: doublePrecision("distance_km").notNull(),
    durationMin: integer("duration_min").notNull(),
    distanceSource: text("distance_source").notNull().default("osrm"),
    referencePrice: integer("reference_price").notNull(),
    instantAccept: boolean("instant_accept").notNull().default(false),
    customerPrice: integer("customer_price"),
    agreedPrice: integer("agreed_price"),
    acceptedQuoteId: integer("accepted_quote_id"),
    assignedAt: ts("assigned_at"),
    pickedUpAt: ts("picked_up_at"),
    deliveredAt: ts("delivered_at"),
    deliveryReceiverName: text("delivery_receiver_name"),
    deliveryPhotoFileId: uuid("delivery_photo_file_id"),
    deliveryCodeSalt: text("delivery_code_salt"),
    deliveryCodeAttempts: integer("delivery_code_attempts").notNull().default(0),
    deliveryCodeLockedUntil: ts("delivery_code_locked_until"),
    deliveryCodeVerifiedAt: ts("delivery_code_verified_at"),
    cancelledAt: ts("cancelled_at"),
    cancelledBy: text("cancelled_by").$type<Role>(),
    cancelReason: text("cancel_reason"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("shipments_customer_idx").on(t.customerId),
    index("shipments_driver_idx").on(t.driverId),
    index("shipments_status_idx").on(t.status),
  ],
);

export const shipmentStops = pgTable(
  "shipment_stops",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    address: text("address").notNull(),
    details: text("details"),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("shipment_stops_shipment_idx").on(t.shipmentId)],
);

export const shipmentQuotes = pgTable(
  "shipment_quotes",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    price: integer("price").notNull(),
    etaPickupMin: integer("eta_pickup_min").notNull(),
    etaDeliveryMin: integer("eta_delivery_min").notNull(),
    message: text("message"),
    status: text("status").$type<QuoteStatus>().notNull().default("pending"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("shipment_quotes_uq").on(t.shipmentId, t.driverId), index("shipment_quotes_driver_idx").on(t.driverId)],
);

/** Pedidos que un repartidor decidió rechazar (dejan de aparecer en su listado). */
export const shipmentDismissals = pgTable(
  "shipment_dismissals",
  {
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.shipmentId, t.driverId] })],
);

export const shipmentStatusHistory = pgTable(
  "shipment_status_history",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    status: text("status").$type<ShipmentStatus>().notNull(),
    note: text("note"),
    actorId: integer("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorRole: text("actor_role").$type<Role>(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("shipment_history_shipment_idx").on(t.shipmentId)],
);

/** Posiciones reales informadas por el dispositivo del repartidor durante el servicio. */
export const shipmentTracking = pgTable(
  "shipment_tracking",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    accuracy: doublePrecision("accuracy"),
    heading: doublePrecision("heading"),
    speed: doublePrecision("speed"),
    recordedAt: ts("recorded_at").notNull().defaultNow(),
  },
  (t) => [index("shipment_tracking_idx").on(t.shipmentId, t.recordedAt)],
);

// ---------- Pagos, calificaciones y notificaciones ----------
export const payments = pgTable(
  "payments",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => users.id),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("ARS"),
    status: text("status").$type<PaymentStatus>().notNull().default("pending"),
    paymentProvider: text("payment_provider").notNull().default("mercadopago"),
    externalPaymentId: text("external_payment_id"),
    preferenceId: text("preference_id"),
    initPoint: text("init_point"),
    sandboxInitPoint: text("sandbox_init_point"),
    commissionPct: doublePrecision("commission_pct").notNull().default(10),
    commissionAmount: integer("commission_amount").notNull(),
    driverNet: integer("driver_net").notNull(),
    processingFee: integer("processing_fee").notNull().default(0),
    paymentMethodId: text("payment_method_id"),
    paymentTypeId: text("payment_type_id"),
    payerEmail: text("payer_email"),
    approvedAt: ts("approved_at"),
    settledAt: ts("settled_at"),
    settledBy: integer("settled_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payments_shipment_uq").on(t.shipmentId),
    index("payments_driver_idx").on(t.driverId),
    index("payments_status_idx").on(t.status),
    index("payments_external_id_idx").on(t.externalPaymentId),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: serial("id").primaryKey(),
    paymentId: integer("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    externalEventId: text("external_event_id"),
    payload: text("payload"),
    verified: boolean("verified").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("payment_events_payment_idx").on(t.paymentId),
    index("payment_events_ext_id_idx").on(t.externalEventId),
  ],
);

export const driverBalances = pgTable(
  "driver_balances",
  {
    id: serial("id").primaryKey(),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    grossAmount: integer("gross_amount").notNull(),
    platformCommission: integer("platform_commission").notNull(),
    processingFee: integer("processing_fee").notNull().default(0),
    netAmount: integer("net_amount").notNull(),
    settlementStatus: text("settlement_status").$type<SettlementStatus>().notNull().default("pending"),
    settledAt: ts("settled_at"),
    settledBy: integer("settled_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("driver_balances_shipment_uq").on(t.shipmentId),
    index("driver_balances_driver_idx").on(t.driverId),
  ],
);

export const paymentRefunds = pgTable(
  "payment_refunds",
  {
    id: serial("id").primaryKey(),
    paymentId: integer("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    externalRefundId: text("external_refund_id"),
    status: text("status").$type<RefundStatus>().notNull().default("approved"),
    refundedBy: integer("refunded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("payment_refunds_payment_idx").on(t.paymentId)],
);

export const driverRatings = pgTable(
  "driver_ratings",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    driverId: integer("driver_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stars: integer("stars").notNull(),
    comment: text("comment"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("driver_ratings_shipment_uq").on(t.shipmentId), index("driver_ratings_driver_idx").on(t.driverId)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    link: text("link"),
    readAt: ts("read_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

/** Suscripciones Web Push (estructura lista para activar notificaciones push). */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/**
 * Diagnóstico de conexión: qué encabezados y cookies llegan realmente al servidor (sin valores sensibles).
 * Una fila por combinación distinta, con contador. Ver src/server/diagnostics.ts.
 */
export const diagnostics = pgTable(
  "diagnostics",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(),
    signature: text("signature").notNull(),
    data: text("data").notNull(),
    hits: integer("hits").notNull().default(1),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("diagnostics_uq").on(t.kind, t.signature)],
);

// ---------- Configuración de la plataforma (fila única id = 1) ----------
export const platformSettings = pgTable("platform_settings", {
  id: integer("id").primaryKey().default(1),
  /** Clave privada para derivar códigos de entrega; nunca se envía al navegador. */
  deliveryCodeKey: text("delivery_code_key"),
  basePrice: integer("base_price").notNull().default(4500),
  includedKm: doublePrecision("included_km").notNull().default(6),
  pricePerExtraKm: integer("price_per_extra_km").notNull().default(1200),
  includedKg: doublePrecision("included_kg").notNull().default(5),
  pricePerExtraKg: integer("price_per_extra_kg").notNull().default(300),
  commissionPct: doublePrecision("commission_pct").notNull().default(10),
  /** Horas de anticipación con las que un pedido programado se habilita para los repartidores. */
  scheduledLeadHours: integer("scheduled_lead_hours").notNull().default(2),
  weightLimitMoto: doublePrecision("weight_limit_moto").notNull().default(5),
  weightLimitAuto: doublePrecision("weight_limit_auto").notNull().default(30),
  weightLimitUtilitario: doublePrecision("weight_limit_utilitario").notNull().default(300),
  weightLimitCamioneta: doublePrecision("weight_limit_camioneta").notNull().default(1500),
  vehicleMultMoto: doublePrecision("vehicle_mult_moto").notNull().default(1),
  vehicleMultAuto: doublePrecision("vehicle_mult_auto").notNull().default(1),
  vehicleMultUtilitario: doublePrecision("vehicle_mult_utilitario").notNull().default(1),
  vehicleMultCamioneta: doublePrecision("vehicle_mult_camioneta").notNull().default(1.35),
  urgentSurchargePct: doublePrecision("urgent_surcharge_pct").notNull().default(0),
  sizeSurchargeMedium: integer("size_surcharge_medium").notNull().default(0),
  sizeSurchargeLarge: integer("size_surcharge_large").notNull().default(0),
  sizeSurchargeXl: integer("size_surcharge_xl").notNull().default(0),
  nightSurchargePct: doublePrecision("night_surcharge_pct").notNull().default(0),
  nightStartHour: integer("night_start_hour").notNull().default(22),
  nightEndHour: integer("night_end_hour").notNull().default(6),
  zoneName: text("zone_name").notNull().default("Córdoba Capital"),
  zoneMinLat: doublePrecision("zone_min_lat").notNull().default(-31.5247),
  zoneMaxLat: doublePrecision("zone_max_lat").notNull().default(-31.3089),
  zoneMinLng: doublePrecision("zone_min_lng").notNull().default(-64.3097),
  zoneMaxLng: doublePrecision("zone_max_lng").notNull().default(-64.0571),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
});
