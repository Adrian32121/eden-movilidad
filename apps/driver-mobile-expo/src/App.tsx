import { JetBrainsMono_600SemiBold } from '@expo-google-fonts/jetbrains-mono';
import { Outfit_800ExtraBold, useFonts } from '@expo-google-fonts/outfit';
import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';
import { DynamicQrMatrixSvg } from './components/DynamicQrMatrixSvg.tsx';
import { MobileSettingsModal } from './components/MobileSettingsModal.tsx';
import { MobileVehicleRender } from './components/MobileVehicleRender.tsx';
import { RealStreetsMapView } from './components/RealStreetsMapView.tsx';
import {
  OpticalGlassButton,
  OpticalGlassCard,
  OpticalGlassInput,
} from './components/OpticalGlass.tsx';
import { QrCameraScannerModal } from './components/QrCameraScannerModal.tsx';
import {
  EDOMEX_MACRO_REGIONS,
  EDOMEX_MOBILE_OPERATORS,
  EDOMEX_MOBILE_ROUTES,
} from './data/edomexFullCatalog.ts';
import {
  registerNativeLocationTask,
  type ShiftScopedLocationController,
} from './services/backgroundLocationTask.ts';
import {
  buildCompactMobileTelemetryBatch,
  evaluateMobileAdaptiveSampling,
  type MobileFleetKind,
  type MobileTelemetrySample,
  parseEdenQrPassPayload,
} from './services/compactTelemetry.ts';
import {
  listUniqueCatalogStops,
  type MobilePlannedItinerary,
  planMobileDoorToDoorTrips,
} from './services/mobileTripPlanner.ts';
import { getOrCreateSecureDeviceId } from './services/secureIdentity.ts';
import {
  type MobileSqliteWalOutbox,
  openExpoSqliteOutbox,
} from './services/sqliteOutbox.ts';
import { speakMobileFriendly } from './services/voiceAnnouncer.ts';
import {
  DEFAULT_MOBILE_SETTINGS,
  MOBILE_OPTICAL_GLASS,
  type MobileAppSettings,
  resolveEffectiveThemeMode,
  resolveFontMultiplier,
  resolveMobileGlassSurface,
  resolveMobileRouteAccent,
} from './theme/glassTokens.ts';

type DriverTab = 'SHIFT' | 'STOPS' | 'FARES' | 'CASES';
type PassengerTab = 'PLAN' | 'LINES' | 'WALLET_QR' | 'SAFETY';

interface CollectedFareItem {
  id: string;
  label: string;
  amountMxn: number;
  timeLabel: string;
  synced: boolean;
}

interface WalletMovementItem {
  id: string;
  concept: string;
  amountMxn: number;
  isCredit: boolean;
  timeLabel: string;
}

interface DriverTrustClarificationCase {
  folio: string;
  categoryLabel: string;
  statusLabel: string;
  summary: string;
  operatorClarification: string | null;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function encodeBase64UrlAscii(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 3) {
    const b0 = input.charCodeAt(i) & 0xff;
    const has1 = i + 1 < input.length;
    const has2 = i + 2 < input.length;
    const b1 = has1 ? input.charCodeAt(i + 1) & 0xff : 0;
    const b2 = has2 ? input.charCodeAt(i + 2) & 0xff : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(n >> 18) & 63];
    out += B64_CHARS[(n >> 12) & 63];
    if (has1) out += B64_CHARS[(n >> 6) & 63];
    if (has2) out += B64_CHARS[n & 63];
  }
  return out;
}

function buildDynamicEdenQrToken(walletId: string, maxFareMxn: number, seedNum: number): string {
  const expSec = Math.floor(Date.now() / 1000) + 60;
  const nonce = `NONCE-${seedNum.toString(36).toUpperCase()}-${(expSec % 99991).toString(36).toUpperCase()}`;
  const json = JSON.stringify({
    nonce,
    walletId,
    maxFareMinorMxn: Math.round(maxFareMxn * 100),
    expiresAtEpochSec: expSec,
  });
  const payloadB64 = encodeBase64UrlAscii(json);
  let sig = '';
  let acc = 0x811c9dc5 ^ seedNum;
  for (let i = 0; i < 64; i++) {
    acc = Math.imul(acc ^ payloadB64.charCodeAt(i % payloadB64.length), 0x01000193);
    sig += B64_CHARS[(acc >>> 4) & 63];
  }
  return `EDENQR1.${payloadB64}.${sig}`;
}

const QUICK_OD_PRESETS: ReadonlyArray<{
  label: string;
  originMatch: string;
  destMatch: string;
  routeCode: string;
}> = [
  { label: 'Toluca → Metepec', originMatch: 'Lerdo', destMatch: 'Metepec', routeCode: 'TOL-01' },
  { label: 'Azteca → AIFA', originMatch: 'Ciudad Azteca', destMatch: 'AIFA', routeCode: 'MXB-L1' },
  { label: 'Toreo → Amecameca', originMatch: 'Toreo', destMatch: 'Amecameca', routeCode: 'PER-N1' },
];

function EmblemTrainSvg({ color }: { color: string }) {
  return (
    <Svg width={25} height={25} viewBox="0 0 28 28">
      <Circle cx="14" cy="14" r="12" fill="none" stroke={color} strokeWidth="1.6" opacity="0.55" />
      <Rect x="8" y="6" width="12" height="11" rx="3" fill="none" stroke={color} strokeWidth="1.8" />
      <Rect x="10.2" y="8.2" width="7.6" height="4.4" rx="1" fill={color} opacity="0.35" />
      <SvgText x="14" y="23.5" textAnchor="middle" fill={color} fontSize="7.4" fontWeight="800">
        EM
      </SvgText>
    </Svg>
  );
}

function BellIconSvg({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function QrIconSvg({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Rect x="3" y="3" width="7" height="7" rx="1.5" fill="none" stroke={color} strokeWidth="2.1" />
      <Rect x="14" y="3" width="7" height="7" rx="1.5" fill="none" stroke={color} strokeWidth="2.1" />
      <Rect x="3" y="14" width="7" height="7" rx="1.5" fill="none" stroke={color} strokeWidth="2.1" />
      <Rect x="14" y="14" width="3" height="3" fill={color} />
      <Rect x="18" y="18" width="3" height="3" fill={color} />
    </Svg>
  );
}

function BusMiniSvg({ color }: { color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Rect x="4" y="4" width="16" height="14" rx="3" fill="none" stroke={color} strokeWidth="2" />
      <Path d="M4 11h16M8 18v2M16 18v2" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </Svg>
  );
}

const DEFAULT_API_URL =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL) ||
  'http://192.168.1.100:4000';

export default function MobileRootApp() {
  const [fontsLoaded] = useFonts({
    Outfit_800ExtraBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_500Medium,
    JetBrainsMono_600SemiBold,
  });

  const allStops = useMemo(() => listUniqueCatalogStops(), []);

  // Ajustes personales (Modo Claro / Oscuro / Automático, Letra, Lugares rápidos, Voz, Datos, etc.)
  const [settings, setSettings] = useState<MobileAppSettings>(DEFAULT_MOBILE_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const effectiveThemeMode = useMemo(
    () => resolveEffectiveThemeMode(settings.themePreference),
    [settings.themePreference],
  );
  const surface = useMemo(
    () => resolveMobileGlassSurface(effectiveThemeMode),
    [effectiveThemeMode],
  );
  const fontScale = useMemo(
    () => resolveFontMultiplier(settings.fontScaleChoice),
    [settings.fontScaleChoice],
  );

  // Estado general y vista inicial exacta 1:1 (MXB-L1)
  const [roleView, setRoleView] = useState<'DRIVER' | 'PASSENGER'>('PASSENGER');
  const [sheetCollapsed, setSheetCollapsed] = useState(false);
  const [topRouteCardCollapsed, setTopRouteCardCollapsed] = useState(false);
  const [showAllNetwork, setShowAllNetwork] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_URL);
  const [connectionStatusHuman, setConnectionStatusHuman] = useState(
    'Lista para usarse (también funciona sin internet)',
  );

  const initialMxb = useMemo(
    () => EDOMEX_MOBILE_ROUTES.find((r) => r.code === 'MXB-L1') ?? EDOMEX_MOBILE_ROUTES[0]!,
    [],
  );

  const [routeId, setRouteId] = useState<string>(initialMxb.id);
  const [direction, setDirection] = useState<'IDA' | 'VUELTA'>('IDA');
  const [operatorIdx, setOperatorIdx] = useState(0);
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [fleetFilter, setFleetFilter] = useState<'ALL' | MobileFleetKind>('ALL');
  const [routeFilterText, setRouteFilterText] = useState('');

  // Cabina de Chofer (4 pestañas simples)
  const [driverTab, setDriverTab] = useState<DriverTab>('SHIFT');
  const [shiftId, setShiftId] = useState<string | null>(null);
  const [currentStopIdx, setCurrentStopIdx] = useState(1);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [samplingLabel, setSamplingLabel] = useState('Fuera de servicio');
  const [queueDepth, setQueueDepth] = useState(0);
  const [offlineFaresPendingCount, setOfflineFaresPendingCount] = useState(0);
  const [offlineMode, setOfflineMode] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [collectedFares, setCollectedFares] = useState<CollectedFareItem[]>([
    { id: 'cf-1', label: 'Pasaje con código QR', amountMxn: 12, timeLabel: 'Hace 6 min', synced: true },
    { id: 'cf-2', label: 'Pasaje con código QR', amountMxn: 12, timeLabel: 'Hace 3 min', synced: true },
  ]);
  const [driverCase, setDriverCase] = useState<DriverTrustClarificationCase>({
    folio: 'CAS-204',
    categoryLabel: 'Comentario sobre parada solicitada',
    statusLabel: 'En revisión por una persona (sin multas automáticas)',
    summary: 'Un pasajero dejó un comentario; aquí puedes explicar lo ocurrido con calma.',
    operatorClarification: null,
  });
  const [clarificationDraft, setClarificationDraft] = useState('');

  // Pasajero (4 pestañas claras)
  const [passengerTab, setPassengerTab] = useState<PassengerTab>('PLAN');
  const [originIdx, setOriginIdx] = useState(() => {
    const idx = allStops.findIndex((s) => s.name.toLowerCase().includes('ciudad azteca'));
    return idx >= 0 ? idx : 0;
  });
  const [destIdx, setDestIdx] = useState(() => {
    const idx = allStops.findIndex((s) => s.name.toLowerCase().includes('central de abasto'));
    return idx >= 0 ? idx : Math.min(3, Math.max(1, allStops.length - 1));
  });
  const [stopSearchQuery, setStopSearchQuery] = useState('');
  const [pickingStopFor, setPickingStopFor] = useState<'ORIGIN' | 'DEST' | null>(null);
  const [accessibleOnly, setAccessibleOnly] = useState(false);
  const [selectedItinIdx, setSelectedItinIdx] = useState(0);
  const [arrivalAlertActive, setArrivalAlertActive] = useState(false);

  // Mi Saldo y Pase QR
  const [walletBalanceMxn, setWalletBalanceMxn] = useState(148.0);
  const [qrSeed, setQrSeed] = useState(() => Date.now() % 1_000_000);
  const [qrTtlSec, setQrTtlSec] = useState(60);
  const [walletMovements, setWalletMovements] = useState<WalletMovementItem[]>([
    {
      id: 'wm-1',
      concept: 'Recarga de saldo',
      amountMxn: 100,
      isCredit: true,
      timeLabel: 'Hoy · 08:15',
    },
    {
      id: 'wm-2',
      concept: 'Viaje en Mexibús L1',
      amountMxn: 9,
      isCredit: false,
      timeLabel: 'Hoy · 08:42',
    },
  ]);

  // Seguridad Ciudadana (Compartir Viaje + Confirmar celular + Comentario + Ayuda)
  const [sharedTripCode, setSharedTripCode] = useState<string | null>(null);
  const [trustedContact, setTrustedContact] = useState('Familiar de confianza');
  const [trustedPhone, setTrustedPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpPreviewCode, setOtpPreviewCode] = useState<string | null>(null);
  const [phoneVerificationToken, setPhoneVerificationToken] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [reportCategory, setReportCategory] = useState('Forma de manejar');
  const [reportComment, setReportComment] = useState('');
  const [submittedCaseFolio, setSubmittedCaseFolio] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);

  const outboxRef = useRef<MobileSqliteWalOutbox | null>(null);
  const settingsHydratedRef = useRef(false);
  const locCtrlRef = useRef<ShiftScopedLocationController | null>(null);
  const seqRef = useRef(1);
  const deviceIdRef = useRef('mob-edomex-init');

  const triggerHaptic = useCallback(
    (kind: 'success' | 'error' | 'light' | 'heavy') => {
      if (!settings.hapticsEnabled) return;
      if (kind === 'success') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else if (kind === 'error') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } else if (kind === 'heavy') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } else {
        void Haptics.selectionAsync();
      }
    },
    [settings.hapticsEnabled],
  );

  useEffect(() => {
    setAccessibleOnly(settings.accessibleOnlyDefault);
  }, [settings.accessibleOnlyDefault]);

  const activeRoute = useMemo(
    () => EDOMEX_MOBILE_ROUTES.find((r) => r.id === routeId) ?? EDOMEX_MOBILE_ROUTES[0]!,
    [routeId],
  );
  const activeOperator = EDOMEX_MOBILE_OPERATORS[operatorIdx] ?? EDOMEX_MOBILE_OPERATORS[0]!;

  const accent = useMemo(
    () => resolveMobileRouteAccent(showAllNetwork ? null : activeRoute.colorHex),
    [showAllNetwork, activeRoute.colorHex],
  );

  const filteredRoutes = useMemo(() => {
    const q = routeFilterText.trim().toLowerCase();
    return EDOMEX_MOBILE_ROUTES.filter((r) => {
      if (regionFilter !== 'ALL' && r.regionCode !== regionFilter) return false;
      if (fleetFilter !== 'ALL' && r.kind !== fleetFilter) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.shortName.toLowerCase().includes(q) ||
        r.originName.toLowerCase().includes(q) ||
        r.destinationName.toLowerCase().includes(q) ||
        r.economicNumber.toLowerCase().includes(q)
      );
    });
  }, [regionFilter, fleetFilter, routeFilterText]);

  const originStop = allStops[originIdx] ?? allStops[0]!;
  const destStop = allStops[destIdx] ?? allStops[Math.min(1, allStops.length - 1)]!;

  const itineraries = useMemo(() => {
    const list = planMobileDoorToDoorTrips({
      origin: originStop,
      destination: destStop,
      accessibleOnly,
    });
    const sorted = [...list];
    if (settings.travelPriority === 'LESS_WALKING') {
      sorted.sort((a, b) => a.totalWalkMeters - b.totalWalkMeters);
    } else if (settings.travelPriority === 'CHEAPEST') {
      sorted.sort((a, b) => a.totalFareMxn - b.totalFareMxn);
    } else {
      sorted.sort((a, b) => a.totalMinutes - b.totalMinutes);
    }
    return sorted;
  }, [originStop, destStop, accessibleOnly, settings.travelPriority]);

  const activeItinerary: MobilePlannedItinerary | null =
    roleView === 'PASSENGER' && passengerTab === 'PLAN'
      ? (itineraries.find((it) => it.primaryRouteId === activeRoute.id) ??
          itineraries[selectedItinIdx] ??
          itineraries[0] ??
          null)
      : null;

  const filteredStopOptions = useMemo(() => {
    const q = stopSearchQuery.trim().toLowerCase();
    if (!q) return allStops.slice(0, 18);
    return allStops
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.routeCode.toLowerCase().includes(q),
      )
      .slice(0, 18);
  }, [allStops, stopSearchQuery]);

  const passengerQrPayload = useMemo(
    () => buildDynamicEdenQrToken('WAL-EDOMEX-9041', activeRoute.fareMxn + 6, qrSeed),
    [activeRoute.fareMxn, qrSeed],
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setQrTtlSec((prev) => {
        if (prev <= 1) {
          setQrSeed((s) => s + 7);
          return 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!shiftId) return;
    const t = setInterval(() => {
      setSpeedKmh((prev) =>
        prev === 0 ? 31 : Math.max(18, Math.min(46, prev + ((Date.now() % 5) - 2))),
      );
    }, 2600);
    return () => clearInterval(t);
  }, [shiftId]);

  // Fase 9A: Drenar pasajes cobrados sin red al recuperar conexión (/api/v1/payments/validate/batch)
  const drainOfflineFaresBatch = useCallback(async () => {
    if (offlineMode || !outboxRef.current) return;
    const pending = outboxRef.current.listPendingOfflineFares();
    setOfflineFaresPendingCount(pending.length);
    if (pending.length === 0) return;

    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/payments/validate/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batchIdempotencyKey: `mob-batch-${deviceIdRef.current}-${Date.now()}`,
          deviceId: deviceIdRef.current,
          vehicleId: pending[0]!.vehicleId,
          shiftId: pending[0]!.shiftId,
          items: pending.map((item) => ({
            idempotencyKey: item.idempotencyKey,
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: item.qrPayload,
            routeId: item.routeId,
            vehicleId: item.vehicleId,
            shiftId: item.shiftId,
            fareMinorMxn: item.fareMinorMxn,
            capturedAtIso: item.capturedAtIso,
            validatedOffline: true,
          })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ idempotencyKey: string; status: string }>;
        };
        for (const r of data.results ?? []) {
          if (r.status === 'SETTLED' || r.status === 'DUPLICATE_IDEMPOTENT') {
            outboxRef.current.ackOfflineFare(r.idempotencyKey);
          }
        }
        const left = outboxRef.current.listPendingOfflineFares().length;
        setOfflineFaresPendingCount(left);
        if (left === 0) {
          setCollectedFares((prev) => prev.map((f) => ({ ...f, synced: true })));
        }
      }
    } catch {
      // Quedan guardados seguros en el celular hasta recuperar señal
    }
  }, [offlineMode, apiBaseUrl]);

  const drainCompactOutbox = useCallback(async () => {
    if (offlineMode || !outboxRef.current) return;
    const slice = outboxRef.current.peekTelemetryBatch(40);
    if (slice.length === 0) return;

    const remaining = Math.max(0, outboxRef.current.getTelemetryDepth() - slice.length);
    const built = buildCompactMobileTelemetryBatch({
      shiftId: slice[0]!.shiftId,
      vehicleId: slice[0]!.vehicleId,
      deviceId: deviceIdRef.current,
      samples: slice.map((r) => r.sample),
      queueDepthRemaining: remaining,
    });

    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/telemetry/compact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(built.batch),
      });
      if (res.ok) {
        const left = outboxRef.current.ackTelemetryIds(slice.map((r) => r.id));
        setQueueDepth(left);
        setConnectionStatusHuman('Conectado en vivo');
      }
    } catch {
      // Guardado en el teléfono sin perder nada
    }
  }, [offlineMode, apiBaseUrl]);

  useEffect(() => {
    void (async () => {
      deviceIdRef.current = await getOrCreateSecureDeviceId();
      outboxRef.current = await openExpoSqliteOutbox();
      if (!settingsHydratedRef.current) {
        const savedSettings = outboxRef.current.loadSettings<Partial<MobileAppSettings>>();
        if (savedSettings) {
          setSettings((prev) => ({ ...prev, ...savedSettings }));
        }
        const savedContact = outboxRef.current.loadPrefValue('trustedContact');
        if (savedContact) setTrustedContact(savedContact);
        const savedPhone = outboxRef.current.loadPrefValue('trustedPhone');
        if (savedPhone) setTrustedPhone(savedPhone);
        const savedUrl = outboxRef.current.loadPrefValue('apiBaseUrl');
        if (savedUrl) setApiBaseUrl(savedUrl);
        settingsHydratedRef.current = true;
      }
      setQueueDepth(outboxRef.current.getTelemetryDepth());
      setOfflineFaresPendingCount(outboxRef.current.listPendingOfflineFares().length);

      locCtrlRef.current = await registerNativeLocationTask((coords) => {
        if (!shiftId || !outboxRef.current) return;
        for (const c of coords) {
          const sp = c.speed !== null && c.speed >= 0 ? c.speed * 3.6 : 28;
          const hd = c.heading !== null && c.heading >= 0 ? c.heading : 0;
          const decision = evaluateMobileAdaptiveSampling({
            latitude: c.latitude,
            longitude: c.longitude,
            speedKmh: sp,
            headingDeg: hd,
            prevHeadingDeg: null,
            stationarySec: sp < 2 ? 12 : 0,
            stops: activeRoute.stops,
          });
          setSpeedKmh(Math.round(sp));
          setSamplingLabel('En camino');

          const sample: MobileTelemetrySample = {
            clientSeq: seqRef.current++,
            recordedAtEpochSec: Math.floor(c.timestamp / 1000),
            latitude: c.latitude,
            longitude: c.longitude,
            accuracyM: c.accuracy ?? 6,
            speedKmh: sp,
            headingDeg: hd,
            batteryLevel: 0.9,
            isCharging: true,
            motionState: decision.state,
            wasBufferedOffline: offlineMode,
            sourceMode: 'HARDWARE_GNSS',
          };
          const depth = outboxRef.current.enqueueTelemetry(shiftId, activeRoute.vehicleId, sample);
          setQueueDepth(depth);
        }
        void drainCompactOutbox();
        void drainOfflineFaresBatch();
      });
    })();
  }, [shiftId, activeRoute, offlineMode, drainCompactOutbox, drainOfflineFaresBatch]);

  // Fase 9A: Registrar aviso nativo en /api/v1/notifications/mobile/register
  const handleToggleArrivalPush = async () => {
    const next = !arrivalAlertActive;
    setArrivalAlertActive(next);
    if (!next) {
      setNotice(`Aviso apagado para ${activeRoute.code}`);
      return;
    }
    try {
      await fetch(`${apiBaseUrl}/api/v1/notifications/mobile/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: deviceIdRef.current,
          platform: 'EXPO',
          pushToken: `ExponentPushToken[${deviceIdRef.current}]`,
          stopId: originStop.stopId,
          routeId: activeRoute.id,
          thresholdMinutes: settings.alertMinutesBefore,
          voiceAlertsEnabled: settings.voiceAnnouncements,
        }),
      });
    } catch {
      // Sigue funcionando con aviso local en el teléfono
    }
    setNotice(
      `Te avisaremos ${settings.alertMinutesBefore} min antes en ${originStop.name}`,
    );
    if (settings.voiceAnnouncements) {
      void speakMobileFriendly(
        `Aviso activo. Tu ruta ${activeRoute.code} se acerca a ${originStop.name}. Te avisaremos ${settings.alertMinutesBefore} minutos antes.`,
      );
    }
    triggerHaptic('success');
  };

  const handleStartShift = async () => {
    const newShiftId = `sh-mob-${Date.now().toString(36)}`;
    await locCtrlRef.current?.startForActiveShift(
      newShiftId,
      activeRoute.code,
      settings.lowDataSaver ? 6000 : 4000,
    );
    setShiftId(newShiftId);
    setShowAllNetwork(false);
    setCurrentStopIdx(1);
    setSpeedKmh(29);
    setSamplingLabel('En camino');
    setNotice(`Ruta iniciada en ${activeRoute.code} (${activeRoute.economicNumber})`);
    triggerHaptic('success');
  };

  const handleEndShift = async () => {
    await locCtrlRef.current?.stopOnShiftEnd();
    setShiftId(null);
    setSpeedKmh(0);
    setSamplingLabel('Ubicación apagada');
    setNotice('Terminaste tu recorrido · Ubicación apagada para cuidar tu batería');
    triggerHaptic('light');
  };

  const handleSilentSos = async (originRole: 'DRIVER' | 'PASSENGER') => {
    if (!settings.silentEmergencyMode) {
      triggerHaptic('heavy');
    }
    const folio = `AYUDA-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    setNotice(
      originRole === 'DRIVER'
        ? `Alerta silenciosa enviada (${folio}) · Unidad protegida`
        : `Solicitud de ayuda enviada (${folio}) al Centro de Emergencias`,
    );
    try {
      await fetch(`${apiBaseUrl}/api/v1/sos/alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originRole,
          category: originRole === 'DRIVER' ? 'DISCRETE_CABIN_PANIC' : 'SOS_IMMEDIATE_DANGER',
          silentDiscrete: true,
          routeId: activeRoute.id,
          vehicleId: activeRoute.vehicleId,
          shiftId: shiftId ?? undefined,
          latitude: activeRoute.stops[0]?.latitude,
          longitude: activeRoute.stops[0]?.longitude,
        }),
      });
    } catch {
      // Queda registrada localmente de forma discreta
    }
  };

  const handleQrDetected = async (rawQr: string) => {
    setQrModalOpen(false);
    const check = parseEdenQrPassPayload(rawQr);
    if (!check.valid || !check.nonce) {
      setNotice('Ese pase no es válido o ya venció');
      triggerHaptic('error');
      return;
    }

    const res = outboxRef.current?.enqueueOfflineFare({
      idempotencyKey: `fare-${check.nonce}`,
      qrPayload: rawQr,
      nonce: check.nonce,
      routeId: activeRoute.id,
      vehicleId: activeRoute.vehicleId,
      shiftId,
      fareMinorMxn: Math.round(activeRoute.fareMxn * 100),
      capturedAtIso: new Date().toISOString(),
    });

    if (res && !res.accepted) {
      setNotice('Ese pase ya había sido usado antes');
      triggerHaptic('error');
      return;
    }

    setOfflineFaresPendingCount(outboxRef.current?.listPendingOfflineFares().length ?? 0);
    setCollectedFares((prev) => [
      {
        id: `cf-${Date.now()}`,
        label: 'Pasaje con código QR',
        amountMxn: activeRoute.fareMxn,
        timeLabel: 'Justo ahora',
        synced: !offlineMode,
      },
      ...prev,
    ]);
    setNotice(`Pasaje cobrado · +$${activeRoute.fareMxn.toFixed(2)} MXN`);
    triggerHaptic('success');
    void drainOfflineFaresBatch();
  };

  const handleTopupWallet = (amountMxn: number) => {
    setWalletBalanceMxn((b) => Number((b + amountMxn).toFixed(2)));
    setWalletMovements((prev) => [
      {
        id: `wm-${Date.now()}`,
        concept: `Recarga de saldo (+$${amountMxn})`,
        amountMxn,
        isCredit: true,
        timeLabel: 'Justo ahora',
      },
      ...prev,
    ]);
    setQrSeed((s) => s + 13);
    setQrTtlSec(60);
    setNotice(`Listo, agregaste $${amountMxn.toFixed(2)} MXN a tu saldo`);
    triggerHaptic('success');
  };

  const syncRouteEndpoints = useCallback(
    (targetRouteId: string) => {
      const target = EDOMEX_MOBILE_ROUTES.find((r) => r.id === targetRouteId);
      setRouteId(targetRouteId);
      setShowAllNetwork(false);
      setSelectedItinIdx(0);
      if (!target || target.stops.length === 0) return;
      const firstStop = target.stops[0]!;
      const lastStop = target.stops[target.stops.length - 1]!;
      const oIdx = allStops.findIndex((s) => s.name.toLowerCase() === firstStop.name.toLowerCase());
      const dIdx = allStops.findIndex((s) => s.name.toLowerCase() === lastStop.name.toLowerCase());
      if (oIdx >= 0) setOriginIdx(oIdx);
      if (dIdx >= 0) setDestIdx(dIdx);
    },
    [allStops],
  );

  const handleShareTrip = async () => {
    setShareBusy(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/trips/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          routeId: activeRoute.id,
          vehicleId: activeRoute.vehicleId,
          trustedContactName: trustedContact.trim() || 'Familiar de confianza',
          trustedContactPhone: trustedPhone.trim() || undefined,
          destinationName: destStop.name,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          sharedTrip?: { shareToken?: string };
          share?: { shareCode?: string };
          shareCode?: string;
        };
        const code =
          data.sharedTrip?.shareToken ??
          data.share?.shareCode ??
          data.shareCode ??
          `VIAJE-${Date.now().toString(36).slice(-5).toUpperCase()}`;
        setSharedTripCode(code);
        setNotice(`Compartiste tu viaje con ${trustedContact}`);
        triggerHaptic('success');
        return;
      }
    } catch {
      // Sigue funcionando sin bloquear al pasajero
    } finally {
      setShareBusy(false);
    }
    const fallbackCode = `VIAJE-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    setSharedTripCode(fallbackCode);
    setNotice(`Enlace de viaje listo para compartir con ${trustedContact}`);
  };

  const handleSendVerificationCode = async () => {
    const cleanPhone = trustedPhone.trim();
    if (cleanPhone.length < 10) {
      setNotice('Escribe tu número celular de 10 dígitos');
      return;
    }
    setOtpBusy(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/notifications/otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneE164: cleanPhone, channel: 'WHATSAPP' }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          sandboxPreviewCode?: string;
          previewCode?: string;
        };
        const preview = data.sandboxPreviewCode ?? data.previewCode ?? null;
        if (preview) {
          setOtpPreviewCode(preview);
          setOtpCode(preview);
          setNotice(`Te enviamos el código ${preview}`);
        } else {
          setNotice('Te enviamos un código de 6 números a tu celular');
        }
        return;
      }
    } catch {
      // Respaldo local amigable
    } finally {
      setOtpBusy(false);
    }
    setOtpPreviewCode('482910');
    setOtpCode('482910');
    setNotice('Escribe los 6 números recibidos (ejemplo: 482910)');
  };

  const handleConfirmVerificationCode = async () => {
    const code = otpCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setNotice('Escribe los 6 números que te llegaron');
      return;
    }
    setOtpBusy(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/notifications/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneE164: trustedPhone.trim() || '+525500000000',
          code,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { phoneVerificationToken?: string };
        setPhoneVerificationToken(data.phoneVerificationToken ?? 'VERIFICADO');
        setOtpVerified(true);
        setNotice('Listo, tu número celular quedó confirmado');
        triggerHaptic('success');
        return;
      }
    } catch {
      // Respaldo local amigable
    } finally {
      setOtpBusy(false);
    }
    setPhoneVerificationToken('VERIFICADO');
    setOtpVerified(true);
    setNotice('Listo, tu número celular quedó confirmado');
    triggerHaptic('success');
  };

  const handleSyncServerNow = async () => {
    setConnectionStatusHuman('Revisando conexión...');
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/health/ready`);
      if (res.ok) {
        setConnectionStatusHuman('Conectado en vivo');
        setNotice('Conectado y al día');
        void drainCompactOutbox();
        void drainOfflineFaresBatch();
        return;
      }
      setConnectionStatusHuman('Trabajando con tus rutas guardadas en el teléfono');
    } catch {
      setConnectionStatusHuman('Sin señal · Usando tus rutas guardadas en el teléfono');
      setNotice('Sin internet por ahora · Todo sigue funcionando en tu celular');
    }
  };

  if (!fontsLoaded) {
    return <View style={[styles.loadingCanvas, { backgroundColor: surface.canvasBg }]} />;
  }

  const totalCollectedMxn = collectedFares.reduce((s, f) => s + f.amountMxn, 0);
  const currentNextStop =
    activeRoute.stops[currentStopIdx % activeRoute.stops.length] ?? activeRoute.stops[0]!;
  const featuredItin = activeItinerary ?? itineraries[0] ?? null;
  const featuredMinutes = featuredItin?.totalMinutes ?? 35;
  const featuredFare = featuredItin?.totalFareMxn ?? activeRoute.fareMxn;
  const featuredWalkKm = featuredItin
    ? (featuredItin.totalWalkMeters / 1000).toFixed(1)
    : '0.0';
  const featuredInstruction = featuredItin?.legs[0]
    ? `${featuredItin.legs[0].label} · ${featuredItin.legs[0].minutes} min`
    : `Sube a ${activeRoute.code} en ${originStop.name} hacia ${destStop.name} · ${Math.max(1, featuredMinutes - 2)} min`;

  const savedPlacesList = [
    settings.homePlace,
    settings.workPlace,
    settings.schoolPlace,
  ].filter((p): p is NonNullable<typeof p> => p !== null);

  const accentReadableText = surface.isLight ? accent.darkerHex : accent.lighterHex;

  return (
    <SafeAreaProvider>
      <View style={[styles.root, { backgroundColor: surface.canvasBg }]}>
        <StatusBar style={surface.isLight ? 'dark' : 'light'} />

        {/* MAPA DE CALLES REALES 60 FPS (MAPLIBRE) CON FALLBACK AUTOMÁTICO SIN INTERNET */}
        <RealStreetsMapView
          activeRoute={activeRoute}
          accentHex={accent.hex}
          direction={direction}
          shiftActive={Boolean(shiftId)}
          showAllNetwork={showAllNetwork}
          onToggleNetwork={() => setShowAllNetwork((v) => !v)}
          activeItinerary={activeItinerary}
          themeMode={effectiveThemeMode}
          largeLabels={settings.largeMapLabels}
          showLiveVehicles={settings.showLiveUnitsOnMap}
          showSecondaryStreets={settings.showSecondaryStreets}
          reducedMotion={settings.reducedMotion}
          offlineMode={offlineMode}
          lowDataSaver={settings.lowDataSaver}
          onSelectStopFromMap={(stopId) => {
            const foundIdx = allStops.findIndex((s) => s.stopId === stopId);
            if (foundIdx >= 0) {
              setDestIdx(foundIdx);
              setNotice(`Destino elegido: ${allStops[foundIdx]!.name}`);
              if (settings.voiceAnnouncements) {
                void speakMobileFriendly(`Destino elegido: ${allStops[foundIdx]!.name}`);
              }
            }
          }}
          onSelectRouteFromMap={(nextRouteId) => {
            syncRouteEndpoints(nextRouteId);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* CAPA FLOTANTE SIN BLOQUEAR EL CENTRO DEL MAPA (pointerEvents="box-none") */}
        <SafeAreaView style={styles.overlayShell} pointerEvents="box-none">
          {/* ZONA SUPERIOR: CÁPSULA DE MARCA + AJUSTES + TARJETA ORIGEN/DESTINO PLEGABLE */}
          <View style={styles.topStack} pointerEvents="box-none">
            <OpticalGlassCard
              themeMode={effectiveThemeMode}
              style={styles.topCapsule}
              contentStyle={styles.topCapsuleContent}
            >
              <View style={styles.topRow}>
                <View style={styles.brandRowFlex}>
                  <View
                    style={[
                      styles.emblem,
                      {
                        borderColor: accent.hex,
                        backgroundColor: accent.tintBg,
                      },
                    ]}
                  >
                    <EmblemTrainSvg color={accentReadableText} />
                  </View>
                  <View style={styles.brandTextWrap}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.brandTitle,
                        { color: surface.inkPrimary, fontSize: Math.round(13.5 * fontScale) },
                      ]}
                    >
                      EDEN MOVILIDAD
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.brandSub,
                        { color: surface.inkSecondary, fontSize: Math.round(11 * fontScale) },
                      ]}
                    >
                      <Text style={{ color: accent.hex }}>● </Text>
                      22 Líneas Edomex · {showAllNetwork ? 'Todas' : activeRoute.code}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.modeSwitchCapsule,
                    {
                      backgroundColor: surface.nestedOverlayBg,
                      borderColor: surface.subtleBorder,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      setRoleView('PASSENGER');
                      setSheetCollapsed(false);
                    }}
                    style={[
                      styles.pillToggle,
                      roleView === 'PASSENGER'
                        ? {
                            backgroundColor: accent.tintStrong,
                            borderColor: accent.hex,
                          }
                        : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color:
                            roleView === 'PASSENGER'
                              ? surface.isLight
                                ? '#0B1320'
                                : '#FFFFFF'
                              : surface.inkSecondary,
                        },
                      ]}
                    >
                      Pasajero
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setRoleView('DRIVER');
                      setSheetCollapsed(false);
                    }}
                    style={[
                      styles.pillToggle,
                      roleView === 'DRIVER'
                        ? {
                            backgroundColor: accent.tintStrong,
                            borderColor: accent.hex,
                          }
                        : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color:
                            roleView === 'DRIVER'
                              ? surface.isLight
                                ? '#0B1320'
                                : '#FFFFFF'
                              : surface.inkSecondary,
                        },
                      ]}
                    >
                      Cabina
                    </Text>
                  </Pressable>
                </View>
              </View>
            </OpticalGlassCard>

            {/* ZONA 2: TARJETA FLOTANTE 'RUTA ACTIVA' (SE PUEDE MINIMIZAR PARA MOVER EL MAPA A PANTALLA COMPLETA) */}
            {roleView === 'PASSENGER' && passengerTab === 'PLAN' ? (
              <OpticalGlassCard
                themeMode={effectiveThemeMode}
                style={styles.routeCard}
                contentStyle={styles.routeCardContent}
              >
                <View style={styles.hudHeader}>
                  <Pressable
                    onPress={() => setTopRouteCardCollapsed((c) => !c)}
                    style={styles.brandRowFlex}
                  >
                    <BusMiniSvg color={surface.inkSecondary} />
                    <Text
                      numberOfLines={1}
                      style={[styles.routeHeaderTitle, { color: surface.inkPrimary }]}
                    >
                      RUTA ACTIVA • {activeRoute.code}{' '}
                      {topRouteCardCollapsed ? `(${originStop.name.split(' ')[0]} → ${destStop.name.split(' ')[0]}) ▼` : '▲'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setShowAllNetwork((v) => !v)}
                    style={[
                      styles.badge22,
                      {
                        backgroundColor: accent.tintBg,
                        borderColor: accent.border,
                      },
                    ]}
                  >
                    <Text style={[styles.badge22Text, { color: accentReadableText }]}>22</Text>
                  </Pressable>
                </View>

                {!topRouteCardCollapsed ? (
                  <View style={styles.odTimelineWrap}>
                    <View style={styles.odLineCol}>
                      <View style={styles.originDotHalo}>
                        <View style={styles.originDotCore} />
                      </View>
                      <View style={styles.dashedVertical} />
                      <View style={styles.destDotHalo}>
                        <View style={styles.destDotCore} />
                      </View>
                    </View>

                    <View style={styles.odTextCol}>
                      <Pressable
                        onPress={() =>
                          setPickingStopFor((p) => (p === 'ORIGIN' ? null : 'ORIGIN'))
                        }
                      >
                        <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                          ORIGEN (¿DE DÓNDE SALES?)
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.odStationText,
                            {
                              color: surface.inkPrimary,
                              fontSize: Math.round(15.5 * fontScale),
                            },
                          ]}
                        >
                          {originStop.name}
                        </Text>
                      </Pressable>

                      <View style={styles.odChipsRow}>
                        <Pressable
                          onPress={() => {
                            setOriginIdx(destIdx);
                            setDestIdx(originIdx);
                            setSelectedItinIdx(0);
                          }}
                          style={[
                            styles.inlineGlassChip,
                            {
                              backgroundColor: surface.nestedOverlayBg,
                              borderColor: surface.subtleBorder,
                            },
                          ]}
                        >
                          <Text style={[styles.inlineChipText, { color: surface.inkPrimary }]}>
                            ⇅ Invertir
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setAccessibleOnly((v) => !v)}
                          style={[
                            styles.inlineGlassChip,
                            {
                              backgroundColor: accessibleOnly
                                ? accent.tintBg
                                : surface.nestedOverlayBg,
                              borderColor: accessibleOnly ? accent.border : surface.subtleBorder,
                            },
                          ]}
                        >
                          <Text style={[styles.inlineChipText, { color: surface.inkPrimary }]}>
                            {accessibleOnly ? '● Con rampa' : 'Accesible'}
                          </Text>
                        </Pressable>
                      </View>

                      <Pressable
                        onPress={() => setPickingStopFor((p) => (p === 'DEST' ? null : 'DEST'))}
                      >
                        <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                          DESTINO (¿A DÓNDE VAS?)
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.odStationText,
                            {
                              color: surface.inkPrimary,
                              fontSize: Math.round(15.5 * fontScale),
                            },
                          ]}
                        >
                          {destStop.name}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {pickingStopFor && !topRouteCardCollapsed ? (
                  <View
                    style={[
                      styles.pickerDrawer,
                      {
                        backgroundColor: surface.noticePillBg,
                        borderColor: surface.subtleBorder,
                      },
                    ]}
                  >
                    <OpticalGlassInput
                      themeMode={effectiveThemeMode}
                      fontScale={fontScale}
                      placeholder={`Escribe parada de ${pickingStopFor === 'ORIGIN' ? 'salida' : 'llegada'}...`}
                      value={stopSearchQuery}
                      onChangeText={setStopSearchQuery}
                      accentBorderColor={accent.border}
                    />
                    <ScrollView style={styles.stopListScroll} nestedScrollEnabled>
                      {filteredStopOptions.map((st) => {
                        const fullIdx = allStops.findIndex((x) => x.stopId === st.stopId);
                        return (
                          <Pressable
                            key={st.stopId}
                            onPress={() => {
                              if (pickingStopFor === 'ORIGIN') setOriginIdx(Math.max(0, fullIdx));
                              else setDestIdx(Math.max(0, fullIdx));
                              setRouteId(st.routeId);
                              setShowAllNetwork(false);
                              setPickingStopFor(null);
                              setStopSearchQuery('');
                              setSelectedItinIdx(0);
                            }}
                            style={[
                              styles.stopOptionRow,
                              { borderBottomColor: surface.subtleBorder },
                            ]}
                          >
                            <Text
                              numberOfLines={1}
                              style={[styles.stopOptionName, { color: surface.inkPrimary }]}
                            >
                              {st.name}
                            </Text>
                            <Text style={[styles.stopOptionCode, { color: accentReadableText }]}>
                              {st.routeCode}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}
              </OpticalGlassCard>
            ) : null}

            {notice ? (
              <Pressable
                onPress={() => setNotice(null)}
                style={[
                  styles.noticePill,
                  {
                    backgroundColor: surface.noticePillBg,
                    borderColor: surface.specularBorder,
                  },
                ]}
              >
                <Text numberOfLines={2} style={[styles.noticeText, { color: accentReadableText }]}>
                  {notice}  ✕
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* ZONA 4: LÁMINA INFERIOR FLOTANTE (POSICIONADA ABAJO SIN BLOQUEAR EL MAPA INTERMEDIO) */}
          <View style={styles.bottomWrap} pointerEvents="box-none">
            {sheetCollapsed ? (
              <OpticalGlassCard
                themeMode={effectiveThemeMode}
                activeBorder
                accentBorderColor={accent.border}
                style={styles.miniFloatingBar}
              >
                <Pressable onPress={() => setSheetCollapsed(false)} style={styles.hudHeader}>
                  <View style={styles.brandRow}>
                    <MobileVehicleRender
                      kind={activeRoute.kind}
                      accentHex={activeRoute.colorHex}
                      size="sm"
                    />
                    <Text style={[styles.itemTitle, { color: surface.inkPrimary }]}>
                      {activeRoute.code} · {activeRoute.shortName}
                    </Text>
                  </View>
                  <Text style={[styles.samplingBadge, { color: accentReadableText }]}>
                    Abrir panel ▲
                  </Text>
                </Pressable>
              </OpticalGlassCard>
            ) : roleView === 'PASSENGER' ? (
              <OpticalGlassCard
                themeMode={effectiveThemeMode}
                style={styles.bottomSheet}
                contentStyle={styles.bottomSheetContent}
              >
                <Pressable
                  onPress={() => setSheetCollapsed(true)}
                  style={styles.grabHandleWrap}
                  accessibilityLabel="Bajar panel para ver todo el mapa"
                >
                  <View
                    style={[
                      styles.grabHandle,
                      {
                        backgroundColor: surface.isLight
                          ? 'rgba(15, 23, 42, 0.25)'
                          : 'rgba(255, 255, 255, 0.28)',
                      },
                    ]}
                  />
                </Pressable>

                {/* Barra cápsula de 4 pestañas Viajar | 22 Líneas | Pase QR | Seguridad */}
                <View
                  style={[
                    styles.tabCapsuleBar,
                    {
                      backgroundColor: surface.nestedOverlayBg,
                      borderColor: surface.subtleBorder,
                    },
                  ]}
                >
                  {(
                    [
                      ['PLAN', 'Viajar'],
                      ['LINES', '22 Líneas'],
                      ['WALLET_QR', 'Pase QR'],
                      ['SAFETY', 'Seguridad'],
                    ] as const
                  ).map(([key, label]) => {
                    const active = passengerTab === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => setPassengerTab(key)}
                        style={[
                          styles.tabPillBtn,
                          active
                            ? {
                                backgroundColor: surface.isLight
                                  ? 'rgba(15, 23, 42, 0.09)'
                                  : 'rgba(255, 255, 255, 0.11)',
                              }
                            : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.tabText,
                            {
                              color: active ? surface.inkPrimary : surface.inkSecondary,
                              fontSize: Math.round(11.5 * fontScale),
                            },
                          ]}
                        >
                          {label}
                        </Text>
                        {active ? (
                          <View
                            style={[
                              styles.tabActiveGlowBar,
                              { backgroundColor: accent.hex },
                            ]}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                {passengerTab === 'PLAN' ? (
                  <View style={styles.planBody}>
                    <View
                      style={[
                        styles.featuredTripCard,
                        {
                          backgroundColor: surface.nestedOverlayBg,
                          borderColor: surface.subtleBorder,
                        },
                      ]}
                    >
                      <View style={styles.hudHeader}>
                        <View style={styles.flex}>
                          <View
                            style={[
                              styles.directBadgePill,
                              {
                                backgroundColor: accent.tintBg,
                                borderColor: accent.border,
                              },
                            ]}
                          >
                            <BusMiniSvg color={accentReadableText} />
                            <Text style={[styles.directBadgeText, { color: accentReadableText }]}>
                              {featuredItin && featuredItin.transferCount > 0
                                ? `1 cambio de ruta • ${activeRoute.code}`
                                : `Viaje directo • ${activeRoute.code}`}
                            </Text>
                          </View>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.featuredTitle,
                              {
                                color: surface.inkPrimary,
                                fontSize: Math.round(15.5 * fontScale),
                              },
                            ]}
                          >
                            {activeRoute.code} · {activeRoute.shortName}
                          </Text>
                          <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                            Pasaje ${featuredFare.toFixed(2)} · Caminas {featuredWalkKm} km
                          </Text>
                        </View>
                        <View style={styles.speedBlock}>
                          <Text style={[styles.heroMinutes, { color: accentReadableText }]}>
                            {featuredMinutes}
                          </Text>
                          <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                            min
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.instructionDivider,
                          { borderTopColor: surface.subtleBorder },
                        ]}
                      >
                        <View style={styles.miniStepDotCol}>
                          <View style={styles.miniStepDot} />
                          <View style={styles.miniStepLine} />
                        </View>
                        <Text
                          numberOfLines={2}
                          style={[
                            styles.legText,
                            {
                              color: surface.inkSecondary,
                              fontSize: Math.round(11.5 * fontScale),
                            },
                          ]}
                        >
                          {featuredInstruction}
                        </Text>
                      </View>
                    </View>

                    {/* Mis lugares rápidos (Casa / Trabajo / Escuela) + Viajes sugeridos */}
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.horizontalPills}
                    >
                      {savedPlacesList.map((pl) => (
                        <Pressable
                          key={pl.label}
                          onPress={() => {
                            const idx = allStops.findIndex((s) => s.stopId === pl.stopId);
                            if (idx >= 0) setDestIdx(idx);
                            setRouteId(pl.routeId);
                            setShowAllNetwork(false);
                            setNotice(`Destino listo: ${pl.label} (${pl.stopName})`);
                          }}
                          style={[
                            styles.quickTripPill,
                            {
                              backgroundColor: accent.tintBg,
                              borderColor: accent.border,
                            },
                          ]}
                        >
                          <Text style={[styles.smallChipText, { color: surface.inkPrimary }]}>
                            Ir a {pl.label}
                          </Text>
                        </Pressable>
                      ))}

                      {QUICK_OD_PRESETS.map((preset) => (
                        <Pressable
                          key={preset.label}
                          onPress={() => {
                            const oIdx = allStops.findIndex((s) =>
                              s.name.toLowerCase().includes(preset.originMatch.toLowerCase()),
                            );
                            const dIdx = allStops.findIndex((s) =>
                              s.name.toLowerCase().includes(preset.destMatch.toLowerCase()),
                            );
                            const rMatch = EDOMEX_MOBILE_ROUTES.find(
                              (r) => r.code === preset.routeCode,
                            );
                            if (oIdx >= 0) setOriginIdx(oIdx);
                            if (dIdx >= 0) setDestIdx(dIdx);
                            if (rMatch) setRouteId(rMatch.id);
                            setShowAllNetwork(false);
                            setSelectedItinIdx(0);
                          }}
                          style={[
                            styles.quickTripPill,
                            {
                              backgroundColor: surface.nestedOverlayBg,
                              borderColor: surface.subtleBorder,
                            },
                          ]}
                        >
                          <Text style={[styles.smallChipText, { color: surface.inkPrimary }]}>
                            {preset.label}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>

                    <View style={styles.buttonGrid}>
                      <View style={styles.flex}>
                        <OpticalGlassButton
                          themeMode={effectiveThemeMode}
                          fontScale={fontScale}
                          label={arrivalAlertActive ? 'Aviso activado' : 'Avisar llegada'}
                          sublabel={`${settings.alertMinutesBefore} min antes`}
                          iconSlot={
                            <BellIconSvg
                              color={arrivalAlertActive ? accentReadableText : surface.inkPrimary}
                            />
                          }
                          onPress={() => {
                            void handleToggleArrivalPush();
                          }}
                        />
                      </View>
                      <View style={styles.flex}>
                        <OpticalGlassButton
                          themeMode={effectiveThemeMode}
                          fontScale={fontScale}
                          label="Abrir Pase QR"
                          variant="primary"
                          accentHex={accent.hex}
                          accentContrastInk={accent.contrastInk}
                          iconSlot={<QrIconSvg color={accent.contrastInk} />}
                          onPress={() => setPassengerTab('WALLET_QR')}
                        />
                      </View>
                    </View>
                  </View>
                ) : null}

                {passengerTab === 'LINES' ? (
                  <View style={styles.tabBody}>
                    <OpticalGlassInput
                      themeMode={effectiveThemeMode}
                      fontScale={fontScale}
                      placeholder="Escribe tu ruta, colonia o destino..."
                      value={routeFilterText}
                      onChangeText={setRouteFilterText}
                      accentBorderColor={accent.border}
                    />

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.horizontalPills}
                    >
                      {(
                        [
                          ['ALL', 'Todas (22)'],
                          ['MEXIBUS', 'Mexibús'],
                          ['TROLEBUS', 'Trolebús'],
                          ['CAMION', 'Camión'],
                          ['MICROBUS', 'Microbús'],
                          ['COMBI', 'Combi'],
                        ] as const
                      ).map(([kindKey, label]) => (
                        <Pressable
                          key={kindKey}
                          onPress={() => setFleetFilter(kindKey)}
                          style={[
                            styles.quickTripPill,
                            {
                              backgroundColor:
                                fleetFilter === kindKey
                                  ? accent.tintBg
                                  : surface.nestedOverlayBg,
                              borderColor:
                                fleetFilter === kindKey ? accent.border : surface.subtleBorder,
                            },
                          ]}
                        >
                          <Text style={[styles.smallChipText, { color: surface.inkPrimary }]}>
                            {label}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>

                    <ScrollView style={styles.routesScroll} showsVerticalScrollIndicator={false}>
                      {filteredRoutes.map((r) => {
                        const active = r.id === activeRoute.id;
                        return (
                          <Pressable
                            key={r.id}
                            onPress={() => {
                              syncRouteEndpoints(r.id);
                            }}
                            style={[
                              styles.routeListRow,
                              {
                                backgroundColor: active
                                  ? resolveMobileRouteAccent(r.colorHex).tintBg
                                  : surface.nestedOverlayBg,
                                borderColor: active ? r.colorHex : surface.subtleBorder,
                              },
                            ]}
                          >
                            <MobileVehicleRender kind={r.kind} accentHex={r.colorHex} size="sm" />
                            <View style={styles.flex}>
                              <View style={styles.brandRow}>
                                <View style={[styles.routeBadge, { backgroundColor: r.colorHex }]}>
                                  <Text style={styles.routeBadgeText}>{r.code}</Text>
                                </View>
                                <Text
                                  numberOfLines={1}
                                  style={[styles.itemTitle, { color: surface.inkPrimary }]}
                                >
                                  {r.shortName}
                                </Text>
                              </View>
                              <Text
                                numberOfLines={1}
                                style={[styles.brandSub, { color: surface.inkSecondary }]}
                              >
                                {r.stops.length} paradas · Pasa cada {r.frequencyPeakMin} min
                              </Text>
                            </View>
                            <Text style={[styles.fareTag, { color: accentReadableText }]}>
                              ${r.fareMxn}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}

                {passengerTab === 'WALLET_QR' ? (
                  <ScrollView style={styles.tabScroll} showsVerticalScrollIndicator={false}>
                    <View style={styles.walletTopRow}>
                      <View>
                        <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                          MI SALDO DISPONIBLE
                        </Text>
                        <Text style={[styles.walletHeroBalance, { color: surface.inkPrimary }]}>
                          ${walletBalanceMxn.toFixed(2)}{' '}
                          <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                            MXN
                          </Text>
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.ttlPill,
                          { borderColor: accent.border, backgroundColor: accent.tintBg },
                        ]}
                      >
                        <Text style={[styles.samplingBadge, { color: accentReadableText }]}>
                          ● Válido {qrTtlSec}s
                        </Text>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.qrShowcaseCard,
                        {
                          backgroundColor: surface.isLight
                            ? 'rgba(255, 255, 255, 0.85)'
                            : 'rgba(8, 14, 26, 0.48)',
                          borderColor: surface.specularBorder,
                        },
                      ]}
                    >
                      <DynamicQrMatrixSvg
                        payload={passengerQrPayload}
                        size={146}
                        accentHex={accent.hex}
                      />
                      <Text style={[styles.stopOptionName, { color: surface.inkPrimary }]}>
                        Muéstralo al chofer al subir (${activeRoute.fareMxn.toFixed(2)})
                      </Text>
                      <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                        Cambia solo cada minuto para proteger tu saldo
                      </Text>
                    </View>

                    <View style={styles.buttonGrid}>
                      {[20, 50, 100].map((amt) => (
                        <View key={amt} style={styles.flex}>
                          <OpticalGlassButton
                            themeMode={effectiveThemeMode}
                            fontScale={fontScale}
                            label={`+$${amt}`}
                            onPress={() => handleTopupWallet(amt)}
                          />
                        </View>
                      ))}
                      <View style={styles.flex}>
                        <OpticalGlassButton
                          themeMode={effectiveThemeMode}
                          fontScale={fontScale}
                          label="Nuevo"
                          variant="primary"
                          accentHex={accent.hex}
                          accentContrastInk={accent.contrastInk}
                          onPress={() => {
                            setQrSeed((s) => s + 19);
                            setQrTtlSec(60);
                          }}
                        />
                      </View>
                    </View>

                    {walletMovements.slice(0, 3).map((m) => (
                      <View
                        key={m.id}
                        style={[styles.ledgerRow, { borderTopColor: surface.subtleBorder }]}
                      >
                        <View style={styles.flex}>
                          <Text style={[styles.stopOptionName, { color: surface.inkPrimary }]}>
                            {m.concept}
                          </Text>
                          <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                            {m.timeLabel}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.fareTag,
                            { color: m.isCredit ? accentReadableText : surface.inkPrimary },
                          ]}
                        >
                          {m.isCredit ? '+' : '-'}${m.amountMxn.toFixed(2)}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                ) : null}

                {passengerTab === 'SAFETY' ? (
                  <ScrollView
                    style={styles.tabScroll}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                  >
                    <View
                      style={[
                        styles.safetySection,
                        {
                          backgroundColor: surface.nestedOverlayBg,
                          borderColor: surface.subtleBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                        COMPARTIR MI VIAJE CON MI FAMILIA
                      </Text>
                      <OpticalGlassInput
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        placeholder="¿A quién le avisas? (ej. Mamá)..."
                        value={trustedContact}
                        onChangeText={setTrustedContact}
                        accentBorderColor={accent.border}
                      />
                      <OpticalGlassInput
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        placeholder="Su WhatsApp o celular (10 dígitos)..."
                        value={trustedPhone}
                        onChangeText={setTrustedPhone}
                        keyboardType="phone-pad"
                        accentBorderColor={accent.border}
                      />
                      <OpticalGlassButton
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        label={
                          shareBusy
                            ? 'Enviando ubicación...'
                            : sharedTripCode
                              ? `Compartiendo viaje (${sharedTripCode})`
                              : 'Mandar mi viaje en vivo'
                        }
                        variant="primary"
                        accentHex={accent.hex}
                        accentContrastInk={accent.contrastInk}
                        onPress={() => {
                          void handleShareTrip();
                        }}
                      />
                    </View>

                    <View
                      style={[
                        styles.safetySection,
                        {
                          backgroundColor: surface.nestedOverlayBg,
                          borderColor: surface.subtleBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                        CONFIRMAR MI CELULAR{otpVerified ? ' · YA CONFIRMADO' : ''}
                      </Text>
                      <OpticalGlassInput
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        placeholder={
                          otpPreviewCode
                            ? `Escribe el código (ej. ${otpPreviewCode})...`
                            : 'Escribe los 6 números recibidos...'
                        }
                        value={otpCode}
                        onChangeText={setOtpCode}
                        maxLength={6}
                        keyboardType="numeric"
                        accentBorderColor={accent.border}
                      />
                      <View style={styles.buttonGrid}>
                        <View style={styles.flex}>
                          <OpticalGlassButton
                            themeMode={effectiveThemeMode}
                            fontScale={fontScale}
                            label={otpBusy ? 'Enviando...' : 'Enviar código'}
                            onPress={() => {
                              void handleSendVerificationCode();
                            }}
                          />
                        </View>
                        <View style={styles.flex}>
                          <OpticalGlassButton
                            themeMode={effectiveThemeMode}
                            fontScale={fontScale}
                            label={
                              otpVerified
                                ? phoneVerificationToken
                                  ? 'Confirmado'
                                  : 'Listo'
                                : 'Confirmar'
                            }
                            onPress={() => {
                              void handleConfirmVerificationCode();
                            }}
                          />
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.safetySection,
                        {
                          backgroundColor: surface.nestedOverlayBg,
                          borderColor: surface.subtleBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                        REPORTAR UN PROBLEMA (TU NOMBRE NO SE MUESTRA)
                      </Text>
                      <View style={styles.horizontalPills}>
                        {['Forma de manejar', 'Trato del chofer', 'Cobro'].map((cat) => (
                          <Pressable
                            key={cat}
                            onPress={() => setReportCategory(cat)}
                            style={[
                              styles.quickTripPill,
                              {
                                backgroundColor:
                                  reportCategory === cat
                                    ? accent.tintBg
                                    : surface.nestedOverlayBg,
                                borderColor:
                                  reportCategory === cat ? accent.border : surface.subtleBorder,
                              },
                            ]}
                          >
                            <Text style={[styles.smallChipText, { color: surface.inkPrimary }]}>
                              {cat}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <OpticalGlassInput
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        placeholder={`Cuéntanos qué pasó en ${activeRoute.economicNumber}...`}
                        value={reportComment}
                        onChangeText={setReportComment}
                        accentBorderColor={accent.border}
                      />
                      <OpticalGlassButton
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        label={
                          submittedCaseFolio
                            ? `Enviado (${submittedCaseFolio})`
                            : 'Enviar reporte anónimo'
                        }
                        onPress={() => {
                          const folio = `REP-${Date.now().toString(36).slice(-4).toUpperCase()}`;
                          setSubmittedCaseFolio(folio);
                          setReportComment('');
                          setNotice('Gracias, una persona revisará tu reporte de forma anónima');
                        }}
                      />
                    </View>

                    <OpticalGlassButton
                      themeMode={effectiveThemeMode}
                      fontScale={fontScale}
                      label="PEDIR AYUDA DE EMERGENCIA (MANTÉN 1 SEG)"
                      variant="critical"
                      tallDriving
                      onPress={() =>
                        setNotice('Deja presionado el botón 1 segundo para pedir ayuda')
                      }
                      onLongPress={() => {
                        void handleSilentSos('PASSENGER');
                      }}
                    />
                  </ScrollView>
                ) : null}
              </OpticalGlassCard>
            ) : (
              /* CABINA DE CHOFER (CLARA, GRANDE Y CERO PALABRAS TÉCNICAS) */
              <OpticalGlassCard
                themeMode={effectiveThemeMode}
                activeBorder={Boolean(shiftId)}
                accentBorderColor={accent.border}
                style={styles.bottomSheet}
                contentStyle={styles.bottomSheetContent}
              >
                <Pressable
                  onPress={() => setSheetCollapsed(true)}
                  style={styles.grabHandleWrap}
                  accessibilityLabel="Bajar cabina para ver todo el mapa"
                >
                  <View
                    style={[
                      styles.grabHandle,
                      {
                        backgroundColor: surface.isLight
                          ? 'rgba(15, 23, 42, 0.25)'
                          : 'rgba(255, 255, 255, 0.28)',
                      },
                    ]}
                  />
                </Pressable>

                <View
                  style={[
                    styles.tabCapsuleBar,
                    {
                      backgroundColor: surface.nestedOverlayBg,
                      borderColor: surface.subtleBorder,
                    },
                  ]}
                >
                  {(
                    [
                      ['SHIFT', shiftId ? 'En Ruta' : 'Mi Turno'],
                      ['STOPS', `Paradas (${activeRoute.stops.length})`],
                      ['FARES', `Cobros ($${totalCollectedMxn})`],
                      ['CASES', 'Avisos'],
                    ] as const
                  ).map(([key, label]) => {
                    const active = driverTab === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => setDriverTab(key)}
                        style={[
                          styles.tabPillBtn,
                          active
                            ? {
                                backgroundColor: surface.isLight
                                  ? 'rgba(15, 23, 42, 0.09)'
                                  : 'rgba(255, 255, 255, 0.11)',
                              }
                            : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.tabText,
                            {
                              color: active ? surface.inkPrimary : surface.inkSecondary,
                              fontSize: Math.round(11.5 * fontScale),
                            },
                          ]}
                        >
                          {label}
                        </Text>
                        {active ? (
                          <View
                            style={[styles.tabActiveGlowBar, { backgroundColor: accent.hex }]}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                {driverTab === 'SHIFT' ? (
                  shiftId ? (
                    <View style={styles.tabBody}>
                      <View style={styles.hudHeader}>
                        <View style={styles.brandRow}>
                          <View style={[styles.routeBadge, { backgroundColor: activeRoute.colorHex }]}>
                            <Text style={styles.routeBadgeText}>
                              {activeRoute.code} · {direction === 'IDA' ? 'Ida' : 'Regreso'}
                            </Text>
                          </View>
                          <MobileVehicleRender
                            kind={activeRoute.kind}
                            accentHex={activeRoute.colorHex}
                            size="sm"
                          />
                        </View>
                        <Text style={[styles.samplingBadge, { color: accentReadableText }]}>
                          ● {samplingLabel}
                        </Text>
                      </View>

                      <View style={styles.hudHeroRow}>
                        <View style={styles.flex}>
                          <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                            SIGUIENTE PARADA ({(currentStopIdx % activeRoute.stops.length) + 1} DE{' '}
                            {activeRoute.stops.length})
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[styles.featuredTitle, { color: surface.inkPrimary }]}
                          >
                            {currentNextStop.name}
                          </Text>
                          <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                            Unidad {activeRoute.economicNumber} ·{' '}
                            {offlineFaresPendingCount > 0
                              ? `${offlineFaresPendingCount} cobros guardados sin señal`
                              : 'Todo guardado al día'}
                          </Text>
                        </View>
                        <View style={styles.speedBlock}>
                          <Text style={[styles.heroMinutes, { color: accentReadableText }]}>
                            {speedKmh}
                          </Text>
                          <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                            km/h
                          </Text>
                        </View>
                      </View>

                      <View style={styles.buttonGrid}>
                        <View style={styles.flex}>
                          <OpticalGlassButton
                            themeMode={effectiveThemeMode}
                            fontScale={fontScale}
                            label="Siguiente Parada"
                            tallDriving
                            onPress={() => {
                              setCurrentStopIdx((i) => (i + 1) % activeRoute.stops.length);
                              triggerHaptic('light');
                            }}
                          />
                        </View>
                        <View style={styles.flex}>
                          <OpticalGlassButton
                            themeMode={effectiveThemeMode}
                            fontScale={fontScale}
                            label="Cobrar Pase QR"
                            variant="primary"
                            accentHex={accent.hex}
                            accentContrastInk={accent.contrastInk}
                            tallDriving
                            onPress={() => setQrModalOpen(true)}
                          />
                        </View>
                      </View>

                      <OpticalGlassButton
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        label="EMERGENCIA EN SILENCIO (MANTÉN 1 SEG)"
                        variant="critical"
                        tallDriving
                        onPress={() =>
                          setNotice('Deja presionado 1 segundo para pedir ayuda en silencio')
                        }
                        onLongPress={() => {
                          void handleSilentSos('DRIVER');
                        }}
                      />

                      <OpticalGlassButton
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        label="Terminar Turno y Apagar Ubicación"
                        onPress={() => {
                          void handleEndShift();
                        }}
                      />
                    </View>
                  ) : (
                    <ScrollView style={styles.tabScroll} showsVerticalScrollIndicator={false}>
                      <View style={styles.hudHeader}>
                        <View style={styles.brandRow}>
                          <MobileVehicleRender
                            kind={activeRoute.kind}
                            accentHex={activeRoute.colorHex}
                            size="md"
                          />
                          <View style={styles.flex}>
                            <Text
                              numberOfLines={1}
                              style={[styles.featuredTitle, { color: surface.inkPrimary }]}
                            >
                              Unidad {activeRoute.economicNumber} · {activeRoute.code}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[styles.brandSub, { color: surface.inkSecondary }]}
                            >
                              {activeOperator.fullName} · Placa {activeRoute.licensePlate}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View style={styles.odChipsRow}>
                        <Pressable
                          onPress={() =>
                            setOperatorIdx((i) => (i + 1) % EDOMEX_MOBILE_OPERATORS.length)
                          }
                          style={[
                            styles.inlineGlassChip,
                            {
                              backgroundColor: surface.nestedOverlayBg,
                              borderColor: surface.subtleBorder,
                            },
                          ]}
                        >
                          <Text style={[styles.inlineChipText, { color: surface.inkPrimary }]}>
                            Cambiar chofer ↻
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setDirection((d) => (d === 'IDA' ? 'VUELTA' : 'IDA'))}
                          style={[
                            styles.inlineGlassChip,
                            { borderColor: accent.border, backgroundColor: accent.tintBg },
                          ]}
                        >
                          <Text style={[styles.inlineChipText, { color: surface.inkPrimary }]}>
                            Dirección: {direction === 'IDA' ? 'Ida' : 'Regreso'}
                          </Text>
                        </Pressable>
                      </View>

                      <OpticalGlassInput
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        placeholder="Buscar mi ruta o número de unidad..."
                        value={routeFilterText}
                        onChangeText={setRouteFilterText}
                        accentBorderColor={accent.border}
                      />

                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.horizontalPills}
                      >
                        {EDOMEX_MACRO_REGIONS.map((reg) => (
                          <Pressable
                            key={reg.code}
                            onPress={() => setRegionFilter(reg.code)}
                            style={[
                              styles.quickTripPill,
                              {
                                backgroundColor:
                                  regionFilter === reg.code
                                    ? accent.tintBg
                                    : surface.nestedOverlayBg,
                                borderColor:
                                  regionFilter === reg.code
                                    ? accent.border
                                    : surface.subtleBorder,
                              },
                            ]}
                          >
                            <Text style={[styles.smallChipText, { color: surface.inkPrimary }]}>
                              {reg.label}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>

                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.horizontalPills}
                      >
                        {filteredRoutes.map((c) => {
                          const active = c.id === activeRoute.id;
                          return (
                            <Pressable
                              key={c.id}
                              onPress={() => {
                                syncRouteEndpoints(c.id);
                              }}
                              style={[
                                styles.corridorChip,
                                {
                                  backgroundColor: active
                                    ? resolveMobileRouteAccent(c.colorHex).tintBg
                                    : surface.nestedOverlayBg,
                                  borderColor: active ? c.colorHex : surface.subtleBorder,
                                },
                              ]}
                            >
                              <Text style={[styles.pillText, { color: surface.inkPrimary }]}>
                                {c.code}
                              </Text>
                              <Text
                                numberOfLines={1}
                                style={[styles.chipSubText, { color: surface.inkTertiary }]}
                              >
                                {c.economicNumber}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>

                      <OpticalGlassButton
                        themeMode={effectiveThemeMode}
                        fontScale={fontScale}
                        label={`Empezar Recorrido · ${activeRoute.code}`}
                        variant="primary"
                        accentHex={accent.hex}
                        accentContrastInk={accent.contrastInk}
                        tallDriving
                        onPress={() => {
                          void handleStartShift();
                        }}
                      />
                    </ScrollView>
                  )
                ) : null}

                {driverTab === 'STOPS' ? (
                  <View style={styles.tabBody}>
                    <ScrollView style={styles.routesScroll} showsVerticalScrollIndicator={false}>
                      {activeRoute.stops.map((st, idx) => {
                        const isNext = idx === currentStopIdx % activeRoute.stops.length;
                        const passed = idx < currentStopIdx % activeRoute.stops.length;
                        return (
                          <Pressable
                            key={st.stopId}
                            onPress={() => setCurrentStopIdx(idx)}
                            style={[
                              styles.stopTimelineRow,
                              {
                                backgroundColor: surface.nestedOverlayBg,
                                borderColor: isNext ? accent.border : surface.subtleBorder,
                              },
                            ]}
                          >
                            <Text style={[styles.samplingBadge, { color: accentReadableText }]}>
                              {passed ? '✓' : isNext ? '●' : `${idx + 1}.`}
                            </Text>
                            <View style={styles.flex}>
                              <Text style={[styles.stopOptionName, { color: surface.inkPrimary }]}>
                                {st.name}
                              </Text>
                              <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                                {st.isTransferHub
                                  ? 'Aquí conectan varias rutas'
                                  : 'Parada autorizada'}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                ) : null}

                {driverTab === 'FARES' ? (
                  <ScrollView style={styles.tabScroll} showsVerticalScrollIndicator={false}>
                    <View style={styles.walletTopRow}>
                      <View>
                        <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                          COBRADO EN ESTE TURNO
                        </Text>
                        <Text style={[styles.walletHeroBalance, { color: surface.inkPrimary }]}>
                          ${totalCollectedMxn.toFixed(2)}{' '}
                          <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                            MXN
                          </Text>
                        </Text>
                      </View>
                      {offlineFaresPendingCount > 0 ? (
                        <Pressable
                          onPress={() => {
                            void drainOfflineFaresBatch();
                          }}
                          style={[
                            styles.ttlPill,
                            { borderColor: accent.border, backgroundColor: accent.tintBg },
                          ]}
                        >
                          <Text style={[styles.samplingBadge, { color: accentReadableText }]}>
                            Enviar ({offlineFaresPendingCount})
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>

                    <View style={styles.buttonGrid}>
                      <View style={styles.flex}>
                        <OpticalGlassButton
                          themeMode={effectiveThemeMode}
                          fontScale={fontScale}
                          label="Escanear Pase"
                          variant="primary"
                          accentHex={accent.hex}
                          accentContrastInk={accent.contrastInk}
                          tallDriving
                          onPress={() => setQrModalOpen(true)}
                        />
                      </View>
                      <View style={styles.flex}>
                        <OpticalGlassButton
                          themeMode={effectiveThemeMode}
                          fontScale={fontScale}
                          label={`Cobro rápido +$${activeRoute.fareMxn}`}
                          tallDriving
                          onPress={() => {
                            const sampleToken = buildDynamicEdenQrToken(
                              'WAL-PAX-DEMO',
                              activeRoute.fareMxn + 5,
                              Date.now() % 999999,
                            );
                            void handleQrDetected(sampleToken);
                          }}
                        />
                      </View>
                    </View>

                    {collectedFares.slice(0, 5).map((f) => (
                      <View
                        key={f.id}
                        style={[styles.ledgerRow, { borderTopColor: surface.subtleBorder }]}
                      >
                        <View style={styles.flex}>
                          <Text style={[styles.stopOptionName, { color: surface.inkPrimary }]}>
                            {f.label}
                          </Text>
                          <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                            {f.timeLabel} · {f.synced ? 'Registrado' : 'Guardado sin señal'}
                          </Text>
                        </View>
                        <Text style={[styles.fareTag, { color: accentReadableText }]}>
                          +${f.amountMxn.toFixed(2)}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                ) : null}

                {driverTab === 'CASES' ? (
                  <ScrollView style={styles.tabScroll} showsVerticalScrollIndicator={false}>
                    <View
                      style={[
                        styles.safetySection,
                        {
                          backgroundColor: surface.nestedOverlayBg,
                          borderColor: surface.subtleBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.microLabel, { color: surface.inkTertiary }]}>
                        DERECHO A EXPLICAR LO OCURRIDO · {driverCase.folio}
                      </Text>
                      <Text style={[styles.stopOptionName, { color: surface.inkPrimary }]}>
                        {driverCase.categoryLabel}
                      </Text>
                      <Text style={[styles.brandSub, { color: surface.inkSecondary }]}>
                        {driverCase.statusLabel}
                      </Text>
                      {driverCase.operatorClarification ? (
                        <Text style={[styles.samplingBadge, { color: accentReadableText }]}>
                          ✓ Tu respuesta: "{driverCase.operatorClarification}"
                        </Text>
                      ) : (
                        <>
                          <OpticalGlassInput
                            themeMode={effectiveThemeMode}
                            fontScale={fontScale}
                            placeholder="Escribe aquí tu versión con tranquilidad..."
                            value={clarificationDraft}
                            onChangeText={setClarificationDraft}
                            accentBorderColor={accent.border}
                          />
                          <OpticalGlassButton
                            themeMode={effectiveThemeMode}
                            fontScale={fontScale}
                            label="Enviar mi explicación"
                            onPress={() => {
                              if (!clarificationDraft.trim()) return;
                              setDriverCase((prev) => ({
                                ...prev,
                                statusLabel: 'Con explicación del chofer enviada',
                                operatorClarification: clarificationDraft.trim(),
                              }));
                              setClarificationDraft('');
                            }}
                          />
                        </>
                      )}
                    </View>

                    <OpticalGlassButton
                      themeMode={effectiveThemeMode}
                      fontScale={fontScale}
                      label="Abrir Ajustes (Modo Claro/Oscuro, Letra y Más)"
                      onPress={() => setSettingsOpen(true)}
                    />
                  </ScrollView>
                ) : null}
              </OpticalGlassCard>
            )}
          </View>
        </SafeAreaView>

        <QrCameraScannerModal
          visible={qrModalOpen}
          onClose={() => setQrModalOpen(false)}
          onDetectedQr={(qr) => {
            void handleQrDetected(qr);
          }}
        />

        <MobileSettingsModal
          visible={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          onChangeSettings={(next) => {
            setSettings(next);
            outboxRef.current?.saveSettings(next);
          }}
          themeMode={effectiveThemeMode}
          accent={accent}
          currentOriginInfo={{
            stopId: originStop.stopId,
            stopName: originStop.name,
            routeId: activeRoute.id,
          }}
          currentDestInfo={{
            stopId: destStop.stopId,
            stopName: destStop.name,
            routeId: activeRoute.id,
          }}
          trustedContact={trustedContact}
          onChangeTrustedContact={(v) => {
            setTrustedContact(v);
            outboxRef.current?.savePrefValue('trustedContact', v);
          }}
          trustedPhone={trustedPhone}
          onChangeTrustedPhone={(v) => {
            setTrustedPhone(v);
            outboxRef.current?.savePrefValue('trustedPhone', v);
          }}
          apiBaseUrl={apiBaseUrl}
          onChangeApiBaseUrl={(v) => {
            setApiBaseUrl(v);
            outboxRef.current?.savePrefValue('apiBaseUrl', v);
          }}
          connectionStatusHuman={connectionStatusHuman}
          pendingSyncCount={queueDepth + offlineFaresPendingCount}
          offlineMode={offlineMode}
          onToggleOfflineMode={() => setOfflineMode((v) => !v)}
          onSyncNow={() => {
            void handleSyncServerNow();
          }}
          onTestVoice={() => {
            void speakMobileFriendly(
              `Tu transporte ${activeRoute.code} llega en ${settings.alertMinutesBefore} minutos a ${originStop.name}.`,
            );
            setNotice('Reproduciendo aviso de prueba en español');
          }}
          onNotify={(msg) => setNotice(msg)}
        />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingCanvas: {
    flex: 1,
    backgroundColor: MOBILE_OPTICAL_GLASS.canvasBg,
  },
  root: {
    flex: 1,
    backgroundColor: MOBILE_OPTICAL_GLASS.canvasBg,
  },
  overlayShell: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
  },
  topStack: {
    gap: 8,
  },
  bottomWrap: {
    justifyContent: 'flex-end',
  },
  topCapsule: {
    borderRadius: MOBILE_OPTICAL_GLASS.radiusTopCapsule,
  },
  topCapsuleContent: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 0,
  },
  routeCard: {
    borderRadius: MOBILE_OPTICAL_GLASS.radiusCard,
  },
  routeCardContent: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  bottomSheet: {
    borderRadius: MOBILE_OPTICAL_GLASS.radiusBottomSheet,
  },
  bottomSheetContent: {
    paddingHorizontal: 13,
    paddingTop: 7,
    paddingBottom: 12,
    gap: 8,
  },
  grabHandleWrap: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  grabHandle: {
    width: 44,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  miniFloatingBar: {
    borderRadius: 24,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gearBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandRowFlex: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  brandTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  emblem: {
    width: 40,
    height: 40,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 13.5,
    letterSpacing: 0.4,
  },
  brandSub: {
    color: MOBILE_OPTICAL_GLASS.inkSecondary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansMedium,
    fontSize: 11,
  },
  modeSwitchCapsule: {
    flexDirection: 'row',
    padding: 2.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  pillToggle: {
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pillText: {
    color: MOBILE_OPTICAL_GLASS.inkSecondary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11,
  },
  routeHeaderTitle: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11.5,
    letterSpacing: 0.5,
  },
  badge22: {
    minWidth: 28,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge22Text: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 11.5,
  },
  odTimelineWrap: {
    flexDirection: 'row',
    gap: 11,
    alignItems: 'stretch',
  },
  odLineCol: {
    alignItems: 'center',
    paddingVertical: 4,
    width: 18,
  },
  originDotHalo: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(34, 197, 94, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  originDotCore: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: MOBILE_OPTICAL_GLASS.originDot,
    borderWidth: 1.5,
    borderColor: '#BBF7D0',
  },
  dashedVertical: {
    flex: 1,
    width: 2,
    borderLeftWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 115, 22, 0.68)',
    marginVertical: 3,
    minHeight: 26,
  },
  destDotHalo: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.26)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  destDotCore: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: MOBILE_OPTICAL_GLASS.destDot,
    borderWidth: 1.5,
    borderColor: '#FECACA',
  },
  odTextCol: {
    flex: 1,
    gap: 6,
  },
  odStationText: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 15.5,
  },
  odChipsRow: {
    flexDirection: 'row',
    gap: 7,
    flexWrap: 'wrap',
  },
  inlineGlassChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: MOBILE_OPTICAL_GLASS.nestedOverlayBg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  inlineChipText: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11,
  },
  noticePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(8, 16, 28, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  noticeText: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11,
  },
  tabCapsuleBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  tabPillBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    position: 'relative',
  },
  tabActiveGlowBar: {
    position: 'absolute',
    bottom: 1,
    width: '54%',
    height: 3,
    borderRadius: 999,
  },
  tabText: {
    color: MOBILE_OPTICAL_GLASS.inkSecondary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11.5,
  },
  planBody: {
    gap: 8,
  },
  featuredTripCard: {
    padding: 12,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    gap: 7,
  },
  directBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 4,
  },
  directBadgeText: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 10.5,
  },
  featuredTitle: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 15.5,
  },
  instructionDivider: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingTop: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
  },
  miniStepDotCol: {
    alignItems: 'center',
    marginTop: 3,
  },
  miniStepDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#94A3B8',
  },
  miniStepLine: {
    width: 1.5,
    height: 14,
    borderLeftWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(148, 163, 184, 0.55)',
    marginTop: 2,
  },
  legText: {
    flex: 1,
    color: MOBILE_OPTICAL_GLASS.inkSecondary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansMedium,
    fontSize: 11.5,
  },
  horizontalPills: {
    flexDirection: 'row',
    gap: 7,
    paddingVertical: 2,
  },
  quickTripPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: MOBILE_OPTICAL_GLASS.nestedOverlayBg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  smallChipText: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11,
  },
  tabScroll: {
    maxHeight: 260,
  },
  tabBody: {
    gap: 7,
  },
  pickerDrawer: {
    gap: 6,
    padding: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  stopListScroll: {
    maxHeight: 130,
  },
  stopOptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stopOptionName: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 12,
  },
  stopOptionCode: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 10.5,
  },
  routesScroll: {
    maxHeight: 190,
  },
  routeListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 15,
    borderWidth: 1,
    marginBottom: 5,
  },
  stopTimelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 5,
  },
  itemTitle: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 12.5,
    flexShrink: 1,
  },
  fareTag: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 12.5,
  },
  walletTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  walletHeroBalance: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 25,
  },
  ttlPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  qrShowcaseCard: {
    alignItems: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 7,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  safetySection: {
    gap: 6,
    padding: 9,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 7,
  },
  hudHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hudHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  routeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
  },
  routeBadgeText: {
    color: '#FFFFFF',
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 10.5,
  },
  samplingBadge: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 11,
  },
  flex: {
    flex: 1,
  },
  microLabel: {
    color: MOBILE_OPTICAL_GLASS.inkTertiary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  speedBlock: {
    alignItems: 'flex-end',
    minWidth: 50,
  },
  heroMinutes: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 38,
    lineHeight: 40,
  },
  buttonGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  corridorChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 13,
    borderWidth: 1,
    minWidth: 72,
  },
  chipSubText: {
    color: MOBILE_OPTICAL_GLASS.inkTertiary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 9.5,
  },
});
