import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  Broadcast,
  BuildingOffice,
  CaretLeft,
  CaretRight,
  CheckCircle,
  ClockCounterClockwise,
  Compass,
  Copy,
  Cube,
  DownloadSimple,
  EyeSlash,
  Flame,
  GearSix,
  LockKey,
  MapPin,
  MapTrifold,
  Moon,
  NavigationArrow,
  Path,
  Plus,
  Pulse,
  Scales,
  ShieldCheck,
  ShieldWarning,
  SignIn,
  SpeakerHigh,
  Sun,
  Table,
  UserSwitch,
  Wrench,
  X,
} from '@phosphor-icons/react';
import {
  type AuthenticatedUser,
  type CommercialSubscriptionPlan,
  type ComplianceDocumentRecord,
  type ConcessionaireSettlementRecord,
  type EdomexFleetVisualKind,
  type EdomexRegionCode,
  type ErpSettlementPreview,
  FLEET_VISUAL_KIND_LABELS,
  type ImmutableAuditEvent,
  type Incident,
  type Jurisdiction,
  type LedgerTransactionEntry,
  type LiveVehicleState,
  type MaintenanceOrderRecord,
  type MunicipalMobilityReport,
  type Operator,
  type Organization,
  type OrganizationLicenseState,
  resolveFleetVisualKind,
  type Shift,
  type SosEmergencyRecord,
  type TransitMode,
  type TransitRoute,
  type TrustCaseStatus,
  type TrustSafetyCase,
  type Vehicle,
  type VehicleType,
  type WsServerEvent,
} from '@eden/contracts';
import {
  auditActionTone,
  humanizeAuditAction,
  humanizeBillingModel,
  humanizeConfidenceLevel,
  humanizeDocCompliance,
  humanizeDocType,
  humanizeExecutionMode,
  humanizeLedgerStatus,
  humanizeLedgerTxType,
  humanizeMaintenanceType,
  humanizeOperatorStatus,
  humanizeOriginRole,
  humanizeRedisPubSubMode,
  humanizeSignalFreshness,
  humanizeSosCategory,
  humanizeSosStatus,
  humanizeStorageDriver,
  humanizeSubscriptionStatus,
  humanizeTelemetrySource,
  humanizeUserRole,
  VehicleStudioRender,
} from '@eden/ui-3d-fleet';
import { CfdiFiscalPanel } from './components/CfdiFiscalPanel.tsx';
import { ConsoleMap } from './components/ConsoleMap.tsx';
import {
  MfaSecurityDialog,
  type MfaStatusSummary,
  type PendingMfaChallenge,
} from './components/MfaSecurityDialog.tsx';
import {
  type AuditChainVerificationResult,
  type ConsoleModuleId,
  type ConsoleTheme,
  type DraftRouteStop,
  getRoleAccessPolicy,
  type MapViewportFocus,
} from './types/console.ts';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';
const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws/mobility';

interface DemoAccountItem {
  label: string;
  username: string;
  passwordHint: string;
  role: string;
  organizationId: string | null;
  organizationName: string | null;
  regionLabel: string;
}

interface ThroughputMetrics {
  ingestedPointsTotal: number;
  batchesProcessedTotal: number;
  compactBytesSavedTotal: number;
  activeWsConnections: number;
  lastFlushDurationMs: number;
  avgIngestLatencyMs: number;
}

interface ErpBiSummary {
  organizationId: string;
  organizationName: string | null;
  totalUnits: number;
  activeUnitsInService: number;
  fleetAvailabilityPct: number;
  corridorAdherencePct: number;
  unitBreakdown: Array<{
    vehicleId: string;
    economicNumber: string;
    licensePlate: string;
    inService: boolean;
    routeCode: string | null;
    speedKmh: number;
    signalFreshness: string;
  }>;
}

interface AssistantAnswer {
  question: string;
  answer: string;
  dataSource: string;
  limitations: string;
  confidenceLevel: string;
  generatedAt: string;
}

interface ReconciliationSummary {
  balanced: boolean;
  entriesCount: number;
  totalVolumeMinorMxn: number;
  entries: LedgerTransactionEntry[];
}

interface InfrastructureStatusSummary {
  storageDriver: string;
  postgresConfigured: boolean;
  postgresEndpoint: string | null;
  rlsPolicyMode: string;
  mfaTotpEnabledInPlatform: boolean;
  redisPubSub?: {
    mode: string;
    redisConnected: boolean;
    endpoint: string | null;
    instanceId: string;
  };
  cfdi40Pac?: {
    version: string;
    executionMode: string;
  };
  pspGateways: {
    stripe: {
      apiVersion: string;
      liveApiKeyConfigured: boolean;
      webhookSecretConfigured: boolean;
      dynamicPaymentMethods: boolean;
    };
    conekta: {
      apiVersion: string;
      liveApiKeyConfigured: boolean;
      webhookSecretConfigured: boolean;
      speiAndOxxoSupported: boolean;
    };
  };
}

const TRUST_STATUS_LABELS: Record<TrustCaseStatus, string> = {
  RECEIVED: '1. Recibido',
  PENDING_REVIEW: '2. Pendiente revisión',
  CORROBORATED: '3. Con corroboración',
  VERIFIED: '4. Verificado humano',
  DISMISSED: '5. Descartado',
  CLOSED: '6. Cerrado',
};

function formatAgeSeconds(isoDate: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(isoDate)) / 1000));
  if (diffSec < 60) return `hace ${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  return `hace ${mins}m ${diffSec % 60}s`;
}

function formatMxnFromMinor(minor: number): string {
  return `$${(minor / 100).toFixed(2)} MXN`;
}

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const [theme, setTheme] = useState<ConsoleTheme>('dark');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [demoProfiles, setDemoProfiles] = useState<DemoAccountItem[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showManualLogin, setShowManualLogin] = useState(false);
  const [manualUser, setManualUser] = useState('semov.admin');
  const [manualPass, setManualPass] = useState('EdenEdomex2026!');
  const [mfaDialogOpen, setMfaDialogOpen] = useState(false);
  const [mfaStatus, setMfaStatus] = useState<MfaStatusSummary | null>(null);
  const [pendingMfaChallenge, setPendingMfaChallenge] = useState<PendingMfaChallenge | null>(null);

  // Navegación y territorio
  const [activeModule, setActiveModule] = useState<ConsoleModuleId>('monitoring');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [fleetSearch, setFleetSearch] = useState('');
  const [erpTab, setErpTab] = useState<'units' | 'docs' | 'workshop' | 'settlements'>('units');
  const [govTab, setGovTab] = useState<'zones' | 'query'>('zones');
  const [safetyTab, setSafetyTab] = useState<'sos' | 'trust' | 'advisories'>('sos');
  const [commTab, setCommTab] = useState<'cfdi' | 'payments' | 'audit' | 'gtfs'>('cfdi');
  const [copiedAuditId, setCopiedAuditId] = useState<number | null>(null);
  const [showFleetTable, setShowFleetTable] = useState(false);
  const [regions, setRegions] = useState<Jurisdiction[]>([]);
  const [municipalities, setMunicipalities] = useState<Jurisdiction[]>([]);
  const [all125Names, setAll125Names] = useState<string[]>([]);
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [municipalitySearch, setMunicipalitySearch] = useState('');
  const [focusTarget, setFocusTarget] = useState<MapViewportFocus | null>(null);

  // Datos operativos
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [routes, setRoutes] = useState<TransitRoute[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedDirection, setSelectedDirection] = useState<0 | 1>(0);
  const [routeSearch, setRouteSearch] = useState('');

  const [liveVehicles, setLiveVehicles] = useState<LiveVehicleState[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [fleetKindFilter, setFleetKindFilter] = useState<'ALL' | EdomexFleetVisualKind>('ALL');
  const [pitch3d, setPitch3d] = useState(true);
  const [followSelectedVehicle, setFollowSelectedVehicle] = useState(false);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [_shifts, setShifts] = useState<Shift[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  // Replay histórico
  const [replayCoords, setReplayCoords] = useState<[number, number][]>([]);
  const [replayLabel, setReplayLabel] = useState<string | null>(null);

  // Creador interactivo de rutas sobre calles OSM
  const [routeBuilderActive, setRouteBuilderActive] = useState(false);
  const [draftStops, setDraftStops] = useState<DraftRouteStop[]>([]);
  const [newRouteCode, setNewRouteCode] = useState('TOL-C09');
  const [newRouteShort, setNewRouteShort] = useState('Zinacantepec - Lerma');
  const [newRouteOrigin, setNewRouteOrigin] = useState('Zinacantepec Centro');
  const [newRouteDest, setNewRouteDest] = useState('Estación Lerma');
  const [newRouteMode, setNewRouteMode] = useState<TransitMode>('CORREDOR_METROPOLITANO');
  const [newRouteRegion, setNewRouteRegion] = useState<EdomexRegionCode>('VALLE_TOLUCA');
  const [newRouteColor, setNewRouteColor] = useState('14B89A');
  const [newRouteFare, setNewRouteFare] = useState(14);

  // ERP Concesionario
  const [complianceDocs, setComplianceDocs] = useState<ComplianceDocumentRecord[]>([]);
  const [maintenanceOrders, setMaintenanceOrders] = useState<MaintenanceOrderRecord[]>([]);
  const [erpBi, setErpBi] = useState<ErpBiSummary | null>(null);
  const [newVehEcon, setNewVehEcon] = useState('XIN-209');
  const [newVehPlate, setNewVehPlate] = useState('EDM-904-B');
  const [newVehType, setNewVehType] = useState<VehicleType>('BUS_STANDARD');
  const [newVehCap, setNewVehCap] = useState(45);
  const [mntVehicleId, setMntVehicleId] = useState('');
  const [mntType, setMntType] = useState<'PREVENTIVE' | 'BRAKES_TIRES' | 'ELECTRICAL_AVL' | 'CORRECTIVE'>('PREVENTIVE');
  const [mntDesc, setMntDesc] = useState('Servicio preventivo de frenos y calibración GNSS');
  const [mntOdometer, setMntOdometer] = useState(84500);
  const [mntCost, setMntCost] = useState(4800);
  const [settlementPreview, setSettlementPreview] = useState<ErpSettlementPreview | null>(null);
  const [settlements, setSettlements] = useState<ConcessionaireSettlementRecord[]>([]);
  const [settlementClabe, setSettlementClabe] = useState('012180******9842');
  const [settlementBusy, setSettlementBusy] = useState(false);
  const [escalatedSosAlert, setEscalatedSosAlert] = useState<{
    sosId: string;
    folio: string;
    vehicleId: string | null;
    elapsedSecondsWithoutAck: number;
    serverTime: string;
  } | null>(null);
  const [healthReadyOpen, setHealthReadyOpen] = useState(false);
  const [healthReady, setHealthReady] = useState<{
    status: string;
    checks?: {
      database?: { healthy: boolean; routesCount?: number };
      redisPubSub?: { healthy: boolean };
      cryptoEd25519AndVapid?: { healthy: boolean };
      sosWatchdog60s?: { healthy: boolean; active?: boolean };
    };
  } | null>(null);
  const [consoleSettingsOpen, setConsoleSettingsOpen] = useState(false);
  const [consolePrefs, setConsolePrefs] = useState<{
    themePreference: 'dark' | 'light' | 'auto';
    fontScale: 'normal' | 'large' | 'xl';
    voiceCriticalAlerts: boolean;
    highContrast: boolean;
    lowDataMode: boolean;
  }>(() => {
    try {
      const raw = localStorage.getItem('eden_console_quick_settings');
      if (raw) {
        return {
          themePreference: 'dark',
          fontScale: 'normal',
          voiceCriticalAlerts: true,
          highContrast: false,
          lowDataMode: false,
          ...(JSON.parse(raw) as Record<string, unknown>),
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      themePreference: 'dark',
      fontScale: 'normal',
      voiceCriticalAlerts: true,
      highContrast: false,
      lowDataMode: false,
    };
  });

  useEffect(() => {
    let active = true;
    const pollReady = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/v1/health/ready`);
        if (res.ok && active) {
          const data = (await res.json()) as {
            status: string;
            checks?: {
              database?: { healthy: boolean; routesCount?: number };
              redisPubSub?: { healthy: boolean };
              cryptoEd25519AndVapid?: { healthy: boolean };
              sosWatchdog60s?: { healthy: boolean; active?: boolean };
            };
          };
          setHealthReady(data);
        }
      } catch {
        if (active) setHealthReady({ status: 'degraded' });
      }
    };
    void pollReady();
    const timer = setInterval(() => void pollReady(), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', consolePrefs.fontScale);
    document.documentElement.setAttribute(
      'data-high-contrast',
      consolePrefs.highContrast ? 'true' : 'false',
    );
    try {
      localStorage.setItem('eden_console_quick_settings', JSON.stringify(consolePrefs));
    } catch {
      // ignore storage errors
    }
    if (consolePrefs.themePreference === 'light') setTheme('light');
    else if (consolePrefs.themePreference === 'dark') setTheme('dark');
    else {
      const hr = new Date().getHours();
      setTheme(hr >= 7 && hr < 19 ? 'light' : 'dark');
    }
  }, [consolePrefs]);

  // Gobierno e Inteligencia Urbana
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [municipalReport, setMunicipalReport] = useState<MunicipalMobilityReport | null>(null);
  const [assistantQuestion, setAssistantQuestion] = useState(
    '¿Qué zonas desatendidas tienen prioridad de cobertura en mi jurisdicción?',
  );
  const [assistantReply, setAssistantReply] = useState<AssistantAnswer | null>(null);

  // SOS Prioritario y Trust & Safety (6 estados)
  const [sosAlerts, setSosAlerts] = useState<SosEmergencyRecord[]>([]);
  const [trustCases, setTrustCases] = useState<TrustSafetyCase[]>([]);
  const [reviewCaseId, setReviewCaseId] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<TrustCaseStatus>('VERIFIED');
  const [reviewNotes, setReviewNotes] = useState(
    'Revisión documental, cruce de telemetría GPS y garantía de audiencia completados.',
  );
  const [newIncTitle, setNewIncTitle] = useState('');
  const [newIncDesc, setNewIncDesc] = useState('');
  const [newIncPublic, setNewIncPublic] = useState(true);

  // Comercial SaaS, Conciliación, Auditoría SHA-256 y GTFS
  const [plans, setPlans] = useState<CommercialSubscriptionPlan[]>([]);
  const [licenses, setLicenses] = useState<OrganizationLicenseState[]>([]);
  const [reconciliation, setReconciliation] = useState<ReconciliationSummary | null>(null);
  const [auditEvents, setAuditEvents] = useState<ImmutableAuditEvent[]>([]);
  const [auditVerify, setAuditVerify] = useState<AuditChainVerificationResult | null>(null);
  const [gtfsPreview, setGtfsPreview] = useState<string | null>(null);
  const [infraStatus, setInfraStatus] = useState<InfrastructureStatusSummary | null>(null);
  const [pspProvider, setPspProvider] = useState<'stripe' | 'conekta'>('stripe');
  const [pspAmountMxn, setPspAmountMxn] = useState(500);
  const [createdCheckoutSession, setCreatedCheckoutSession] = useState<{
    provider: string;
    executionMode: string;
    sessionId: string;
    checkoutUrl: string;
    amountMinorMxn: number;
  } | null>(null);

  // Telemetría / WebSocket
  const [wsConnected, setWsConnected] = useState(false);
  const [metrics, setMetrics] = useState<ThroughputMetrics | null>(null);
  const [, setClockTick] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  const policy = useMemo(() => (user ? getRoleAccessPolicy(user) : null), [user]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Reloj 1s para actualizar "hace Xs" con precisión real
  useEffect(() => {
    const t = setInterval(() => setClockTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Atajo accesible Alt+T para tabla sincronizada
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setShowFleetTable((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit, overrideToken?: string | null): Promise<T> => {
      const activeTok = overrideToken !== undefined ? overrideToken : token;
      const headers: Record<string, string> = {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(activeTok ? { Authorization: `Bearer ${activeTok}` } : {}),
      };
      const res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string; title?: string };
        throw new Error(body.detail || body.title || `Error HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    },
    [token],
  );

  const loadScopedPlatformData = useCallback(
    async (sessionToken: string, sessionUser: AuthenticatedUser) => {
      const rolePolicy = getRoleAccessPolicy(sessionUser);
      setErrorBanner(null);

      try {
        const [jurRes, orgRes, routesRes, liveRes, vehRes, shfRes, incRes, plansRes, tpRes, mfaRes] =
          await Promise.all([
            apiFetch<{
              regions: Jurisdiction[];
              municipalities: Jurisdiction[];
              all125MunicipalityNames: string[];
            }>('/api/v1/jurisdictions', undefined, sessionToken),
            apiFetch<{ organizations: Organization[] }>('/api/v1/organizations', undefined, sessionToken),
            apiFetch<{ routes: TransitRoute[] }>('/api/v1/routes', undefined, sessionToken),
            apiFetch<{ vehicles: LiveVehicleState[] }>('/api/v1/vehicles/live', undefined, sessionToken),
            apiFetch<{ vehicles: Vehicle[] }>('/api/v1/vehicles', undefined, sessionToken),
            apiFetch<{ shifts: Shift[] }>('/api/v1/shifts', undefined, sessionToken),
            apiFetch<{ incidents: Incident[] }>('/api/v1/incidents', undefined, sessionToken),
            apiFetch<{ plans: CommercialSubscriptionPlan[] }>('/api/v1/commercial/plans', undefined, sessionToken),
            apiFetch<ThroughputMetrics>('/api/v1/system/throughput-metrics', undefined, sessionToken),
            apiFetch<MfaStatusSummary>('/api/v1/auth/mfa/status', undefined, sessionToken),
          ]);

        setRegions(jurRes.regions);
        setMunicipalities(jurRes.municipalities);
        setAll125Names(jurRes.all125MunicipalityNames);
        setOrganizations(orgRes.organizations);
        setRoutes(routesRes.routes);
        setLiveVehicles(liveRes.vehicles);
        setVehicles(vehRes.vehicles);
        if (vehRes.vehicles[0]) setMntVehicleId(vehRes.vehicles[0].id);
        setShifts(shfRes.shifts);
        setIncidents(incRes.incidents);
        setPlans(plansRes.plans);
        setMetrics(tpRes);
        setMfaStatus(mfaRes);

        // Cargar módulos específicos según separación estricta de permisos RBAC/ABAC
        if (
          sessionUser.role === 'ConcessionaireAdmin' ||
          sessionUser.role === 'FleetSupervisor' ||
          sessionUser.role === 'StateAuthority'
        ) {
          const [opsRes, docsRes] = await Promise.all([
            apiFetch<{ operators: Operator[] }>('/api/v1/operators', undefined, sessionToken),
            apiFetch<{ documents: ComplianceDocumentRecord[] }>('/api/v1/erp/documents', undefined, sessionToken),
          ]);
          setOperators(opsRes.operators);
          setComplianceDocs(docsRes.documents);
        } else {
          setOperators([]);
          setComplianceDocs([]);
        }

        if (sessionUser.role === 'ConcessionaireAdmin' || sessionUser.role === 'FleetSupervisor') {
          const [mntRes, biRes] = await Promise.all([
            apiFetch<{ orders: MaintenanceOrderRecord[] }>('/api/v1/erp/maintenance', undefined, sessionToken),
            apiFetch<ErpBiSummary>('/api/v1/erp/bi-summary', undefined, sessionToken),
          ]);
          setMaintenanceOrders(mntRes.orders);
          setErpBi(biRes);
        } else {
          setMaintenanceOrders([]);
          setErpBi(null);
        }

        if (rolePolicy.canAccessGovernmentIntel) {
          const munRes = await apiFetch<MunicipalMobilityReport>(
            '/api/v1/municipal/intelligence',
            undefined,
            sessionToken,
          );
          setMunicipalReport(munRes);
        } else {
          setMunicipalReport(null);
        }

        const [tcRes, audRes, verRes, infraRes] = await Promise.all([
          apiFetch<{ cases: TrustSafetyCase[] }>('/api/v1/trust/cases', undefined, sessionToken),
          apiFetch<{ events: ImmutableAuditEvent[] }>('/api/v1/audit/events', undefined, sessionToken),
          apiFetch<{ valid: boolean; checkedCount: number; headHash: string; brokenAtEventId: number | null; verifiedAt: string }>(
            '/api/v1/audit/verify',
            undefined,
            sessionToken,
          ),
          apiFetch<InfrastructureStatusSummary>(
            '/api/v1/system/infrastructure-status',
            undefined,
            sessionToken,
          ),
        ]);
        setTrustCases(tcRes.cases);
        setAuditEvents(audRes.events);
        setInfraStatus(infraRes);
        setAuditVerify({
          ...verRes,
          detail: verRes.valid
            ? `Integridad criptográfica SHA-256 verificada en ${verRes.checkedCount} eventos encadenados.`
            : `Alerta: fractura detectada en evento #${verRes.brokenAtEventId}.`,
        });

        if (
          sessionUser.role === 'StateAuthority' ||
          sessionUser.role === 'ControlCenterOperator' ||
          sessionUser.role === 'ConcessionaireAdmin' ||
          sessionUser.role === 'FleetSupervisor'
        ) {
          const sosRes = await apiFetch<{ alerts: SosEmergencyRecord[] }>(
            '/api/v1/sos/alerts',
            undefined,
            sessionToken,
          );
          setSosAlerts(sosRes.alerts);
        } else {
          setSosAlerts([]);
        }

        if (
          sessionUser.role === 'StateAuthority' ||
          sessionUser.role === 'ConcessionaireAdmin' ||
          sessionUser.role === 'FleetSupervisor'
        ) {
          const [prevRes, listRes] = await Promise.all([
            apiFetch<{ preview: ErpSettlementPreview }>(
              '/api/v1/erp/settlements/preview',
              undefined,
              sessionToken,
            ),
            apiFetch<{ settlements: ConcessionaireSettlementRecord[] }>(
              '/api/v1/erp/settlements',
              undefined,
              sessionToken,
            ),
          ]);
          setSettlementPreview(prevRes.preview);
          setSettlements(listRes.settlements);
        } else {
          setSettlementPreview(null);
          setSettlements([]);
        }

        if (sessionUser.role === 'StateAuthority' || sessionUser.role === 'ConcessionaireAdmin') {
          const [licRes, recRes] = await Promise.all([
            apiFetch<{ licenses: OrganizationLicenseState[] }>(
              '/api/v1/commercial/licenses',
              undefined,
              sessionToken,
            ),
            apiFetch<ReconciliationSummary>('/api/v1/payments/reconciliation', undefined, sessionToken),
          ]);
          setLicenses(licRes.licenses);
          setReconciliation(recRes);
        } else {
          setLicenses([]);
          setReconciliation(null);
        }

        if (!rolePolicy.allowedModules.includes(activeModule)) {
          setActiveModule(rolePolicy.allowedModules[0] ?? 'monitoring');
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Error al sincronizar consola');
      }
    },
    [activeModule, apiFetch],
  );

  const performLogin = useCallback(
    async (username: string, password = 'EdenEdomex2026!') => {
      setAuthLoading(true);
      setErrorBanner(null);
      try {
        const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, deviceId: 'eden-web-console' }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { detail?: string };
          throw new Error(errBody.detail || 'Credenciales inválidas');
        }
        if (res.status === 202) {
          const challenge = (await res.json()) as PendingMfaChallenge & { mfaRequired: boolean };
          setPendingMfaChallenge({
            mfaChallengeToken: challenge.mfaChallengeToken,
            username: challenge.username,
            role: challenge.role,
            expiresInSeconds: challenge.expiresInSeconds,
          });
          setMfaDialogOpen(true);
          return;
        }
        const session = (await res.json()) as { accessToken: string; user: AuthenticatedUser };
        setPendingMfaChallenge(null);
        setToken(session.accessToken);
        setUser(session.user);
        setShowManualLogin(false);
        await loadScopedPlatformData(session.accessToken, session.user);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'No fue posible iniciar sesión');
      } finally {
        setAuthLoading(false);
      }
    },
    [loadScopedPlatformData],
  );

  // Arranque inicial: cargar perfiles institucionales/ERP y autenticar sesión ejecutiva
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const profRes = await fetch(`${API_BASE}/api/v1/auth/demo-profiles`);
        if (profRes.ok) {
          const data = (await profRes.json()) as { profiles: DemoAccountItem[] };
          if (!cancelled) {
            setDemoProfiles(
              data.profiles.filter((p) => p.role !== 'Driver' && p.role !== 'Citizen'),
            );
          }
        }
        if (!cancelled) {
          await performLogin('semov.admin', 'EdenEdomex2026!');
        }
      } catch {
        if (!cancelled) {
          setErrorBanner(
            'No se detectó conexión con services/mobility-api en http://localhost:4000.',
          );
          setAuthLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Conexión WebSocket coalescida en tiempo real
  useEffect(() => {
    if (!token) return;
    let closed = false;
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      if (closed) return;
      setWsConnected(true);
      ws.send(JSON.stringify({ type: 'SUBSCRIBE', token, channels: ['all'] }));
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as WsServerEvent;
        if (msg.type === 'FLEET_SNAPSHOT') {
          setLiveVehicles(msg.vehicles);
          setIncidents(msg.activeIncidents);
        } else if (msg.type === 'VEHICLE_POSITION_UPDATED') {
          setLiveVehicles((prev) => {
            const idx = prev.findIndex((v) => v.vehicleId === msg.vehicle.vehicleId);
            if (idx === -1) return [...prev, msg.vehicle];
            const copy = [...prev];
            copy[idx] = msg.vehicle;
            return copy;
          });
        } else if (msg.type === 'SHIFT_ENDED') {
          setLiveVehicles((prev) => prev.filter((v) => v.vehicleId !== msg.vehicleId));
        } else if (msg.type === 'INCIDENT_UPSERTED') {
          setIncidents((prev) => {
            const idx = prev.findIndex((i) => i.id === msg.incident.id);
            if (idx === -1) return [msg.incident, ...prev];
            const copy = [...prev];
            copy[idx] = msg.incident;
            return copy;
          });
        } else if (msg.type === 'ROUTE_CATALOG_UPDATED') {
          setRoutes((prev) => {
            if (prev.some((r) => r.id === msg.route.id)) return prev;
            return [...prev, msg.route];
          });
        } else if (msg.type === 'SOS_ALERT_ESCALATED') {
          setEscalatedSosAlert({
            sosId: msg.sosId,
            folio: msg.folio,
            vehicleId: msg.vehicleId,
            elapsedSecondsWithoutAck: msg.elapsedSecondsWithoutAck,
            serverTime: msg.serverTime,
          });
          apiFetch<{ alerts: SosEmergencyRecord[] }>('/api/v1/sos/alerts')
            .then((d) => setSosAlerts(d.alerts))
            .catch(() => {});
        }
      } catch {
        // Ignorar trama malformada
      }
    };

    ws.onclose = () => {
      if (!closed) setWsConnected(false);
    };

    const metricsTimer = setInterval(() => {
      apiFetch<ThroughputMetrics>('/api/v1/system/throughput-metrics')
        .then(setMetrics)
        .catch(() => {});
    }, 4500);

    return () => {
      closed = true;
      clearInterval(metricsTimer);
      ws.close();
    };
  }, [apiFetch, token]);

  const filteredRoutes = useMemo(() => {
    return routes.filter((r) => {
      if (regionFilter !== 'ALL' && r.regionCode !== regionFilter) return false;
      if (routeSearch.trim()) {
        const q = routeSearch.trim().toLowerCase();
        return (
          r.code.toLowerCase().includes(q) ||
          r.shortName.toLowerCase().includes(q) ||
          r.longName.toLowerCase().includes(q) ||
          r.originName.toLowerCase().includes(q) ||
          r.destinationName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [regionFilter, routeSearch, routes]);

  const filteredLiveVehicles = useMemo(() => {
    return liveVehicles.filter((v) => {
      if (regionFilter !== 'ALL' && v.regionCode !== regionFilter) return false;
      if (selectedRouteId && v.routeId !== selectedRouteId) return false;
      if (
        fleetKindFilter !== 'ALL' &&
        resolveFleetVisualKind(v.vehicleType, v.mode) !== fleetKindFilter
      ) {
        return false;
      }
      return true;
    });
  }, [fleetKindFilter, liveVehicles, regionFilter, selectedRouteId]);

  const selectedVehicle = useMemo(
    () => liveVehicles.find((v) => v.vehicleId === selectedVehicleId) ?? null,
    [liveVehicles, selectedVehicleId],
  );

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? null,
    [routes, selectedRouteId],
  );

  const handleFocusRegion = (code: string) => {
    setRegionFilter(code);
    if (code === 'ALL') {
      setFocusTarget({
        id: 'edomex-all',
        label: 'Estado de México (125 Municipios)',
        level: 'STATE',
        center: [-99.55, 19.35],
        bbox: [-100.62, 18.36, -98.53, 20.29],
      });
      return;
    }
    const reg = regions.find((r) => r.regionCode === code);
    if (reg) {
      setFocusTarget({
        id: reg.id,
        label: reg.name,
        level: 'REGION',
        center: reg.center,
        bbox: reg.bbox,
      });
    }
  };

  const handleFocusMunicipality = (slug: string) => {
    const mun = municipalities.find((m) => m.slug === slug);
    if (!mun) return;
    setFocusTarget({
      id: mun.id,
      label: mun.name,
      level: 'MUNICIPALITY',
      center: mun.center,
      bbox: mun.bbox,
      zoom: 12.6,
    });
  };

  const handleLoadReplay = async (vehicle: LiveVehicleState) => {
    try {
      const res = await apiFetch<{
        shiftId: string;
        points: Array<{ snappedLatitude: number; snappedLongitude: number }>;
      }>(`/api/v1/telemetry/replay?shiftId=${encodeURIComponent(vehicle.shiftId)}`);
      const coords: [number, number][] = res.points.map((p) => [
        p.snappedLongitude,
        p.snappedLatitude,
      ]);
      setReplayCoords(coords);
      setReplayLabel(
        `Replay forense ${vehicle.economicNumber} (${vehicle.routeCode}) · ${coords.length} muestras verificadas`,
      );
      setStatusNotice(`Estela histórica cargada (${coords.length} puntos GPS).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al consultar historial GPS');
    }
  };

  const handleMapClickAddStop = (lat: number, lon: number) => {
    const idx = draftStops.length + 1;
    setDraftStops((prev) => [
      ...prev,
      {
        tempId: `draft-${Date.now()}-${idx}`,
        name: idx === 1 ? newRouteOrigin : `Parada #${idx}`,
        latitude: lat,
        longitude: lon,
        municipalitySlug: 'toluca',
        municipalityName: 'Toluca',
        isTerminal: idx === 1,
        isTransferHub: false,
        wheelchairAccessible: true,
      },
    ]);
  };

  const handlePublishNewRoute = async () => {
    if (draftStops.length < 2) {
      setErrorBanner('Haga clic en el mapa para trazar al menos 2 paradas antes de publicar.');
      return;
    }
    try {
      const orgId = user?.organizationId ?? organizations[0]?.id ?? 'org-semov-edomex';
      const created = await apiFetch<{ route: TransitRoute }>('/api/v1/routes', {
        method: 'POST',
        body: JSON.stringify({
          code: newRouteCode,
          shortName: newRouteShort,
          longName: `${newRouteOrigin} - ${newRouteDest}`,
          originName: newRouteOrigin,
          destinationName: newRouteDest,
          mode: newRouteMode,
          colorHex: newRouteColor.replace('#', ''),
          regionCode: newRouteRegion,
          municipalitySlugs: ['toluca', 'metepec', 'lerma'],
          organizationIds: [orgId],
          fareMxn: Number(newRouteFare),
          frequencyPeakMin: 8,
          operatingHours: '05:00 - 22:30',
          corridorBufferM: 110,
          stops: draftStops.map((s, i) => ({
            name: i === draftStops.length - 1 ? newRouteDest : s.name,
            latitude: s.latitude,
            longitude: s.longitude,
            municipalitySlug: s.municipalitySlug,
            isTerminal: i === 0 || i === draftStops.length - 1,
            isTransferHub: s.isTransferHub,
            wheelchairAccessible: true,
          })),
        }),
      });
      setRoutes((prev) => [...prev, created.route]);
      setSelectedRouteId(created.route.id);
      setRouteBuilderActive(false);
      setDraftStops([]);
      setStatusNotice(
        `Línea ${created.route.code} publicada y ajustada sobre vialidades reales (${created.route.variants[0]?.coordinates.length ?? 0} vértices OSM).`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al crear ruta');
    }
  };

  const handleRegisterVehicle = async () => {
    try {
      const res = await apiFetch<{ vehicle: Vehicle }>('/api/v1/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          economicNumber: newVehEcon,
          licensePlate: newVehPlate,
          vehicleType: newVehType,
          passengerCapacity: Number(newVehCap),
          isAccessible: true,
          hasC5PanicKit: true,
          yearModel: 2025,
        }),
      });
      setVehicles((prev) => [...prev, res.vehicle]);
      setStatusNotice(`Unidad ${res.vehicle.economicNumber} dada de alta en padrón ERP.`);
      if (token && user) await loadScopedPlatformData(token, user);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al registrar unidad');
    }
  };

  const handleCreateMaintenanceOrder = async () => {
    if (!mntVehicleId) return;
    try {
      const res = await apiFetch<{ order: MaintenanceOrderRecord }>('/api/v1/erp/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: mntVehicleId,
          maintenanceType: mntType,
          description: mntDesc,
          odometerKm: Number(mntOdometer),
          costMxn: Number(mntCost),
        }),
      });
      setMaintenanceOrders((prev) => [res.order, ...prev]);
      setStatusNotice(`Orden de taller ${res.order.id} programada para ${res.order.economicNumber}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al crear orden de taller');
    }
  };

  const handleExportErpCsv = () => {
    if (!erpBi) return;
    const header = 'economico,placa,en_servicio,linea,velocidad_kmh,frescura_gps';
    const lines = erpBi.unitBreakdown.map(
      (u) =>
        `${u.economicNumber},${u.licensePlate},${u.inService ? 'SI' : 'NO'},${u.routeCode ?? 'SIN_TURNO'},${u.speedKmh},${u.signalFreshness}`,
    );
    downloadBlob(
      `eden-erp-flota-${erpBi.organizationId}.csv`,
      [header, ...lines].join('\n'),
      'text/csv;charset=utf-8',
    );
  };

  const handleAskMunicipalAssistant = async () => {
    if (!assistantQuestion.trim()) return;
    try {
      const res = await apiFetch<AssistantAnswer>('/api/v1/municipal/assistant-query', {
        method: 'POST',
        body: JSON.stringify({ question: assistantQuestion }),
      });
      setAssistantReply(res);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error en consulta institucional');
    }
  };

  const handleUpdateSosStatus = async (
    sosId: string,
    status: 'ACKNOWLEDGED' | 'ESCALATED' | 'RESOLVED',
  ) => {
    try {
      const res = await apiFetch<{ sos: SosEmergencyRecord }>(`/api/v1/sos/alerts/${sosId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          note: `Actualizado a ${status} por ${user?.fullName ?? 'Operador'}`,
        }),
      });
      setSosAlerts((prev) => prev.map((a) => (a.id === sosId ? res.sos : a)));
      setStatusNotice(`Folio ${res.sos.folio} actualizado a ${status}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al actualizar SOS');
    }
  };

  const handleSubmitHumanTrustReview = async (caseId: string) => {
    try {
      const res = await apiFetch<{ trustCase: TrustSafetyCase }>(
        `/api/v1/trust/cases/${caseId}/review`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: reviewStatus,
            decisionNotes: reviewNotes,
          }),
        },
      );
      setTrustCases((prev) => prev.map((c) => (c.id === caseId ? res.trustCase : c)));
      setReviewCaseId(null);
      setStatusNotice(
        `Dictamen humano firmado para expediente ${res.trustCase.folio} (${res.trustCase.status}).`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al dictaminar expediente');
    }
  };

  const handleCreateOperationalIncident = async () => {
    if (!newIncTitle.trim() || !newIncDesc.trim()) return;
    try {
      const res = await apiFetch<{ incident: Incident }>('/api/v1/incidents', {
        method: 'POST',
        body: JSON.stringify({
          routeId: selectedRouteId ?? routes[0]?.id,
          incidentType: 'SERVICE_ADVISORY',
          severity: 'WARNING',
          isPublicAdvisory: newIncPublic,
          title: newIncTitle.trim(),
          description: newIncDesc.trim(),
        }),
      });
      setIncidents((prev) => [res.incident, ...prev]);
      setNewIncTitle('');
      setNewIncDesc('');
      setStatusNotice('Aviso operativo emitido.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al publicar aviso');
    }
  };

  const handleCreatePspCheckout = async () => {
    try {
      const amountMinorMxn = Math.max(1000, Math.round(Number(pspAmountMxn) * 100));
      const res = await apiFetch<{
        checkoutSession: {
          provider: string;
          executionMode: string;
          sessionId: string;
          checkoutUrl: string;
          amountMinorMxn: number;
        };
      }>('/api/v1/payments/psp/checkout-session', {
        method: 'POST',
        body: JSON.stringify({
          provider: pspProvider,
          purpose:
            user?.role === 'ConcessionaireAdmin' || user?.role === 'StateAuthority'
              ? 'SAAS_LICENSE_SUBSCRIPTION'
              : 'WALLET_TOPUP',
          amountMinorMxn,
          idempotencyKey: `console-psp-${pspProvider}-${Date.now()}`,
          organizationId: user?.organizationId ?? undefined,
          planCode: licenses[0]?.planCode ?? 'FLEET_ENTERPRISE_PRO',
        }),
      });
      setCreatedCheckoutSession(res.checkoutSession);
      setStatusNotice(
        `Sesión ${res.checkoutSession.provider.toUpperCase()} generada (${res.checkoutSession.sessionId}).`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al generar sesión PSP');
    }
  };

  const handleRefundTransaction = async (txId: string) => {
    try {
      await apiFetch(`/api/v1/payments/refund/${txId}`, { method: 'POST', body: '{}' });
      const rec = await apiFetch<ReconciliationSummary>('/api/v1/payments/reconciliation');
      setReconciliation(rec);
      setStatusNotice(`Reembolso contable aplicado sobre transacción ${txId}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al procesar reembolso');
    }
  };

  const handleReverifyAuditChain = async () => {
    try {
      const ver = await apiFetch<{
        valid: boolean;
        checkedCount: number;
        headHash: string;
        brokenAtEventId: number | null;
        verifiedAt: string;
      }>('/api/v1/audit/verify');
      setAuditVerify({
        ...ver,
        detail: ver.valid
          ? `Cadena SHA-256 íntegra (${ver.checkedCount} bloques verificados sin alteración).`
          : ` Cadena rota en evento #${ver.brokenAtEventId}`,
      });
      const evs = await apiFetch<{ events: ImmutableAuditEvent[] }>('/api/v1/audit/events');
      setAuditEvents(evs.events);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al verificar cadena SHA-256');
    }
  };

  const handleLoadGtfsRealtime = async (
    feed: 'vehicle-positions' | 'trip-updates' | 'service-alerts',
  ) => {
    try {
      const data = await apiFetch<unknown>(`/api/v1/gtfs/edomex/realtime/${feed}`);
      setGtfsPreview(JSON.stringify(data, null, 2).slice(0, 3200));
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al inspeccionar GTFS-RT');
    }
  };

  const openSosCount = sosAlerts.filter((a) => a.status !== 'RESOLVED').length;

  const visibleFleetUnits = useMemo(() => {
    const q = fleetSearch.trim().toLowerCase();
    if (!q) return filteredLiveVehicles;
    return filteredLiveVehicles.filter(
      (v) =>
        v.economicNumber.toLowerCase().includes(q) ||
        v.routeCode.toLowerCase().includes(q) ||
        v.headsign.toLowerCase().includes(q),
    );
  }, [filteredLiveVehicles, fleetSearch]);

  const navItems: Array<{
    id: ConsoleModuleId;
    label: string;
    short: string;
    icon: typeof Compass;
    badge?: number;
  }> = [
    { id: 'monitoring', label: 'Flota en Vivo', short: 'Flota', icon: Broadcast },
    { id: 'routes', label: 'Líneas OSRM', short: 'Líneas', icon: Path },
    { id: 'erp', label: 'Flota ERP', short: 'ERP', icon: Wrench },
    { id: 'government', label: 'Observatorio', short: 'Gobierno', icon: BuildingOffice },
    {
      id: 'safety',
      label: 'SOS y Casos',
      short: 'SOS',
      icon: ShieldWarning,
      badge: openSosCount > 0 ? openSosCount : undefined,
    },
    { id: 'commercial', label: 'CFDI, Pagos y Bitácora', short: 'Fiscal', icon: Scales },
  ];

  return (
    <div className="relative h-screen w-screen overflow-hidden select-none">
      {/* LIENZO CARTOGRÁFICO 3D DE BORDE A BORDE (100VW × 100VH) */}
      <div className="fixed inset-0 z-0">
        <ConsoleMap
          theme={theme}
          routes={filteredRoutes}
          selectedRouteId={selectedRouteId}
          selectedDirection={selectedDirection}
          liveVehicles={filteredLiveVehicles}
          selectedVehicleId={selectedVehicleId}
          followSelectedVehicle={followSelectedVehicle}
          pitch3d={pitch3d}
          showHeatmap={showHeatmap}
          focusTarget={focusTarget}
          replayCoords={replayCoords}
          routeBuilderActive={routeBuilderActive}
          draftStops={draftStops}
          onSelectVehicle={(vId) => {
            setSelectedVehicleId(vId);
            setActiveModule('monitoring');
            setDrawerOpen(true);
          }}
          onSelectRoute={(rId) => setSelectedRouteId(rId)}
          onMapClickAddStop={handleMapClickAddStop}
        />
      </div>

      {/* CAPA FLOTANTE DE VIDRIO ÓPTICO TRANSLÚCIDO (BARRA ÚNICA + RIEL ICONOGRÁFICO + BENTO GLASS) */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col gap-2.5 p-3">
        {/* BARRA SUPERIOR ÚNICA ULTRA-LIMPIA (CERO ENCABEZADOS DUPLICADOS) */}
        <header className="pointer-events-none z-50 flex shrink-0 flex-col gap-2">
          <div className="eden-panel pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-[20px] px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-xs font-extrabold text-white"
                  style={{
                    background: 'linear-gradient(135deg, #14b89a 0%, #0284c7 100%)',
                    boxShadow: '0 0 16px rgba(20, 184, 154, 0.45)',
                  }}
                >
                  EM
                </div>
                <span className="text-sm font-extrabold tracking-tight">EDEN MOVILIDAD</span>
                <span
                  className="eden-badge hidden sm:inline-flex"
                  style={{
                    backgroundColor: 'var(--accent-eden-tint)',
                    color: 'var(--accent-eden-ink)',
                  }}
                >
                  {all125Names.length || 125} Municipios
                </span>
              </div>

              <div className="hidden items-center gap-1.5 lg:flex">
                <select
                  aria-label="Macro-región"
                  className="eden-input text-xs"
                  value={regionFilter}
                  onChange={(e) => handleFocusRegion(e.target.value)}
                >
                  <option value="ALL">6 Regiones Edomex</option>
                  {regions.map((r) => (
                    <option key={r.id} value={r.regionCode}>
                      {r.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Municipio"
                  className="eden-input text-xs"
                  value={municipalitySearch}
                  onChange={(e) => {
                    setMunicipalitySearch(e.target.value);
                    if (e.target.value) handleFocusMunicipality(e.target.value);
                  }}
                >
                  <option value="">Municipio ({municipalities.length})...</option>
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.slug}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="eden-card flex items-center gap-2 rounded-full px-3 py-1.5 text-xs">
                <span className={wsConnected ? 'status-dot status-dot-ok' : 'status-dot status-dot-warn'} />
                <span className="font-mono-num font-semibold">
                  {liveVehicles.length} uds
                </span>
                {metrics && (
                  <span className="hidden font-mono-num xl:inline" style={{ color: 'var(--ink-secondary)' }}>
                    · {(metrics.compactBytesSavedTotal / 1024).toFixed(1)} KB
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                <UserSwitch size={15} style={{ color: 'var(--accent-eden-ink)' }} />
                <select
                  aria-label="Perfil activo"
                  className="eden-input max-w-[230px] text-xs font-semibold"
                  value={user?.username ?? ''}
                  disabled={authLoading}
                  onChange={(e) => {
                    const nextUser = e.target.value;
                    const prof = demoProfiles.find((p) => p.username === nextUser);
                    void performLogin(nextUser, prof?.passwordHint ?? 'EdenEdomex2026!');
                  }}
                >
                  {demoProfiles.map((p) => (
                    <option key={p.username} value={p.username}>
                      {humanizeUserRole(p.role)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="eden-btn-secondary px-2.5 py-1 text-xs"
                  title="Acceso manual"
                  aria-label="Acceso manual"
                  onClick={() => setShowManualLogin((s) => !s)}
                >
                  <SignIn size={15} />
                </button>
                <button
                  type="button"
                  className="eden-btn-secondary flex items-center gap-1 px-2.5 py-1 text-xs"
                  title="Segundo factor MFA TOTP"
                  onClick={() => {
                    setPendingMfaChallenge(null);
                    setMfaDialogOpen(true);
                  }}
                  style={
                    mfaStatus?.mfaEnabled
                      ? {
                          borderColor: 'var(--accent-eden)',
                          color: 'var(--accent-eden-ink)',
                        }
                      : undefined
                  }
                >
                  <ShieldCheck size={15} weight={mfaStatus?.mfaEnabled ? 'fill' : 'regular'} />
                  <span className="hidden sm:inline">MFA</span>
                </button>
              </div>

              <button
                type="button"
                className="eden-btn-secondary flex items-center gap-1 px-2.5 py-1 text-xs"
                onClick={() => setShowFleetTable((v) => !v)}
                title="Tabla sincronizada (Alt+T)"
              >
                <Table size={15} />
                <span className="hidden sm:inline">Alt+T</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setHealthReadyOpen((v) => !v)}
                  className="eden-card flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-xs"
                  aria-label="Estado de servicios del sistema"
                >
                  <span
                    className={
                      healthReady?.status === 'ready'
                        ? 'status-dot status-dot-ok'
                        : 'status-dot status-dot-warn'
                    }
                  />
                  <span className="font-semibold">
                    {healthReady?.status === 'ready' ? 'Sistema listo' : 'Revisando servicios'}
                  </span>
                </button>
                {healthReadyOpen && (
                  <div
                    className="eden-panel absolute top-11 right-0 z-[80] flex w-72 flex-col gap-1.5 rounded-2xl p-3 text-xs"
                    style={{
                      backdropFilter: 'blur(24px) saturate(215%)',
                      boxShadow: '0 24px 52px -10px rgba(2, 8, 22, 0.36)',
                    }}
                  >
                    <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                      <strong>Estado de la plataforma</strong>
                      <button
                        type="button"
                        className="cursor-pointer border-0 bg-transparent p-0"
                        style={{ color: 'var(--ink-secondary)' }}
                        onClick={() => setHealthReadyOpen(false)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Base de datos y rutas</span>
                      <strong style={{ color: healthReady?.checks?.database?.healthy ? 'var(--accent-eden-ink)' : 'var(--status-warning)' }}>
                        {healthReady?.checks?.database?.healthy
                          ? `Listo (${healthReady.checks.database.routesCount ?? 22} rutas)`
                          : 'Revisando'}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Avisos en tiempo real</span>
                      <strong style={{ color: healthReady?.checks?.redisPubSub?.healthy ? 'var(--accent-eden-ink)' : 'var(--status-warning)' }}>
                        {healthReady?.checks?.redisPubSub?.healthy ? 'Listo' : 'Revisando'}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Pases seguros QR</span>
                      <strong style={{ color: healthReady?.checks?.cryptoEd25519AndVapid?.healthy ? 'var(--accent-eden-ink)' : 'var(--status-warning)' }}>
                        {healthReady?.checks?.cryptoEd25519AndVapid?.healthy ? 'Listo' : 'Revisando'}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Protección de emergencias (60 s)</span>
                      <strong style={{ color: healthReady?.checks?.sosWatchdog60s?.healthy ? 'var(--accent-eden-ink)' : 'var(--status-warning)' }}>
                        {healthReady?.checks?.sosWatchdog60s?.healthy ? 'Activa' : 'Revisando'}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="eden-btn-secondary px-2.5 py-1 text-xs"
                onClick={() => setConsoleSettingsOpen(true)}
                aria-label="Ajustes rápidos"
              >
                <GearSix size={15} />
              </button>

              <button
                type="button"
                className="eden-btn-secondary px-2.5 py-1 text-xs"
                onClick={() => {
                  const next = theme === 'dark' ? 'light' : 'dark';
                  setConsolePrefs((prev) => ({ ...prev, themePreference: next }));
                }}
                aria-label="Alternar tema"
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>

              <a
                href="http://localhost:5174"
                target="_blank"
                rel="noreferrer"
                className="eden-btn-secondary hidden items-center gap-1 text-xs no-underline xl:flex"
              >
                <NavigationArrow size={13} />
                Cabina
              </a>
              <a
                href="http://localhost:5175"
                target="_blank"
                rel="noreferrer"
                className="eden-btn-primary hidden items-center gap-1 text-xs no-underline xl:flex"
              >
                <MapTrifold size={13} />
                Ciudadana
              </a>
            </div>
          </div>

          {showManualLogin && (
            <div className="eden-panel pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs">
              <form
                action="/api/v1/auth/login"
                method="POST"
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void performLogin(manualUser, manualPass);
                }}
              >
                <LockKey size={15} style={{ color: 'var(--accent-eden-ink)' }} />
                <input
                  id="manual-login-user"
                  name="username"
                  type="text"
                  aria-label="Usuario"
                  placeholder="Usuario"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="eden-input text-xs"
                  value={manualUser}
                  onChange={(e) => setManualUser(e.target.value)}
                  required
                />
                <input
                  id="manual-login-pass"
                  name="password"
                  type="password"
                  aria-label="Contraseña"
                  placeholder="Contraseña"
                  autoComplete="current-password"
                  className="eden-input text-xs"
                  value={manualPass}
                  onChange={(e) => setManualPass(e.target.value)}
                  required
                />
                <button type="submit" className="eden-btn-primary text-xs" disabled={authLoading}>
                  Entrar
                </button>
              </form>
              <button
                type="button"
                className="eden-btn-secondary px-2.5 py-1 text-xs"
                onClick={() => setShowManualLogin(false)}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {(errorBanner || statusNotice) && (
            <div
              className="eden-panel pointer-events-auto flex items-center justify-between rounded-2xl px-3.5 py-2 text-xs font-semibold"
              style={{
                borderColor: errorBanner ? 'var(--status-critical)' : 'var(--glass-border-active)',
                color: errorBanner ? 'var(--status-critical-ink)' : 'var(--accent-eden-ink)',
              }}
            >
              <span className="flex items-center gap-2">
                <span className={errorBanner ? 'status-dot status-dot-critical' : 'status-dot status-dot-ok'} />
                {errorBanner ?? statusNotice}
              </span>
              <button
                type="button"
                className="ml-3 cursor-pointer border-0 bg-transparent p-0.5"
                style={{ color: 'inherit' }}
                onClick={() => {
                  setErrorBanner(null);
                  setStatusNotice(null);
                }}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </header>

        <div className="pointer-events-none relative flex min-h-0 flex-1 items-start gap-2.5">
          {/* RIEL LATERAL IZQUIERDO 100% ICONOGRÁFICO DE VIDRIO (60PX, SOLO ICONOS + TOOLTIPS) */}
          <nav
            aria-label="Módulos"
            className="eden-panel pointer-events-auto z-20 flex w-[60px] shrink-0 flex-col items-center gap-1.5 rounded-[22px] py-2.5"
          >
            {navItems
              .filter((item) => (policy ? policy.allowedModules.includes(item.id) : true))
              .map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    data-active={isActive ? 'true' : 'false'}
                    onClick={() => {
                      if (isActive) {
                        setDrawerOpen((o) => !o);
                      } else {
                        setActiveModule(item.id);
                        setDrawerOpen(true);
                      }
                    }}
                    className="glass-rail-item"
                  >
                    <Icon size={20} weight={isActive ? 'fill' : 'regular'} />
                    {item.badge !== undefined && (
                      <span
                        className="absolute -top-1 -right-1 rounded-full px-1.5 py-0.2 font-mono-num text-[10px] font-bold text-white"
                        style={{ backgroundColor: 'var(--status-critical)' }}
                      >
                        {item.badge}
                      </span>
                    )}
                    <span role="tooltip" className="glass-rail-tooltip">
                      {item.label}
                    </span>
                  </button>
                );
              })}

            <div className="my-0.5 h-px w-7" style={{ backgroundColor: 'var(--border-subtle)' }} />

            <button
              type="button"
              aria-label={drawerOpen ? 'Ocultar panel' : 'Mostrar panel'}
              onClick={() => setDrawerOpen((o) => !o)}
              className="glass-rail-item"
            >
              {drawerOpen ? <CaretLeft size={18} /> : <CaretRight size={18} />}
              <span role="tooltip" className="glass-rail-tooltip">
                {drawerOpen ? 'Despejar mapa' : 'Abrir panel'}
              </span>
            </button>

            {policy && (
              <button
                type="button"
                aria-label={`Frontera de datos: ${policy.domainBadgeLabel}`}
                onClick={() => setStatusNotice(policy.privacyNotice)}
                className="glass-rail-item"
              >
                <ShieldCheck size={18} style={{ color: 'var(--accent-eden-ink)' }} />
                <span role="tooltip" className="glass-rail-tooltip">
                  {policy.domainBadgeLabel}
                </span>
              </button>
            )}
          </nav>

          {/* TARJETA BENTO DE CRISTAL TRANSLÚCIDO (COMPACTA, CON PESTAÑAS Y -60% TEXTO) */}
          {escalatedSosAlert && (
          <div
            role="alert"
            className="eden-panel pointer-events-auto fixed top-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-2.5 text-xs"
            style={{
              borderColor: 'var(--status-critical)',
              backgroundColor: 'rgba(127, 29, 29, 0.52)',
            }}
          >
            <ShieldWarning size={18} weight="fill" style={{ color: '#fca5a5' }} />
            <div>
              <strong>Escalamiento automático SOS (60 s)</strong> ·{' '}
              <span className="font-mono-num">{escalatedSosAlert.folio}</span> ·{' '}
              {escalatedSosAlert.elapsedSecondsWithoutAck}s sin acuse humano
            </div>
            <button
              type="button"
              className="rounded-lg border-0 px-3 py-1 text-[11px] font-bold text-white"
              style={{ backgroundColor: '#dc2626', cursor: 'pointer' }}
              onClick={() => {
                setActiveModule('safety');
                setSafetyTab('sos');
                setDrawerOpen(true);
                setEscalatedSosAlert(null);
              }}
            >
              Atender en C5
            </button>
            <button
              type="button"
              aria-label="Ocultar alerta escalada"
              className="cursor-pointer border-0 bg-transparent p-1 text-white"
              onClick={() => setEscalatedSosAlert(null)}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {drawerOpen && (
            <aside className="eden-panel pointer-events-auto z-20 flex max-h-full w-[calc(100vw-5.5rem)] max-w-[390px] shrink-0 flex-col overflow-y-auto rounded-[24px] p-3.5">
              {/* MÓDULO 1: MONITOREO EN VIVO */}
              {activeModule === 'monitoring' && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="status-dot status-dot-ok" />
                      <h2 className="m-0 text-sm font-extrabold">Flota en Vivo</h2>
                    </div>
                    <button
                      type="button"
                      className="eden-btn-secondary px-2 py-1 text-xs"
                      onClick={() => token && user && loadScopedPlatformData(token, user)}
                      title="Actualizar"
                      aria-label="Actualizar flota"
                    >
                      <ArrowsClockwise size={14} />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="eden-card p-2.5">
                      <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                        Activas
                      </div>
                      <div className="font-display-hero mt-0.5 text-[28px]">{filteredLiveVehicles.length}</div>
                    </div>
                    <div className="eden-card p-2.5">
                      <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                        Corredor
                      </div>
                      <div className="font-display-hero mt-0.5 text-[28px]" style={{ color: 'var(--accent-eden-ink)' }}>
                        {filteredLiveVehicles.length > 0
                          ? Math.round(
                              (filteredLiveVehicles.filter((v) => !v.isOffRoute).length /
                                filteredLiveVehicles.length) *
                                100,
                            )
                          : 100}
                        <span className="text-sm">%</span>
                      </div>
                    </div>
                    <div className="eden-card p-2.5">
                      <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                        Líneas
                      </div>
                      <div className="font-display-hero mt-0.5 text-[28px]">{routes.length}</div>
                    </div>
                  </div>

                  <input
                    type="search"
                    aria-label="Filtrar unidad o línea"
                    placeholder="Buscar económico o línea..."
                    className="eden-input text-xs"
                    value={fleetSearch}
                    onChange={(e) => setFleetSearch(e.target.value)}
                  />

                  {selectedRouteId && (
                    <div className="eden-card flex items-center justify-between px-2.5 py-1.5 text-xs">
                      <span>
                        Línea <strong>{selectedRoute?.code}</strong>
                      </span>
                      <button
                        type="button"
                        className="eden-btn-secondary min-h-[28px] px-2 py-0.5 text-[11px]"
                        onClick={() => setSelectedRouteId(null)}
                      >
                        Todas
                      </button>
                    </div>
                  )}

                  {replayLabel && (
                    <div
                      className="eden-card flex items-center justify-between px-2.5 py-1.5 text-xs"
                      style={{ borderColor: 'var(--status-warning)' }}
                    >
                      <span className="truncate">{replayLabel}</span>
                      <button
                        type="button"
                        className="eden-btn-secondary min-h-[28px] ml-2 px-2 py-0.5 text-[11px]"
                        onClick={() => {
                          setReplayCoords([]);
                          setReplayLabel(null);
                        }}
                      >
                        Limpiar
                      </button>
                    </div>
                  )}

                  {selectedVehicle && (
                    <div
                      className="eden-card flex flex-col gap-2 p-2.5"
                      style={{ borderColor: 'var(--glass-border-active)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <VehicleStudioRender
                            kind={resolveFleetVisualKind(selectedVehicle.vehicleType, selectedVehicle.mode)}
                            accentHex={`#${selectedVehicle.routeColorHex}`}
                            size="sm"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className="rounded px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-white"
                                style={{ backgroundColor: `#${selectedVehicle.routeColorHex}` }}
                              >
                                {selectedVehicle.routeCode}
                              </span>
                              <span className="font-mono-num text-xs font-bold">
                                {selectedVehicle.economicNumber}
                              </span>
                            </div>
                            <div className="truncate text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                              {selectedVehicle.headsign}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label="Cerrar detalle"
                          className="eden-btn-secondary min-h-[30px] px-1.5 py-0.5 text-xs"
                          onClick={() => setSelectedVehicleId(null)}
                        >
                          <X size={13} />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <div className="eden-card p-1.5 text-center">
                          <div style={{ color: 'var(--ink-tertiary)' }}>Velocidad</div>
                          <strong className="font-mono-num">{selectedVehicle.speedKmh.toFixed(0)} km/h</strong>
                        </div>
                        <div className="eden-card p-1.5 text-center">
                          <div style={{ color: 'var(--ink-tertiary)' }}>Señal</div>
                          <strong className="font-mono-num">{formatAgeSeconds(selectedVehicle.recordedAt)}</strong>
                        </div>
                        <div className="eden-card p-1.5 text-center">
                          <div style={{ color: 'var(--ink-tertiary)' }}>Desvío</div>
                          <strong className="font-mono-num">{Math.round(selectedVehicle.offRouteDistanceM)} m</strong>
                        </div>
                      </div>

                      {selectedVehicle.upcomingStops.slice(0, 2).map((st) => (
                        <div key={st.stopId} className="flex items-center justify-between text-[11.5px]">
                          <span className="truncate">{st.stopName}</span>
                          <span className="font-mono-num font-bold" style={{ color: 'var(--accent-eden-ink)' }}>
                            {Math.max(1, Math.round(st.etaSeconds / 60))} min
                          </span>
                        </div>
                      ))}

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          className="eden-btn-secondary flex items-center justify-center gap-1 text-xs"
                          onClick={() => handleLoadReplay(selectedVehicle)}
                        >
                          <ClockCounterClockwise size={14} />
                          Estela GPS
                        </button>
                        <button
                          type="button"
                          className="eden-btn-primary text-xs"
                          onClick={() => {
                            setFollowSelectedVehicle(true);
                            setFocusTarget({
                              id: `veh-${selectedVehicle.vehicleId}-${Date.now()}`,
                              label: selectedVehicle.economicNumber,
                              level: 'MUNICIPALITY',
                              center: [selectedVehicle.snappedLongitude, selectedVehicle.snappedLatitude],
                              zoom: 15.8,
                            });
                          }}
                        >
                          Seguir 3D
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex max-h-[48vh] flex-col gap-1.5 overflow-y-auto pr-0.5">
                    {visibleFleetUnits.map((v) => {
                      const isSel = v.vehicleId === selectedVehicleId;
                      return (
                        <button
                          key={v.vehicleId}
                          type="button"
                          onClick={() => {
                            setSelectedVehicleId(v.vehicleId);
                            setFocusTarget({
                              id: `focus-${v.vehicleId}-${Date.now()}`,
                              label: v.economicNumber,
                              level: 'MUNICIPALITY',
                              center: [v.snappedLongitude, v.snappedLatitude],
                              zoom: 14.8,
                            });
                          }}
                          className="eden-card flex cursor-pointer items-center justify-between gap-2 p-2 text-left transition-colors"
                          style={{
                            borderColor: isSel
                              ? 'var(--glass-border-active)'
                              : v.isOffRoute
                                ? 'var(--status-critical)'
                                : 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <VehicleStudioRender
                              kind={resolveFleetVisualKind(v.vehicleType, v.mode)}
                              accentHex={`#${v.routeColorHex}`}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="rounded px-1.5 py-0.5 font-mono-num text-[10.5px] font-bold text-white"
                                  style={{ backgroundColor: `#${v.routeColorHex}` }}
                                >
                                  {v.routeCode}
                                </span>
                                <span className="font-mono-num text-xs font-bold">{v.economicNumber}</span>
                              </div>
                              <div className="truncate text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                                {v.nextStopName ?? v.headsign}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <div className="flex items-center justify-end gap-1.5 font-mono-num text-xs font-bold">
                              <span
                                className={
                                  v.signalFreshness === 'LIVE'
                                    ? 'status-dot status-dot-ok'
                                    : v.signalFreshness === 'SIGNAL_DELAYED'
                                      ? 'status-dot status-dot-warn'
                                      : 'status-dot status-dot-critical'
                                }
                              />
                              {v.speedKmh.toFixed(0)} km/h
                            </div>
                            <div className="font-mono-num text-[10.5px]" style={{ color: 'var(--ink-tertiary)' }}>
                              {formatAgeSeconds(v.recordedAt)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MÓDULO 2: LÍNEAS OSRM Y TRAZADOR */}
              {activeModule === 'routes' && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="m-0 text-sm font-extrabold">Líneas OSRM ({filteredRoutes.length})</h2>
                    {policy?.canCreateRoutes && (
                      <button
                        type="button"
                        className={routeBuilderActive ? 'eden-btn-danger text-xs' : 'eden-btn-primary flex items-center gap-1 text-xs'}
                        onClick={() => {
                          setRouteBuilderActive((a) => !a);
                          setDraftStops([]);
                        }}
                      >
                        <Plus size={14} />
                        {routeBuilderActive ? 'Cerrar' : 'Trazar'}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      className={selectedDirection === 0 ? 'eden-btn-primary text-xs' : 'eden-btn-secondary text-xs'}
                      onClick={() => setSelectedDirection(0)}
                    >
                      Ida
                    </button>
                    <button
                      type="button"
                      className={selectedDirection === 1 ? 'eden-btn-primary text-xs' : 'eden-btn-secondary text-xs'}
                      onClick={() => setSelectedDirection(1)}
                    >
                      Vuelta
                    </button>
                  </div>

                  {routeBuilderActive && (
                    <div
                      className="eden-card flex flex-col gap-2 p-2.5"
                      style={{ borderColor: 'var(--glass-border-active)' }}
                    >
                      <div className="text-xs font-bold" style={{ color: 'var(--accent-eden-ink)' }}>
                        Toque el mapa · {draftStops.length} paradas
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          className="eden-input text-xs"
                          placeholder="Código"
                          value={newRouteCode}
                          onChange={(e) => setNewRouteCode(e.target.value)}
                        />
                        <input
                          className="eden-input text-xs"
                          placeholder="Color Hex"
                          value={newRouteColor}
                          onChange={(e) => setNewRouteColor(e.target.value)}
                        />
                        <input
                          className="eden-input col-span-2 text-xs"
                          placeholder="Nombre de línea"
                          value={newRouteShort}
                          onChange={(e) => setNewRouteShort(e.target.value)}
                        />
                        <input
                          className="eden-input text-xs"
                          placeholder="Origen"
                          value={newRouteOrigin}
                          onChange={(e) => setNewRouteOrigin(e.target.value)}
                        />
                        <input
                          className="eden-input text-xs"
                          placeholder="Destino"
                          value={newRouteDest}
                          onChange={(e) => setNewRouteDest(e.target.value)}
                        />
                        <select
                          className="eden-input text-xs"
                          value={newRouteMode}
                          onChange={(e) => setNewRouteMode(e.target.value as TransitMode)}
                        >
                          <option value="CORREDOR_METROPOLITANO">Camión Corredor</option>
                          <option value="BRT_MEXIBUS">Mexibús BRT</option>
                          <option value="AUTOBUS_CONCESIONADO">Camión</option>
                          <option value="MICROBUS_CONCESIONADO">Microbús</option>
                          <option value="COMBI_ALIMENTADORA">Combi</option>
                          <option value="RUTA_INTERMUNICIPAL">Intermunicipal</option>
                        </select>
                        <input
                          type="number"
                          className="eden-input text-xs"
                          placeholder="Tarifa MXN"
                          value={newRouteFare}
                          onChange={(e) => setNewRouteFare(Number(e.target.value))}
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          className="eden-btn-primary flex-1 text-xs"
                          onClick={handlePublishNewRoute}
                        >
                          Publicar OSRM
                        </button>
                        <button
                          type="button"
                          className="eden-btn-secondary text-xs"
                          onClick={() => setDraftStops([])}
                        >
                          Limpiar
                        </button>
                      </div>
                    </div>
                  )}

                  <input
                    type="search"
                    className="eden-input text-xs"
                    placeholder="Buscar línea o terminal..."
                    value={routeSearch}
                    onChange={(e) => setRouteSearch(e.target.value)}
                  />

                  <div className="flex max-h-[54vh] flex-col gap-1.5 overflow-y-auto pr-0.5">
                    {filteredRoutes.map((r) => {
                      const isSel = r.id === selectedRouteId;
                      const variant =
                        r.variants.find((v) => v.directionId === selectedDirection) ?? r.variants[0]!;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSelectedRouteId(isSel ? null : r.id);
                            const mid =
                              variant.coordinates[Math.floor(variant.coordinates.length / 2)] ??
                              [-99.65, 19.29];
                            setFocusTarget({
                              id: `route-${r.id}-${Date.now()}`,
                              label: r.shortName,
                              level: 'MUNICIPALITY',
                              center: [mid[0], mid[1]],
                              zoom: 12.2,
                            });
                          }}
                          className="eden-card flex cursor-pointer items-center justify-between gap-2 p-2.5 text-left"
                          style={{
                            borderColor: isSel ? `#${r.colorHex}` : 'var(--border-subtle)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="rounded px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-white"
                                style={{ backgroundColor: `#${r.colorHex}` }}
                              >
                                {r.code}
                              </span>
                              <span className="truncate text-xs font-bold">{r.shortName}</span>
                            </div>
                            <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                              {variant.stops.length} paradas · {(variant.totalLengthM / 1000).toFixed(1)} km
                            </div>
                          </div>
                          <span className="shrink-0 font-mono-num text-xs font-bold">
                            ${r.fareMxn.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MÓDULO 3: FLOTA ERP CON PESTAÑAS BENTO */}
              {activeModule === 'erp' && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="m-0 text-sm font-extrabold">Flota ERP</h2>
                    {erpBi && (
                      <button
                        type="button"
                        className="eden-btn-secondary flex items-center gap-1 min-h-[30px] px-2.5 py-1 text-xs"
                        onClick={handleExportErpCsv}
                      >
                        <DownloadSimple size={13} />
                        CSV
                      </button>
                    )}
                  </div>

                  {erpBi && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="eden-card p-2">
                        <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>Unidades</div>
                        <div className="font-display-hero text-[24px]">{erpBi.totalUnits}</div>
                      </div>
                      <div className="eden-card p-2">
                        <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>Disponibles</div>
                        <div className="font-display-hero text-[24px]">{erpBi.fleetAvailabilityPct}%</div>
                      </div>
                      <div className="eden-card p-2">
                        <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>Corredor</div>
                        <div className="font-display-hero text-[24px]" style={{ color: 'var(--accent-eden-ink)' }}>
                          {erpBi.corridorAdherencePct}%
                        </div>
                      </div>
                    </div>
                  )}

                  <div role="tablist" aria-label="Secciones ERP" className="glass-tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={erpTab === 'units'}
                      onClick={() => setErpTab('units')}
                      className="glass-tab"
                    >
                      Padrón ({vehicles.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={erpTab === 'docs'}
                      onClick={() => setErpTab('docs')}
                      className="glass-tab"
                    >
                      Pólizas ({complianceDocs.length})
                    </button>
                    {(user?.role === 'ConcessionaireAdmin' || user?.role === 'FleetSupervisor') && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={erpTab === 'workshop'}
                        onClick={() => setErpTab('workshop')}
                        className="glass-tab"
                      >
                        Taller ({maintenanceOrders.length})
                      </button>
                    )}
                    {user?.role !== 'MunicipalAuthority' && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={erpTab === 'settlements'}
                        onClick={() => setErpTab('settlements')}
                        className="glass-tab"
                      >
                        Liquidaciones
                      </button>
                    )}
                  </div>

                  {erpTab === 'units' && (
                    <div className="flex flex-col gap-2">
                      {(user?.role === 'ConcessionaireAdmin' || user?.role === 'StateAuthority') && (
                        <div className="eden-card flex flex-col gap-1.5 p-2.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              className="eden-input text-xs"
                              placeholder="Económico"
                              value={newVehEcon}
                              onChange={(e) => setNewVehEcon(e.target.value)}
                            />
                            <input
                              className="eden-input text-xs"
                              placeholder="Placa"
                              value={newVehPlate}
                              onChange={(e) => setNewVehPlate(e.target.value)}
                            />
                            <select
                              className="eden-input text-xs"
                              value={newVehType}
                              onChange={(e) => setNewVehType(e.target.value as VehicleType)}
                            >
                              <option value="BUS_STANDARD">Camión Urbano</option>
                              <option value="BUS_ELECTRIC">Camión Eléctrico</option>
                              <option value="MICROBUS">Microbús</option>
                              <option value="COMBI_CONCESIONADA">Combi</option>
                              <option value="BRT_ARTICULATED">Mexibús BRT</option>
                              <option value="TROLEBUS_12M">Trolebús</option>
                            </select>
                            <input
                              type="number"
                              className="eden-input text-xs"
                              placeholder="Plazas"
                              value={newVehCap}
                              onChange={(e) => setNewVehCap(Number(e.target.value))}
                            />
                          </div>
                          <button type="button" className="eden-btn-primary text-xs" onClick={handleRegisterVehicle}>
                            Registrar Unidad
                          </button>
                        </div>
                      )}

                      <div className="flex max-h-[42vh] flex-col gap-1.5 overflow-y-auto">
                        {operators.map((op) => (
                          <div key={op.id} className="eden-card flex items-center justify-between p-2 text-xs">
                            <div>
                              <div className="font-semibold">{op.fullName}</div>
                              <div className="font-mono-num text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                                {op.badgeCode}
                              </div>
                            </div>
                            <span className="eden-badge" style={{ backgroundColor: 'var(--accent-eden-tint)', color: 'var(--accent-eden-ink)' }}>
                              {humanizeOperatorStatus(op.status)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {erpTab === 'docs' && (
                    <div className="flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto">
                      {complianceDocs.map((doc) => (
                        <div key={doc.id} className="eden-card flex items-center justify-between p-2.5 text-xs">
                          <div className="min-w-0">
                            <div className="truncate font-semibold">{doc.entityLabel}</div>
                            <div className="truncate text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                              {humanizeDocType(doc.docType)}
                            </div>
                          </div>
                          <span
                            className="eden-badge font-mono-num"
                            style={{
                              backgroundColor:
                                doc.complianceStatus === 'VALID'
                                  ? 'var(--status-ok-tint)'
                                  : doc.complianceStatus === 'EXPIRING_SOON'
                                    ? 'var(--status-warning-tint)'
                                    : 'var(--status-critical-tint)',
                              color:
                                doc.complianceStatus === 'VALID'
                                  ? 'var(--accent-eden-ink)'
                                  : doc.complianceStatus === 'EXPIRING_SOON'
                                    ? 'var(--status-warning-ink)'
                                    : 'var(--status-critical-ink)',
                            }}
                          >
                            {humanizeDocCompliance(doc.complianceStatus)} · {doc.daysUntilExpiry}d
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {erpTab === 'workshop' && (
                    <div className="flex flex-col gap-2">
                      <div className="eden-card flex flex-col gap-1.5 p-2.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            className="eden-input text-xs"
                            value={mntVehicleId}
                            onChange={(e) => setMntVehicleId(e.target.value)}
                          >
                            {vehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.economicNumber}
                              </option>
                            ))}
                          </select>
                          <select
                            className="eden-input text-xs"
                            value={mntType}
                            onChange={(e) =>
                              setMntType(
                                e.target.value as
                                  | 'PREVENTIVE'
                                  | 'BRAKES_TIRES'
                                  | 'ELECTRICAL_AVL'
                                  | 'CORRECTIVE',
                              )
                            }
                          >
                            <option value="PREVENTIVE">Preventivo</option>
                            <option value="BRAKES_TIRES">Frenos</option>
                            <option value="ELECTRICAL_AVL">Eléctrico / GPS</option>
                            <option value="CORRECTIVE">Correctivo</option>
                          </select>
                          <input
                            className="eden-input col-span-2 text-xs"
                            placeholder="Servicio a realizar"
                            value={mntDesc}
                            onChange={(e) => setMntDesc(e.target.value)}
                          />
                          <input
                            type="number"
                            className="eden-input text-xs"
                            placeholder="Km"
                            value={mntOdometer}
                            onChange={(e) => setMntOdometer(Number(e.target.value))}
                          />
                          <input
                            type="number"
                            className="eden-input text-xs"
                            placeholder="MXN"
                            value={mntCost}
                            onChange={(e) => setMntCost(Number(e.target.value))}
                          />
                        </div>
                        <button type="button" className="eden-btn-primary text-xs" onClick={handleCreateMaintenanceOrder}>
                          Agendar Taller
                        </button>
                      </div>

                        <div className="flex max-h-[34vh] flex-col gap-1.5 overflow-y-auto">
                          {maintenanceOrders.map((o) => (
                            <div key={o.id} className="eden-card flex items-center justify-between p-2 text-xs">
                              <div className="min-w-0">
                                <strong>{o.economicNumber}</strong> · {humanizeMaintenanceType(o.maintenanceType)}
                              </div>
                              <span className="font-mono-num font-bold">${o.costMxn}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {erpTab === 'settlements' && user?.role !== 'MunicipalAuthority' && (
                    <div className="flex max-h-[54vh] flex-col gap-2 overflow-y-auto">
                      {settlementPreview && (
                        <div className="eden-card flex flex-col gap-2 p-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold">Corte diario · {settlementPreview.periodDate}</span>
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: 'var(--accent-eden-tint)',
                                color: 'var(--accent-eden-ink)',
                              }}
                            >
                              <span className="status-dot status-dot-ok" />
                              {settlementPreview.doubleEntryBalanced ? 'Partida doble cuadrada' : 'Por conciliar'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                            <div className="rounded-lg bg-white/5 p-2">
                              <div style={{ color: 'var(--ink-secondary)' }}>Bruto QR/NFC</div>
                              <div className="font-mono-num text-sm font-bold">
                                ${(settlementPreview.grossFaresMinorMxn / 100).toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg bg-white/5 p-2">
                              <div style={{ color: 'var(--ink-secondary)' }}>Reembolsos</div>
                              <div className="font-mono-num text-sm font-bold">
                                -${(settlementPreview.refundsMinorMxn / 100).toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg bg-white/5 p-2">
                              <div style={{ color: 'var(--ink-secondary)' }}>Comisión PSP 1.85%</div>
                              <div className="font-mono-num font-semibold">
                                -${(settlementPreview.pspClearingFeeMinorMxn / 100).toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg bg-white/5 p-2">
                              <div style={{ color: 'var(--ink-secondary)' }}>Reserva 0.65%</div>
                              <div className="font-mono-num font-semibold">
                                -${(settlementPreview.platformTechReserveMinorMxn / 100).toFixed(2)}
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center justify-between rounded-xl px-3 py-2"
                            style={{ backgroundColor: 'var(--accent-eden-tint)' }}
                          >
                            <span className="font-bold">Neto SPEI</span>
                            <span className="font-display-hero text-[22px]" style={{ color: 'var(--accent-eden-ink)' }}>
                              ${(settlementPreview.netPayableMinorMxn / 100).toFixed(2)} MXN
                            </span>
                          </div>

                          {(user?.role === 'ConcessionaireAdmin' || user?.role === 'StateAuthority') && (
                            <div className="flex gap-1.5">
                              <input
                                aria-label="CLABE destino enmascarada"
                                className="eden-input flex-1 font-mono-num text-xs"
                                placeholder="012180******9842"
                                value={settlementClabe}
                                onChange={(e) => setSettlementClabe(e.target.value)}
                              />
                              <button
                                type="button"
                                disabled={settlementBusy || settlementPreview.eligibleTransactionsCount === 0}
                                className="eden-btn-primary px-3 text-xs"
                                onClick={async () => {
                                  if (!token || !user) return;
                                  setSettlementBusy(true);
                                  setErrorBanner(null);
                                  try {
                                    const res = await apiFetch<{ settlement: ConcessionaireSettlementRecord }>(
                                      '/api/v1/erp/settlements/cutoff',
                                      {
                                        method: 'POST',
                                        body: JSON.stringify({
                                          idempotencyKey: `ui-cutoff-${Date.now()}`,
                                          destinationClabeMasked: settlementClabe.trim() || '012180******9842',
                                        }),
                                      },
                                    );
                                    setStatusNotice(
                                      `Corte ${res.settlement.folio} ejecutado (${res.settlement.speiTrackingKey}).`,
                                    );
                                    const [prevRes, listRes] = await Promise.all([
                                      apiFetch<{ preview: ErpSettlementPreview }>('/api/v1/erp/settlements/preview'),
                                      apiFetch<{ settlements: ConcessionaireSettlementRecord[] }>('/api/v1/erp/settlements'),
                                    ]);
                                    setSettlementPreview(prevRes.preview);
                                    setSettlements(listRes.settlements);
                                  } catch (err) {
                                    setErrorBanner(err instanceof Error ? err.message : 'Sin pasajes elegibles para corte');
                                  } finally {
                                    setSettlementBusy(false);
                                  }
                                }}
                              >
                                {settlementBusy ? 'Cerrando...' : 'Cerrar corte'}
                              </button>
                            </div>
                          )}

                          {(settlementPreview.routeBreakdown ?? []).length > 0 && (
                            <div className="flex flex-col gap-1 border-t border-white/10 pt-1.5">
                              {(settlementPreview.routeBreakdown ?? []).map((rb) => (
                                <div key={rb.routeCode} className="flex items-center justify-between text-[11px]">
                                  <span className="font-mono-num font-bold">{rb.routeCode}</span>
                                  <span>{rb.qrTripsCount} QR · {rb.nfcTripsCount} NFC</span>
                                  <span className="font-mono-num">${(rb.grossMinorMxn / 100).toFixed(2)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {settlements.map((st) => (
                        <div key={st.id} className="eden-card flex items-center justify-between gap-2 p-2.5 text-xs">
                          <div className="min-w-0">
                            <div className="font-mono-num font-bold">{st.folio}</div>
                            <div className="truncate text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                              {humanizeLedgerTxType('CONCESSIONAIRE_SETTLEMENT_PAYOUT')} · ${(st.netPayableMinorMxn / 100).toFixed(2)} MXN
                            </div>
                          </div>
                          <button
                            type="button"
                            className="eden-btn-secondary flex items-center gap-1 px-2 py-1 text-[10.5px]"
                            onClick={() => {
                              const blob = new Blob([JSON.stringify(st, null, 2)], { type: 'application/json' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `${st.folio}.json`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                          >
                            <DownloadSimple size={12} />
                            Acta
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* MÓDULO 4: OBSERVATORIO GUBERNAMENTAL CON PESTAÑAS BENTO */}
              {activeModule === 'government' && municipalReport && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="m-0 text-sm font-extrabold">Observatorio Urbano</h2>
                    <button
                      type="button"
                      className={showHeatmap ? 'eden-btn-primary flex items-center gap-1 min-h-[30px] px-2.5 py-1 text-xs' : 'eden-btn-secondary flex items-center gap-1 min-h-[30px] px-2.5 py-1 text-xs'}
                      onClick={() => setShowHeatmap((h) => !h)}
                    >
                      <Flame size={13} />
                      Calor
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="eden-card p-2">
                      <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>Activas</div>
                      <div className="font-display-hero text-[24px]">{municipalReport.totalActiveUnits}</div>
                    </div>
                    <div className="eden-card p-2">
                      <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>Corredor</div>
                      <div className="font-display-hero text-[24px]" style={{ color: 'var(--accent-eden-ink)' }}>
                        {municipalReport.corridorCompliancePct}%
                      </div>
                    </div>
                    <div className="eden-card p-2">
                      <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>Espera</div>
                      <div className="font-display-hero text-[24px]">~{municipalReport.estimatedNetworkWaitMin}m</div>
                    </div>
                  </div>

                  <details className="eden-card px-2.5 py-2 text-[11px]">
                    <summary className="flex cursor-pointer items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5">
                        <span className="status-dot status-dot-info" />
                        Metodología GPS verificada
                      </span>
                      <span className="font-mono-num" style={{ color: 'var(--accent-eden-ink)' }}>
                        {humanizeConfidenceLevel(municipalReport.methodologyDisclosure.confidenceLevel)}
                      </span>
                    </summary>
                    <div className="mt-1.5 leading-snug" style={{ color: 'var(--ink-secondary)' }}>
                      {municipalReport.methodologyDisclosure.dataSource}. {municipalReport.methodologyDisclosure.limitations}
                    </div>
                  </details>

                  <div role="tablist" aria-label="Observatorio" className="glass-tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={govTab === 'zones'}
                      onClick={() => setGovTab('zones')}
                      className="glass-tab"
                    >
                      Cobertura
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={govTab === 'query'}
                      onClick={() => setGovTab('query')}
                      className="glass-tab"
                    >
                      Consulta
                    </button>
                  </div>

                  {govTab === 'zones' ? (
                    <div className="flex max-h-[44vh] flex-col gap-1.5 overflow-y-auto">
                      {municipalReport.underservedZones.slice(0, 10).map((z) => (
                        <button
                          key={z.municipalitySlug}
                          type="button"
                          onClick={() => handleFocusMunicipality(z.municipalitySlug)}
                          className="eden-card flex cursor-pointer items-center justify-between p-2.5 text-left text-xs"
                        >
                          <span className="font-semibold">{z.municipalityName}</span>
                          <span
                            className="eden-badge font-mono-num"
                            style={{
                              backgroundColor:
                                z.coverageClassification === 'UNDERSERVED_PRIORITY'
                                  ? 'var(--status-critical-tint)'
                                  : z.coverageClassification === 'MODERATE_COVERAGE'
                                    ? 'var(--status-warning-tint)'
                                    : 'var(--status-ok-tint)',
                              color:
                                z.coverageClassification === 'UNDERSERVED_PRIORITY'
                                  ? 'var(--status-critical-ink)'
                                  : z.coverageClassification === 'MODERATE_COVERAGE'
                                    ? 'var(--status-warning-ink)'
                                    : 'var(--accent-eden-ink)',
                            }}
                          >
                            ~{z.estimatedAvgWaitMin}m · {z.activeRoutesCount} líneas
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-1.5">
                        <input
                          className="eden-input flex-1 text-xs"
                          value={assistantQuestion}
                          onChange={(e) => setAssistantQuestion(e.target.value)}
                          placeholder="Pregunta territorial..."
                        />
                        <button
                          type="button"
                          className="eden-btn-primary text-xs"
                          onClick={handleAskMunicipalAssistant}
                        >
                          Consultar
                        </button>
                      </div>
                      {assistantReply && (
                        <div className="eden-card p-2.5 text-xs leading-snug">
                          <div>{assistantReply.answer}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* MÓDULO 5: SOS Y TRUST & SAFETY CON PESTAÑAS BENTO */}
              {activeModule === 'safety' && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="m-0 text-sm font-extrabold">SOS y Debido Proceso</h2>
                    <span className="eden-badge" style={{ backgroundColor: 'var(--status-critical-tint)', color: 'var(--status-critical-ink)' }}>
                      <EyeSlash size={12} /> Oculta al público
                    </span>
                  </div>

                  <div role="tablist" aria-label="Seguridad" className="glass-tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={safetyTab === 'sos'}
                      onClick={() => setSafetyTab('sos')}
                      className="glass-tab"
                    >
                      SOS ({sosAlerts.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={safetyTab === 'trust'}
                      onClick={() => setSafetyTab('trust')}
                      className="glass-tab"
                    >
                      Casos ({trustCases.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={safetyTab === 'advisories'}
                      onClick={() => setSafetyTab('advisories')}
                      className="glass-tab"
                    >
                      Avisos ({incidents.length})
                    </button>
                  </div>

                  {safetyTab === 'sos' && (
                    <div className="flex max-h-[52vh] flex-col gap-2 overflow-y-auto">
                      {sosAlerts.length === 0 ? (
                        <div className="eden-card p-3 text-center text-xs" style={{ color: 'var(--ink-secondary)' }}>
                          Sin alertas SOS activas.
                        </div>
                      ) : (
                        sosAlerts.map((sos) => (
                          <div key={sos.id} className="eden-card flex flex-col gap-1.5 p-2.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1.5 font-mono-num font-bold">
                                <span className="status-dot status-dot-critical" />
                                {sos.folio}
                              </span>
                              <span className="eden-badge font-mono-num" style={{ backgroundColor: 'var(--status-critical-tint)', color: 'var(--status-critical-ink)' }}>
                                {humanizeSosStatus(sos.status)}
                              </span>
                            </div>
                            <div className="text-[11.5px]">
                              {humanizeOriginRole(sos.originRole)} · {humanizeSosCategory(sos.category)}
                              {sos.economicNumber ? ` · ${sos.economicNumber}` : ''}
                            </div>
                            {sos.status !== 'RESOLVED' && (
                              <div className="grid grid-cols-3 gap-1">
                                <button
                                  type="button"
                                  className="eden-btn-secondary min-h-[30px] py-1 text-[11px]"
                                  onClick={() => handleUpdateSosStatus(sos.id, 'ACKNOWLEDGED')}
                                >
                                  Atender
                                </button>
                                <button
                                  type="button"
                                  className="eden-btn-secondary min-h-[30px] py-1 text-[11px]"
                                  onClick={() => handleUpdateSosStatus(sos.id, 'ESCALATED')}
                                >
                                  Escalar
                                </button>
                                <button
                                  type="button"
                                  className="eden-btn-primary min-h-[30px] py-1 text-[11px]"
                                  onClick={() => handleUpdateSosStatus(sos.id, 'RESOLVED')}
                                >
                                  Cerrar
                                </button>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {safetyTab === 'trust' && (
                    <div className="flex max-h-[52vh] flex-col gap-2 overflow-y-auto">
                      {trustCases.map((tc) => (
                        <div key={tc.id} className="eden-card flex flex-col gap-1.5 p-2.5 text-xs">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono-num font-bold">
                              {tc.folio} · {tc.routeCode}
                            </span>
                            <span className="eden-badge" style={{ backgroundColor: 'var(--accent-eden-tint)', color: 'var(--accent-eden-ink)' }}>
                              {TRUST_STATUS_LABELS[tc.status]}
                            </span>
                          </div>
                          <div className="text-[11.5px]">{tc.description}</div>
                          <div className="flex flex-wrap gap-1 text-[10px]">
                            <span className="eden-badge">{tc.reporterAnonymizedRef}</span>
                            <span className="eden-badge font-mono-num">Peso {tc.independentWitnessWeight}</span>
                            <span className="eden-badge" style={{ color: 'var(--accent-eden-ink)' }}>Sin sanción auto</span>
                          </div>
                          {tc.driverClarifications.length > 0 && (
                            <div className="eden-card p-1.5 text-[11px]">
                              <strong>Réplica:</strong> {tc.driverClarifications[tc.driverClarifications.length - 1]?.statement}
                            </div>
                          )}
                          {(user?.role === 'StateAuthority' ||
                            user?.role === 'ControlCenterOperator' ||
                            user?.role === 'ConcessionaireAdmin') &&
                            (reviewCaseId === tc.id ? (
                              <div className="flex flex-col gap-1.5">
                                <select
                                  className="eden-input text-xs"
                                  value={reviewStatus}
                                  onChange={(e) => setReviewStatus(e.target.value as TrustCaseStatus)}
                                >
                                  {Object.entries(TRUST_STATUS_LABELS).map(([k, lbl]) => (
                                    <option key={k} value={k}>
                                      {lbl}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  className="eden-input text-xs"
                                  value={reviewNotes}
                                  onChange={(e) => setReviewNotes(e.target.value)}
                                  placeholder="Dictamen humano..."
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    className="eden-btn-primary flex-1 text-xs"
                                    onClick={() => handleSubmitHumanTrustReview(tc.id)}
                                  >
                                    Firmar
                                  </button>
                                  <button
                                    type="button"
                                    className="eden-btn-secondary text-xs"
                                    onClick={() => setReviewCaseId(null)}
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="eden-btn-secondary min-h-[30px] py-1 text-[11px]"
                                onClick={() => setReviewCaseId(tc.id)}
                              >
                                Dictaminar
                              </button>
                            ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {safetyTab === 'advisories' && (
                    <div className="eden-card flex flex-col gap-2 p-2.5">
                      <input
                        className="eden-input text-xs"
                        placeholder="Título del aviso vial..."
                        value={newIncTitle}
                        onChange={(e) => setNewIncTitle(e.target.value)}
                      />
                      <input
                        className="eden-input text-xs"
                        placeholder="Detalle breve..."
                        value={newIncDesc}
                        onChange={(e) => setNewIncDesc(e.target.value)}
                      />
                      <label className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={newIncPublic}
                          onChange={(e) => setNewIncPublic(e.target.checked)}
                        />
                        Visible a pasajeros
                      </label>
                      <button type="button" className="eden-btn-primary text-xs" onClick={handleCreateOperationalIncident}>
                        Publicar Aviso
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* MÓDULO 6: CFDI 4.0, LIBRO MAYOR, BITÁCORA HUMANIZADA Y GTFS */}
              {activeModule === 'commercial' && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="m-0 text-sm font-extrabold">Fiscal, Pagos y Bitácora</h2>
                    {reconciliation && (
                      <span className="eden-badge" style={{ backgroundColor: 'var(--status-ok-tint)', color: 'var(--accent-eden-ink)' }}>
                        <span className="status-dot status-dot-ok" />
                        {reconciliation.balanced ? 'Balanceado' : 'Revisión'}
                      </span>
                    )}
                  </div>

                  <div role="tablist" aria-label="Fiscal y Auditoría" className="glass-tablist">
                    {(user?.role === 'StateAuthority' || user?.role === 'ConcessionaireAdmin') && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={commTab === 'cfdi'}
                        onClick={() => setCommTab('cfdi')}
                        className="glass-tab"
                      >
                        CFDI 4.0
                      </button>
                    )}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={commTab === 'audit'}
                      onClick={() => setCommTab('audit')}
                      className="glass-tab"
                    >
                      Bitácora
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={commTab === 'payments'}
                      onClick={() => setCommTab('payments')}
                      className="glass-tab"
                    >
                      Pagos
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={commTab === 'gtfs'}
                      onClick={() => setCommTab('gtfs')}
                      className="glass-tab"
                    >
                      GTFS
                    </button>
                  </div>

                  {commTab === 'cfdi' &&
                    (user?.role === 'StateAuthority' || user?.role === 'ConcessionaireAdmin') && (
                      <CfdiFiscalPanel
                        apiBase={API_BASE}
                        token={token}
                        organizationName={user?.organizationName ?? null}
                        inline
                        onNotify={(msg) => setStatusNotice(msg)}
                        onError={(msg) => setErrorBanner(msg)}
                      />
                    )}

                  {/* BITÁCORA DE EVENTOS 100% HUMANIZADA (CERO CÓDIGOS CRUDOS) */}
                  {commTab === 'audit' && (
                    <div className="flex flex-col gap-2">
                      <div className="eden-card flex items-center justify-between px-2.5 py-2 text-xs">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <span className={auditVerify?.valid !== false ? 'status-dot status-dot-ok' : 'status-dot status-dot-critical'} />
                          SHA-256 · {auditVerify?.checkedCount ?? auditEvents.length} bloques
                        </span>
                        <button
                          type="button"
                          className="eden-btn-secondary min-h-[28px] px-2.5 py-0.5 text-[11px]"
                          onClick={handleReverifyAuditChain}
                        >
                          Verificar
                        </button>
                      </div>

                      <div className="flex max-h-[46vh] flex-col gap-1.5 overflow-y-auto">
                        {auditEvents.slice(0, 12).map((ev) => {
                          const tone = auditActionTone(ev.actionCode);
                          const timeStr = new Date(ev.occurredAtUtc).toLocaleTimeString('es-MX', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          });
                          return (
                            <div
                              key={ev.eventId}
                              className="eden-card flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className={
                                    tone === 'critical'
                                      ? 'status-dot status-dot-critical'
                                      : tone === 'warn'
                                        ? 'status-dot status-dot-warn'
                                        : tone === 'ok'
                                          ? 'status-dot status-dot-ok'
                                          : 'status-dot status-dot-info'
                                  }
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-semibold">
                                    <span className="font-mono-num text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                                      #{ev.eventId}
                                    </span>{' '}
                                    {humanizeAuditAction(ev.actionCode)}
                                  </div>
                                  <div className="truncate text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                                    {humanizeUserRole(ev.actorRole)} · <span className="font-mono-num">{timeStr}</span>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                aria-label={`Copiar sello del evento ${ev.eventId}`}
                                title="Copiar sello SHA-256"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(ev.entryHash);
                                  setCopiedAuditId(ev.eventId);
                                  setTimeout(() => setCopiedAuditId(null), 1500);
                                }}
                                className="eden-btn-secondary flex min-h-[28px] items-center gap-1 px-2 py-0.5 font-mono-num text-[10.5px]"
                              >
                                {copiedAuditId === ev.eventId ? (
                                  <CheckCircle size={12} />
                                ) : (
                                  <Copy size={12} />
                                )}
                                {ev.entryHash.slice(0, 6)}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {commTab === 'payments' && (
                    <div className="flex max-h-[52vh] flex-col gap-2 overflow-y-auto">
                      {reconciliation && (
                        <div className="eden-card flex flex-col gap-1.5 p-2.5">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span>Libro Mayor ({reconciliation.entriesCount})</span>
                            <span className="font-mono-num" style={{ color: 'var(--accent-eden-ink)' }}>
                              {formatMxnFromMinor(reconciliation.totalVolumeMinorMxn)}
                            </span>
                          </div>
                          {reconciliation.entries.slice(0, 5).map((tx) => (
                            <div
                              key={tx.id}
                              className="flex items-center justify-between border-t pt-1.5 text-[11px]"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <div>
                                <div className="font-semibold">
                                  {humanizeLedgerTxType(tx.txType)} ·{' '}
                                  <span className="font-mono-num">{formatMxnFromMinor(tx.amountMinorMxn)}</span>
                                </div>
                                <div style={{ color: 'var(--ink-secondary)' }}>{humanizeLedgerStatus(tx.status)}</div>
                              </div>
                              {(tx.txType === 'TRANSIT_FARE_QR' || tx.txType === 'TRANSIT_FARE_NFC') &&
                                tx.status === 'SETTLED' && (
                                  <button
                                    type="button"
                                    className="eden-btn-secondary min-h-[26px] px-2 py-0.5 text-[10px]"
                                    onClick={() => handleRefundTransaction(tx.id)}
                                  >
                                    Reembolsar
                                  </button>
                                )}
                            </div>
                          ))}
                        </div>
                      )}

                      {(user?.role === 'StateAuthority' || user?.role === 'ConcessionaireAdmin') && (
                        <form
                          action="/api/v1/payments/psp/checkout-session"
                          method="POST"
                          className="eden-card flex flex-col gap-2 p-2.5 text-xs"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleCreatePspCheckout();
                          }}
                        >
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label="Pasarela PCI-DSS"
                              className="eden-input text-xs"
                              value={pspProvider}
                              onChange={(e) => setPspProvider(e.target.value as 'stripe' | 'conekta')}
                            >
                              <option value="stripe">Stripe</option>
                              <option value="conekta">Conekta SPEI</option>
                            </select>
                            <input
                              id="psp-amount-mxn"
                              name="amount_mxn"
                              type="text"
                              inputMode="numeric"
                              aria-label="Importe MXN"
                              className="eden-input font-mono-num text-xs"
                              value={pspAmountMxn}
                              onChange={(e) => setPspAmountMxn(Number(e.target.value.replace(/\D/g, '') || '0'))}
                              required
                            />
                          </div>
                          <button type="submit" className="eden-btn-primary text-xs">
                            Cobrar ${Number(pspAmountMxn || 0).toFixed(2)} MXN
                          </button>
                          {createdCheckoutSession && (
                            <div className="truncate font-mono-num text-[10.5px]" style={{ color: 'var(--accent-eden-ink)' }}>
                              {humanizeExecutionMode(createdCheckoutSession.executionMode)} · {createdCheckoutSession.sessionId}
                            </div>
                          )}
                        </form>
                      )}

                      {licenses.map((lic) => (
                        <div key={lic.organizationId} className="eden-card flex items-center justify-between p-2 text-xs">
                          <span className="truncate font-semibold">{lic.organizationName}</span>
                          <span className="font-mono-num text-[11px]">
                            {lic.registeredUnitsCount}/{lic.contractedUnitsLimit} · {humanizeSubscriptionStatus(lic.subscriptionStatus)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {commTab === 'gtfs' && (
                    <div className="flex flex-col gap-2">
                      {infraStatus && (
                        <div className="eden-card flex items-center justify-between p-2.5 text-xs">
                          <span>{humanizeRedisPubSubMode(infraStatus.redisPubSub?.mode ?? 'IN_MEMORY_FALLBACK')}</span>
                          <span className="eden-badge font-mono-num" style={{ backgroundColor: 'var(--accent-eden-tint)', color: 'var(--accent-eden-ink)' }}>
                            {humanizeStorageDriver(infraStatus.storageDriver)}
                          </span>
                        </div>
                      )}

                      <div className="eden-card flex flex-col gap-1.5 p-2.5">
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            className="eden-btn-secondary min-h-[32px] py-1 text-[11px]"
                            onClick={() => handleLoadGtfsRealtime('vehicle-positions')}
                          >
                            Posiciones
                          </button>
                          <button
                            type="button"
                            className="eden-btn-secondary min-h-[32px] py-1 text-[11px]"
                            onClick={() => handleLoadGtfsRealtime('trip-updates')}
                          >
                            Arribos
                          </button>
                          <button
                            type="button"
                            className="eden-btn-secondary min-h-[32px] py-1 text-[11px]"
                            onClick={() => handleLoadGtfsRealtime('service-alerts')}
                          >
                            Avisos
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1 text-center text-[10.5px]">
                          <a
                            href={`${API_BASE}/api/v1/gtfs/edomex/realtime/vehicle-positions.pb`}
                            className="eden-btn-secondary flex min-h-[30px] items-center justify-center py-0.5 font-mono-num no-underline"
                            download="vehicle-positions.pb"
                          >
                            .pb
                          </a>
                          <a
                            href={`${API_BASE}/api/v1/gtfs/edomex/realtime/trip-updates.pb`}
                            className="eden-btn-secondary flex min-h-[30px] items-center justify-center py-0.5 font-mono-num no-underline"
                            download="trip-updates.pb"
                          >
                            .pb
                          </a>
                          <a
                            href={`${API_BASE}/api/v1/gtfs/edomex/realtime/service-alerts.pb`}
                            className="eden-btn-secondary flex min-h-[30px] items-center justify-center py-0.5 font-mono-num no-underline"
                            download="service-alerts.pb"
                          >
                            .pb
                          </a>
                        </div>
                        {gtfsPreview && (
                          <pre className="m-0 max-h-36 overflow-auto rounded-xl bg-black/20 p-2 font-mono-num text-[10px]">
                            {gtfsPreview}
                          </pre>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </aside>
          )}

      {/* CÁPSULA FLOTANTE DE FILTRO 3D POR MODALIDAD + PERSPECTIVA 3D + SEGUIMIENTO (EN COLUMNA DERECHA SIN SOLAPE) */}
      <div className="pointer-events-none hidden min-w-0 flex-1 flex-col items-end sm:flex">
        <div className="eden-panel pointer-events-auto z-20 flex max-w-full flex-wrap items-center justify-end gap-1.5 rounded-[22px] px-3 py-1.5 text-xs">
          {(
            [
              { id: 'ALL', label: 'Toda la flota', kind: null },
              { id: 'MEXIBUS', label: 'Mexibús', kind: 'MEXIBUS' },
              { id: 'CAMION', label: 'Camiones', kind: 'CAMION' },
              { id: 'MICROBUS', label: 'Microbuses', kind: 'MICROBUS' },
              { id: 'COMBI', label: 'Combis', kind: 'COMBI' },
            ] as const
          ).map((pill) => {
            const active = fleetKindFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFleetKindFilter(pill.id)}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-eden)' : 'var(--surface-elevated)',
                  color: active ? '#ffffff' : 'var(--ink-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {pill.kind && <VehicleStudioRender kind={pill.kind} size="sm" />}
                {pill.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setPitch3d((p) => !p)}
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 font-mono-num text-[11px] font-bold whitespace-nowrap"
            style={{
              backgroundColor: pitch3d ? 'var(--accent-eden-tint)' : 'var(--surface-elevated)',
              color: pitch3d ? 'var(--accent-eden-ink)' : 'var(--ink-secondary)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <Cube size={14} weight={pitch3d ? 'fill' : 'regular'} />
            {pitch3d ? '3D Volumétrico' : 'Vista 2D'}
          </button>

          {selectedVehicle && (
            <button
              type="button"
              onClick={() => setFollowSelectedVehicle((f) => !f)}
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap"
              style={{
                backgroundColor: followSelectedVehicle
                  ? 'var(--accent-eden)'
                  : 'var(--surface-elevated)',
                color: followSelectedVehicle ? '#ffffff' : 'var(--accent-eden-ink)',
                border: '1px solid var(--accent-eden)',
              }}
            >
              <Compass size={14} weight={followSelectedVehicle ? 'fill' : 'regular'} />
              {followSelectedVehicle
                ? `Siguiendo ${FLEET_VISUAL_KIND_LABELS[resolveFleetVisualKind(selectedVehicle.vehicleType, selectedVehicle.mode)]} ${selectedVehicle.economicNumber}`
                : `Seguir ${selectedVehicle.economicNumber} a 60 FPS`}
            </button>
          )}
        </div>
      </div>
      </div>
      </div>

      {/* Leyenda Cartográfica Flotante de Vidrio Óptico */}
      <div className="eden-panel pointer-events-auto fixed right-16 bottom-4 z-10 hidden max-w-[calc(100%-16rem)] flex-wrap items-center gap-3 rounded-full px-4 py-2 text-xs lg:flex">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#14b89a' }} />
          En tiempo real (&lt;20s)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#f59e0b' }} />
          Señal con retraso
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#ef4444' }} />
          Fuera de derrotero
        </span>
        <span className="flex items-center gap-1.5" style={{ color: 'var(--ink-secondary)' }}>
          <MapPin size={13} /> Trazo vial OSRM Ida y Vuelta ({routes.length} líneas)
        </span>
      </div>

      {/* Tabla accesible sincronizada WCAG 2.1 AA (Alt+T) */}
      {showFleetTable && (
        <div
          role="dialog"
          aria-label="Tabla accesible sincronizada de unidades en tiempo real"
          className="eden-panel pointer-events-auto fixed inset-x-6 top-24 z-40 max-h-[65vh] overflow-auto rounded-[24px] p-4"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Pulse size={15} style={{ color: 'var(--accent-eden)' }} />
              Tabla Accesible de Flota Sincronizada (WCAG 2.1 AA · Alt+T)
            </div>
            <button
              type="button"
              className="eden-btn-secondary px-2.5 py-1 text-xs"
              onClick={() => setShowFleetTable(false)}
            >
              Cerrar
            </button>
          </div>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-strong)', color: 'var(--ink-secondary)' }}>
                <th className="py-1.5 pr-2">Económico</th>
                <th className="py-1.5 pr-2">Línea</th>
                <th className="py-1.5 pr-2">Velocidad</th>
                <th className="py-1.5 pr-2">Próxima Parada</th>
                <th className="py-1.5 pr-2">Desvío</th>
                <th className="py-1.5 pr-2">Frescura GPS</th>
              </tr>
            </thead>
            <tbody>
              {filteredLiveVehicles.map((v) => (
                <tr
                  key={v.vehicleId}
                  onClick={() => {
                    setSelectedVehicleId(v.vehicleId);
                    setShowFleetTable(false);
                  }}
                  className="cursor-pointer"
                  style={{ borderBottom: '1px solid var(--border-subtle)' }}
                >
                  <td className="py-1.5 pr-2 font-mono-num font-bold">{v.economicNumber}</td>
                  <td className="py-1.5 pr-2">{v.routeCode}</td>
                  <td className="py-1.5 pr-2 font-mono-num">{v.speedKmh.toFixed(1)} km/h</td>
                  <td className="py-1.5 pr-2">{v.nextStopName ?? 'Terminal'}</td>
                  <td className="py-1.5 pr-2 font-mono-num">{Math.round(v.offRouteDistanceM)} m</td>
                  <td className="py-1.5 pr-2 font-mono-num">
                    {humanizeSignalFreshness(v.signalFreshness)} ({formatAgeSeconds(v.recordedAt)})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <MfaSecurityDialog
        isOpen={mfaDialogOpen}
        onClose={() => {
          setMfaDialogOpen(false);
          setPendingMfaChallenge(null);
        }}
        apiBase={API_BASE}
        token={token}
        user={user}
        mfaStatus={mfaStatus}
        pendingChallenge={pendingMfaChallenge}
        onChallengeCompleted={async (session) => {
          setPendingMfaChallenge(null);
          setToken(session.accessToken);
          setUser(session.user);
          setShowManualLogin(false);
          await loadScopedPlatformData(session.accessToken, session.user);
          setStatusNotice(`Sesión autenticada con segundo factor MFA (${session.user.username}).`);
        }}
        onStatusChanged={async () => {
          if (token) {
            const nextStatus = await apiFetch<MfaStatusSummary>(
              '/api/v1/auth/mfa/status',
              undefined,
              token,
            );
            setMfaStatus(nextStatus);
          }
        }}
      />

      {consoleSettingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ajustes rápidos de consola"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConsoleSettingsOpen(false);
          }}
        >
          <div className="eden-panel flex w-full max-w-[420px] flex-col gap-3 rounded-[26px] p-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="m-0 text-base font-extrabold">Ajustes Rápidos</h2>
                <p className="m-0 mt-0.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  Personaliza pantalla, lectura y avisos de la consola
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar ajustes rápidos"
                className="eden-btn-secondary flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
                onClick={() => setConsoleSettingsOpen(false)}
              >
                <X size={13} /> Listo
              </button>
            </div>

            <div className="eden-card flex flex-col gap-2 rounded-2xl p-3">
              <strong>Modo de color</strong>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['dark', 'Oscuro'],
                    ['light', 'Claro'],
                    ['auto', 'Automático'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setConsolePrefs((p) => ({ ...p, themePreference: id }))}
                    className={
                      consolePrefs.themePreference === id
                        ? 'eden-btn-primary rounded-xl py-2 text-xs font-bold'
                        : 'eden-btn-secondary rounded-xl py-2 text-xs font-bold'
                    }
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="eden-card flex flex-col gap-2 rounded-2xl p-3">
              <strong>Tamaño de las letras</strong>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['normal', 'Normal'],
                    ['large', 'Grande'],
                    ['xl', 'Muy grande'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setConsolePrefs((p) => ({ ...p, fontScale: id }))}
                    className={
                      consolePrefs.fontScale === id
                        ? 'eden-btn-primary rounded-xl py-2 text-xs font-bold'
                        : 'eden-btn-secondary rounded-xl py-2 text-xs font-bold'
                    }
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="eden-card flex flex-col gap-2 rounded-2xl p-3">
              <div className="flex items-center justify-between">
                <span>Voz para alertas de emergencia</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        window.speechSynthesis?.cancel();
                        const u = new SpeechSynthesisUtterance(
                          'Alerta de prueba: todos los servicios del sistema están listos.',
                        );
                        u.lang = 'es-MX';
                        window.speechSynthesis?.speak(u);
                      } catch {
                        // ignore
                      }
                    }}
                    className="eden-btn-secondary flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold"
                  >
                    <SpeakerHigh size={13} /> Probar voz
                  </button>
                  <input
                    type="checkbox"
                    checked={consolePrefs.voiceCriticalAlerts}
                    onChange={(e) =>
                      setConsolePrefs((p) => ({ ...p, voiceCriticalAlerts: e.target.checked }))
                    }
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Contraste reforzado</span>
                <input
                  type="checkbox"
                  checked={consolePrefs.highContrast}
                  onChange={(e) => setConsolePrefs((p) => ({ ...p, highContrast: e.target.checked }))}
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Ahorrar datos móviles</span>
                <input
                  type="checkbox"
                  checked={consolePrefs.lowDataMode}
                  onChange={(e) => setConsolePrefs((p) => ({ ...p, lowDataMode: e.target.checked }))}
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
