import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  Bus,
  CaretDown,
  CaretUp,
  CheckCircle,
  CloudArrowUp,
  CloudSlash,
  Compass,
  Gavel,
  GearSix,
  Lightning,
  Moon,
  NavigationArrow,
  Pause,
  Path,
  Play,
  QrCode,
  ShieldWarning,
  SignOut,
  Stop,
  Sun,
  Warning,
} from '@phosphor-icons/react';
import {
  type AuthenticatedUser,
  FLEET_VISUAL_KIND_LABELS,
  type LedgerTransactionEntry,
  resolveFleetVisualKind,
  type Shift,
  type TelemetryBatchResponse,
  type TransitRoute,
  type TrustSafetyCase,
  type Vehicle,
} from '@eden/contracts';
import { polylineLengthMeters, samplePointAlongPolyline } from '@eden/geo-engine';
import {
  humanizeMotionProfileState,
  humanizeTrustStatus,
  VehicleStudioRender,
} from '@eden/ui-3d-fleet';
import { DriverMap, type DriverPositionMarker } from './components/DriverMap.tsx';
import {
  DEFAULT_DRIVER_SETTINGS,
  type DriverQuickSettings,
  DriverQuickSettingsModal,
} from './components/DriverQuickSettingsModal.tsx';
import {
  CABIN_OPERATOR_PRESETS,
  type CabinOperatorPreset,
  EDOMEX_ROUTES_CATALOG,
  EDOMEX_SEED_VEHICLES,
  REGION_LABELS,
} from './lib/operatorPresets.ts';
import {
  appendPointToDiskOutbox,
  appendShiftHistory,
  type BandwidthSavingsStats,
  buildTelemetryPayloads,
  computeLocalCabinGuidance,
  createTelemetryPoint,
  evaluateMotionProfile,
  getOrCreateCabinDeviceId,
  isOfflineFareNonceUsed,
  type LocalCabinGuidance,
  loadBandwidthStats,
  loadPendingOfflineFares,
  loadShiftHistory,
  loadTelemetryOutbox,
  markOfflineFareNonceUsed,
  type MotionProfileConfig,
  purgeAckedFromOutbox,
  recordBandwidthMeasurement,
  savePendingOfflineFares,
} from './lib/telemetryEngine.ts';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

type CabinTab = 'routes' | 'validator' | 'trust' | 'telemetry';

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [driverSettings, setDriverSettings] = useState<DriverQuickSettings>(() => {
    try {
      const raw = localStorage.getItem('eden_driver_quick_settings');
      if (raw) return { ...DEFAULT_DRIVER_SETTINGS, ...(JSON.parse(raw) as Partial<DriverQuickSettings>) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_DRIVER_SETTINGS;
  });
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [activePreset, setActivePreset] = useState<CabinOperatorPreset>(CABIN_OPERATOR_PRESETS[0]!);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Catálogo completo de líneas y unidades
  const [routes, setRoutes] = useState<TransitRoute[]>(EDOMEX_ROUTES_CATALOG);
  const [vehicles, setVehicles] = useState<Vehicle[]>(EDOMEX_SEED_VEHICLES);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    CABIN_OPERATOR_PRESETS[0]!.defaultVehicleId,
  );
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    CABIN_OPERATOR_PRESETS[0]!.defaultRouteId,
  );
  const [directionId, setDirectionId] = useState<0 | 1>(0);
  const [catalogScope, setCatalogScope] = useState<'CONCESSION' | 'ALL_EDOMEX'>('ALL_EDOMEX');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<CabinTab>('routes');
  const [cabinSheetExpanded, setCabinSheetExpanded] = useState(true);

  // Estado de jornada, cabina cero distracción, GPS y ahorro de energía/datos
  const [activeShift, setActiveShift] = useState<Shift | null>(null);
  const [gpsSource, setGpsSource] = useState<'CONTROLLED_ROUTE_TEST' | 'HARDWARE_GNSS'>(
    'CONTROLLED_ROUTE_TEST',
  );
  const [isPausedAtStop, setIsPausedAtStop] = useState(false);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [simulateDeviation, setSimulateDeviation] = useState(false);
  const [followCabin, setFollowCabin] = useState(true);
  const [driverPos, setDriverPos] = useState<DriverPositionMarker | null>(null);
  const [guidance, setGuidance] = useState<LocalCabinGuidance | null>(null);
  const [motionProfile, setMotionProfile] = useState<MotionProfileConfig>({
    state: 'CRUISE',
    sampleIntervalMs: 4000,
    flushIntervalMs: 8000,
    label: 'CRUISE',
    powerDetail: 'Crucero continuo · Lote compacto (-72% datos)',
  });

  // Cola persistente Store-and-Forward y métricas de ancho de banda
  const [outboxDepth, setOutboxDepth] = useState<number>(() => loadTelemetryOutbox().length);
  const [bwStats, setBwStats] = useState<BandwidthSavingsStats>(() => loadBandwidthStats());
  const [shiftHistory, setShiftHistory] = useState(() => loadShiftHistory());
  const [sosDiscreteAck, setSosDiscreteAck] = useState<string | null>(null);

  // Validador QR / NFC a bordo
  const [qrInput, setQrInput] = useState('');
  const [lastFareReceipt, setLastFareReceipt] = useState<string | null>(null);
  const [pendingOfflineFaresCount, setPendingOfflineFaresCount] = useState(
    () => loadPendingOfflineFares().length,
  );

  // Trust & Safety: derecho de réplica y apelación del conductor
  const [driverTrustCases, setDriverTrustCases] = useState<TrustSafetyCase[]>([]);
  const [clarificationText, setClarificationText] = useState('');
  const [isAppealCheck, setIsAppealCheck] = useState(false);

  const deviceId = useMemo(() => getOrCreateCabinDeviceId(), []);
  const progressMetersRef = useRef<number>(180);
  const offRouteCountRef = useRef<number>(0);
  const shiftPointsRef = useRef<number>(0);
  const shiftOffRouteEventsRef = useRef<number>(0);
  const prevHeadingRef = useRef<number | null>(null);
  const stationarySecRef = useRef<number>(0);
  const watchIdRef = useRef<number | null>(null);
  const flushLockRef = useRef<boolean>(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', driverSettings.fontScale);
    document.documentElement.setAttribute(
      'data-high-contrast',
      driverSettings.highContrastSun ? 'true' : 'false',
    );
    try {
      localStorage.setItem('eden_driver_quick_settings', JSON.stringify(driverSettings));
    } catch {
      // ignore storage errors
    }
    if (driverSettings.themePreference === 'light') setTheme('light');
    else if (driverSettings.themePreference === 'dark') setTheme('dark');
    else {
      const hr = new Date().getHours();
      setTheme(hr >= 7 && hr < 19 ? 'light' : 'dark');
    }
  }, [driverSettings]);

  const speakDriverFriendly = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'es-MX';
      u.rate = 0.98;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore unsupported TTS
    }
  }, []);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null,
    [routes, selectedRouteId],
  );

  const selectedVariant = useMemo(() => {
    if (!selectedRoute) return null;
    return (
      selectedRoute.variants.find((v) => v.directionId === directionId) ??
      selectedRoute.variants[0] ??
      null
    );
  }, [directionId, selectedRoute]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? vehicles[0] ?? null,
    [selectedVehicleId, vehicles],
  );

  // Modo Cero Distracción activo automáticamente cuando la unidad está circulando (> 5 km/h)
  const isMovingInService = Boolean(
    activeShift && !isPausedAtStop && (driverPos?.speedKmh ?? 0) > 5,
  );

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit, overrideToken?: string | null): Promise<T> => {
      const tok = overrideToken !== undefined ? overrideToken : token;
      const headers: Record<string, string> = {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      };
      const res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string; title?: string };
        throw new Error(body.detail || body.title || `HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    },
    [token],
  );

  const loginWithPreset = useCallback(
    async (preset: CabinOperatorPreset) => {
      setActivePreset(preset);
      setErrorBanner(null);
      const username = preset.candidateUsernames[0] ?? 'operador.toluca';
      const password = preset.candidatePasswords[0] ?? 'Operador2026!';

      try {
        const session = await apiFetch<{ accessToken: string; user: AuthenticatedUser }>(
          '/api/v1/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ username, password, deviceId }),
          },
          null,
        );
        setToken(session.accessToken);
        setUser(session.user);

        const [routesRes, vehRes, casesRes] = await Promise.all([
          apiFetch<{ routes: TransitRoute[] }>('/api/v1/routes', undefined, session.accessToken),
          apiFetch<{ vehicles: Vehicle[] }>('/api/v1/vehicles', undefined, session.accessToken),
          apiFetch<{ cases: TrustSafetyCase[] }>(
            '/api/v1/trust/cases',
            undefined,
            session.accessToken,
          ),
        ]);
        if (routesRes.routes.length > 0) setRoutes(routesRes.routes);
        if (vehRes.vehicles.length > 0) setVehicles(vehRes.vehicles);
        setDriverTrustCases(casesRes.cases);

        setSelectedVehicleId(preset.defaultVehicleId);
        setSelectedRouteId(preset.defaultRouteId);
        setStatusBanner(
          `Cabina vinculada: ${session.user.fullName} · Unidad ${preset.defaultEconomicNumber}`,
        );
      } catch {
        // Modo resiliente local si el backend aún se está iniciando
        setUser(preset.fallbackUser);
        setSelectedVehicleId(preset.defaultVehicleId);
        setSelectedRouteId(preset.defaultRouteId);
        setStatusBanner(
          `Modo local sin internet (${preset.fallbackUser.fullName}). Tus viajes se guardan en el equipo.`,
        );
      }
    },
    [apiFetch, deviceId],
  );

  useEffect(() => {
    void loginWithPreset(CABIN_OPERATOR_PRESETS[0]!);
  }, []);

  // Enviar pasajes guardados sin señal en un solo lote (POST /api/v1/payments/validate/batch)
  const drainOfflineFaresBatch = useCallback(async () => {
    if (simulateOffline || !token) return;
    const offlineFares = loadPendingOfflineFares();
    if (offlineFares.length === 0) {
      setPendingOfflineFaresCount(0);
      return;
    }
    try {
      const res = await apiFetch<{
        summary?: {
          settledCount: number;
          duplicateIdempotentCount: number;
          rejectedReplayCount: number;
          rejectedSignatureCount: number;
        };
      }>('/api/v1/payments/validate/batch', {
        method: 'POST',
        body: JSON.stringify({
          batchIdempotencyKey: `web-cabin-batch-${Date.now()}`,
          deviceId,
          vehicleId: selectedVehicleId,
          items: offlineFares.map((item) => ({
            idempotencyKey: item.idempotencyKey,
            mediaType: item.mediaType,
            qrPayloadOrCardUid: item.qrPayloadOrCardUid,
            routeId: item.routeId,
            vehicleId: item.vehicleId,
            shiftId: item.shiftId,
            fareMinorMxn: item.fareMinorMxn,
            capturedAtIso: item.capturedAt,
            validatedOffline: true,
          })),
        }),
      });
      const settled = res.summary?.settledCount ?? offlineFares.length;
      savePendingOfflineFares([]);
      setPendingOfflineFaresCount(0);
      setStatusBanner(
        settled === 1
          ? 'Se envió 1 pasaje cobrado sin señal.'
          : `Se enviaron ${settled} pasajes cobrados sin señal.`,
      );
    } catch {
      // Mantiene los cobros seguros hasta que vuelva la señal
    }
  }, [apiFetch, deviceId, selectedVehicleId, simulateOffline, token]);

  // Drenado idempotente al recuperar conexión
  const flushTelemetryOutbox = useCallback(async () => {
    if (simulateOffline || !token || flushLockRef.current) return;
    const allRecords = loadTelemetryOutbox();
    if (allRecords.length === 0) {
      setOutboxDepth(0);
      await drainOfflineFaresBatch();
      return;
    }

    flushLockRef.current = true;
    try {
      const targetShiftId = allRecords[0]!.shiftId;
      const targetVehicleId = allRecords[0]!.vehicleId;
      const batchSlice = allRecords
        .filter((r) => r.shiftId === targetShiftId)
        .slice(0, 60);
      const remaining = Math.max(0, allRecords.length - batchSlice.length);

      const built = buildTelemetryPayloads({
        shiftId: targetShiftId,
        vehicleId: targetVehicleId,
        deviceId,
        records: batchSlice,
        queueDepthRemaining: remaining,
      });

      await apiFetch<TelemetryBatchResponse>('/api/v1/telemetry/compact', {
        method: 'POST',
        body: JSON.stringify(built.compactBatch),
      });

      const ackedSet = new Set(batchSlice.map((r) => r.point.clientSeq));
      const left = purgeAckedFromOutbox(targetShiftId, ackedSet);
      setOutboxDepth(left.length);

      const updatedStats = recordBandwidthMeasurement({
        pointsCount: batchSlice.length,
        actualSentBytes: built.compactByteSize,
        verboseEquivalentBytes: built.verboseByteSize,
      });
      setBwStats(updatedStats);

      await drainOfflineFaresBatch();
    } catch {
      // Permanece guardado en el equipo para reintento automático
    } finally {
      flushLockRef.current = false;
    }
  }, [apiFetch, deviceId, drainOfflineFaresBatch, simulateOffline, token]);

  // Al recuperar red tras "Tramo Sin Red", drenar inmediatamente toda la cola Store-and-Forward
  useEffect(() => {
    if (!simulateOffline) {
      void flushTelemetryOutbox();
    }
  }, [flushTelemetryOutbox, simulateOffline]);

  // Apertura de jornada operativa
  const handleStartShift = async () => {
    if (!selectedRoute || !selectedVariant || !selectedVehicle) return;
    setErrorBanner(null);
    setSosDiscreteAck(null);
    progressMetersRef.current = 120;
    offRouteCountRef.current = 0;
    shiftPointsRef.current = 0;
    shiftOffRouteEventsRef.current = 0;
    setIsPausedAtStop(false);

    try {
      if (token && !simulateOffline) {
        const res = await apiFetch<{ shift: Shift }>('/api/v1/shifts/start', {
          method: 'POST',
          body: JSON.stringify({
            vehicleId: selectedVehicle.id,
            routeId: selectedRoute.id,
            routeVariantId: selectedVariant.id,
            deviceId,
            operatorId: user?.operatorId ?? activePreset.operator.id,
          }),
        });
        setActiveShift(res.shift);
        setStatusBanner(
          `Jornada activa en línea ${res.shift.routeCode} (${res.shift.headsign}) · Transmisión compacta iniciada.`,
        );
      } else {
        const offlineShift: Shift = {
          id: `shf-local-${Date.now()}`,
          organizationId: selectedVehicle.organizationId,
          hierarchyPath: selectedVehicle.hierarchyPath,
          vehicleId: selectedVehicle.id,
          economicNumber: selectedVehicle.economicNumber,
          licensePlate: selectedVehicle.licensePlate,
          operatorId: user?.operatorId ?? activePreset.operator.id,
          operatorName: user?.fullName ?? activePreset.operator.fullName,
          routeId: selectedRoute.id,
          routeCode: selectedRoute.code,
          routeShortName: selectedRoute.shortName,
          routeColorHex: selectedRoute.colorHex,
          routeVariantId: selectedVariant.id,
          headsign: selectedVariant.headsign,
          deviceId,
          status: 'ACTIVE',
          startedAt: new Date().toISOString(),
          endedAt: null,
          pointsIngested: 0,
        };
        setActiveShift(offlineShift);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'No fue posible abrir jornada');
    }
  };

  // Cierre estricto de jornada: apaga 100% del muestreo GPS por privacidad laboral
  const handleEndShift = async () => {
    if (!activeShift) return;
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    await flushTelemetryOutbox();

    try {
      if (token && !activeShift.id.startsWith('shf-local-')) {
        await apiFetch(`/api/v1/shifts/${activeShift.id}/end`, {
          method: 'POST',
          body: '{}',
        });
      }
    } catch {
      // Continuar cierre local limpio
    }

    const updatedHist = appendShiftHistory({
      shiftId: activeShift.id,
      routeCode: activeShift.routeCode,
      routeShortName: activeShift.routeShortName,
      headsign: activeShift.headsign,
      vehicleEconomic: activeShift.economicNumber,
      operatorName: activeShift.operatorName,
      startedAt: activeShift.startedAt,
      endedAt: new Date().toISOString(),
      pointsSent: shiftPointsRef.current,
      kbSaved: Number((bwStats.savedBytes / 1024).toFixed(1)),
      offRouteEvents: shiftOffRouteEventsRef.current,
    });
    setShiftHistory(updatedHist);
    setActiveShift(null);
    setDriverPos(null);
    setGuidance(null);
    setSimulateDeviation(false);
    setIsPausedAtStop(false);
    setStatusBanner('Jornada cerrada · GPS apagado por completo fuera de turno.');
  };

  // Motor adaptativo de telemetría GPS durante jornada activa
  useEffect(() => {
    if (!activeShift || !selectedRoute || !selectedVariant) return;

    const totalLenM = Math.max(500, polylineLengthMeters(selectedVariant.coordinates));

    const processSample = (lat: number, lon: number, speedKmh: number, headingDeg: number, accM: number) => {
      const profile = evaluateMotionProfile({
        lat,
        lon,
        speedKmh,
        headingDeg,
        prevHeadingDeg: prevHeadingRef.current,
        stationaryDurationSec: stationarySecRef.current,
        stops: selectedVariant.stops,
      });
      prevHeadingRef.current = headingDeg;
      setMotionProfile(profile);

      const localGuide = computeLocalCabinGuidance({
        lat,
        lon,
        speedKmh,
        accuracyM: accM,
        route: selectedRoute,
        variant: selectedVariant,
        prevOffRouteCount: offRouteCountRef.current,
      });
      offRouteCountRef.current = localGuide.consecutiveOffRouteCount;
      if (localGuide.consecutiveOffRouteCount === 3) {
        shiftOffRouteEventsRef.current += 1;
      }
      setGuidance(localGuide);

      setDriverPos({
        latitude: lat,
        longitude: lon,
        snappedLat: localGuide.snappedLat,
        snappedLon: localGuide.snappedLon,
        headingDeg,
        speedKmh,
        isOffRoute: localGuide.isConfirmedOffRoute || simulateDeviation,
      });

      const pt = createTelemetryPoint({
        latitude: lat,
        longitude: lon,
        accuracyM: accM,
        speedKmh,
        headingDeg,
        batteryLevel: 0.88,
        isCharging: true,
        motionState: profile.state,
        wasBufferedOffline: simulateOffline,
        sourceMode: gpsSource,
      });

      const updatedQueue = appendPointToDiskOutbox(activeShift.id, activeShift.vehicleId, pt);
      shiftPointsRef.current += 1;
      setOutboxDepth(updatedQueue.length);

      if (!simulateOffline) {
        void flushTelemetryOutbox();
      }
    };

    if (gpsSource === 'HARDWARE_GNSS' && 'geolocation' in navigator) {
      const id = navigator.geolocation.watchPosition(
        (pos) => {
          const spKmh = pos.coords.speed !== null && pos.coords.speed >= 0 ? pos.coords.speed * 3.6 : 0;
          const hd = pos.coords.heading !== null && pos.coords.heading >= 0 ? pos.coords.heading : 0;
          processSample(
            pos.coords.latitude,
            pos.coords.longitude,
            isPausedAtStop ? 0 : spKmh,
            hd,
            pos.coords.accuracy || 10,
          );
        },
        () => {
          setErrorBanner(
            'Permiso GNSS no concedido en navegador; cambiando a Recorrido Controlado sobre Corredor OSM.',
          );
          setGpsSource('CONTROLLED_ROUTE_TEST');
        },
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 8000 },
      );
      watchIdRef.current = id;
      return () => {
        navigator.geolocation.clearWatch(id);
        watchIdRef.current = null;
      };
    }

    // Recorrido controlado sobre los vértices reales OpenStreetMap del corredor seleccionado
    const timer = setInterval(() => {
      const speedKmh = isPausedAtStop ? 0 : selectedRoute.mode === 'BRT_MEXIBUS' ? 36 : 29;
      if (isPausedAtStop) {
        stationarySecRef.current += 2.5;
      } else {
        stationarySecRef.current = 0;
        progressMetersRef.current =
          (progressMetersRef.current + (speedKmh / 3.6) * 2.5) % totalLenM;
      }

      const sampled = samplePointAlongPolyline(
        selectedVariant.coordinates,
        progressMetersRef.current / totalLenM,
      );
      // Si se activa prueba de desvío, desplaza ~185 m perpendicularmente fuera del corredor
      const devOffset = simulateDeviation ? 0.00175 : 0;
      processSample(
        sampled.latitude + devOffset,
        sampled.longitude + devOffset,
        speedKmh,
        sampled.headingDeg,
        7.5,
      );
    }, 2500);

    return () => clearInterval(timer);
  }, [
    activeShift,
    flushTelemetryOutbox,
    gpsSource,
    isPausedAtStop,
    selectedRoute,
    selectedVariant,
    simulateDeviation,
    simulateOffline,
  ]);

  // Botón SOS Discreto Silencioso de Cabina (sin destellos ni alarmas que expongan al operador)
  const handleDiscreteCabinSos = async () => {
    try {
      const res = await apiFetch<{ sos: { folio: string } }>(
        '/api/v1/sos/alerts',
        {
          method: 'POST',
          body: JSON.stringify({
            originRole: 'DRIVER',
            category: 'DISCRETE_CABIN_PANIC',
            silentDiscrete: true,
            routeId: selectedRoute?.id,
            vehicleId: selectedVehicle?.id,
            shiftId: activeShift?.id,
            latitude: driverPos?.latitude ?? selectedVariant?.stops[0]?.latitude,
            longitude: driverPos?.longitude ?? selectedVariant?.stops[0]?.longitude,
            message: 'Activación silenciosa de botón discreto de pánico en cabina.',
          }),
        },
      );
      setSosDiscreteAck(`SOS silencioso recibido (${res.sos.folio}) · Unidad oculta al público`);
    } catch {
      setSosDiscreteAck('SOS encolado · Marque 911 si requiere auxilio inmediato');
    }
  };

  // Validador QR Ed25519 / NFC a bordo (con operación limitada sin red y antifraude)
  const handleValidateFare = async (mediaType: 'QR_DYNAMIC' | 'NFC_CARD', overridePayload?: string) => {
    if (!selectedRoute || !selectedVehicle) return;
    const payload =
      overridePayload ??
      (mediaType === 'NFC_CARD'
        ? `MOVIMEX-NFC-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
        : qrInput.trim());

    if (!payload) {
      setErrorBanner('Pega o escanea el pase del pasajero o usa tarjeta.');
      return;
    }

    const fareMinorMxn = Math.round(selectedRoute.fareMxn * 100);
    const idempotencyKey = `val-${selectedVehicle.id}-${Date.now()}`;

    if (simulateOffline) {
      if (isOfflineFareNonceUsed(payload)) {
        setErrorBanner('Antifraude Offline: Este código QR ya fue presentado previamente en cabina.');
        return;
      }
      if (fareMinorMxn > 2500) {
        setErrorBanner('Antifraude Offline: Importe excede el tope sin conexión.');
        return;
      }
      markOfflineFareNonceUsed(payload);
      const current = loadPendingOfflineFares();
      const updated = [
        ...current,
        {
          idempotencyKey,
          mediaType,
          qrPayloadOrCardUid: payload,
          routeId: selectedRoute.id,
          routeCode: selectedRoute.code,
          vehicleId: selectedVehicle.id,
          shiftId: activeShift?.id,
          fareMinorMxn,
          capturedAt: new Date().toISOString(),
        },
      ];
      savePendingOfflineFares(updated);
      setPendingOfflineFaresCount(updated.length);
      setLastFareReceipt(
        `Abordaje Offline Autorizado ($${selectedRoute.fareMxn.toFixed(2)} MXN) · Pendiente conciliar al recuperar red`,
      );
      setQrInput('');
      return;
    }

    try {
      const res = await apiFetch<{ receipt: LedgerTransactionEntry }>('/api/v1/payments/validate', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          mediaType,
          qrPayloadOrCardUid: payload,
          routeId: selectedRoute.id,
          vehicleId: selectedVehicle.id,
          shiftId: activeShift?.id,
          fareMinorMxn,
          validatedOffline: false,
        }),
      });
      setLastFareReceipt(
        `Pasaje Liquidado: $${(res.receipt.amountMinorMxn / 100).toFixed(2)} MXN · Folio ${res.receipt.id}`,
      );
      setQrInput('');
      setErrorBanner(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Validación rechazada');
    }
  };

  // Presentar aclaración o apelación formal en Trust & Safety (solo con unidad detenida)
  const handleSubmitClarification = async (caseId: string) => {
    if (!clarificationText.trim()) return;
    try {
      const res = await apiFetch<{ trustCase: TrustSafetyCase }>(
        `/api/v1/trust/cases/${caseId}/clarification`,
        {
          method: 'POST',
          body: JSON.stringify({
            statement: clarificationText.trim(),
            isAppeal: isAppealCheck,
          }),
        },
      );
      setDriverTrustCases((prev) =>
        prev.map((c) => (c.id === caseId ? res.trustCase : c)),
      );
      setClarificationText('');
      setStatusBanner(`Aclaración registrada en expediente ${res.trustCase.folio} para revisión humana.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Error al enviar aclaración');
    }
  };

  const displayedRoutes = useMemo(() => {
    return routes.filter((r) => {
      if (
        catalogScope === 'CONCESSION' &&
        user?.organizationId &&
        !r.organizationIds.includes(user.organizationId)
      ) {
        return false;
      }
      if (regionFilter !== 'ALL' && r.regionCode !== regionFilter) return false;
      return true;
    });
  }, [catalogScope, regionFilter, routes, user?.organizationId]);

  const selectedVisualKind = useMemo(
    () => resolveFleetVisualKind(selectedVehicle?.vehicleType ?? 'BUS_STANDARD', selectedRoute?.mode),
    [selectedRoute?.mode, selectedVehicle?.vehicleType],
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden select-none">
      {/* LIENZO CARTOGRÁFICO 3D DE BORDE A BORDE (100VW × 100VH) */}
      <div className="fixed inset-0 z-0">
        <DriverMap
          theme={theme}
          routes={routes}
          selectedRoute={selectedRoute}
          vehicleType={selectedVehicle?.vehicleType}
          directionId={directionId}
          driverPosition={driverPos}
          followCabin={followCabin}
          onSelectRoute={(rId) => {
            if (!isMovingInService) setSelectedRouteId(rId);
          }}
        />
      </div>

      {/* BARRA SUPERIOR ÚNICA DE VIDRIO TRANSLÚCIDO */}
      <header className="pointer-events-none fixed inset-x-3 top-3 z-30 flex flex-col items-center gap-2">
        <div className="cabin-panel pointer-events-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 rounded-[22px] px-3.5 py-2">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl font-bold text-white"
              style={{
                background: 'linear-gradient(135deg, #14b89a 0%, #0284c7 100%)',
                boxShadow: '0 0 16px rgba(20, 184, 154, 0.42)',
              }}
            >
              <NavigationArrow size={18} weight="fill" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold tracking-tight">CABINA EDOMEX</span>
                <span
                  className="rounded-full px-2 py-0.5 font-mono-tabular text-[10.5px] font-bold"
                  style={{
                    backgroundColor: activeShift
                      ? 'var(--accent-eden-soft)'
                      : 'var(--surface-elevated)',
                    color: activeShift ? 'var(--accent-eden)' : 'var(--ink-secondary)',
                  }}
                >
                  {activeShift ? '● GPS Activo' : '○ Fuera de turno'}
                </span>
              </div>
              <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                {FLEET_VISUAL_KIND_LABELS[selectedVisualKind]}{' '}
                <strong className="font-mono-tabular">{selectedVehicle?.economicNumber}</strong>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!activeShift && (
              <select
                aria-label="Cambiar operador"
                className="cabin-input px-2.5 py-1.5 text-xs font-semibold"
                value={activePreset.presetKey}
                onChange={(e) => {
                  const found = CABIN_OPERATOR_PRESETS.find((p) => p.presetKey === e.target.value);
                  if (found) void loginWithPreset(found);
                }}
              >
                {CABIN_OPERATOR_PRESETS.map((p) => (
                  <option key={p.presetKey} value={p.presetKey}>
                    {p.quickLabel}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setFollowCabin((f) => !f)}
              className="cabin-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: followCabin ? 'var(--accent-eden-soft)' : 'var(--surface-elevated)',
                color: followCabin ? 'var(--accent-eden)' : 'var(--ink-secondary)',
                border: `1px solid ${followCabin ? 'var(--glass-border-active)' : 'var(--border-subtle)'}`,
              }}
            >
              <Compass size={15} weight={followCabin ? 'fill' : 'regular'} />
              3D
            </button>

            <button
              type="button"
              onClick={() => setSimulateOffline((v) => !v)}
              className="cabin-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: simulateOffline
                  ? 'var(--status-warning-soft)'
                  : 'var(--surface-elevated)',
                color: simulateOffline ? 'var(--status-warning)' : 'var(--ink-primary)',
                border: `1px solid ${simulateOffline ? 'var(--status-warning)' : 'var(--border-strong)'}`,
              }}
            >
              {simulateOffline ? <CloudSlash size={15} /> : <CloudArrowUp size={15} />}
              {simulateOffline ? `Cola (${outboxDepth})` : `-${bwStats.savedPercentage}% datos`}
            </button>

            <button
              type="button"
              onClick={() => setQuickSettingsOpen(true)}
              className="cabin-btn cabin-elevated flex cursor-pointer items-center justify-center rounded-xl px-2.5"
              aria-label="Ajustes rápidos"
            >
              <GearSix size={17} />
            </button>

            <button
              type="button"
              onClick={() => {
                const nextMode = theme === 'dark' ? 'light' : 'dark';
                setDriverSettings((prev) => ({ ...prev, themePreference: nextMode }));
              }}
              className="cabin-btn cabin-elevated flex cursor-pointer items-center justify-center rounded-xl px-2.5"
              aria-label="Tema"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </div>

        {(errorBanner || statusBanner || sosDiscreteAck) && (
          <div
            className="cabin-panel pointer-events-auto flex w-full max-w-2xl items-center justify-between rounded-2xl px-3.5 py-1.5 text-xs font-semibold"
            style={{
              borderColor: errorBanner ? 'var(--status-critical)' : 'var(--glass-border-active)',
              color: errorBanner ? 'var(--status-critical)' : 'var(--accent-eden)',
            }}
          >
            <span className="truncate">{errorBanner ?? sosDiscreteAck ?? statusBanner}</span>
            <button
              type="button"
              className="ml-3 cursor-pointer border-0 bg-transparent text-xs font-bold"
              style={{ color: 'inherit' }}
              onClick={() => {
                setErrorBanner(null);
                setStatusBanner(null);
                setSosDiscreteAck(null);
              }}
            >
              OK
            </button>
          </div>
        )}
      </header>

      {/* BENTO GLASS DE CABINA: HUD < 1S EN MARCHA O PREPARACIÓN MINIMALISTA */}
      <aside className="cabin-panel cabin-scroll pointer-events-auto fixed bottom-3 left-3 right-3 z-20 flex h-fit max-h-[54vh] flex-col overflow-y-auto rounded-[26px] p-3.5 md:top-20 md:right-auto md:bottom-auto md:max-h-[calc(100vh-6rem)] md:w-[380px]">
        {isMovingInService && activeShift ? (
          <div className="flex flex-col gap-3">
            <div className="cabin-elevated rounded-2xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded-lg px-2 py-0.5 font-mono-tabular text-xs font-extrabold text-white"
                    style={{ backgroundColor: `#${activeShift.routeColorHex}` }}
                  >
                    {activeShift.routeCode}
                  </span>
                  <VehicleStudioRender
                    kind={selectedVisualKind}
                    accentHex={`#${activeShift.routeColorHex}`}
                    size="sm"
                  />
                </div>
                <span
                  className="rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold"
                  style={{
                    backgroundColor: driverPos?.isOffRoute
                      ? 'var(--status-critical-soft)'
                      : 'var(--accent-eden-soft)',
                    color: driverPos?.isOffRoute
                      ? 'var(--status-critical)'
                      : 'var(--accent-eden)',
                  }}
                >
                  {driverPos?.isOffRoute
                    ? `● Desvío ${Math.round(guidance?.offRouteDistanceM ?? 180)}m`
                    : '● En ruta'}
                </span>
              </div>

              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[10.5px] font-bold uppercase" style={{ color: 'var(--ink-secondary)' }}>
                    Próxima parada
                  </div>
                  <div className="truncate text-base font-extrabold">
                    {guidance?.nextStop?.name ?? activeShift.headsign}
                  </div>
                  {guidance?.etaNextStopSeconds !== null && guidance?.etaNextStopSeconds !== undefined && (
                    <div className="font-mono-tabular text-xs font-bold" style={{ color: 'var(--accent-eden)' }}>
                      {Math.max(1, Math.round(guidance.etaNextStopSeconds / 60))} min · {guidance.distanceToNextStopM} m
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <div className="font-display-hero text-[50px]">
                    {Math.round(driverPos?.speedKmh ?? 0)}
                  </div>
                  <div className="font-mono-tabular text-[10.5px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    km/h
                  </div>
                </div>
              </div>
            </div>

            <div className="cabin-elevated flex items-center justify-between rounded-2xl px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-semibold">
                <BatteryCharging size={17} style={{ color: 'var(--accent-eden)' }} />
                {humanizeMotionProfileState(motionProfile.state)}
              </span>
              <span className="font-mono-tabular font-bold" style={{ color: 'var(--accent-eden)' }}>
                -{(bwStats.savedBytes / 1024).toFixed(1)} KB
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPausedAtStop(true)}
                className="cabin-btn cabin-drive-btn cabin-elevated flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-bold"
              >
                <Pause size={18} weight="fill" />
                Parada
              </button>

              <button
                type="button"
                onClick={() => setSimulateDeviation((d) => !d)}
                className="cabin-btn cabin-drive-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl px-3 text-xs font-bold"
                style={{
                  backgroundColor: simulateDeviation
                    ? 'var(--status-warning-soft)'
                    : 'var(--surface-elevated)',
                  color: simulateDeviation ? 'var(--status-warning)' : 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <Warning size={17} />
                {simulateDeviation ? 'En Ruta' : 'Desvío'}
              </button>

              <button
                type="button"
                onClick={handleDiscreteCabinSos}
                className="cabin-btn cabin-drive-btn col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-xs font-extrabold"
                style={{
                  backgroundColor: 'var(--status-critical-soft)',
                  color: 'var(--status-critical)',
                  border: '1px solid var(--status-critical)',
                }}
              >
                <ShieldWarning size={20} weight="fill" />
                SOS SILENCIOSO PRIORITARIO
              </button>

              <button
                type="button"
                onClick={handleEndShift}
                className="cabin-btn cabin-drive-btn cabin-elevated col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold"
              >
                <Stop size={16} weight="fill" />
                Cerrar Turno y Apagar GPS
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <VehicleStudioRender
                  kind={selectedVisualKind}
                  accentHex={selectedRoute ? `#${selectedRoute.colorHex}` : '#14B89A'}
                  size="sm"
                />
                <div>
                  <div className="text-xs font-extrabold">
                    {FLEET_VISUAL_KIND_LABELS[selectedVisualKind]} · {selectedVehicle?.economicNumber}
                  </div>
                  {selectedRoute && (
                    <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      {selectedRoute.code} · ${selectedRoute.fareMxn.toFixed(2)} MXN
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCabinSheetExpanded((v) => !v)}
                className="cabin-btn cabin-elevated flex cursor-pointer items-center justify-center rounded-xl px-2.5"
                aria-label={cabinSheetExpanded ? 'Contraer' : 'Expandir'}
              >
                {cabinSheetExpanded ? <CaretDown size={15} /> : <CaretUp size={15} />}
              </button>
            </div>

            <div className="cabin-elevated flex flex-col gap-2 rounded-2xl p-2.5">
              {!activeShift ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Unidad vinculada"
                      className="cabin-input w-full px-2.5 py-2 text-xs font-semibold"
                      value={selectedVehicleId}
                      onChange={(e) => setSelectedVehicleId(e.target.value)}
                    >
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.economicNumber} · {v.licensePlate}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Señal GPS"
                      className="cabin-input w-full px-2.5 py-2 text-xs font-semibold"
                      value={gpsSource}
                      onChange={(e) =>
                        setGpsSource(
                          e.target.value as 'CONTROLLED_ROUTE_TEST' | 'HARDWARE_GNSS',
                        )
                      }
                    >
                      <option value="CONTROLLED_ROUTE_TEST">Ruta de prueba</option>
                      <option value="HARDWARE_GNSS">Ubicación del teléfono</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDirectionId(0)}
                      className="cabin-btn cursor-pointer rounded-xl px-2 py-1 text-xs font-bold"
                      style={{
                        backgroundColor:
                          directionId === 0 ? 'var(--accent-eden-soft)' : 'var(--surface-elevated)',
                        color: directionId === 0 ? 'var(--accent-eden)' : 'var(--ink-secondary)',
                        border: `1px solid ${directionId === 0 ? 'var(--glass-border-active)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      Ida
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectionId(1)}
                      className="cabin-btn cursor-pointer rounded-xl px-2 py-1 text-xs font-bold"
                      style={{
                        backgroundColor:
                          directionId === 1 ? 'var(--accent-eden-soft)' : 'var(--surface-elevated)',
                        color: directionId === 1 ? 'var(--accent-eden)' : 'var(--ink-secondary)',
                        border: `1px solid ${directionId === 1 ? 'var(--glass-border-active)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      Vuelta
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartShift}
                    className="cabin-btn flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    <Play size={17} weight="fill" />
                    Iniciar Turno · {selectedRoute?.code ?? 'Línea'}
                  </button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsPausedAtStop(false)}
                    className="cabin-btn flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    <Play size={15} weight="fill" />
                    Reanudar
                  </button>
                  <button
                    type="button"
                    onClick={handleEndShift}
                    className="cabin-btn cabin-elevated flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-bold"
                  >
                    <SignOut size={15} />
                    Cerrar Turno
                  </button>
                </div>
              )}
            </div>

            {cabinSheetExpanded && (
              <>
                <div role="tablist" aria-label="Secciones de cabina" className="glass-tablist">
                  {(
                    [
                      { id: 'routes', label: 'Líneas', icon: Path },
                      { id: 'validator', label: 'QR / NFC', icon: QrCode },
                      { id: 'trust', label: 'Casos', icon: Gavel },
                      { id: 'telemetry', label: 'Datos', icon: Lightning },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(t.id)}
                        className="glass-tab"
                      >
                        <Icon size={14} />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {activeTab === 'routes' && (
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        aria-label="Alcance"
                        className="cabin-input px-2.5 py-1.5 text-xs"
                        value={catalogScope}
                        onChange={(e) => setCatalogScope(e.target.value as 'ALL_EDOMEX' | 'CONCESSION')}
                      >
                        <option value="ALL_EDOMEX">Todo Edomex ({routes.length})</option>
                        <option value="CONCESSION">Mi Empresa</option>
                      </select>
                      <select
                        aria-label="Región"
                        className="cabin-input px-2.5 py-1.5 text-xs"
                        value={regionFilter}
                        onChange={(e) => setRegionFilter(e.target.value)}
                      >
                        <option value="ALL">6 Regiones</option>
                        {Object.entries(REGION_LABELS).map(([code, name]) => (
                          <option key={code} value={code}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex max-h-[34vh] flex-col gap-1.5 overflow-y-auto pr-0.5">
                      {displayedRoutes.map((r) => {
                        const isSel = r.id === selectedRouteId;
                        const v =
                          r.variants.find((vr) => vr.directionId === directionId) ?? r.variants[0]!;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setSelectedRouteId(r.id)}
                            className="cabin-elevated flex cursor-pointer items-center justify-between gap-2 rounded-2xl p-2.5 text-left"
                            style={{
                              borderColor: isSel ? `#${r.colorHex}` : 'var(--border-subtle)',
                              borderWidth: isSel ? '1.5px' : '1px',
                            }}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="rounded px-1.5 py-0.5 font-mono-tabular text-[11px] font-extrabold text-white"
                                  style={{ backgroundColor: `#${r.colorHex}` }}
                                >
                                  {r.code}
                                </span>
                                <span className="truncate text-xs font-bold">{r.shortName}</span>
                              </div>
                              <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                                {v.stops.length} paradas · {(v.totalLengthM / 1000).toFixed(1)} km
                              </div>
                            </div>
                            <span className="shrink-0 font-mono-tabular text-xs font-bold">
                              ${r.fareMxn.toFixed(2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeTab === 'validator' && (
                  <div className="cabin-elevated flex flex-col gap-2 rounded-2xl p-3">
                    <input
                      aria-label="Pase QR del pasajero"
                      className="cabin-input px-3 py-2 font-mono-tabular text-xs"
                      placeholder="Pega o escanea el pase del pasajero..."
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleValidateFare('QR_DYNAMIC')}
                        className="cabin-btn cursor-pointer rounded-xl px-3 py-2 text-xs font-extrabold text-white"
                        style={{ backgroundColor: 'var(--accent-eden)' }}
                      >
                        Validar QR
                      </button>
                      <button
                        type="button"
                        onClick={() => handleValidateFare('NFC_CARD')}
                        className="cabin-btn cabin-elevated cursor-pointer rounded-xl px-3 py-2 text-xs font-bold"
                      >
                        Tarjeta NFC
                      </button>
                    </div>
                    {pendingOfflineFaresCount > 0 && (
                      <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--status-warning)' }}>
                        <span>Pasajes guardados sin señal: {pendingOfflineFaresCount}</span>
                        <button
                          type="button"
                          onClick={() => void drainOfflineFaresBatch()}
                          className="cabin-btn cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold text-white"
                          style={{ backgroundColor: 'var(--accent-eden)' }}
                        >
                          Enviar ({pendingOfflineFaresCount})
                        </button>
                      </div>
                    )}
                    {lastFareReceipt && (
                      <div
                        className="rounded-xl p-2 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--accent-eden-soft)',
                          color: 'var(--accent-eden)',
                        }}
                      >
                        <CheckCircle size={14} className="mr-1 inline" />
                        {lastFareReceipt}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'trust' && (
                  <div className="flex flex-col gap-2">
                    {driverTrustCases.length === 0 ? (
                      <div className="cabin-elevated rounded-2xl p-3 text-center text-xs" style={{ color: 'var(--ink-secondary)' }}>
                        Sin reportes activos ({activePreset.operator.badgeCode}).
                      </div>
                    ) : (
                      driverTrustCases.map((tc) => (
                        <div key={tc.id} className="cabin-elevated flex flex-col gap-2 rounded-2xl p-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-mono-tabular font-bold">
                              {tc.folio} · {tc.routeCode}
                            </span>
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                              style={{
                                backgroundColor: 'var(--accent-eden-soft)',
                                color: 'var(--accent-eden)',
                              }}
                            >
                              {humanizeTrustStatus(tc.status)}
                            </span>
                          </div>
                          <div className="text-[11.5px]">{tc.description}</div>
                          <textarea
                            rows={2}
                            className="cabin-input p-2 text-xs"
                            placeholder="Aclaración del operador..."
                            value={clarificationText}
                            onChange={(e) => setClarificationText(e.target.value)}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-1.5 text-[11px]">
                              <input
                                type="checkbox"
                                checked={isAppealCheck}
                                onChange={(e) => setIsAppealCheck(e.target.checked)}
                              />
                              Apelación
                            </label>
                            <button
                              type="button"
                              onClick={() => handleSubmitClarification(tc.id)}
                              className="cabin-btn cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold text-white"
                              style={{ backgroundColor: 'var(--accent-eden)' }}
                            >
                              Enviar
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {activeTab === 'telemetry' && (
                  <div className="flex flex-col gap-2">
                    <div className="cabin-elevated grid grid-cols-2 gap-2.5 rounded-2xl p-3 text-xs">
                      <div>
                        <div style={{ color: 'var(--ink-secondary)' }}>Ahorro Móvil</div>
                        <div className="font-display-hero mt-0.5 text-[34px]" style={{ color: 'var(--accent-eden)' }}>
                          {bwStats.savedPercentage}%
                        </div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--ink-secondary)' }}>Datos Ahorrados</div>
                        <div className="font-display-hero mt-0.5 text-[30px]">
                          {(bwStats.savedBytes / 1024).toFixed(1)}
                          <span className="ml-1 text-xs font-semibold">KB</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleDiscreteCabinSos}
                      className="cabin-btn flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-3 py-2 text-xs font-extrabold"
                      style={{
                        backgroundColor: 'var(--status-critical-soft)',
                        color: 'var(--status-critical)',
                        border: '1px solid var(--status-critical)',
                      }}
                    >
                      <ShieldWarning size={17} weight="fill" />
                      SOS Silencioso
                    </button>

                    {shiftHistory.length > 0 && (
                      <div className="cabin-elevated flex flex-col gap-1 rounded-2xl p-2.5 text-[11px]">
                        {shiftHistory.slice(0, 3).map((h) => (
                          <div key={h.shiftId} className="flex items-center justify-between">
                            <strong>{h.routeCode} · {h.vehicleEconomic}</strong>
                            <span className="font-mono-tabular">-{h.kbSaved} KB</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </aside>

      {/* PÍLDORA INFERIOR FLOTANTE DEL CORREDOR VIAL ACTIVO */}
      {selectedRoute && selectedVariant && (
        <div className="cabin-glass pointer-events-auto fixed right-16 bottom-4 z-10 hidden items-center gap-2 rounded-full px-4 py-2 text-xs md:flex">
          <Bus size={15} style={{ color: `#${selectedRoute.colorHex}` }} />
          <strong>{selectedRoute.code}</strong>
          <span>{selectedVariant.headsign}</span>
          <span className="font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
            · {selectedVariant.stops.length} paradas · {(selectedVariant.totalLengthM / 1000).toFixed(1)} km
          </span>
        </div>
      )}

      <DriverQuickSettingsModal
        open={quickSettingsOpen}
        onClose={() => setQuickSettingsOpen(false)}
        settings={driverSettings}
        onChange={setDriverSettings}
        onTestVoice={() =>
          speakDriverFriendly(
            `Siguiente parada en ${selectedRoute?.code ?? 'tu ruta'}: ${guidance?.nextStop?.name ?? selectedVariant?.headsign ?? 'estación cercana'}.`,
          )
        }
      />
    </div>
  );
}
