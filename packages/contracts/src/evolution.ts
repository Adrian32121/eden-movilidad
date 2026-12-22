import { z } from 'zod';
import type { EdomexRegionCode, TransitMode, UserRole } from './index.ts';

// ============================================================================
// 9. PLANIFICADOR DE VIAJES ORIGEN-DESTINO (ESTILO GOOGLE MAPS TRANSIT)
// ============================================================================

export const PlanTripQuerySchema = z.object({
  originLat: z.coerce.number().min(18.0).max(21.0),
  originLon: z.coerce.number().min(-101.0).max(-98.0),
  destLat: z.coerce.number().min(18.0).max(21.0),
  destLon: z.coerce.number().min(-101.0).max(-98.0),
  originLabel: z.string().optional(),
  destLabel: z.string().optional(),
  requireAccessible: z.coerce.boolean().default(false),
});
export type PlanTripQuery = z.infer<typeof PlanTripQuerySchema>;

export interface TripLeg {
  legType: 'WALK' | 'TRANSIT';
  instruction: string;
  durationMinutes: number;
  distanceMeters: number;
  fareMxn: number;
  colorHex: string;
  dashed: boolean;
  coordinates: [number, number][]; // [lon, lat][] para dibujar trazo exacto en mapa
  routeId?: string;
  routeCode?: string;
  routeShortName?: string;
  mode?: TransitMode;
  headsign?: string;
  boardStopName?: string;
  alightStopName?: string;
  intermediateStopsCount?: number;
  liveWaitMinutes?: number;
  waitConfidence?: 'LIVE_GPS' | 'SCHEDULED_HEADWAY';
}

export interface TripItinerary {
  id: string;
  summaryTitle: string;
  itineraryType: 'DIRECT' | 'ONE_TRANSFER';
  totalDurationMinutes: number;
  totalWalkMeters: number;
  totalFareMxn: number;
  transferCount: number;
  accessible: boolean;
  legs: TripLeg[];
}

// ============================================================================
// 10. PROTOCOLO COMPACTO DE TELEMETRÍA PARA MILLONES DE COORDENADAS (AHORRO DATOS)
// ============================================================================

/**
 * Tupla ultra-compacta que ahorra ~72% de ancho de banda móvil frente a JSON verboso:
 * [clientSeq, tsOffsetSec, latE6, lonE6, speedDeciKmh, headingDeg, accuracyM, batteryPct, flagsBitmask]
 * flagsBitmask: bit0=isCharging, bit1=wasBufferedOffline, bit2=isMockLocation, bit3=controlledTest
 */
export const CompactTelemetryTupleSchema = z.tuple([
  z.number().int().nonnegative(), // clientSeq
  z.number().int(),               // tsOffsetSec desde baseTimestampEpochSec
  z.number().int(),               // latE6 (lat * 1_000_000)
  z.number().int(),               // lonE6 (lon * 1_000_000)
  z.number().int().nonnegative(), // speedDeciKmh (speedKmh * 10)
  z.number().int().min(0).max(360), // headingDeg
  z.number().int().nonnegative(), // accuracyM
  z.number().int().min(0).max(100), // batteryPct
  z.number().int().nonnegative(), // flagsBitmask
]);
export type CompactTelemetryTuple = z.infer<typeof CompactTelemetryTupleSchema>;

export const CompactTelemetryBatchSchema = z.object({
  k: z.string().min(8).max(128),  // idempotencyKey
  s: z.string().min(2),           // shiftId
  v: z.string().min(2),           // vehicleId
  d: z.string().min(3).max(128),  // deviceId
  t0: z.number().int().positive(), // baseTimestampEpochSec
  q: z.number().int().nonnegative().default(0), // queueDepthRemaining
  p: z.array(CompactTelemetryTupleSchema).min(1).max(500),
});
export type CompactTelemetryBatch = z.infer<typeof CompactTelemetryBatchSchema>;

// ============================================================================
// 11. SEGURIDAD FÍSICA SOS, VIAJE COMPARTIDO Y CENTRO DE MONITOREO
// ============================================================================

export const SosOriginRoleSchema = z.enum(['PASSENGER', 'DRIVER']);
export type SosOriginRole = z.infer<typeof SosOriginRoleSchema>;

export const SosCategorySchema = z.enum([
  'SOS_IMMEDIATE_DANGER',
  'ROBBERY_ASSAULT',
  'HARASSMENT',
  'MEDICAL_EMERGENCY',
  'DISCRETE_CABIN_PANIC',
]);
export type SosCategory = z.infer<typeof SosCategorySchema>;

export const CreateSosAlertSchema = z.object({
  originRole: SosOriginRoleSchema,
  category: SosCategorySchema,
  silentDiscrete: z.boolean().default(true),
  routeId: z.string().optional(),
  vehicleId: z.string().optional(),
  shiftId: z.string().optional(),
  latitude: z.number().min(14).max(33).optional(),
  longitude: z.number().min(-118).max(-86).optional(),
  message: z.string().max(400).optional(),
  trustedContactPhone: z.string().max(30).optional(),
});
export type CreateSosAlert = z.infer<typeof CreateSosAlertSchema>;

export interface SosEmergencyRecord {
  id: string;
  folio: string;
  originRole: SosOriginRole;
  category: SosCategory;
  silentDiscrete: boolean;
  status: 'PRIORITY_OPEN' | 'ACKNOWLEDGED' | 'ESCALATED' | 'RESOLVED';
  jurisdictionId: string;
  organizationId: string | null;
  routeId: string | null;
  routeCode: string | null;
  vehicleId: string | null;
  economicNumber: string | null;
  shiftId: string | null;
  // Coordenadas restringidas exclusivamente a Centro de Monitoreo (ocultas al público)
  restrictedLat: number | null;
  restrictedLon: number | null;
  message: string | null;
  assignedMonitorUserId: string | null;
  assignedMonitorName: string | null;
  escalationLevel: number;
  disclaimerShown: string;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  timeline: Array<{ at: string; actor: string; action: string; note?: string }>;
}

export const CreateSharedTripSchema = z.object({
  routeId: z.string().min(2),
  vehicleId: z.string().optional(),
  passengerAlias: z.string().min(1).max(60),
  destinationName: z.string().min(2).max(120),
  trustedContactName: z.string().min(2).max(80),
  expiresInMinutes: z.number().int().min(10).max(240).default(60),
});
export type CreateSharedTrip = z.infer<typeof CreateSharedTripSchema>;

export interface SharedTripSession {
  shareToken: string;
  routeId: string;
  routeCode: string;
  vehicleId: string | null;
  economicNumber: string | null;
  passengerAlias: string;
  destinationName: string;
  trustedContactName: string;
  status: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  createdAt: string;
  expiresAt: string;
}

// ============================================================================
// 12. MÓDULO OBLIGATORIO TRUST & SAFETY (6 ESTADOS, ANTIFRAUDE Y APELACIÓN)
// ============================================================================

export const TrustCaseStatusSchema = z.enum([
  'RECEIVED',           // 1. Reporte recibido
  'PENDING_REVIEW',     // 2. Reporte pendiente de revisión
  'CORROBORATED',       // 3. Reporte con elementos de corroboración
  'VERIFIED',           // 4. Incidente verificado por personal autorizado
  'DISMISSED',          // 5. Incidente descartado
  'CLOSED',             // 6. Incidente cerrado
]);
export type TrustCaseStatus = z.infer<typeof TrustCaseStatusSchema>;

export const CreateTrustReportSchema = z.object({
  category: z.enum([
    'RECKLESS_DRIVING',
    'STOP_SKIPPED',
    'FARE_ABUSE',
    'HARASSMENT_REPORT',
    'VEHICLE_CONDITION',
    'SERVICE_QUALITY',
  ]),
  routeId: z.string().min(2),
  vehicleId: z.string().optional(),
  economicNumber: z.string().optional(),
  shiftId: z.string().optional(),
  description: z.string().min(8).max(1000),
  ratingStars: z.number().int().min(1).max(5).optional(),
  consentContextualLocation: z.boolean().default(false),
  reporterLat: z.number().min(14).max(33).optional(),
  reporterLon: z.number().min(-118).max(-86).optional(),
  reporterFingerprint: z.string().min(4).max(120).optional(),
  reporterPhoneVerified: z.boolean().default(false),
  evidenceHashSha256: z.string().max(128).optional(),
});
export type CreateTrustReport = z.infer<typeof CreateTrustReportSchema>;

export interface DriverClarificationEntry {
  id: string;
  submittedAt: string;
  operatorId: string;
  operatorName: string;
  isAppeal: boolean;
  statement: string;
}

export interface TrustSafetyCase {
  id: string;
  folio: string;
  status: TrustCaseStatus;
  category: string;
  organizationId: string | null;
  jurisdictionId: string;
  routeId: string;
  routeCode: string;
  vehicleId: string | null;
  economicNumber: string | null;
  operatorId: string | null;
  description: string;
  ratingStars: number | null;
  // Señales antifraude objetivas (solo orientan revisión humana; nunca sancionan solas)
  corroborationScore: number; // 0 - 100
  gpsContextMatched: boolean | null;
  duplicateEvidenceDetected: boolean;
  coordinatedClusterDetected: boolean;
  independentWitnessWeight: number; // 0 si pertenece a clúster coordinado, 1 si independiente
  antiFraudFlags: string[];
  automaticPenaltyApplied: false; // Invariante estricta: siempre false
  // Privacidad: jamás se incluye identidad del denunciante en vistas de conductor
  reporterAnonymizedRef: string;
  driverClarifications: DriverClarificationEntry[];
  humanResolution: {
    reviewerUserId: string;
    reviewerName: string;
    reviewerRole: UserRole;
    decisionNotes: string;
    resolvedAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 13. ERP EMPRESARIAL DE CONCESIONARIOS (DOCUMENTOS, MANTENIMIENTO, HORARIOS)
// ============================================================================

export interface ComplianceDocumentRecord {
  id: string;
  organizationId: string;
  entityType: 'VEHICLE' | 'OPERATOR' | 'CONCESSION';
  entityId: string;
  entityLabel: string;
  docType: 'INSURANCE_POLICY' | 'DRIVER_TARJETON' | 'CONCESSION_TITLE' | 'MECHANICAL_INSPECTION';
  documentNumber: string;
  expiresAt: string;
  daysUntilExpiry: number;
  complianceStatus: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';
}

export interface MaintenanceOrderRecord {
  id: string;
  organizationId: string;
  vehicleId: string;
  economicNumber: string;
  maintenanceType: 'PREVENTIVE' | 'BRAKES_TIRES' | 'ELECTRICAL_AVL' | 'CORRECTIVE';
  description: string;
  odometerKm: number;
  costMxn: number;
  status: 'SCHEDULED' | 'IN_WORKSHOP' | 'COMPLETED';
  scheduledAt: string;
  completedAt: string | null;
}

export const CreateMaintenanceOrderSchema = z.object({
  vehicleId: z.string().min(2),
  maintenanceType: z.enum(['PREVENTIVE', 'BRAKES_TIRES', 'ELECTRICAL_AVL', 'CORRECTIVE']),
  description: z.string().min(4).max(400),
  odometerKm: z.number().nonnegative(),
  costMxn: z.number().nonnegative().default(0),
  scheduledAt: z.string().optional(),
});
export type CreateMaintenanceOrder = z.infer<typeof CreateMaintenanceOrderSchema>;

// ============================================================================
// 14. PAGOS DE TRANSPORTE (QR ED25519 / NFC) Y MONETIZACIÓN COMERCIAL SAAS/B2G
// ============================================================================

export interface DynamicTransitPassQr {
  passId: string;
  walletId: string;
  nonce: string;
  maxFareMinorMxn: number; // Centavos enteros (ej. 1200 = $12.00 MXN)
  offlineAllowed: boolean;
  issuedAt: string;
  expiresAt: string;
  signatureEd25519: string;
  qrPayload: string;
}

export const ValidateTransitFareSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  mediaType: z.enum(['QR_DYNAMIC', 'NFC_CARD']),
  qrPayloadOrCardUid: z.string().min(6).max(2048),
  routeId: z.string().min(2),
  vehicleId: z.string().min(2),
  shiftId: z.string().optional(),
  fareMinorMxn: z.number().int().positive().max(50_000),
  validatedOffline: z.boolean().default(false),
});
export type ValidateTransitFare = z.infer<typeof ValidateTransitFareSchema>;

export interface LedgerTransactionEntry {
  id: string;
  idempotencyKey: string;
  txType:
    | 'WALLET_TOPUP_PSP'
    | 'TRANSIT_FARE_QR'
    | 'TRANSIT_FARE_NFC'
    | 'FARE_REFUND'
    | 'SAAS_SUBSCRIPTION_INVOICE'
    | 'CONCESSIONAIRE_SETTLEMENT_PAYOUT';
  debitAccount: string;
  creditAccount: string;
  amountMinorMxn: number; // Siempre entero en centavos MXN
  currency: 'MXN';
  organizationId: string | null;
  routeCode: string | null;
  vehicleEconomic: string | null;
  pspReference: string | null;
  status: 'SETTLED' | 'REFUNDED';
  createdAt: string;
}

export interface CommercialSubscriptionPlan {
  id: string;
  code: string;
  name: string;
  targetSegment: 'CONCESSIONAIRE_SMB' | 'FLEET_ENTERPRISE' | 'MUNICIPAL_GOVERNMENT';
  billingModel: 'PER_MONITORED_UNIT' | 'ANNUAL_MUNICIPAL_LICENSE' | 'HYBRID_BASE_PLUS_UNIT';
  includedUnitsLimit: number;
  trialDaysConfigurable: number;
  entitlements: string[];
}

export interface OrganizationLicenseState {
  organizationId: string;
  organizationName: string;
  planCode: string;
  planName: string;
  subscriptionStatus: 'ACTIVE' | 'TRIALING' | 'PAST_DUE';
  contractedUnitsLimit: number;
  registeredUnitsCount: number;
  trialEndsAt: string | null;
  renewalAt: string;
  activeEntitlements: string[];
}

export interface LocalCommercialPromotion {
  id: string;
  municipalitySlug: string;
  nearStopName: string;
  merchantName: string;
  offerTitle: string;
  active: boolean;
}

// ============================================================================
// 15. INTELIGENCIA MUNICIPAL DE MOVILIDAD Y TRANSPARENCIA METODOLÓGICA
// ============================================================================

export interface UnderservedZoneFinding {
  municipalitySlug: string;
  municipalityName: string;
  regionCode: EdomexRegionCode;
  populationEst: number;
  activeRoutesCount: number;
  activeUnitsCount: number;
  estimatedAvgWaitMin: number;
  coverageClassification: 'WELL_SERVED' | 'MODERATE_COVERAGE' | 'UNDERSERVED_PRIORITY';
  recommendation: string;
}

export interface MunicipalMobilityReport {
  generatedAt: string;
  scopeHierarchy: string;
  totalActiveUnits: number;
  totalInactiveUnits: number;
  corridorCompliancePct: number;
  estimatedNetworkWaitMin: number;
  heatmapCells: Array<{ geohash6: string; lat: number; lon: number; sampleCount: number; avgSpeedKmh: number }>;
  underservedZones: UnderservedZoneFinding[];
  methodologyDisclosure: {
    dataSource: string;
    observationWindow: string;
    limitations: string;
    confidenceLevel: 'HIGH' | 'MEDIUM' | 'PRELIMINARY_SAMPLE';
  };
}

// ============================================================================
// 16. FASE 7C — NOTIFICACIONES WEB PUSH RFC 8292 VAPID Y WHATSAPP / SMS OTP
// ============================================================================

export const WebPushSubscriptionKeysSchema = z.object({
  p256dh: z.string().min(20).max(256),
  auth: z.string().min(10).max(128),
});

export const WebPushSubscribeRequestSchema = z.object({
  endpoint: z.string().url(),
  keys: WebPushSubscriptionKeysSchema,
  stopId: z.string().min(2).max(120),
  routeId: z.string().min(2).max(120),
  thresholdMinutes: z.number().int().min(1).max(15).default(3),
  citizenAlias: z.string().max(80).optional(),
});
export type WebPushSubscribeRequest = z.infer<typeof WebPushSubscribeRequestSchema>;

export interface WebPushArrivalNotificationPayload {
  title: string;
  body: string;
  routeId: string;
  routeCode: string;
  stopId: string;
  stopName: string;
  vehicleId: string;
  economicNumber: string;
  etaSeconds: number;
  emittedAt: string;
}

export const SendCitizenPhoneOtpSchema = z.object({
  phoneE164: z.string().min(10).max(20),
  channel: z.enum(['WHATSAPP', 'SMS']).default('WHATSAPP'),
});
export type SendCitizenPhoneOtpRequest = z.infer<typeof SendCitizenPhoneOtpSchema>;

export const VerifyCitizenPhoneOtpSchema = z.object({
  phoneE164: z.string().min(10).max(20),
  code: z.string().regex(/^\d{6}$/),
});
export type VerifyCitizenPhoneOtpRequest = z.infer<typeof VerifyCitizenPhoneOtpSchema>;

export const DispatchSharedTripMessageSchema = z.object({
  shareToken: z.string().min(6).max(64),
  recipientPhoneE164: z.string().min(10).max(20),
  channel: z.enum(['WHATSAPP', 'SMS']).default('WHATSAPP'),
  publicTrackingBaseUrl: z.string().url().default('https://app.edenmovilidad.mx/viaje'),
});
export type DispatchSharedTripMessageRequest = z.infer<typeof DispatchSharedTripMessageSchema>;

// ============================================================================
// 17. FASE 8A — CORTE, CONCILIACIÓN Y LIQUIDACIÓN DIARIA A CONCESIONARIAS (ERP)
// ============================================================================

export interface ErpSettlementRouteBreakdown {
  routeCode: string;
  qrTripsCount: number;
  nfcTripsCount: number;
  grossMinorMxn: number;
}

export interface ErpSettlementPreview {
  organizationId: string;
  organizationName: string;
  periodDate: string; // YYYY-MM-DD
  eligibleTransactionsCount: number;
  qrTripsCount: number;
  nfcTripsCount: number;
  refundsCount: number;
  grossFaresMinorMxn: number;
  refundsMinorMxn: number;
  netFaresBeforeFeesMinorMxn: number;
  pspClearingFeeBps: number; // ej. 185 = 1.85%
  pspClearingFeeMinorMxn: number;
  platformTechReserveBps: number; // ej. 65 = 0.65%
  platformTechReserveMinorMxn: number;
  netPayableMinorMxn: number;
  currency: 'MXN';
  doubleEntryBalanced: boolean;
  eligibleLedgerTxIds: string[];
  routeBreakdown: ErpSettlementRouteBreakdown[];
}

export const ExecuteErpSettlementCutoffSchema = z.object({
  organizationId: z.string().min(3).max(80).optional(),
  periodDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  idempotencyKey: z.string().min(8).max(128),
  destinationClabeMasked: z.string().min(4).max(32).default('012180******9842'),
  notes: z.string().max(300).optional(),
});
export type ExecuteErpSettlementCutoffRequest = z.infer<
  typeof ExecuteErpSettlementCutoffSchema
>;

export interface ConcessionaireSettlementRecord extends ErpSettlementPreview {
  id: string;
  folio: string;
  idempotencyKey: string;
  payoutLedgerTxId: string;
  destinationClabeMasked: string;
  speiTrackingKey: string;
  status: 'SETTLED_DISPERSED';
  executedByUserId: string;
  executedByRole: UserRole;
  notes: string | null;
  settlementHashSha256: string;
  createdAt: string;
}

// ============================================================================
// 18. FASE 9A — PUSH MÓVIL NATIVO (EXPO/FCM/APNS), COBRO QR OFFLINE EN LOTE Y READINESS
// ============================================================================

export const MobilePushPlatformSchema = z.enum(['EXPO', 'FCM', 'APNS']);
export type MobilePushPlatform = z.infer<typeof MobilePushPlatformSchema>;

export const MobilePushRegisterRequestSchema = z.object({
  deviceId: z.string().min(4).max(128),
  platform: MobilePushPlatformSchema.default('EXPO'),
  pushToken: z.string().min(8).max(512),
  stopId: z.string().min(3).max(80),
  routeId: z.string().min(3).max(80),
  thresholdMinutes: z.number().int().min(1).max(15).default(3),
  citizenAlias: z.string().max(64).optional(),
  voiceAlertsEnabled: z.boolean().default(false),
});
export type MobilePushRegisterRequest = z.infer<typeof MobilePushRegisterRequestSchema>;

export interface MobilePushDeviceRegistration {
  id: string;
  deviceId: string;
  platform: MobilePushPlatform;
  pushToken: string;
  stopId: string;
  routeId: string;
  thresholdSeconds: number;
  citizenAlias: string | null;
  voiceAlertsEnabled: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export const OfflineFareBatchItemSchema = z.object({
  idempotencyKey: z.string().min(6).max(128),
  mediaType: z.enum(['QR_DYNAMIC', 'NFC_CARD']).default('QR_DYNAMIC'),
  qrPayloadOrCardUid: z.string().min(8).max(2048),
  routeId: z.string().min(3).max(80),
  vehicleId: z.string().min(3).max(80),
  shiftId: z.string().max(128).nullable().optional(),
  fareMinorMxn: z.number().int().min(100).max(15_000),
  capturedAtIso: z.string().optional(),
  validatedOffline: z.boolean().default(true),
});
export type OfflineFareBatchItem = z.infer<typeof OfflineFareBatchItemSchema>;

export const ValidateTransitFareBatchRequestSchema = z.object({
  batchIdempotencyKey: z.string().min(6).max(128),
  deviceId: z.string().min(4).max(128),
  vehicleId: z.string().min(3).max(80),
  shiftId: z.string().max(128).nullable().optional(),
  items: z.array(OfflineFareBatchItemSchema).min(1).max(200),
});
export type ValidateTransitFareBatchRequest = z.infer<
  typeof ValidateTransitFareBatchRequestSchema
>;

export type ValidateTransitFareBatchItemStatus =
  | 'SETTLED'
  | 'DUPLICATE_IDEMPOTENT'
  | 'REJECTED_REPLAY_NONCE'
  | 'REJECTED_INVALID_SIGNATURE'
  | 'REJECTED_INSUFFICIENT_FUNDS'
  | 'REJECTED_POLICY';

export interface ValidateTransitFareBatchItemResult {
  idempotencyKey: string;
  status: ValidateTransitFareBatchItemStatus;
  duplicateAcked: boolean;
  receipt: LedgerTransactionEntry | null;
  errorCode: string | null;
  humanMessage: string;
}

export interface ValidateTransitFareBatchResponse {
  batchIdempotencyKey: string;
  deviceId: string;
  vehicleId: string;
  processedAt: string;
  summary: {
    totalCount: number;
    settledCount: number;
    duplicateIdempotentCount: number;
    rejectedReplayCount: number;
    rejectedSignatureCount: number;
    rejectedOtherCount: number;
    settledGrossMinorMxn: number;
  };
  results: ValidateTransitFareBatchItemResult[];
}

export interface SystemReadinessReport {
  status: 'ready' | 'degraded';
  service: 'eden-mobility-api';
  timestamp: string;
  checks: {
    database: {
      healthy: boolean;
      driver: 'postgres-17-postgis-3.5' | 'node-sqlite-wal';
      routesCount: number;
    };
    redisPubSub: {
      healthy: boolean;
      mode: 'REDIS_RESP_TCP' | 'IN_MEMORY_FALLBACK';
      connected: boolean;
    };
    cryptoEd25519AndVapid: {
      healthy: boolean;
      ed25519QrVerificationOk: boolean;
      vapidPublicKeyBytes: number;
    };
    sosWatchdog60s: {
      healthy: boolean;
      active: boolean;
      escalationThresholdMs: number;
    };
  };
}
