import { z } from 'zod';

// ============================================================================
// 1. JERARQUÍA TERRITORIAL — ESTADO DE MÉXICO (6 REGIONES + MUNICIPIOS)
// ============================================================================

export const EdomexRegionCodeSchema = z.enum([
  'ZMVM_ORIENTE',
  'ZMVM_NORPONIENTE',
  'ZMVM_NORTE',
  'VALLE_TOLUCA',
  'NORTE_ATLACOMULCO',
  'SUR_VALLE_TEJUPILCO',
]);
export type EdomexRegionCode = z.infer<typeof EdomexRegionCodeSchema>;

export const JurisdictionLevelSchema = z.enum(['STATE', 'REGION', 'MUNICIPALITY']);
export type JurisdictionLevel = z.infer<typeof JurisdictionLevelSchema>;

export interface Jurisdiction {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  inegiCode: string;
  level: JurisdictionLevel;
  regionCode: EdomexRegionCode | 'STATE_WIDE';
  hierarchyPath: string; // ej. 'edomex.valle_toluca.toluca'
  center: [number, number]; // [lon, lat]
  bbox: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
  populationEst: number;
}

// ============================================================================
// 2. ORGANIZACIONES / CONCESIONARIOS / ORGANISMOS PÚBLICOS (MULTI-TENANT)
// ============================================================================

export const OrganizationTypeSchema = z.enum([
  'PUBLIC_AGENCY',
  'BRT_CORRIDOR',
  'CABLEWAY_CORRIDOR',
  'TROLLEYBUS_CORRIDOR',
  'CONCESSIONAIRE',
  'UNIVERSITY_TRANSIT',
]);
export type OrganizationType = z.infer<typeof OrganizationTypeSchema>;

export const OrganizationStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'UNDER_AUDIT']);
export type OrganizationStatus = z.infer<typeof OrganizationStatusSchema>;

export interface Organization {
  id: string;
  jurisdictionId: string;
  hierarchyPath: string;
  legalName: string;
  tradeName: string;
  rfc: string;
  concessionCode: string;
  orgType: OrganizationType;
  regionCode: EdomexRegionCode | 'STATE_WIDE';
  status: OrganizationStatus;
  contactEmail: string;
}

// ============================================================================
// 3. IDENTIDAD, ROLES RBAC/ABAC Y SESIONES
// ============================================================================

export const UserRoleSchema = z.enum([
  'StateAuthority',
  'MunicipalAuthority',
  'ControlCenterOperator',
  'ConcessionaireAdmin',
  'FleetSupervisor',
  'Driver',
  'Citizen',
]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  organizationId: string | null;
  organizationName: string | null;
  jurisdictionId: string;
  jurisdictionSlug: string;
  hierarchyPrefix: string;
  operatorId?: string | null;
  assignedVehicleId?: string | null;
}

export const LoginRequestSchema = z.object({
  username: z.string().min(2).max(80),
  password: z.string().min(4).max(128),
  deviceId: z.string().min(3).max(128).optional(),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: AuthenticatedUser;
}

// ============================================================================
// 4. CATÁLOGO MAESTRO DE RUTAS, LÍNEAS, VARIANTES Y PARADAS (TODO EDOMEX)
// ============================================================================

export const TransitModeSchema = z.enum([
  'BRT_MEXIBUS',
  'TELEFERICO_MEXICABLE',
  'TROLEBUS_METROPOLITANO',
  'CONEXION_TREN',
  'CORREDOR_METROPOLITANO',
  'AUTOBUS_CONCESIONADO',
  'MICROBUS_CONCESIONADO',
  'COMBI_ALIMENTADORA',
  'RUTA_INTERMUNICIPAL',
  'TRANSPORTE_UNIVERSITARIO',
]);
export type TransitMode = z.infer<typeof TransitModeSchema>;

export interface RouteStopEntry {
  stopId: string;
  code: string;
  name: string;
  sequence: number;
  latitude: number;
  longitude: number;
  distanceAlongRouteM: number;
  municipalitySlug: string;
  isTerminal: boolean;
  isTransferHub: boolean;
  transferNotes?: string;
  wheelchairAccessible: boolean;
  dwellSeconds: number;
}

export interface RouteVariant {
  id: string;
  routeId: string;
  directionId: 0 | 1;
  variantCode: string;
  headsign: string;
  totalLengthM: number;
  estimatedDurationMin: number;
  coordinates: [number, number][]; // GeoJSON LineString [lon, lat][]
  stops: RouteStopEntry[];
}

export interface TransitRoute {
  id: string;
  code: string; // ej. 'MXB-L1', 'MXC-L2', 'TOL-C01', 'PER-N01'
  shortName: string;
  longName: string;
  originName: string;
  destinationName: string;
  mode: TransitMode;
  gtfsRouteType: number; // 3=Bus, 6=Gondola/Cablecar, 11=Trolleybus, 2=Rail feeder
  colorHex: string; // Sin '#', ej. '0B6E5F'
  textColorHex: string;
  regionCode: EdomexRegionCode;
  jurisdictionId: string;
  municipalitySlugs: string[];
  organizationIds: string[];
  fareMxn: number;
  frequencyPeakMin: number;
  frequencyOffPeakMin: number;
  operatingHours: string;
  corridorBufferM: number;
  notes?: string;
  isPublic: boolean;
  status: 'ACTIVE' | 'PLANNED' | 'SUSPENDED';
  variants: RouteVariant[];
}

export const CreateRouteRequestSchema = z.object({
  code: z.string().min(2).max(20),
  shortName: z.string().min(2).max(40),
  longName: z.string().min(5).max(180),
  originName: z.string().min(2).max(100),
  destinationName: z.string().min(2).max(100),
  mode: TransitModeSchema,
  colorHex: z.string().regex(/^[0-9A-Fa-f]{6}$/),
  regionCode: EdomexRegionCodeSchema,
  municipalitySlugs: z.array(z.string().min(2)).min(1),
  organizationIds: z.array(z.string().min(2)).min(1),
  fareMxn: z.number().min(0).max(250),
  frequencyPeakMin: z.number().int().min(1).max(120),
  operatingHours: z.string().min(5).max(40),
  corridorBufferM: z.number().min(30).max(500).default(100),
  stops: z
    .array(
      z.object({
        name: z.string().min(2).max(120),
        latitude: z.number().min(18.3).max(20.4),
        longitude: z.number().min(-100.7).max(-98.5),
        municipalitySlug: z.string().min(2),
        isTerminal: z.boolean().default(false),
        isTransferHub: z.boolean().default(false),
        wheelchairAccessible: z.boolean().default(true),
      }),
    )
    .min(2),
  coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).optional(),
});
export type CreateRouteRequest = z.infer<typeof CreateRouteRequestSchema>;

// ============================================================================
// 5. FLOTA, OPERADORES Y JORNADAS (SHIFTS)
// ============================================================================

export const VehicleTypeSchema = z.enum([
  'BRT_ARTICULATED',
  'TELEFERICO_CABIN_GROUP',
  'TROLEBUS_12M',
  'BUS_STANDARD',
  'BUS_ELECTRIC',
  'MIDIBUS',
  'MICROBUS',
  'COMBI_CONCESIONADA',
  'VAN_CONCESIONADA',
]);
export type VehicleType = z.infer<typeof VehicleTypeSchema>;

export type EdomexFleetVisualKind =
  | 'MEXIBUS'
  | 'CAMION'
  | 'MICROBUS'
  | 'COMBI'
  | 'TROLEBUS';

export function resolveFleetVisualKind(
  vehicleType: VehicleType,
  mode?: TransitMode,
): EdomexFleetVisualKind {
  if (vehicleType === 'BRT_ARTICULATED' || mode === 'BRT_MEXIBUS') return 'MEXIBUS';
  if (vehicleType === 'TROLEBUS_12M' || mode === 'TROLEBUS_METROPOLITANO') return 'TROLEBUS';
  if (vehicleType === 'MICROBUS' || mode === 'MICROBUS_CONCESIONADO') return 'MICROBUS';
  if (
    vehicleType === 'COMBI_CONCESIONADA' ||
    vehicleType === 'VAN_CONCESIONADA' ||
    mode === 'COMBI_ALIMENTADORA'
  ) {
    return 'COMBI';
  }
  return 'CAMION';
}

export const FLEET_VISUAL_KIND_LABELS: Record<EdomexFleetVisualKind, string> = {
  MEXIBUS: 'Mexibús',
  CAMION: 'Camión',
  MICROBUS: 'Microbús',
  COMBI: 'Combi',
  TROLEBUS: 'Trolebús',
};

export interface Vehicle {
  id: string;
  organizationId: string;
  organizationName: string;
  jurisdictionId: string;
  hierarchyPath: string;
  economicNumber: string;
  licensePlate: string;
  vehicleType: VehicleType;
  passengerCapacity: number;
  isAccessible: boolean;
  hasC5PanicKit: boolean;
  yearModel: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'DECOMMISSIONED';
}

export interface Operator {
  id: string;
  organizationId: string;
  organizationName: string;
  hierarchyPath: string;
  userAccountId: string | null;
  fullName: string;
  badgeCode: string;
  licenseNumber: string;
  licenseExpiresAt: string;
  assignedVehicleId: string | null;
  preferredRouteId: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
}

export const StartShiftRequestSchema = z.object({
  vehicleId: z.string().min(2),
  routeId: z.string().min(2),
  routeVariantId: z.string().min(2),
  deviceId: z.string().min(3).max(128),
  operatorId: z.string().min(2).optional(),
});
export type StartShiftRequest = z.infer<typeof StartShiftRequestSchema>;

export interface Shift {
  id: string;
  organizationId: string;
  hierarchyPath: string;
  vehicleId: string;
  economicNumber: string;
  licensePlate: string;
  operatorId: string;
  operatorName: string;
  routeId: string;
  routeCode: string;
  routeShortName: string;
  routeColorHex: string;
  routeVariantId: string;
  headsign: string;
  deviceId: string;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  startedAt: string;
  endedAt: string | null;
  pointsIngested: number;
}

// ============================================================================
// 6. TELEMETRÍA GPS, COLA OFFLINE STORE-AND-FORWARD Y PREDICCIÓN ETA
// ============================================================================

export const MotionStateSchema = z.enum(['APPROACH_OR_TURN', 'CRUISE', 'STATIONARY_DWELL']);
export type MotionState = z.infer<typeof MotionStateSchema>;

export const TelemetrySourceModeSchema = z.enum([
  'HARDWARE_GNSS',
  'AVL_GATEWAY',
  'CONTROLLED_ROUTE_TEST', // Explícito para pruebas sobre trazo real (nunca simulado oculto)
]);
export type TelemetrySourceMode = z.infer<typeof TelemetrySourceModeSchema>;

export const TelemetryPointInputSchema = z.object({
  clientSeq: z.number().int().nonnegative(),
  pointId: z.string().min(6).max(80),
  deviceTimestamp: z.string(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(2000).default(8),
  speedKmh: z.number().min(0).max(220),
  headingDeg: z.number().min(0).max(360),
  batteryLevel: z.number().min(0).max(1).default(0.9),
  isCharging: z.boolean().default(true),
  isMockLocation: z.boolean().default(false),
  imuMotionEnergy: z.number().min(0).max(20).optional(),
  motionState: MotionStateSchema.default('CRUISE'),
  wasBufferedOffline: z.boolean().default(false),
  sourceMode: TelemetrySourceModeSchema.default('HARDWARE_GNSS'),
});
export type TelemetryPointInput = z.infer<typeof TelemetryPointInputSchema>;

export const TelemetryBatchRequestSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  shiftId: z.string().min(2),
  vehicleId: z.string().min(2),
  device: z.object({
    deviceId: z.string().min(3).max(128),
    platform: z.enum(['ANDROID', 'IOS', 'WEB_CABIN', 'AVL_GATEWAY']),
    appVersion: z.string().default('1.0.0'),
    queueDepthRemaining: z.number().int().nonnegative().default(0),
  }),
  points: z.array(TelemetryPointInputSchema).min(1).max(200),
});
export type TelemetryBatchRequest = z.infer<typeof TelemetryBatchRequestSchema>;

export interface RejectedTelemetryPoint {
  clientSeq: number;
  reasonCode:
    | 'OUT_OF_MEXICO_BOUNDS'
    | 'EXCESSIVE_INACCURACY'
    | 'MOCK_LOCATION_QUARANTINED'
    | 'KINEMATIC_IMPOSSIBLE_JUMP'
    | 'SHIFT_CLOSED';
  detail: string;
  dropFromClientQueue: boolean;
}

export interface TelemetryBatchResponse {
  idempotencyKey: string;
  status: 'ACCEPTED' | 'PARTIAL_ACCEPT' | 'DUPLICATE_BATCH_ACKED';
  serverTimestamp: string;
  summary: {
    receivedCount: number;
    acceptedCount: number;
    quarantinedCount: number;
    rejectedCount: number;
    highestAckedClientSeq: number;
  };
  rejectedPoints: RejectedTelemetryPoint[];
  liveGuidance?: {
    isOnCorridor: boolean;
    offRouteDistanceM: number;
    routeProgressRatio: number;
    nextStopId: string | null;
    nextStopName: string | null;
    distanceToNextStopM: number | null;
    etaNextStopSeconds: number | null;
  };
}

export type SignalFreshness = 'LIVE' | 'SIGNAL_DELAYED' | 'OFFLINE_DARK';
export type OccupancyLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'FULL';

export interface StopEtaPrediction {
  stopId: string;
  stopCode: string;
  stopName: string;
  stopSequence: number;
  remainingDistanceM: number;
  etaSeconds: number;
  estimatedArrivalAt: string;
  uncertaintySeconds: number;
  confidence: 'HIGH_LIVE_TRAFFIC' | 'HISTORICAL_PROFILE';
}

export interface LiveVehicleState {
  vehicleId: string;
  economicNumber: string;
  licensePlate?: string; // Oculto en vistas públicas si se requiere; visible a operación
  vehicleType: VehicleType;
  isAccessible: boolean;
  organizationId: string;
  organizationName: string;
  jurisdictionId: string;
  hierarchyPath: string;
  regionCode: EdomexRegionCode;
  shiftId: string;
  operatorName?: string; // Exclusivo consola operativa autorizada; omitido en API pública ciudadana
  routeId: string;
  routeCode: string;
  routeShortName: string;
  routeColorHex: string;
  routeTextColorHex: string;
  routeVariantId: string;
  directionId: 0 | 1;
  headsign: string;
  mode: TransitMode;
  latitude: number;
  longitude: number;
  snappedLatitude: number;
  snappedLongitude: number;
  speedKmh: number;
  headingDeg: number;
  accuracyM: number;
  distanceAlongRouteM: number;
  routeProgressRatio: number;
  offRouteDistanceM: number;
  isOffRoute: boolean;
  geohash6: string;
  batteryLevel: number;
  nextStopId: string | null;
  nextStopName: string | null;
  etaNextStopSeconds: number | null;
  occupancyLevel: OccupancyLevel;
  signalFreshness: SignalFreshness;
  sourceMode: TelemetrySourceMode;
  recordedAt: string;
  updatedAt: string;
  upcomingStops: StopEtaPrediction[];
}

export interface PublicStopArrival {
  vehicleId: string;
  economicNumber: string;
  routeId: string;
  routeCode: string;
  routeShortName: string;
  routeColorHex: string;
  headsign: string;
  mode: TransitMode;
  isAccessible: boolean;
  remainingDistanceM: number;
  etaSeconds: number;
  estimatedArrivalAt: string;
  confidence: 'HIGH_LIVE_TRAFFIC' | 'HISTORICAL_PROFILE' | 'SCHEDULED_FREQUENCY';
  signalFreshness: SignalFreshness;
  occupancyLevel: OccupancyLevel;
  sourceMode: TelemetrySourceMode;
}

// ============================================================================
// 7. INCIDENTES, ALERTAS C5/VIALES Y AUDITORÍA INMUTABLE SHA-256
// ============================================================================

export const IncidentTypeSchema = z.enum([
  'PANIC_BUTTON',
  'OFF_ROUTE',
  'MOCK_GPS_DETECTED',
  'KINEMATIC_ANOMALY',
  'ROAD_BLOCKADE',
  'MECHANICAL_FAILURE',
  'OVERCROWDING_REPORT',
  'SERVICE_ADVISORY',
]);
export type IncidentType = z.infer<typeof IncidentTypeSchema>;

export const IncidentSeveritySchema = z.enum(['INFO', 'WARNING', 'CRITICAL']);
export type IncidentSeverity = z.infer<typeof IncidentSeveritySchema>;

export const CreateIncidentRequestSchema = z.object({
  routeId: z.string().optional(),
  shiftId: z.string().optional(),
  vehicleId: z.string().optional(),
  incidentType: IncidentTypeSchema,
  severity: IncidentSeveritySchema.default('WARNING'),
  isPublicAdvisory: z.boolean().default(false),
  title: z.string().min(4).max(160),
  description: z.string().min(4).max(800),
  latitude: z.number().min(18.0).max(21.0).optional(),
  longitude: z.number().min(-101.0).max(-98.0).optional(),
});
export type CreateIncidentRequest = z.infer<typeof CreateIncidentRequestSchema>;

export interface Incident {
  id: string;
  jurisdictionId: string;
  organizationId: string | null;
  organizationName: string | null;
  routeId: string | null;
  routeCode: string | null;
  shiftId: string | null;
  vehicleId: string | null;
  economicNumber: string | null;
  incidentType: IncidentType;
  severity: IncidentSeverity;
  visibilityScope: 'OPERATIONAL_ONLY' | 'PUBLIC_SERVICE';
  title: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  reportedByRole: UserRole | 'SYSTEM_WATCHDOG';
  createdAt: string;
  resolvedAt: string | null;
  resolutionNotes: string | null;
}

export interface ImmutableAuditEvent {
  eventId: number;
  occurredAtUtc: string;
  actorUserId: string;
  actorRole: string;
  organizationId: string | null;
  actionCode: string;
  targetEntityType: string;
  targetEntityId: string;
  summaryJson: string;
  prevEntryHash: string;
  entryHash: string;
}

// ============================================================================
// 8. PROTOCOLO WEBSOCKET EN TIEMPO REAL (/ws/mobility)
// ============================================================================

export type WsClientMessage =
  | {
      type: 'SUBSCRIBE';
      token?: string;
      channels: string[]; // 'all', 'region:VALLE_TOLUCA', 'route:MXB-L1', 'org:...'
    }
  | {
      type: 'UNSUBSCRIBE';
      channels: string[];
    }
  | {
      type: 'PING';
    };

export type WsServerEvent =
  | {
      type: 'SUBSCRIBED';
      acceptedChannels: string[];
      serverTime: string;
    }
  | {
      type: 'FLEET_SNAPSHOT';
      vehicles: LiveVehicleState[];
      activeIncidents: Incident[];
      serverTime: string;
    }
  | {
      type: 'VEHICLE_POSITION_UPDATED';
      vehicle: LiveVehicleState;
      serverTime: string;
    }
  | {
      type: 'SHIFT_ENDED';
      shiftId: string;
      vehicleId: string;
      serverTime: string;
    }
  | {
      type: 'INCIDENT_UPSERTED';
      incident: Incident;
      serverTime: string;
    }
  | {
      type: 'ROUTE_CATALOG_UPDATED';
      route: TransitRoute;
      serverTime: string;
    }
  | {
      type: 'SOS_ALERT_ESCALATED';
      sosId: string;
      folio: string;
      vehicleId: string | null;
      organizationId: string | null;
      escalationLevel: number;
      elapsedSecondsWithoutAck: number;
      serverTime: string;
    }
  | {
      type: 'PONG';
      serverTime: string;
    };

export * from './evolution.ts';

