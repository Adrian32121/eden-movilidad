import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  Broadcast,
  BuildingOffice,
  Bus,
  CaretLeft,
  CaretRight,
  ChartBar,
  CheckCircle,
  ClockCounterClockwise,
  Compass,
  Cube,
  CurrencyCircleDollar,
  DownloadSimple,
  EyeSlash,
  FileText,
  Flame,
  Gavel,
  GitBranch,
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
  Sun,
  Table,
  UserSwitch,
  Warning,
  Wrench,
  X,
} from '@phosphor-icons/react';
import {
  type AuthenticatedUser,
  type CommercialSubscriptionPlan,
  type ComplianceDocumentRecord,
  type EdomexFleetVisualKind,
  type EdomexRegionCode,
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

  const navItems: Array<{
    id: ConsoleModuleId;
    label: string;
    short: string;
    icon: typeof Compass;
    badge?: number;
  }> = [
    { id: 'monitoring', label: 'Monitoreo en Vivo', short: 'Flota', icon: Broadcast },
    { id: 'routes', label: 'Rutas y Trazo Vial', short: 'Líneas', icon: Path },
    { id: 'erp', label: 'ERP Concesionario', short: 'ERP', icon: Wrench },
    { id: 'government', label: 'Gobierno e IA Urbana', short: 'Gobierno', icon: BuildingOffice },
    {
      id: 'safety',
      label: 'Centro SOS y Trust',
      short: 'SOS/Trust',
      icon: ShieldWarning,
      badge: openSosCount > 0 ? openSosCount : undefined,
    },
    { id: 'commercial', label: 'Comercial y SHA-256', short: 'SaaS/GTFS', icon: Scales },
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

      {/* CAPA FLOTANTE DE VIDRIO ÓPTICO (FLEX SHELL SIN COLISIÓN VERTICAL) */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col gap-2.5 p-3">
      {/* CÁPSULA SUPERIOR EJECUTIVA FLOTANTE DE VIDRIO ÓPTICO */}
      <header className="pointer-events-none z-30 flex shrink-0 flex-col gap-2">
        <div className="eden-panel pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 rounded-[22px] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl font-bold text-white shadow-sm"
                style={{ backgroundColor: 'var(--accent-eden)' }}
              >
                EM
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold tracking-tight">EDEN MOVILIDAD</span>
                  <span
                    className="eden-badge"
                    style={{
                      backgroundColor: 'var(--accent-eden-tint)',
                      color: 'var(--accent-eden-ink)',
                    }}
                  >
                    Edomex · {all125Names.length || 125} Municipios
                  </span>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  {policy?.domainBadgeLabel ?? 'Plataforma Estatal y ERP de Transporte'}
                </div>
              </div>
            </div>

            {/* Enfoque territorial por Macro-Región y Municipio */}
            <div className="hidden items-center gap-1.5 xl:flex">
              <select
                aria-label="Filtrar macro-región del Estado de México"
                className="eden-input text-xs"
                value={regionFilter}
                onChange={(e) => handleFocusRegion(e.target.value)}
              >
                <option value="ALL">Todo Edomex (6 Macro-Regiones)</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.regionCode}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Volar a municipio del Estado de México"
                className="eden-input text-xs"
                value={municipalitySearch}
                onChange={(e) => {
                  setMunicipalitySearch(e.target.value);
                  if (e.target.value) handleFocusMunicipality(e.target.value);
                }}
              >
                <option value="">Enfocar municipio ({municipalities.length} geocodificados)...</option>
                {municipalities.map((m) => (
                  <option key={m.id} value={m.slug}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Estado en tiempo real, cambio de rol RBAC/RLS y accesos a apps */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="eden-card flex items-center gap-2 rounded-full px-3 py-1.5 text-xs"
              title="Motor de telemetría no bloqueante y ahorro móvil por protocolo compacto"
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{
                  backgroundColor: wsConnected ? 'var(--status-ok)' : 'var(--status-warning)',
                }}
              />
              <span className="font-mono-num">
                {wsConnected ? 'En línea' : 'Reconectando'} · {liveVehicles.length} uds
              </span>
              {metrics && (
                <span className="hidden font-mono-num md:inline" style={{ color: 'var(--ink-secondary)' }}>
                  · {metrics.ingestedPointsTotal.toLocaleString()} pts ·{' '}
                  {(metrics.compactBytesSavedTotal / 1024).toFixed(1)} KB ahorrados
                </span>
              )}
            </div>

            {/* Selector de Rol humanizado para auditar separación estricta Concesionario vs. Municipio */}
            <div className="flex items-center gap-1">
              <UserSwitch size={16} style={{ color: 'var(--accent-eden)' }} />
              <select
                aria-label="Cambiar sesión activa para verificar aislamiento multi-empresa y municipal"
                className="eden-input text-xs font-medium"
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
                    {humanizeUserRole(p.role)} · {p.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="eden-btn-secondary px-2.5 py-1 text-xs"
                title="Autenticación manual con usuario y contraseña"
                aria-label="Abrir formulario de autenticación manual"
                onClick={() => setShowManualLogin((s) => !s)}
              >
                <SignIn size={15} />
              </button>
              <button
                type="button"
                className="eden-btn-secondary flex items-center gap-1 px-2.5 py-1 text-xs"
                title="Configurar o verificar autenticación multifactor (MFA TOTP)"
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
                <span className="hidden sm:inline">
                  {mfaStatus?.mfaEnabled ? 'MFA Activo' : 'MFA'}
                </span>
              </button>
            </div>

            <button
              type="button"
              className="eden-btn-secondary flex items-center gap-1 text-xs"
              onClick={() => setShowFleetTable((v) => !v)}
              title="Tabla accesible sincronizada con el mapa (Atajo Alt+T)"
            >
              <Table size={15} />
              <span className="hidden sm:inline">Alt+T</span>
            </button>

            <button
              type="button"
              className="eden-btn-secondary px-2.5 py-1 text-xs"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Alternar tema visual claro u oscuro"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <a
              href="http://localhost:5174"
              target="_blank"
              rel="noreferrer"
              className="eden-btn-secondary hidden items-center gap-1 text-xs no-underline lg:flex"
            >
              <NavigationArrow size={14} />
              App Conductor
            </a>
            <a
              href="http://localhost:5175"
              target="_blank"
              rel="noreferrer"
              className="eden-btn-primary hidden items-center gap-1 text-xs no-underline lg:flex"
            >
              <MapTrifold size={14} />
              App Ciudadana
            </a>
          </div>
        </div>

        {/* Formulario flotante de Login Manual */}
        {showManualLogin && (
          <div className="eden-panel pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2 text-xs">
            <form
              action="/api/v1/auth/login"
              method="POST"
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void performLogin(manualUser, manualPass);
              }}
            >
              <LockKey size={15} style={{ color: 'var(--accent-eden)' }} />
              <span className="font-semibold">Inicio de sesión Ed25519:</span>
              <label htmlFor="manual-login-user" className="font-medium">
                Usuario
              </label>
              <input
                id="manual-login-user"
                name="username"
                type="text"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="eden-input text-xs"
                value={manualUser}
                onChange={(e) => setManualUser(e.target.value)}
                required
              />
              <label htmlFor="manual-login-pass" className="font-medium">
                Contraseña
              </label>
              <input
                id="manual-login-pass"
                name="password"
                type="password"
                autoComplete="current-password"
                className="eden-input text-xs"
                value={manualPass}
                onChange={(e) => setManualPass(e.target.value)}
                required
              />
              <button type="submit" className="eden-btn-primary text-xs" disabled={authLoading}>
                Autenticar
              </button>
            </form>
            <button
              type="button"
              className="eden-btn-secondary px-2.5 py-1 text-xs"
              onClick={() => setShowManualLogin(false)}
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Avisos flotantes de estado o error */}
        {(errorBanner || statusNotice) && (
          <div
            className="eden-panel pointer-events-auto flex items-center justify-between rounded-2xl px-4 py-2 text-xs font-semibold"
            style={{
              borderColor: errorBanner ? 'var(--status-critical)' : 'var(--accent-eden)',
              color: errorBanner ? 'var(--status-critical-ink)' : 'var(--accent-eden-ink)',
            }}
          >
            <span>{errorBanner ?? statusNotice}</span>
            <button
              type="button"
              className="ml-4 cursor-pointer border-0 bg-transparent p-0.5"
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

      <div className="pointer-events-none relative flex min-h-0 flex-1 gap-2.5">
      {/* RIEL FLOTANTE IZQUIERDO DE MÓDULOS */}
      <nav
        aria-label="Módulos de la consola"
        className="eden-panel pointer-events-auto z-20 flex h-full w-15 shrink-0 flex-col items-center gap-1.5 rounded-[24px] py-3 md:w-50 md:items-stretch md:px-2.5"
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
                onClick={() => {
                  if (isActive) {
                    setDrawerOpen((o) => !o);
                  } else {
                    setActiveModule(item.id);
                    setDrawerOpen(true);
                  }
                }}
                className="relative flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: isActive ? 'var(--accent-eden-tint)' : 'transparent',
                  color: isActive ? 'var(--accent-eden-ink)' : 'var(--ink-secondary)',
                  border: isActive
                    ? '1px solid var(--accent-eden)'
                    : '1px solid transparent',
                }}
              >
                <Icon size={18} weight={isActive ? 'fill' : 'regular'} />
                <span className="hidden truncate md:inline">{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className="ml-auto rounded-full px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-white"
                    style={{ backgroundColor: 'var(--status-critical)' }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

        <button
          type="button"
          onClick={() => setDrawerOpen((o) => !o)}
          className="eden-btn-secondary mt-1 flex items-center justify-center gap-1.5 py-1.5 text-xs"
          title={drawerOpen ? 'Contraer panel operativo para despejar mapa 3D' : 'Mostrar panel operativo'}
        >
          {drawerOpen ? <CaretLeft size={14} /> : <CaretRight size={14} />}
          <span className="hidden md:inline">{drawerOpen ? 'Despejar Mapa' : 'Abrir Panel'}</span>
        </button>

        {/* Indicador explícito de frontera de privacidad LFPDPPP / LGPDPPSO */}
        {policy && (
          <div
            className="mt-auto hidden rounded-2xl p-2.5 text-[11px] leading-snug md:block"
            style={{
              backgroundColor: 'var(--surface-elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--ink-secondary)',
            }}
          >
            <div className="mb-1 flex items-center gap-1 font-semibold" style={{ color: 'var(--ink-primary)' }}>
              <ShieldCheck size={14} style={{ color: 'var(--accent-eden)' }} />
              Frontera de Datos
            </div>
            {policy.privacyNotice}
          </div>
        )}
      </nav>

      {/* PANEL OPERATIVO CONTEXTUAL FLOTANTE COLAPSABLE */}
      {drawerOpen && (
        <aside className="eden-panel pointer-events-auto z-20 flex h-full w-[calc(100vw-5.75rem)] max-w-[420px] shrink-0 flex-col overflow-y-auto rounded-[26px] p-4">
          {/* MÓDULO 1: MONITOREO EN VIVO */}
          {activeModule === 'monitoring' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="m-0 text-sm font-bold">Monitoreo Operativo en Vivo</h2>
                  <p className="m-0 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    Frescura GPS verificada al segundo · Unidades en SOS ocultas al público
                  </p>
                </div>
                <button
                  type="button"
                  className="eden-btn-secondary px-2 py-1 text-xs"
                  onClick={() => token && user && loadScopedPlatformData(token, user)}
                  title="Sincronizar estado"
                >
                  <ArrowsClockwise size={15} />
                </button>
              </div>

              {/* Resumen numérico Hero Outfit */}
              <div className="grid grid-cols-3 gap-2">
                <div className="eden-card p-3">
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Flota Activa
                  </div>
                  <div className="font-display-hero mt-1 text-[34px]">{filteredLiveVehicles.length}</div>
                </div>
                <div className="eden-card p-3">
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    En Corredor
                  </div>
                  <div className="font-display-hero mt-1 text-[34px]" style={{ color: 'var(--accent-eden-ink)' }}>
                    {filteredLiveVehicles.length > 0
                      ? Math.round(
                          (filteredLiveVehicles.filter((v) => !v.isOffRoute).length /
                            filteredLiveVehicles.length) *
                            100,
                        )
                      : 100}
                    <span className="text-base">%</span>
                  </div>
                </div>
                <div className="eden-card p-3">
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Líneas OSRM
                  </div>
                  <div className="font-display-hero mt-1 text-[34px]">{routes.length}</div>
                </div>
              </div>

              {selectedRouteId && (
                <div className="eden-card flex items-center justify-between px-2.5 py-1.5 text-xs">
                  <span>
                    Filtro de línea: <strong>{selectedRoute?.code}</strong>
                  </span>
                  <button
                    type="button"
                    className="eden-btn-secondary px-2 py-0.5 text-[11px]"
                    onClick={() => setSelectedRouteId(null)}
                  >
                    Mostrar todas
                  </button>
                </div>
              )}

              {replayLabel && (
                <div
                  className="eden-card flex items-center justify-between px-2.5 py-2 text-xs"
                  style={{ borderColor: 'var(--status-warning)' }}
                >
                  <span className="truncate">{replayLabel}</span>
                  <button
                    type="button"
                    className="eden-btn-secondary ml-2 px-2 py-0.5 text-[11px]"
                    onClick={() => {
                      setReplayCoords([]);
                      setReplayLabel(null);
                    }}
                  >
                    Limpiar
                  </button>
                </div>
              )}

              {/* Inspector detallado de unidad seleccionada */}
              {selectedVehicle && (
                <div
                  className="eden-card flex flex-col gap-2 p-3"
                  style={{ borderColor: 'var(--accent-eden)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <VehicleStudioRender
                        kind={resolveFleetVisualKind(selectedVehicle.vehicleType, selectedVehicle.mode)}
                        accentHex={`#${selectedVehicle.routeColorHex}`}
                        size="md"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="rounded px-1.5 py-0.5 font-mono-num text-xs font-bold text-white"
                            style={{ backgroundColor: `#${selectedVehicle.routeColorHex}` }}
                          >
                            {selectedVehicle.routeCode}
                          </span>
                          <span className="font-mono-num text-sm font-bold">
                            {selectedVehicle.economicNumber}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                          {FLEET_VISUAL_KIND_LABELS[resolveFleetVisualKind(selectedVehicle.vehicleType, selectedVehicle.mode)]} · {selectedVehicle.headsign}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="eden-btn-secondary px-1.5 py-0.5 text-xs"
                      onClick={() => setSelectedVehicleId(null)}
                    >
                      <X size={13} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <div className="rounded-xl bg-black/10 p-2">
                      <span style={{ color: 'var(--ink-secondary)' }}>Velocidad:</span>{' '}
                      <strong className="font-mono-num">{selectedVehicle.speedKmh.toFixed(1)} km/h</strong>
                    </div>
                    <div className="rounded-xl bg-black/10 p-2">
                      <span style={{ color: 'var(--ink-secondary)' }}>Último GPS:</span>{' '}
                      <strong className="font-mono-num">{formatAgeSeconds(selectedVehicle.recordedAt)}</strong>
                    </div>
                    <div className="rounded-xl bg-black/10 p-2">
                      <span style={{ color: 'var(--ink-secondary)' }}>Desvío vial:</span>{' '}
                      <strong
                        className="font-mono-num"
                        style={{
                          color: selectedVehicle.isOffRoute
                            ? 'var(--status-critical-ink)'
                            : 'var(--accent-eden-ink)',
                        }}
                      >
                        {Math.round(selectedVehicle.offRouteDistanceM)} m
                      </strong>
                    </div>
                    <div className="rounded-xl bg-black/10 p-2">
                      <span style={{ color: 'var(--ink-secondary)' }}>Origen GPS:</span>{' '}
                      <strong className="text-[11px]">
                        {humanizeTelemetrySource(selectedVehicle.sourceMode)}
                      </strong>
                    </div>
                  </div>

                  {/* Próximas paradas con ETA */}
                  {selectedVehicle.upcomingStops.length > 0 && (
                    <div className="mt-1">
                      <div className="mb-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                        Próximas estaciones (ETA dinámico EWMA):
                      </div>
                      <div className="flex flex-col gap-1">
                        {selectedVehicle.upcomingStops.slice(0, 3).map((st) => (
                          <div
                            key={st.stopId}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="truncate">{st.stopName}</span>
                            <span className="font-mono-num font-semibold">
                              {Math.max(1, Math.round(st.etaSeconds / 60))} min ({st.remainingDistanceM}m)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-1 flex gap-2">
                    <button
                      type="button"
                      className="eden-btn-secondary flex flex-1 items-center justify-center gap-1.5 text-xs"
                      onClick={() => handleLoadReplay(selectedVehicle)}
                    >
                      <ClockCounterClockwise size={15} />
                      Replay Forense GPS
                    </button>
                    <button
                      type="button"
                      className="eden-btn-secondary px-2.5 text-xs"
                      onClick={() =>
                        setFocusTarget({
                          id: `veh-${selectedVehicle.vehicleId}-${Date.now()}`,
                          label: selectedVehicle.economicNumber,
                          level: 'MUNICIPALITY',
                          center: [selectedVehicle.snappedLongitude, selectedVehicle.snappedLatitude],
                          zoom: 14.2,
                        })
                      }
                    >
                      Centrar
                    </button>
                  </div>
                </div>
              )}

              {/* Lista de unidades con indicador explícito de frescura */}
              <div className="flex flex-col gap-1.5">
                {filteredLiveVehicles.map((v) => {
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
                          zoom: 13.6,
                        });
                      }}
                      className="eden-card flex cursor-pointer flex-col gap-1 p-2.5 text-left transition-colors"
                      style={{
                        borderColor: isSel
                          ? 'var(--accent-eden)'
                          : v.isOffRoute
                            ? 'var(--status-critical)'
                            : 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <VehicleStudioRender
                            kind={resolveFleetVisualKind(v.vehicleType, v.mode)}
                            accentHex={`#${v.routeColorHex}`}
                            size="sm"
                          />
                          <span
                            className="rounded px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-white"
                            style={{ backgroundColor: `#${v.routeColorHex}` }}
                          >
                            {v.routeCode}
                          </span>
                          <span className="font-mono-num text-xs font-bold">{v.economicNumber}</span>
                        </div>
                        <span
                          className="eden-badge font-mono-num"
                          style={{
                            backgroundColor:
                              v.signalFreshness === 'LIVE'
                                ? 'var(--status-ok-tint)'
                                : v.signalFreshness === 'SIGNAL_DELAYED'
                                  ? 'var(--status-warning-tint)'
                                  : 'var(--status-critical-tint)',
                            color:
                              v.signalFreshness === 'LIVE'
                                ? 'var(--accent-eden-ink)'
                                : v.signalFreshness === 'SIGNAL_DELAYED'
                                  ? 'var(--status-warning-ink)'
                                  : 'var(--status-critical-ink)',
                          }}
                        >
                          {humanizeSignalFreshness(v.signalFreshness)} · {formatAgeSeconds(v.recordedAt)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        <span className="truncate">{v.nextStopName ? `Próx: ${v.nextStopName}` : v.headsign}</span>
                        <span className="font-mono-num">
                          {v.speedKmh.toFixed(0)} km/h · {humanizeTelemetrySource(v.sourceMode)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* MÓDULO 2: CATÁLOGO DE RUTAS Y CREADOR VIAL SOBRE CALLES OSM */}
          {activeModule === 'routes' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="m-0 text-sm font-bold">Catálogo Maestro de Líneas Edomex</h2>
                  <p className="m-0 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    Doble trazo estilo Google Maps sobre calles reales OpenStreetMap
                  </p>
                </div>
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
                    {routeBuilderActive ? 'Cancelar' : 'Nueva Ruta'}
                  </button>
                )}
              </div>

              {/* Selector de Sentido Ida / Vuelta */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  className={selectedDirection === 0 ? 'eden-btn-primary text-xs' : 'eden-btn-secondary text-xs'}
                  onClick={() => setSelectedDirection(0)}
                >
                  Sentido 0 · Ida
                </button>
                <button
                  type="button"
                  className={selectedDirection === 1 ? 'eden-btn-primary text-xs' : 'eden-btn-secondary text-xs'}
                  onClick={() => setSelectedDirection(1)}
                >
                  Sentido 1 · Vuelta
                </button>
              </div>

              {/* Creador interactivo clic-en-mapa */}
              {routeBuilderActive && (
                <div
                  className="eden-card flex flex-col gap-2 p-3"
                  style={{ borderColor: 'var(--accent-eden)' }}
                >
                  <div className="text-xs font-bold" style={{ color: 'var(--accent-eden-ink)' }}>
                    Trazador Vial OSRM · Haga clic sobre el mapa para colocar paradas ({draftStops.length})
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      className="eden-input text-xs"
                      placeholder="Código (ej. TOL-C09)"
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
                      placeholder="Nombre corto"
                      value={newRouteShort}
                      onChange={(e) => setNewRouteShort(e.target.value)}
                    />
                    <input
                      className="eden-input text-xs"
                      placeholder="Terminal Origen"
                      value={newRouteOrigin}
                      onChange={(e) => setNewRouteOrigin(e.target.value)}
                    />
                    <input
                      className="eden-input text-xs"
                      placeholder="Terminal Destino"
                      value={newRouteDest}
                      onChange={(e) => setNewRouteDest(e.target.value)}
                    />
                    <select
                      className="eden-input text-xs"
                      value={newRouteMode}
                      onChange={(e) => setNewRouteMode(e.target.value as TransitMode)}
                    >
                      <option value="CORREDOR_METROPOLITANO">Camión Corredor Metropolitano</option>
                      <option value="BRT_MEXIBUS">BRT Mexibús Articulado</option>
                      <option value="AUTOBUS_CONCESIONADO">Camión Concesionado</option>
                      <option value="MICROBUS_CONCESIONADO">Microbús Concesionado</option>
                      <option value="COMBI_ALIMENTADORA">Combi / Van Concesionada</option>
                      <option value="RUTA_INTERMUNICIPAL">Camión Intermunicipal</option>
                    </select>
                    <select
                      className="eden-input text-xs"
                      value={newRouteRegion}
                      onChange={(e) => setNewRouteRegion(e.target.value as EdomexRegionCode)}
                    >
                      <option value="VALLE_TOLUCA">Valle de Toluca</option>
                      <option value="ZMVM_ORIENTE">ZMVM Oriente</option>
                      <option value="ZMVM_NORPONIENTE">ZMVM Norponiente</option>
                      <option value="ZMVM_NORTE">ZMVM Norte / AIFA</option>
                      <option value="NORTE_ATLACOMULCO">Norte Atlacomulco</option>
                      <option value="SUR_VALLE_TEJUPILCO">Sur Valle Bravo / Tejupilco</option>
                    </select>
                    <input
                      type="number"
                      className="eden-input text-xs"
                      placeholder="Tarifa MXN"
                      value={newRouteFare}
                      onChange={(e) => setNewRouteFare(Number(e.target.value))}
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="eden-btn-primary flex-1 text-xs"
                      onClick={handlePublishNewRoute}
                    >
                      Ajustar a Calles OSM y Publicar
                    </button>
                    <button
                      type="button"
                      className="eden-btn-secondary text-xs"
                      onClick={() => setDraftStops([])}
                    >
                      Reiniciar puntos
                    </button>
                  </div>
                </div>
              )}

              <input
                className="eden-input text-xs"
                placeholder="Buscar línea, municipio, CETRAM o terminal..."
                value={routeSearch}
                onChange={(e) => setRouteSearch(e.target.value)}
              />

              <div className="flex flex-col gap-1.5">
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
                          zoom: 11.8,
                        });
                      }}
                      className="eden-card flex cursor-pointer flex-col gap-1 p-2.5 text-left"
                      style={{
                        borderColor: isSel ? `#${r.colorHex}` : 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="rounded px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-white"
                            style={{ backgroundColor: `#${r.colorHex}` }}
                          >
                            {r.code}
                          </span>
                          <span className="truncate text-xs font-bold">{r.shortName}</span>
                        </div>
                        <span className="font-mono-num text-xs font-semibold">
                          ${r.fareMxn.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        {variant.headsign}
                      </div>
                      <div className="flex items-center justify-between font-mono-num text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
                        <span>
                          {variant.stops.length} estaciones · {(variant.totalLengthM / 1000).toFixed(1)} km ·{' '}
                          {variant.coordinates.length} vértices OSM
                        </span>
                        <span>Cada {r.frequencyPeakMin}m</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* MÓDULO 3: ERP EMPRESARIAL DE CONCESIONARIOS (AISLADO POR TENANT) */}
          {activeModule === 'erp' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="m-0 text-sm font-bold">ERP Empresarial de Concesionario</h2>
                  <p className="m-0 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    {user?.organizationName ?? 'Supervisión de Concesiones'} · Privado ante Municipios
                  </p>
                </div>
                {erpBi && (
                  <button
                    type="button"
                    className="eden-btn-secondary flex items-center gap-1 text-xs"
                    onClick={handleExportErpCsv}
                  >
                    <DownloadSimple size={14} />
                    CSV BI
                  </button>
                )}
              </div>

              {erpBi && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="eden-card p-2">
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Flota Propia
                    </div>
                    <div className="font-mono-num text-base font-bold">{erpBi.totalUnits}</div>
                  </div>
                  <div className="eden-card p-2">
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Disponibilidad
                    </div>
                    <div className="font-mono-num text-base font-bold">
                      {erpBi.fleetAvailabilityPct}%
                    </div>
                  </div>
                  <div className="eden-card p-2">
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Adherencia
                    </div>
                    <div className="font-mono-num text-base font-bold" style={{ color: 'var(--accent-eden-ink)' }}>
                      {erpBi.corridorAdherencePct}%
                    </div>
                  </div>
                </div>
              )}

              {/* Alta de Vehículo con validación de límite de licencia SaaS */}
              {(user?.role === 'ConcessionaireAdmin' || user?.role === 'StateAuthority') && (
                <div className="eden-card flex flex-col gap-2 p-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Bus size={15} style={{ color: 'var(--accent-eden)' }} />
                    Registrar Unidad en Padrón ({vehicles.length} registradas)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      className="eden-input text-xs"
                      placeholder="No. Económico"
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
                      <option value="BUS_STANDARD">Camión Urbano Estándar</option>
                      <option value="BUS_ELECTRIC">Camión Eléctrico</option>
                      <option value="MICROBUS">Microbús Concesionado</option>
                      <option value="COMBI_CONCESIONADA">Combi / Urvan Concesionada</option>
                      <option value="BRT_ARTICULATED">Mexibús Articulado BRT</option>
                      <option value="MIDIBUS">Midibús</option>
                      <option value="TROLEBUS_12M">Trolebús 12m</option>
                    </select>
                    <input
                      type="number"
                      className="eden-input text-xs"
                      placeholder="Capacidad"
                      value={newVehCap}
                      onChange={(e) => setNewVehCap(Number(e.target.value))}
                    />
                  </div>
                  <button
                    type="button"
                    className="eden-btn-primary text-xs"
                    onClick={handleRegisterVehicle}
                  >
                    Dar de Alta Unidad
                  </button>
                </div>
              )}

              {/* Semáforo de Vencimientos Documentales */}
              <div className="eden-card flex flex-col gap-1.5 p-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <FileText size={15} style={{ color: 'var(--accent-eden)' }} />
                  Vencimiento de Pólizas, Tarjetones y Concesiones ({complianceDocs.length})
                </div>
                {complianceDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between border-t pt-1.5 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div>
                      <div className="font-semibold">{doc.entityLabel}</div>
                      <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        {humanizeDocType(doc.docType)} · {doc.documentNumber}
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

              {/* Órdenes de Taller y Mantenimiento Vehicular (exclusivo empresa) */}
              {(user?.role === 'ConcessionaireAdmin' || user?.role === 'FleetSupervisor') && (
                <div className="eden-card flex flex-col gap-2 p-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Wrench size={15} style={{ color: 'var(--accent-eden)' }} />
                    Mantenimiento Vehicular Privado ({maintenanceOrders.length})
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      className="eden-input text-xs"
                      value={mntVehicleId}
                      onChange={(e) => setMntVehicleId(e.target.value)}
                    >
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.economicNumber} ({v.licensePlate})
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
                      <option value="BRAKES_TIRES">Frenos y Neumáticos</option>
                      <option value="ELECTRICAL_AVL">Eléctrico / GNSS</option>
                      <option value="CORRECTIVE">Correctivo</option>
                    </select>
                    <input
                      className="eden-input col-span-2 text-xs"
                      placeholder="Descripción de orden"
                      value={mntDesc}
                      onChange={(e) => setMntDesc(e.target.value)}
                    />
                    <input
                      type="number"
                      className="eden-input text-xs"
                      placeholder="Odómetro km"
                      value={mntOdometer}
                      onChange={(e) => setMntOdometer(Number(e.target.value))}
                    />
                    <input
                      type="number"
                      className="eden-input text-xs"
                      placeholder="Costo MXN"
                      value={mntCost}
                      onChange={(e) => setMntCost(Number(e.target.value))}
                    />
                  </div>
                  <button
                    type="button"
                    className="eden-btn-secondary text-xs"
                    onClick={handleCreateMaintenanceOrder}
                  >
                    Programar Orden de Taller
                  </button>

                  {maintenanceOrders.map((o) => (
                    <div
                      key={o.id}
                      className="flex items-center justify-between border-t pt-1.5 text-xs"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div>
                        <strong>{o.economicNumber}</strong> · {humanizeMaintenanceType(o.maintenanceType)}
                        <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                          {o.description}
                        </div>
                      </div>
                      <span className="font-mono-num font-semibold">${o.costMxn}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Padrón laboral de conductores */}
              <div className="eden-card flex flex-col gap-1.5 p-2.5">
                <div className="text-xs font-bold">Padrón de Operadores ({operators.length})</div>
                {operators.map((op) => (
                  <div
                    key={op.id}
                    className="flex items-center justify-between border-t pt-1.5 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div>
                      <div className="font-semibold">{op.fullName}</div>
                      <div className="font-mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        Gafete {op.badgeCode} · Lic. {op.licenseNumber}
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

          {/* MÓDULO 4: GOBIERNO E INTELIGENCIA DE MOVILIDAD URBANA */}
          {activeModule === 'government' && municipalReport && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="m-0 text-sm font-bold">Observatorio Institucional de Movilidad</h2>
                  <p className="m-0 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    Alcance jurisdiccional: <span className="font-mono-num">{municipalReport.scopeHierarchy}</span>
                  </p>
                </div>
                <button
                  type="button"
                  className={showHeatmap ? 'eden-btn-primary flex items-center gap-1 text-xs' : 'eden-btn-secondary flex items-center gap-1 text-xs'}
                  onClick={() => setShowHeatmap((h) => !h)}
                >
                  <Flame size={14} />
                  {showHeatmap ? 'Calor Activo' : 'Mapa Calor'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="eden-card p-2">
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Activas / Inactivas
                  </div>
                  <div className="font-mono-num text-sm font-bold">
                    {municipalReport.totalActiveUnits} / {municipalReport.totalInactiveUnits}
                  </div>
                </div>
                <div className="eden-card p-2">
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Cumplimiento
                  </div>
                  <div className="font-mono-num text-sm font-bold" style={{ color: 'var(--accent-eden-ink)' }}>
                    {municipalReport.corridorCompliancePct}%
                  </div>
                </div>
                <div className="eden-card p-2">
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Espera Red
                  </div>
                  <div className="font-mono-num text-sm font-bold">
                    ~{municipalReport.estimatedNetworkWaitMin} min
                  </div>
                </div>
              </div>

              {/* Divulgación metodológica obligatoria (prohibido inferir delitos o aforo solo con GPS) */}
              <div
                className="eden-card p-2.5 text-[11px] leading-snug"
                style={{ borderColor: 'var(--accent-eden)' }}
              >
                <div className="mb-1 flex items-center justify-between font-bold">
                  <span>Transparencia Metodológica Obligatoria</span>
                  <span className="font-mono-num" style={{ color: 'var(--accent-eden-ink)' }}>
                    Confianza: {humanizeConfidenceLevel(municipalReport.methodologyDisclosure.confidenceLevel)}
                  </span>
                </div>
                <div>
                  <strong>Fuente:</strong> {municipalReport.methodologyDisclosure.dataSource}
                </div>
                <div className="mt-1" style={{ color: 'var(--ink-secondary)' }}>
                  <strong>Limitación:</strong> {municipalReport.methodologyDisclosure.limitations}
                </div>
              </div>

              {/* Asistente de Consultas para Funcionarios */}
              <div className="eden-card flex flex-col gap-2 p-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <ChartBar size={15} style={{ color: 'var(--accent-eden)' }} />
                  Asistente de Consultas para Funcionarios Públicos
                </div>
                <div className="flex gap-1.5">
                  <input
                    className="eden-input flex-1 text-xs"
                    value={assistantQuestion}
                    onChange={(e) => setAssistantQuestion(e.target.value)}
                    placeholder="Ej. ¿Qué zonas desatendidas requieren cobertura?"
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
                  <div className="rounded bg-black/15 p-2 text-xs">
                    <div className="font-medium">{assistantReply.answer}</div>
                    <div className="mt-1 text-[10px]" style={{ color: 'var(--ink-secondary)' }}>
                      Origen: {assistantReply.dataSource} · Limitaciones: {assistantReply.limitations}
                    </div>
                  </div>
                )}
              </div>

              {/* Zonas Desatendidas Prioritarias */}
              <div className="eden-card flex flex-col gap-1.5 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Diagnóstico de Cobertura Territorial</span>
                  <button
                    type="button"
                    className="eden-btn-secondary flex items-center gap-1 px-2 py-0.5 text-[11px]"
                    onClick={() =>
                      downloadBlob(
                        `informe-movilidad-${municipalReport.scopeHierarchy}.json`,
                        JSON.stringify(municipalReport, null, 2),
                        'application/json',
                      )
                    }
                  >
                    <DownloadSimple size={12} />
                    Exportar
                  </button>
                </div>
                {municipalReport.underservedZones.slice(0, 10).map((z) => (
                  <div
                    key={z.municipalitySlug}
                    className="flex flex-col gap-0.5 border-t pt-1.5 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        className="cursor-pointer border-0 bg-transparent p-0 text-left font-semibold hover:underline"
                        style={{ color: 'var(--ink-primary)' }}
                        onClick={() => handleFocusMunicipality(z.municipalitySlug)}
                      >
                        {z.municipalityName}
                      </button>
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
                        ~{z.estimatedAvgWaitMin}m · {z.activeRoutesCount} rutas
                      </span>
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      {z.recommendation}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MÓDULO 5: CENTRO DE MONITOREO SOS Y TRUST & SAFETY (6 ESTADOS) */}
          {activeModule === 'safety' && (
            <div className="flex flex-col gap-3">
              <div>
                <h2 className="m-0 text-sm font-bold">Centro Prioritario SOS y Trust & Safety</h2>
                <p className="m-0 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                  SOS sin filtro bloqueante · Sanciones automáticas prohibidas · Paro remoto prohibido
                </p>
              </div>

              {/* Cola Prioritaria SOS */}
              <div
                className="eden-card flex flex-col gap-2 p-2.5"
                style={{ borderColor: openSosCount > 0 ? 'var(--status-critical)' : 'var(--border-subtle)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldWarning size={16} style={{ color: 'var(--status-critical)' }} />
                    Cola Prioritaria de Emergencias SOS ({sosAlerts.length})
                  </div>
                  <span className="eden-badge" style={{ backgroundColor: 'var(--status-critical-tint)', color: 'var(--status-critical-ink)' }}>
                    <EyeSlash size={12} /> Oculta en mapa público
                  </span>
                </div>

                {sosAlerts.length === 0 ? (
                  <div className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    Sin alertas SOS activas en su alcance actual.
                  </div>
                ) : (
                  sosAlerts.map((sos) => (
                    <div
                      key={sos.id}
                      className="flex flex-col gap-1.5 rounded border p-2 text-xs"
                      style={{ borderColor: 'var(--border-strong)' }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-bold">{sos.folio}</span>
                        <span className="eden-badge font-mono-num" style={{ backgroundColor: 'var(--status-critical-tint)', color: 'var(--status-critical-ink)' }}>
                          {humanizeSosStatus(sos.status)} · Nivel {sos.escalationLevel}
                        </span>
                      </div>
                      <div>
                        <strong>{humanizeOriginRole(sos.originRole)}</strong> · {humanizeSosCategory(sos.category)}{' '}
                        {sos.economicNumber ? `· Unidad ${sos.economicNumber}` : ''}
                      </div>
                      {sos.restrictedLat && sos.restrictedLon && (
                        <div className="font-mono-num text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                          Coord. restringida C5: {sos.restrictedLat.toFixed(5)}, {sos.restrictedLon.toFixed(5)}
                        </div>
                      )}
                      {sos.status !== 'RESOLVED' && (
                        <div className="mt-1 flex gap-1.5">
                          <button
                            type="button"
                            className="eden-btn-secondary flex-1 py-1 text-[11px]"
                            onClick={() => handleUpdateSosStatus(sos.id, 'ACKNOWLEDGED')}
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            className="eden-btn-secondary flex-1 py-1 text-[11px]"
                            onClick={() => handleUpdateSosStatus(sos.id, 'ESCALATED')}
                          >
                            Escalar
                          </button>
                          <button
                            type="button"
                            className="eden-btn-primary flex-1 py-1 text-[11px]"
                            onClick={() => handleUpdateSosStatus(sos.id, 'RESOLVED')}
                          >
                            Resolver
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Moderación Humana Trust & Safety (6 estados obligatorios) */}
              <div className="eden-card flex flex-col gap-2 p-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Gavel size={16} style={{ color: 'var(--accent-eden)' }} />
                  Trust & Safety · Revisión Humana y Debido Proceso ({trustCases.length})
                </div>

                {trustCases.map((tc) => (
                  <div
                    key={tc.id}
                    className="flex flex-col gap-1.5 border-t pt-2 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono-num font-bold">
                        {tc.folio} · {tc.routeCode} {tc.economicNumber ? `(${tc.economicNumber})` : ''}
                      </span>
                      <span
                        className="eden-badge"
                        style={{
                          backgroundColor: 'var(--accent-eden-tint)',
                          color: 'var(--accent-eden-ink)',
                        }}
                      >
                        {TRUST_STATUS_LABELS[tc.status]}
                      </span>
                    </div>

                    <div>{tc.description}</div>

                    <div className="flex flex-wrap gap-1 text-[10px]">
                      <span className="eden-badge" style={{ backgroundColor: 'var(--surface-canvas)' }}>
                        Denunciante protegido: {tc.reporterAnonymizedRef}
                      </span>
                      <span className="eden-badge font-mono-num" style={{ backgroundColor: 'var(--surface-canvas)' }}>
                        Corroboración: {tc.corroborationScore}/100 · Peso testigo: {tc.independentWitnessWeight}
                      </span>
                      <span className="eden-badge" style={{ backgroundColor: 'var(--status-ok-tint)', color: 'var(--accent-eden-ink)' }}>
                        Sanción auto: PROHIBIDA
                      </span>
                    </div>

                    {tc.antiFraudFlags.length > 0 && (
                      <div className="text-[11px]" style={{ color: 'var(--status-warning-ink)' }}>
                        Señales antifraude: {tc.antiFraudFlags.join(' · ')}
                      </div>
                    )}

                    {tc.driverClarifications.length > 0 && (
                      <div className="rounded bg-black/15 p-2 text-[11px]">
                        <strong>Derecho de réplica del conductor:</strong>{' '}
                        {tc.driverClarifications[tc.driverClarifications.length - 1]?.statement}
                      </div>
                    )}

                    {tc.humanResolution && (
                      <div className="text-[11px]" style={{ color: 'var(--accent-eden-ink)' }}>
                        Resuelto por {tc.humanResolution.reviewerName}: {tc.humanResolution.decisionNotes}
                      </div>
                    )}

                    {(user?.role === 'StateAuthority' ||
                      user?.role === 'ControlCenterOperator' ||
                      user?.role === 'ConcessionaireAdmin') && (
                      <div>
                        {reviewCaseId === tc.id ? (
                          <div className="mt-1 flex flex-col gap-1.5">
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
                              placeholder="Fundamentación de revisión humana..."
                            />
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                className="eden-btn-primary flex-1 text-xs"
                                onClick={() => handleSubmitHumanTrustReview(tc.id)}
                              >
                                Firmar Resolución Humana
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
                            className="eden-btn-secondary mt-1 py-1 text-[11px]"
                            onClick={() => setReviewCaseId(tc.id)}
                          >
                            Dictaminar Expediente (6 Estados)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Publicar aviso de servicio */}
              <div className="eden-card flex flex-col gap-2 p-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Warning size={15} style={{ color: 'var(--status-warning)' }} />
                  Emitir Aviso Vial o Interrupción ({incidents.length})
                </div>
                <input
                  className="eden-input text-xs"
                  placeholder="Título del aviso (ej. Obras viales en Paseo Tollocan)"
                  value={newIncTitle}
                  onChange={(e) => setNewIncTitle(e.target.value)}
                />
                <input
                  className="eden-input text-xs"
                  placeholder="Detalle e instrucciones para pasajeros/operadores"
                  value={newIncDesc}
                  onChange={(e) => setNewIncDesc(e.target.value)}
                />
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={newIncPublic}
                    onChange={(e) => setNewIncPublic(e.target.checked)}
                  />
                  Publicar en App Ciudadana y GTFS-Realtime ServiceAlerts
                </label>
                <button
                  type="button"
                  className="eden-btn-secondary text-xs"
                  onClick={handleCreateOperationalIncident}
                >
                  Emitir Aviso
                </button>
              </div>
            </div>
          )}

          {/* MÓDULO 6: COMERCIAL SAAS, PAGOS PARTIDA DOBLE, AUDITORÍA SHA-256 Y GTFS */}
          {activeModule === 'commercial' && (
            <div className="flex flex-col gap-3">
              <div>
                <h2 className="m-0 text-sm font-bold">SaaS Comercial, Pagos, SHA-256 y GTFS</h2>
                <p className="m-0 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                  Licenciamiento B2B/B2G, conciliación contable e interoperabilidad abierta
                </p>
              </div>

              {/* Estado de Infraestructura Frente A: PostGIS RLS + Pasarelas PSP PCI-DSS */}
              {infraStatus && (
                <div className="eden-card flex flex-col gap-2 p-2.5 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span>Infraestructura Productiva y Pasarelas PCI-DSS</span>
                    <span
                      className="eden-badge font-mono-num"
                      style={{
                        backgroundColor: 'var(--accent-eden-tint)',
                        color: 'var(--accent-eden-ink)',
                      }}
                    >
                      {humanizeStorageDriver(infraStatus.storageDriver)}
                    </span>
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Aislamiento estricto por fila (RLS) ·{' '}
                    {humanizeRedisPubSubMode(infraStatus.redisPubSub?.mode ?? 'IN_MEMORY_FALLBACK')} · Stripe{' '}
                    <span className="font-mono-num">{infraStatus.pspGateways.stripe.apiVersion}</span> · Conekta{' '}
                    <span className="font-mono-num">{infraStatus.pspGateways.conekta.apiVersion}</span>
                  </div>

                  {(user?.role === 'StateAuthority' || user?.role === 'ConcessionaireAdmin') && (
                    <form
                      action="/api/v1/payments/psp/checkout-session"
                      method="POST"
                      className="flex flex-col gap-2 border-t pt-2"
                      style={{ borderColor: 'var(--border-subtle)' }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleCreatePspCheckout();
                      }}
                    >
                      <fieldset className="m-0 border-0 p-0">
                        <legend className="mb-1 text-[11px] font-semibold">
                          Proveedor certificado PCI-DSS Nivel 1
                        </legend>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              id="psp-radio-stripe"
                              name="psp_provider"
                              value="stripe"
                              checked={pspProvider === 'stripe'}
                              onChange={() => setPspProvider('stripe')}
                            />
                            <label htmlFor="psp-radio-stripe">Stripe (Dynamic Methods)</label>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              id="psp-radio-conekta"
                              name="psp_provider"
                              value="conekta"
                              checked={pspProvider === 'conekta'}
                              onChange={() => setPspProvider('conekta')}
                            />
                            <label htmlFor="psp-radio-conekta">Conekta (SPEI / OXXO)</label>
                          </div>
                        </div>
                      </fieldset>

                      <div className="flex flex-col gap-1">
                        <label htmlFor="psp-amount-mxn" className="text-[11px] font-semibold">
                          Importe a facturar (MXN)
                        </label>
                        <input
                          id="psp-amount-mxn"
                          name="amount_mxn"
                          type="text"
                          inputMode="numeric"
                          pattern="\d+"
                          className="eden-input font-mono-num text-xs"
                          value={pspAmountMxn}
                          onChange={(e) => setPspAmountMxn(Number(e.target.value.replace(/\D/g, '') || '0'))}
                          required
                        />
                      </div>

                      <button type="submit" className="eden-btn-primary text-xs">
                        Generar orden por ${Number(pspAmountMxn || 0).toFixed(2)} MXN
                      </button>

                      {createdCheckoutSession && (
                        <div
                          className="rounded p-2 text-[11px]"
                          style={{
                            backgroundColor: 'var(--surface-canvas)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div className="font-mono-num font-semibold">
                            {humanizeExecutionMode(createdCheckoutSession.executionMode)} · {createdCheckoutSession.sessionId}
                          </div>
                          <div className="truncate font-mono-num" style={{ color: 'var(--accent-eden-ink)' }}>
                            {createdCheckoutSession.checkoutUrl}
                          </div>
                        </div>
                      )}
                    </form>
                  )}
                </div>
              )}

              {/* Facturación Electrónica Mexicana CFDI 4.0 (SAT Anexo 20) */}
              {(user?.role === 'StateAuthority' || user?.role === 'ConcessionaireAdmin') && (
                <CfdiFiscalPanel
                  apiBase={API_BASE}
                  token={token}
                  organizationName={user?.organizationName ?? null}
                  onNotify={(msg) => setStatusNotice(msg)}
                  onError={(msg) => setErrorBanner(msg)}
                />
              )}

              {/* Verificador de Auditoría Inmutable SHA-256 */}
              <div
                className="eden-card flex flex-col gap-1.5 p-2.5"
                style={{ borderColor: auditVerify?.valid ? 'var(--accent-eden)' : 'var(--status-critical)' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <CheckCircle size={16} style={{ color: 'var(--accent-eden)' }} />
                    Cadena Criptográfica SHA-256
                  </div>
                  <button
                    type="button"
                    className="eden-btn-secondary px-2 py-0.5 text-[11px]"
                    onClick={handleReverifyAuditChain}
                  >
                    Re-verificar
                  </button>
                </div>
                {auditVerify && (
                  <>
                    <div className="text-xs">{auditVerify.detail}</div>
                    <div className="truncate font-mono-num text-[10px]" style={{ color: 'var(--ink-secondary)' }}>
                      Head Hash: {auditVerify.headHash}
                    </div>
                  </>
                )}
                <div className="mt-1 max-h-32 overflow-y-auto border-t pt-1 text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
                  {auditEvents.slice(0, 8).map((ev) => (
                    <div key={ev.eventId} className="flex items-center justify-between py-0.5 font-mono-num">
                      <span className="truncate">
                        #{ev.eventId} {ev.actionCode} ({ev.actorRole})
                      </span>
                      <span style={{ color: 'var(--ink-tertiary)' }}>{ev.entryHash.slice(0, 8)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Conciliación Contable de Partida Doble */}
              {reconciliation && (
                <div className="eden-card flex flex-col gap-1.5 p-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <CurrencyCircleDollar size={16} style={{ color: 'var(--accent-eden)' }} />
                      Libro Mayor de Pagos QR/NFC (Partida Doble)
                    </div>
                    <span className="eden-badge" style={{ backgroundColor: 'var(--status-ok-tint)', color: 'var(--accent-eden-ink)' }}>
                      {reconciliation.balanced ? 'BALANCEADO' : 'DESCUADRE'}
                    </span>
                  </div>
                  <div className="font-mono-num text-xs">
                    Movimientos: <strong>{reconciliation.entriesCount}</strong> · Volumen:{' '}
                    <strong>{formatMxnFromMinor(reconciliation.totalVolumeMinorMxn)}</strong>
                  </div>
                  {reconciliation.entries.slice(0, 5).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between border-t pt-1 text-[11px]"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div>
                        <div className="font-semibold">
                          {humanizeLedgerTxType(tx.txType)} · <span className="font-mono-num">{formatMxnFromMinor(tx.amountMinorMxn)}</span>
                        </div>
                        <div style={{ color: 'var(--ink-secondary)' }}>{humanizeLedgerStatus(tx.status)}</div>
                      </div>
                      {(tx.txType === 'TRANSIT_FARE_QR' || tx.txType === 'TRANSIT_FARE_NFC') &&
                        tx.status === 'SETTLED' && (
                          <button
                            type="button"
                            className="eden-btn-secondary px-2 py-0.5 text-[10px]"
                            onClick={() => handleRefundTransaction(tx.id)}
                          >
                            Reembolsar
                          </button>
                        )}
                    </div>
                  ))}
                </div>
              )}

              {/* Planes y Licencias Comerciales */}
              <div className="eden-card flex flex-col gap-1.5 p-2.5">
                <div className="text-xs font-bold">Planes Comerciales B2B / B2G ({plans.length})</div>
                {plans.map((pl) => (
                  <div
                    key={pl.id}
                    className="border-t pt-1.5 text-xs"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{pl.name}</span>
                      <span className="font-mono-num text-[11px]" style={{ color: 'var(--accent-eden-ink)' }}>
                        Hasta {pl.includedUnitsLimit} uds
                      </span>
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      {humanizeBillingModel(pl.billingModel)} · Prueba {pl.trialDaysConfigurable} días
                    </div>
                  </div>
                ))}

                {licenses.length > 0 && (
                  <div className="mt-2 border-t pt-2" style={{ borderColor: 'var(--border-strong)' }}>
                    <div className="mb-1 text-xs font-bold">Licencias Contratadas Activas</div>
                    {licenses.map((lic) => (
                      <div key={lic.organizationId} className="flex items-center justify-between py-1 text-xs">
                        <span className="truncate">{lic.organizationName}</span>
                        <span className="font-mono-num">
                          {lic.registeredUnitsCount}/{lic.contractedUnitsLimit} uds · {humanizeSubscriptionStatus(lic.subscriptionStatus)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Feeds Abiertos GTFS y GTFS-Realtime v2.0 */}
              <div className="eden-card flex flex-col gap-2 p-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <GitBranch size={15} style={{ color: 'var(--accent-eden)' }} />
                  Interoperabilidad GTFS y GTFS-Realtime v2.0
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    className="eden-btn-secondary py-1 text-[11px]"
                    onClick={() => handleLoadGtfsRealtime('vehicle-positions')}
                  >
                    Posiciones
                  </button>
                  <button
                    type="button"
                    className="eden-btn-secondary py-1 text-[11px]"
                    onClick={() => handleLoadGtfsRealtime('trip-updates')}
                  >
                    Arribos
                  </button>
                  <button
                    type="button"
                    className="eden-btn-secondary py-1 text-[11px]"
                    onClick={() => handleLoadGtfsRealtime('service-alerts')}
                  >
                    Avisos
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1 text-center text-[10px]">
                  <a
                    href={`${API_BASE}/api/v1/gtfs/edomex/realtime/vehicle-positions.pb`}
                    className="eden-btn-secondary flex min-h-[30px] items-center justify-center py-0.5 font-mono-num no-underline"
                    download="vehicle-positions.pb"
                  >
                    .pb Binario
                  </a>
                  <a
                    href={`${API_BASE}/api/v1/gtfs/edomex/realtime/trip-updates.pb`}
                    className="eden-btn-secondary flex min-h-[30px] items-center justify-center py-0.5 font-mono-num no-underline"
                    download="trip-updates.pb"
                  >
                    .pb Binario
                  </a>
                  <a
                    href={`${API_BASE}/api/v1/gtfs/edomex/realtime/service-alerts.pb`}
                    className="eden-btn-secondary flex min-h-[30px] items-center justify-center py-0.5 font-mono-num no-underline"
                    download="service-alerts.pb"
                  >
                    .pb Binario
                  </a>
                </div>
                {gtfsPreview && (
                  <pre className="m-0 max-h-40 overflow-auto rounded bg-black/25 p-2 font-mono-num text-[10px]">
                    {gtfsPreview}
                  </pre>
                )}
              </div>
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
    </div>
  );
}
