import type {
  AuthenticatedUser,
  CommercialSubscriptionPlan,
  ComplianceDocumentRecord,
  EdomexRegionCode,
  ImmutableAuditEvent,
  Incident,
  Jurisdiction,
  LiveVehicleState,
  MaintenanceOrderRecord,
  MunicipalMobilityReport,
  Operator,
  Organization,
  OrganizationLicenseState,
  Shift,
  SosEmergencyRecord,
  TransitMode,
  TransitRoute,
  TrustSafetyCase,
  UserRole,
  Vehicle,
} from '@eden/contracts';

export type ConsoleTheme = 'dark' | 'light';

export type ConsoleModuleId =
  | 'monitoring'
  | 'routes'
  | 'erp'
  | 'government'
  | 'safety'
  | 'commercial';

export type RoleDomainGroup =
  | 'CONCESSIONAIRE_ERP'
  | 'MUNICIPAL_GOVERNMENT'
  | 'STATE_REGULATOR_C5';

export interface RoleAccessPolicy {
  domainGroup: RoleDomainGroup;
  domainBadgeLabel: string;
  privacyNotice: string;
  allowedModules: ConsoleModuleId[];
  canAccessErp: boolean;
  canAccessGovernmentIntel: boolean;
  canManageSosQueue: boolean;
  canModerateTrustCases: boolean;
  canCreateRoutes: boolean;
  canViewAllCommercialLicenses: boolean;
}

export interface DemoProfileOption {
  username: string;
  password?: string;
  fullName: string;
  role: UserRole;
  organizationId: string | null;
  organizationName: string | null;
  jurisdictionId: string;
  jurisdictionSlug: string;
  hierarchyPrefix: string;
  label: string;
  categoryLabel: string;
}

export interface ReplayHistoryPoint {
  seq: number;
  recordedAt: string;
  latitude: number;
  longitude: number;
  snappedLatitude: number;
  snappedLongitude: number;
  speedKmh: number;
  headingDeg: number;
  offRouteDistanceM: number;
  accuracyM: number;
  wasBufferedOffline: boolean;
}

export interface ReplaySessionState {
  vehicleId: string;
  economicNumber: string;
  routeCode: string;
  routeColorHex: string;
  points: ReplayHistoryPoint[];
  currentIndex: number;
  isPlaying: boolean;
  playbackRate: 1 | 2 | 4;
}

export interface DraftRouteStop {
  tempId: string;
  name: string;
  latitude: number;
  longitude: number;
  municipalitySlug: string;
  municipalityName: string;
  isTerminal: boolean;
  isTransferHub: boolean;
  wheelchairAccessible: boolean;
}

export interface RouteBuilderDraft {
  active: boolean;
  code: string;
  shortName: string;
  longName: string;
  originName: string;
  destinationName: string;
  mode: TransitMode;
  colorHex: string;
  regionCode: EdomexRegionCode;
  organizationId: string;
  fareMxn: number;
  frequencyPeakMin: number;
  operatingHours: string;
  corridorBufferM: number;
  stops: DraftRouteStop[];
  tracedCoordinates: [number, number][];
}

export interface MunicipalAssistantResponse {
  query: string;
  answer: string;
  highlights: string[];
  dataSource: string;
  observationWindow: string;
  limitations: string;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'PRELIMINARY_SAMPLE';
  generatedAt: string;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  headHash: string;
  genesisHash?: string;
  brokenAtEventId: number | null;
  verifiedAt: string;
  detail: string;
}

export interface GtfsRealtimeInspectPayload {
  header: {
    gtfsRealtimeVersion: '2.0';
    incrementality: 'FULL_DATASET';
    timestamp: number;
    isoTimestamp: string;
    omittedSosUnitsCount: number;
  };
  vehiclePositions: Array<{
    id: string;
    vehicle: { id: string; label: string };
    trip: { routeId: string; directionId: 0 | 1 };
    position: { latitude: number; longitude: number; bearing: number; speedMps: number };
    currentStatus: 'IN_TRANSIT_TO' | 'STOPPED_AT';
    occupancyStatus: string;
    timestamp: number;
  }>;
  tripUpdates: Array<{
    id: string;
    trip: { routeId: string; shiftId: string };
    vehicle: { id: string; label: string };
    stopTimeUpdate: Array<{
      stopId: string;
      stopSequence: number;
      arrival: { time: number; uncertainty: number };
    }>;
  }>;
  serviceAlerts: Array<{
    id: string;
    severityLevel: string;
    headerText: string;
    descriptionText: string;
    informedEntity: Array<{ routeId?: string | null }>;
  }>;
}

export interface MapViewportFocus {
  id: string;
  label: string;
  level: 'STATE' | 'REGION' | 'MUNICIPALITY';
  center: [number, number];
  bbox?: [number, number, number, number];
  zoom?: number;
  regionCode?: EdomexRegionCode | 'STATE_WIDE';
  municipalitySlug?: string;
}

export interface ConsoleDataBundle {
  jurisdictions: Jurisdiction[];
  organizations: Organization[];
  routes: TransitRoute[];
  vehicles: Vehicle[];
  operators: Operator[];
  shifts: Shift[];
  liveVehicles: LiveVehicleState[];
  incidents: Incident[];
  complianceDocs: ComplianceDocumentRecord[];
  maintenanceOrders: MaintenanceOrderRecord[];
  municipalReport: MunicipalMobilityReport | null;
  sosAlerts: SosEmergencyRecord[];
  trustCases: TrustSafetyCase[];
  commercialPlans: CommercialSubscriptionPlan[];
  licenses: OrganizationLicenseState[];
  auditEvents: ImmutableAuditEvent[];
}

export function getRoleAccessPolicy(user: AuthenticatedUser): RoleAccessPolicy {
  switch (user.role) {
    case 'ConcessionaireAdmin':
    case 'FleetSupervisor':
      return {
        domainGroup: 'CONCESSIONAIRE_ERP',
        domainBadgeLabel: 'ERP Empresarial Aislado (RLS Tenant)',
        privacyNotice:
          'Alcance restringido exclusivamente a la flota, operadores, documentos y mantenimiento de su concesión (LFPDPPP). Sin visibilidad sobre otras empresas ni observatorio gubernamental.',
        allowedModules: ['monitoring', 'erp', 'routes', 'safety', 'commercial'],
        canAccessErp: true,
        canAccessGovernmentIntel: false,
        canManageSosQueue: false,
        canModerateTrustCases: false,
        canCreateRoutes: false,
        canViewAllCommercialLicenses: false,
      };

    case 'MunicipalAuthority':
      return {
        domainGroup: 'MUNICIPAL_GOVERNMENT',
        domainBadgeLabel: 'Observatorio Institucional Municipal',
        privacyNotice:
          'Frontera LGPDPPSO activa: Acceso exclusivo a cobertura territorial, mapas de calor, frecuencias y reportes públicos de su jurisdicción municipal. Bloqueado el acceso a finanzas, costos de taller y documentos privados de empresas.',
        allowedModules: ['monitoring', 'government', 'routes', 'safety', 'commercial'],
        canAccessErp: false,
        canAccessGovernmentIntel: true,
        canManageSosQueue: true,
        canModerateTrustCases: true,
        canCreateRoutes: true,
        canViewAllCommercialLicenses: false,
      };

    case 'StateAuthority':
    case 'ControlCenterOperator':
    default:
      return {
        domainGroup: 'STATE_REGULATOR_C5',
        domainBadgeLabel:
          user.role === 'ControlCenterOperator'
            ? 'Centro de Monitoreo SOS & Trust'
            : 'Supervisión Regulatoria Estatal (SEMOV)',
        privacyNotice:
          'Supervisión multijurisdiccional del Estado de México (6 macro-regiones, 125 municipios), Centro Prioritario SOS con coordenadas restringidas, moderación humana Trust & Safety y bitácora SHA-256.',
        allowedModules: ['monitoring', 'routes', 'erp', 'government', 'safety', 'commercial'],
        canAccessErp: true,
        canAccessGovernmentIntel: true,
        canManageSosQueue: true,
        canModerateTrustCases: true,
        canCreateRoutes: true,
        canViewAllCommercialLicenses: true,
      };
  }
}
