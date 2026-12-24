import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsDownUp,
  Bell,
  BellRinging,
  Bus,
  CheckCircle,
  Copy,
  Cube,
  GearSix,
  Heart,
  Leaf,
  MapPin,
  Minus,
  Moon,
  Plus,
  QrCode,
  ShareNetwork,
  ShieldWarning,
  Stack,
  Star,
  Storefront,
  Sun,
  TrainSimple,
  UserCircle,
  Wheelchair,
  WifiSlash,
  X,
} from '@phosphor-icons/react';
import {
  type AuthenticatedUser,
  type DynamicTransitPassQr,
  type EdomexFleetVisualKind,
  type Incident,
  type LedgerTransactionEntry,
  type LiveVehicleState,
  type LocalCommercialPromotion,
  type PublicStopArrival,
  resolveFleetVisualKind,
  type SharedTripSession,
  type SosEmergencyRecord,
  type TransitRoute,
  type TripItinerary,
  type TrustSafetyCase,
  type WsServerEvent,
} from '@eden/contracts';
import { EDOMEX_MUNICIPALITIES, EDOMEX_ROUTES_CATALOG } from '@eden/edomex-catalog';
import { planOriginDestinationTrips } from '@eden/geo-engine';
import {
  humanizeLedgerStatus,
  humanizeLedgerTxType,
  humanizeSignalFreshness,
  humanizeSosStatus,
  resolveRouteAccentPalette,
  VehicleStudioRender,
} from '@eden/ui-3d-fleet';
import { CitizenCfdiSheet } from './components/CitizenCfdiSheet.tsx';
import { CitizenMap, type CitizenMapActions } from './components/CitizenMap.tsx';
import { CitizenSettingsModal } from './components/CitizenSettingsModal.tsx';
import { playArrivalChime } from './lib/audioAlert.ts';
import {
  CURATED_STATION_PROMOTIONS,
  computeEffectiveFreshness,
  formatAgeSeconds,
  formatDistanceMeters,
  formatEtaSeconds,
  formatMinorMxn,
  formatMxn,
  OCCUPANCY_LABELS,
  REGION_LABELS,
  TRANSIT_MODE_LABELS,
  TRUST_CATEGORY_LABELS,
  TRUST_STATUS_STEPS,
} from './lib/formatters.ts';
import { subscribeArrivalWebPush } from './lib/pushHelper.ts';
import { encodeQrMatrix } from './lib/qrEncoder.ts';
import {
  getOrCreateAnonDeviceRef,
  loadArrivalWatches,
  loadAuthSession,
  loadCachedRoutes,
  loadFavoriteRouteIds,
  loadPreferences,
  loadSharedTrips,
  loadSosRecords,
  loadThemeMode,
  loadTrustCases,
  prependSosRecord,
  pushTripSearchHistory,
  saveArrivalWatches,
  saveAuthSession,
  saveCachedRoutes,
  saveFavoriteRouteIds,
  savePreferences,
  saveThemeMode,
  upsertSharedTrip,
  upsertTrustCase,
} from './lib/storage.ts';
import type {
  ArrivalWatchRule,
  CitizenTabId,
  CivicThemeMode,
  GeoPointSelection,
  MapClickMode,
  PlaceOption,
} from './types/citizen.ts';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';
const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws/mobility';
const DRIVER_APP_URL = import.meta.env.VITE_DRIVER_APP_URL || 'http://localhost:5174';
const PUBLIC_DEMO_WALLET_ID = 'wallet-citizen-demo';

const PRESET_JOURNEYS: ReadonlyArray<{
  id: string;
  title: string;
  preferredRouteCode: string;
  origin: GeoPointSelection;
  destination: GeoPointSelection;
}> = [
  {
    id: 'toluca-metepec',
    title: 'Toluca → Metepec',
    preferredRouteCode: 'TOL-01',
    origin: {
      label: 'Centro Histórico Toluca (Lerdo)',
      latitude: 19.2925,
      longitude: -99.6569,
      source: 'STATION',
    },
    destination: {
      label: 'Estación Tecnológico Metepec',
      latitude: 19.2662,
      longitude: -99.5968,
      source: 'STATION',
    },
  },
  {
    id: 'azteca-aifa',
    title: 'Azteca → AIFA',
    preferredRouteCode: 'MXB-L1',
    origin: {
      label: 'CETRAM Ciudad Azteca',
      latitude: 19.5345,
      longitude: -99.0275,
      source: 'STATION',
    },
    destination: {
      label: 'Terminal de Pasajeros AIFA',
      latitude: 19.7268,
      longitude: -99.0155,
      source: 'STATION',
    },
  },
  {
    id: 'toreo-amecameca',
    title: 'Toreo → Amecameca',
    preferredRouteCode: 'PER-N1',
    origin: {
      label: 'CETRAM Cuatro Caminos (Toreo)',
      latitude: 19.4596,
      longitude: -99.2159,
      source: 'STATION',
    },
    destination: {
      label: 'Amecameca Centro',
      latitude: 19.1235,
      longitude: -98.7654,
      source: 'STATION',
    },
  },
  {
    id: 'azteca-abasto',
    title: 'Azteca → Abasto Ecatepec',
    preferredRouteCode: 'MXB-L1',
    origin: {
      label: 'CETRAM Ciudad Azteca',
      latitude: 19.5345,
      longitude: -99.0275,
      source: 'STATION',
    },
    destination: {
      label: 'Central de Abasto Ecatepec',
      latitude: 19.6152,
      longitude: -99.0052,
      source: 'STATION',
    },
  },
];

function routeModeToVisualKind(mode: TransitRoute['mode']): EdomexFleetVisualKind {
  switch (mode) {
    case 'BRT_MEXIBUS':
      return 'MEXIBUS';
    case 'TROLEBUS_METROPOLITANO':
      return 'TROLEBUS';
    case 'MICROBUS_CONCESIONADO':
      return 'MICROBUS';
    case 'COMBI_ALIMENTADORA':
      return 'COMBI';
    default:
      return 'CAMION';
  }
}

export function App() {
  const [theme, setTheme] = useState<CivicThemeMode>(() => loadThemeMode());
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [tab, setTab] = useState<CitizenTabId>('planner');
  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOfflineCacheMode, setIsOfflineCacheMode] = useState(false);

  const [routes, setRoutes] = useState<TransitRoute[]>(() => loadCachedRoutes().routes);
  const [liveVehicles, setLiveVehicles] = useState<LiveVehicleState[]>([]);
  const [fleetKindFilter, setFleetKindFilter] = useState<'ALL' | EdomexFleetVisualKind>('ALL');
  const [followedVehicleId, setFollowedVehicleId] = useState<string | null>(null);
  const [pitch3d, setPitch3d] = useState(true);
  const [sheetExpanded, setSheetExpanded] = useState(true);
  const [layersPopoverOpen, setLayersPopoverOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [editingPoint, setEditingPoint] = useState<'ORIGIN' | 'DESTINATION' | null>(null);
  const [stopSearchText, setStopSearchText] = useState('');
  const [publicAdvisories, setPublicAdvisories] = useState<Incident[]>([]);
  const [, setTick] = useState(0);

  const mapActionsRef = useRef<CitizenMapActions | null>(null);

  // Estado inicial fiel a mobile-citizen-ui-exact-target.jpg (MXB-L1)
  const [origin, setOrigin] = useState<GeoPointSelection>(PRESET_JOURNEYS[3]!.origin);
  const [destination, setDestination] = useState<GeoPointSelection>(
    PRESET_JOURNEYS[3]!.destination,
  );
  const [requireAccessible, setRequireAccessible] = useState(false);
  const [mapClickMode, setMapClickMode] = useState<MapClickMode>('NONE');
  const [itineraries, setItineraries] = useState<TripItinerary[]>([]);
  const [selectedItineraryId, setSelectedItineraryId] = useState<string | null>(null);

  // Explorador de rutas, favoritas, paradas y Web Push <= 3 min
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteRouteIds());
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(() => {
    const initial = loadCachedRoutes().routes;
    return initial.find((r) => r.code === 'MXB-L1')?.id ?? initial[0]?.id ?? null;
  });
  const [directionId, setDirectionId] = useState<0 | 1>(0);
  const [routeQuery, setRouteQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [stopArrivals, setStopArrivals] = useState<PublicStopArrival[]>([]);
  const [stopPromotions, setStopPromotions] = useState<LocalCommercialPromotion[]>([]);
  const [arrivalWatches, setArrivalWatches] = useState<ArrivalWatchRule[]>(() =>
    loadArrivalWatches(),
  );
  const [pushBusy, setPushBusy] = useState(false);

  // Seguridad ciudadana: SOS prioritario, compartir viaje WhatsApp/SMS, OTP y Trust & Safety
  const [sosHistory, setSosHistory] = useState<SosEmergencyRecord[]>(() => loadSosRecords());
  const [sharedTrips, setSharedTrips] = useState<SharedTripSession[]>(() => loadSharedTrips());
  const [shareContactName, setShareContactName] = useState('Familiar de Confianza');
  const [shareContactPhone, setShareContactPhone] = useState('');
  const [shareChannel, setShareChannel] = useState<'WHATSAPP' | 'SMS'>('WHATSAPP');
  const [shareDestName, setShareDestName] = useState('Central de Abasto Ecatepec');
  const [verifyShareTokenInput, setVerifyShareTokenInput] = useState('');
  const [verifiedSharedTripInfo, setVerifiedSharedTripInfo] = useState<string | null>(null);

  // OTP ciudadano (Fase 7C)
  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpPreviewCode, setOtpPreviewCode] = useState<string | null>(null);
  const [phoneVerificationToken, setPhoneVerificationToken] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  const [reportCategory, setReportCategory] = useState<string>('SERVICE_QUALITY');
  const [reportRating, setReportRating] = useState<number>(5);
  const [reportDesc, setReportDesc] = useState('');
  const [consentLocation, setConsentLocation] = useState(true);
  const [, setMyTrustCases] = useState<TrustSafetyCase[]>(() => loadTrustCases());
  const [folioLookup, setFolioLookup] = useState('');
  const [folioLookupResult, setFolioLookupResult] = useState<{
    folio: string;
    status: string;
    routeCode: string;
    resolvedByHuman: boolean;
  } | null>(null);

  // Billetera digital QR Ed25519 y cuenta ciudadana opcional
  const [walletBalanceMinor, setWalletBalanceMinor] = useState<number>(15000);
  const [offlineTripsLeft, setOfflineTripsLeft] = useState<number>(3);
  const [walletTxs, setWalletTxs] = useState<LedgerTransactionEntry[]>([]);
  const [activeQrPass, setActiveQrPass] = useState<DynamicTransitPassQr | null>(null);
  const [topupAmountPesos, setTopupAmountPesos] = useState<number>(50);
  const [authSession, setAuthSession] = useState(() => loadAuthSession());
  const [regUsername, setRegUsername] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regPassword, setRegPassword] = useState('');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme === 'night' ? 'night' : 'solar');
    saveThemeMode(theme);
    try {
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) {
        meta.setAttribute('content', prefs.themePreference === 'auto' ? 'light dark' : theme === 'night' ? 'dark' : 'light');
      }
      if (prefs.themePreference === 'auto') {
        localStorage.removeItem('eden_color_scheme');
      } else {
        localStorage.setItem('eden_color_scheme', theme === 'night' ? 'dark' : 'light');
      }
    } catch {
      // ignore storage restrictions
    }
  }, [theme, prefs.themePreference]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', prefs.fontScale ?? 'normal');
    document.documentElement.setAttribute(
      'data-reduced-motion',
      prefs.reducedMotion ? 'true' : 'false',
    );
    if (prefs.trustedContactName) {
      setShareContactName(prefs.trustedContactName);
    }
    if (prefs.trustedContactPhone) {
      setShareContactPhone(prefs.trustedContactPhone);
    }
  }, [
    prefs.fontScale,
    prefs.reducedMotion,
    prefs.trustedContactName,
    prefs.trustedContactPhone,
  ]);

  const speakFriendlyMessage = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'es-MX';
      utter.rate = 1;
      window.speechSynthesis.speak(utter);
    } catch {
      // Sin bloqueo si el navegador no soporta síntesis de voz
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // Escuchar clic en notificación nativa de Service Worker (/sw-push.js)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (ev: MessageEvent) => {
      const data = ev.data as { type?: string; routeId?: string; stopId?: string } | null;
      if (data?.type === 'EDEN_PUSH_FOCUS_ROUTE' && data.routeId) {
        setSelectedRouteId(data.routeId);
        if (data.stopId) setSelectedStopId(data.stopId);
        setTab('routes');
        setSheetExpanded(true);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, []);

  const placeOptions = useMemo<PlaceOption[]>(() => {
    const items: PlaceOption[] = [];
    const seen = new Set<string>();
    for (const r of routes) {
      const v = r.variants[0];
      if (!v) continue;
      for (const s of v.stops) {
        const key = `${s.name}-${s.latitude.toFixed(3)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          id: s.stopId,
          label: s.name,
          sublabel: `${r.code} · ${r.shortName}`,
          latitude: s.latitude,
          longitude: s.longitude,
          kind: 'STATION',
          regionCode: r.regionCode,
          routeCode: r.code,
          routeColorHex: r.colorHex,
          wheelchairAccessible: s.wheelchairAccessible,
        });
      }
    }
    for (const m of EDOMEX_MUNICIPALITIES) {
      items.push({
        id: `mun-${m.slug}`,
        label: `Municipio de ${m.name}`,
        sublabel: m.regionCode,
        latitude: m.center[1],
        longitude: m.center[0],
        kind: 'MUNICIPALITY',
        regionCode: m.regionCode as PlaceOption['regionCode'],
      });
    }
    return items;
  }, [routes]);

  const filteredStopOptions = useMemo(() => {
    const q = stopSearchText.trim().toLowerCase();
    if (!q) return placeOptions.slice(0, 18);
    return placeOptions
      .filter(
        (p) =>
          p.label.toLowerCase().includes(q) ||
          (p.routeCode ?? '').toLowerCase().includes(q),
      )
      .slice(0, 18);
  }, [placeOptions, stopSearchText]);

  const syncFromBackend = useCallback(async () => {
    try {
      const [rtsRes, liveRes, incRes, walRes] = await Promise.all([
        fetch(`${API_BASE}/api/v1/routes`),
        fetch(`${API_BASE}/api/v1/vehicles/live`),
        fetch(`${API_BASE}/api/v1/incidents`),
        fetch(`${API_BASE}/api/v1/payments/wallet?walletId=${PUBLIC_DEMO_WALLET_ID}`),
      ]);
      if (rtsRes.ok) {
        const data = (await rtsRes.json()) as { routes: TransitRoute[] };
        if (data.routes.length > 0) {
          setRoutes(data.routes);
          saveCachedRoutes(data.routes, 'LIVE_API');
        }
      }
      if (liveRes.ok) {
        const data = (await liveRes.json()) as { vehicles: LiveVehicleState[] };
        setLiveVehicles(data.vehicles);
      }
      if (incRes.ok) {
        const data = (await incRes.json()) as { incidents: Incident[] };
        setPublicAdvisories(data.incidents);
      }
      if (walRes.ok) {
        const data = (await walRes.json()) as {
          balanceMinorMxn: number;
          offlineTripsRemaining: number;
          transactions: LedgerTransactionEntry[];
        };
        setWalletBalanceMinor(data.balanceMinorMxn);
        setOfflineTripsLeft(data.offlineTripsRemaining);
        setWalletTxs(data.transactions);
      }
      setIsOfflineCacheMode(false);
    } catch {
      setIsOfflineCacheMode(true);
      if (routes.length === 0) setRoutes(EDOMEX_ROUTES_CATALOG);
    }
  }, [routes.length]);

  useEffect(() => {
    void syncFromBackend();
  }, []);

  useEffect(() => {
    if (prefs.lowDataMode) {
      const poll = setInterval(() => {
        fetch(`${API_BASE}/api/v1/vehicles/live`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { vehicles?: LiveVehicleState[] } | null) => {
            if (d?.vehicles) setLiveVehicles(d.vehicles);
          })
          .catch(() => {});
      }, 10_000);
      return () => clearInterval(poll);
    }

    let closed = false;
    const ws = new WebSocket(WS_URL);
    ws.onopen = () => {
      if (!closed) ws.send(JSON.stringify({ type: 'SUBSCRIBE', channels: ['all'] }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as WsServerEvent;
        if (msg.type === 'FLEET_SNAPSHOT') {
          setLiveVehicles(msg.vehicles);
          setPublicAdvisories(msg.activeIncidents);
        } else if (msg.type === 'VEHICLE_POSITION_UPDATED') {
          setLiveVehicles((prev) => {
            const idx = prev.findIndex((v) => v.vehicleId === msg.vehicle.vehicleId);
            if (idx === -1) return [...prev, msg.vehicle];
            const next = [...prev];
            next[idx] = msg.vehicle;
            return next;
          });
        } else if (msg.type === 'SHIFT_ENDED') {
          setLiveVehicles((prev) => prev.filter((v) => v.vehicleId !== msg.vehicleId));
        } else if (msg.type === 'ROUTE_CATALOG_UPDATED') {
          setRoutes((prev) =>
            prev.some((r) => r.id === msg.route.id) ? prev : [...prev, msg.route],
          );
        }
      } catch {
        // ignore malformed frame
      }
    };
    return () => {
      closed = true;
      ws.close();
    };
  }, [prefs.lowDataMode]);

  const executeTripPlan = useCallback(
    async (
      orig: GeoPointSelection,
      dest: GeoPointSelection,
      accessibleOnly: boolean,
      preferredRouteCode?: string,
    ) => {
      setErrorMsg(null);
      let found: TripItinerary[] = [];
      try {
        const qs = new URLSearchParams({
          originLat: String(orig.latitude),
          originLon: String(orig.longitude),
          destLat: String(dest.latitude),
          destLon: String(dest.longitude),
          requireAccessible: String(accessibleOnly),
        });
        const res = await fetch(`${API_BASE}/api/v1/public/plan-trip?${qs.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as { itineraries: TripItinerary[] };
          found = data.itineraries;
        } else {
          throw new Error('Fallback local');
        }
      } catch {
        found = planOriginDestinationTrips({
          originLat: orig.latitude,
          originLon: orig.longitude,
          destLat: dest.latitude,
          destLon: dest.longitude,
          routes,
          liveVehicles,
          requireAccessible: accessibleOnly,
        });
      }

      setItineraries(found);
      const preferredItin = preferredRouteCode
        ? found.find((it) =>
            it.legs.some((l) => l.legType === 'TRANSIT' && l.routeCode === preferredRouteCode),
          )
        : undefined;
      const chosen = preferredItin ?? found[0] ?? null;
      setSelectedItineraryId(chosen?.id ?? null);

      if (chosen) {
        const firstTransit = chosen.legs.find((l) => l.legType === 'TRANSIT');
        if (firstTransit?.routeId) {
          setSelectedRouteId(firstTransit.routeId);
        }
        pushTripSearchHistory({
          id: `hist-${Date.now()}`,
          origin: orig,
          destination: dest,
          requireAccessible: accessibleOnly,
          searchedAt: new Date().toISOString(),
          bestDurationMin: chosen.totalDurationMinutes,
          bestFareMxn: chosen.totalFareMxn,
        });
      } else if (preferredRouteCode) {
        const matchedRoute = routes.find((r) => r.code === preferredRouteCode);
        if (matchedRoute) setSelectedRouteId(matchedRoute.id);
      }
    },
    [liveVehicles, routes],
  );

  useEffect(() => {
    void executeTripPlan(origin, destination, requireAccessible, 'MXB-L1');
  }, []);

  // Evaluación local complementaria de alertas de arribo <= 3 min
  useEffect(() => {
    if (arrivalWatches.length === 0 || liveVehicles.length === 0) return;
    for (const rule of arrivalWatches) {
      for (const lv of liveVehicles) {
        if (lv.routeId !== rule.routeId || lv.signalFreshness === 'OFFLINE_DARK') continue;
        const pred = lv.upcomingStops.find((s) => s.stopId === rule.stopId);
        if (pred && pred.etaSeconds <= rule.thresholdSeconds) {
          const lastMs = rule.lastTriggeredAt ? Date.parse(rule.lastTriggeredAt) : 0;
          if (Date.now() - lastMs > 90_000) {
            if (prefs.arrivalSoundEnabled) playArrivalChime();
            setBanner(
              `${lv.economicNumber} (${lv.routeCode}) a ${formatEtaSeconds(pred.etaSeconds)} de ${rule.stopName}`,
            );
            const nextRules = arrivalWatches.map((r) =>
              r.id === rule.id ? { ...r, lastTriggeredAt: new Date().toISOString() } : r,
            );
            setArrivalWatches(nextRules);
            saveArrivalWatches(nextRules);
          }
        }
      }
    }
  }, [arrivalWatches, liveVehicles, prefs.arrivalSoundEnabled]);

  const selectedItinerary = useMemo(
    () => itineraries.find((i) => i.id === selectedItineraryId) ?? itineraries[0] ?? null,
    [itineraries, selectedItineraryId],
  );

  const selectedRoute = useMemo(() => {
    if (selectedRouteId) {
      return routes.find((r) => r.id === selectedRouteId) ?? null;
    }
    if (tab === 'planner' && selectedItinerary) {
      const leg = selectedItinerary.legs.find((l) => l.legType === 'TRANSIT');
      if (leg?.routeId) return routes.find((r) => r.id === leg.routeId) ?? null;
    }
    return null;
  }, [routes, selectedRouteId, selectedItinerary, tab]);

  // PALETA CROMÁTICA DINÁMICA POR RUTA (--route-accent) — Default #14B89A cuando no hay ruta filtrada
  const routeAccent = useMemo(
    () => resolveRouteAccentPalette(selectedRoute?.colorHex ?? null),
    [selectedRoute?.colorHex],
  );

  const rootAccentVars = useMemo(
    () =>
      ({
        '--route-accent': routeAccent.hex,
        '--route-accent-rgb': routeAccent.rgb,
        '--route-accent-end': routeAccent.gradientEnd,
        '--route-accent-ink': routeAccent.contrastInk,
      }) as CSSProperties,
    [routeAccent],
  );

  const primaryTransitLeg = useMemo(
    () => selectedItinerary?.legs.find((l) => l.legType === 'TRANSIT') ?? null,
    [selectedItinerary],
  );

  const activeRouteCode = selectedRoute?.code ?? primaryTransitLeg?.routeCode ?? '22 Líneas';
  const activeAlertStop = useMemo(() => {
    const r = selectedRoute ?? routes[0];
    if (!r) return null;
    const v = r.variants[directionId] ?? r.variants[0];
    if (!v || v.stops.length === 0) return null;
    if (selectedStopId) {
      const match = v.stops.find((s) => s.stopId === selectedStopId);
      if (match) return match;
    }
    const nearOrigin = v.stops.find((s) =>
      s.name.toLowerCase().includes(origin.label.split(' ')[0]?.toLowerCase() ?? ''),
    );
    return nearOrigin ?? v.stops[0]!;
  }, [selectedRoute, routes, directionId, selectedStopId, origin.label]);

  const isArrivalAlertActive = Boolean(
    selectedRoute &&
      activeAlertStop &&
      arrivalWatches.some(
        (w) => w.routeId === selectedRoute.id && w.stopId === activeAlertStop.stopId,
      ),
  );

  const handleToggleArrivalPush = async (stopId?: string, stopName?: string, targetRoute?: TransitRoute) => {
    const r = targetRoute ?? selectedRoute ?? routes[0];
    if (!r) return;
    const stId = stopId ?? activeAlertStop?.stopId ?? r.variants[0]?.stops[0]?.stopId ?? 'st-main';
    const stName = stopName ?? activeAlertStop?.name ?? origin.label;

    const already = arrivalWatches.some((w) => w.stopId === stId && w.routeId === r.id);
    if (already) {
      const next = arrivalWatches.filter((w) => !(w.stopId === stId && w.routeId === r.id));
      setArrivalWatches(next);
      saveArrivalWatches(next);
      setBanner(`Alerta de arribo desactivada en ${stName}.`);
      return;
    }

    setPushBusy(true);
    const alertMins = prefs.alertMinutesBefore ?? 3;
    const outcome = await subscribeArrivalWebPush({
      apiBase: API_BASE,
      routeId: r.id,
      routeCode: r.code,
      stopId: stId,
      stopName: stName,
      thresholdMinutes: alertMins,
      citizenAlias: authSession?.user.fullName ?? prefs.passengerAlias,
    });
    setPushBusy(false);

    const next: ArrivalWatchRule[] = [
      ...arrivalWatches,
      {
        id: `watch-${Date.now()}`,
        stopId: stId,
        stopName: stName,
        routeId: r.id,
        routeCode: r.code,
        routeShortName: r.shortName,
        routeColorHex: r.colorHex,
        thresholdSeconds: alertMins * 60,
        soundEnabled: prefs.arrivalSoundEnabled,
        createdAt: new Date().toISOString(),
      },
    ];
    setArrivalWatches(next);
    saveArrivalWatches(next);
    if (prefs.voiceAnnouncements) {
      speakFriendlyMessage(`Listo. Te avisaremos ${alertMins} minutos antes en ${stName}.`);
    }
    setBanner(outcome.message);
  };

  const handleInspectStop = useCallback(
    async (stopId: string, routeId: string) => {
      setSelectedStopId(stopId);
      setSelectedRouteId(routeId);
      setSelectedItineraryId(null);
      setTab('routes');
      try {
        const res = await fetch(
          `${API_BASE}/api/v1/public/stops/${encodeURIComponent(stopId)}/arrivals`,
        );
        if (res.ok) {
          const data = (await res.json()) as {
            arrivals: PublicStopArrival[];
            promotions: LocalCommercialPromotion[];
          };
          setStopArrivals(data.arrivals);
          setStopPromotions(
            data.promotions.length > 0 ? data.promotions : CURATED_STATION_PROMOTIONS.slice(0, 2),
          );
          return;
        }
      } catch {
        // Fallback offline basado en frecuencia oficial del corredor
      }
      const r = routes.find((rt) => rt.id === routeId);
      if (r) {
        setStopArrivals([
          {
            vehicleId: `offline-${r.code}`,
            economicNumber: r.code,
            routeId: r.id,
            routeCode: r.code,
            routeShortName: r.shortName,
            routeColorHex: r.colorHex,
            headsign: r.variants[0]?.headsign ?? r.destinationName,
            mode: r.mode,
            isAccessible: true,
            remainingDistanceM: 0,
            etaSeconds: r.frequencyPeakMin * 60,
            estimatedArrivalAt: new Date(
              Date.now() + r.frequencyPeakMin * 60_000,
            ).toISOString(),
            confidence: 'SCHEDULED_FREQUENCY',
            signalFreshness: 'SIGNAL_DELAYED',
            occupancyLevel: 'MODERATE',
            sourceMode: 'CONTROLLED_ROUTE_TEST',
          },
        ]);
        setStopPromotions(CURATED_STATION_PROMOTIONS.slice(0, 1));
      }
    },
    [routes],
  );

  const toggleFavoriteRoute = (routeId: string) => {
    const next = favoriteIds.includes(routeId)
      ? favoriteIds.filter((id) => id !== routeId)
      : [...favoriteIds, routeId];
    setFavoriteIds(next);
    saveFavoriteRouteIds(next);
  };

  const handleTriggerPassengerSos = async () => {
    setErrorMsg(null);
    const activeRoute = selectedRoute ?? routes[0];
    const nearVeh = liveVehicles.find((v) => v.routeId === activeRoute?.id) ?? liveVehicles[0];
    try {
      const res = await fetch(`${API_BASE}/api/v1/sos/alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originRole: 'PASSENGER',
          category: 'SOS_IMMEDIATE_DANGER',
          silentDiscrete: true,
          routeId: activeRoute?.id,
          vehicleId: nearVeh?.vehicleId,
          latitude: origin.latitude,
          longitude: origin.longitude,
          message: 'Botón SOS ciudadano activado desde aplicación.',
        }),
      });
      if (!res.ok) throw new Error('Error al emitir SOS');
      const data = (await res.json()) as { sos: SosEmergencyRecord };
      setSosHistory(prependSosRecord(data.sos));
      setBanner(`Alerta SOS recibida (${data.sos.folio}). Si corre peligro marque 911.`);
    } catch {
      setErrorMsg('Sin conexión con el servidor; comuníquese al 911.');
    }
  };

  const handleCreateSharedTrip = async () => {
    const r = selectedRoute ?? routes[0];
    if (!r) return;
    const nearVeh = liveVehicles.find((v) => v.routeId === r.id);
    const phoneTrim = shareContactPhone.trim();
    try {
      const res = await fetch(`${API_BASE}/api/v1/trips/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          routeId: r.id,
          vehicleId: nearVeh?.vehicleId,
          passengerAlias: authSession?.user.fullName ?? prefs.passengerAlias,
          destinationName: shareDestName,
          trustedContactName: shareContactName,
          expiresInMinutes: 60,
          ...(phoneTrim.length >= 10
            ? { trustedContactPhone: phoneTrim, channel: shareChannel }
            : {}),
        }),
      });
      if (!res.ok) throw new Error('No fue posible generar enlace de viaje');
      const data = (await res.json()) as {
        sharedTrip: SharedTripSession;
        messagingDispatch?: { delivered: boolean; executionMode: string; trackingUrl: string } | null;
      };
      setSharedTrips(upsertSharedTrip(data.sharedTrip));
      setVerifyShareTokenInput(data.sharedTrip.shareToken);
      setBanner(
        data.messagingDispatch
          ? `Viaje compartido ${data.sharedTrip.shareToken} despachado por ${shareChannel}.`
          : `Código de viaje compartido creado: ${data.sharedTrip.shareToken}`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al compartir viaje');
    }
  };

  const handleVerifySharedTrip = async () => {
    if (!verifyShareTokenInput.trim()) return;
    try {
      const res = await fetch(
        `${API_BASE}/api/v1/trips/share/${encodeURIComponent(verifyShareTokenInput.trim())}`,
      );
      if (!res.ok) throw new Error('Código de viaje no encontrado o expirado');
      const data = (await res.json()) as {
        sharedTrip: SharedTripSession;
        liveVehicle: LiveVehicleState | null;
      };
      setVerifiedSharedTripInfo(
        `${data.sharedTrip.passengerAlias} viaja en ${data.sharedTrip.routeCode} hacia ${data.sharedTrip.destinationName}${
          data.liveVehicle
            ? ` · ${data.liveVehicle.economicNumber} a ${Math.round(data.liveVehicle.speedKmh)} km/h`
            : ''
        }`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo consultar el viaje');
    }
  };

  const handleSendOtp = async () => {
    if (otpPhone.trim().length < 10) {
      setErrorMsg('Escribe tu número celular de 10 dígitos para enviarte el código.');
      return;
    }
    setOtpBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/notifications/otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneE164: otpPhone.trim(),
          channel: shareChannel,
        }),
      });
      if (!res.ok) throw new Error('No pudimos enviar el código a ese celular.');
      const data = (await res.json()) as {
        executionMode: string;
        sandboxPreviewCode?: string;
        expiresInSeconds: number;
      };
      setOtpPreviewCode(data.sandboxPreviewCode ?? null);
      if (data.sandboxPreviewCode) setOtpCode(data.sandboxPreviewCode);
      setBanner(
        data.sandboxPreviewCode
          ? `Te enviamos el código ${data.sandboxPreviewCode}.`
          : `Te enviamos un código de 6 números por ${shareChannel === 'WHATSAPP' ? 'WhatsApp' : 'mensaje'}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo enviar el código');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otpPhone.trim().length < 10 || !/^\d{6}$/.test(otpCode.trim())) {
      setErrorMsg('Escribe los 6 números que recibiste.');
      return;
    }
    setOtpBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/v1/notifications/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneE164: otpPhone.trim(),
          code: otpCode.trim(),
        }),
      });
      if (!res.ok) throw new Error('Ese código no coincide o ya venció.');
      const data = (await res.json()) as { phoneVerificationToken: string };
      setPhoneVerificationToken(data.phoneVerificationToken);
      setBanner('Listo, tu número celular quedó confirmado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo confirmar el código');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSubmitCitizenReport = async () => {
    const r = selectedRoute ?? routes[0];
    if (!r || reportDesc.trim().length < 8) {
      setErrorMsg('Describe el reporte con al menos 8 caracteres.');
      return;
    }
    const nearVeh = liveVehicles.find((v) => v.routeId === r.id);
    try {
      const res = await fetch(`${API_BASE}/api/v1/trust/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: reportCategory,
          routeId: r.id,
          vehicleId: nearVeh?.vehicleId,
          description: reportDesc.trim(),
          ratingStars: reportRating,
          consentContextualLocation: consentLocation,
          reporterLat: consentLocation ? r.variants[0]?.stops[0]?.latitude : undefined,
          reporterLon: consentLocation ? r.variants[0]?.stops[0]?.longitude : undefined,
          reporterFingerprint: getOrCreateAnonDeviceRef(),
          reporterPhoneVerified: Boolean(authSession || phoneVerificationToken),
          ...(phoneVerificationToken ? { phoneVerificationToken } : {}),
        }),
      });
      if (!res.ok) throw new Error('Error al registrar reporte');
      const data = (await res.json()) as { trustCase: TrustSafetyCase };
      setMyTrustCases(upsertTrustCase(data.trustCase));
      setFolioLookup(data.trustCase.folio);
      setReportDesc('');
      setBanner(`Reporte registrado con folio ${data.trustCase.folio} (identidad protegida).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al enviar reporte');
    }
  };

  const handleLookupFolio = async () => {
    if (!folioLookup.trim()) return;
    try {
      const res = await fetch(
        `${API_BASE}/api/v1/trust/cases/${encodeURIComponent(folioLookup.trim())}/public-status`,
      );
      if (!res.ok) throw new Error('Folio no encontrado');
      const data = (await res.json()) as {
        folio: string;
        status: string;
        routeCode: string;
        resolvedByHuman: boolean;
      };
      setFolioLookupResult(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al consultar folio');
    }
  };

  const handleTopupWallet = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/payments/wallet/topup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletId: PUBLIC_DEMO_WALLET_ID,
          amountMinorMxn: Math.round(topupAmountPesos * 100),
          pspToken: `tok_psp_cert_${Date.now()}`,
          idempotencyKey: `topup-${PUBLIC_DEMO_WALLET_ID}-${Date.now()}`,
        }),
      });
      if (!res.ok) throw new Error('Error en recarga');
      const data = (await res.json()) as {
        balanceMinorMxn: number;
        transaction: LedgerTransactionEntry;
      };
      setWalletBalanceMinor(data.balanceMinorMxn);
      setWalletTxs((prev) => [data.transaction, ...prev]);
      setBanner(`Recarga acreditada: +$${topupAmountPesos.toFixed(2)} MXN`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible recargar saldo');
    }
  };

  const handleIssueDynamicQr = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/payments/qr/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletId: PUBLIC_DEMO_WALLET_ID,
          maxFareMinorMxn: 2000,
          offlineAllowed: true,
        }),
      });
      if (!res.ok) throw new Error('Error al generar QR');
      const data = (await res.json()) as { pass: DynamicTransitPassQr };
      setActiveQrPass(data.pass);
      setBanner('Tu pase QR está listo para subir.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos preparar tu pase QR');
    }
  };

  const handleOpenQrTab = () => {
    setTab('wallet');
    setSheetExpanded(true);
    if (!activeQrPass) {
      void handleIssueDynamicQr();
    }
  };

  const handleRegisterOptionalCitizen = async () => {
    if (!regUsername.trim() || !regPassword.trim() || !regFullName.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/citizen-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: regUsername.trim(),
          password: regPassword,
          fullName: regFullName.trim(),
        }),
      });
      if (!res.ok) throw new Error('Error al crear cuenta');
      const data = (await res.json()) as { accessToken: string; user: AuthenticatedUser };
      const sess = {
        accessToken: data.accessToken,
        user: data.user,
        signedInAt: new Date().toISOString(),
      };
      setAuthSession(sess);
      saveAuthSession(sess);
      setBanner(`Cuenta activada: ${data.user.fullName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error en registro');
    }
  };

  const filteredRoutes = useMemo(() => {
    return routes.filter((r) => {
      if (fleetKindFilter !== 'ALL' && routeModeToVisualKind(r.mode) !== fleetKindFilter) {
        return false;
      }
      if (onlyFavorites && !favoriteIds.includes(r.id)) return false;
      if (regionFilter !== 'ALL' && r.regionCode !== regionFilter) return false;
      if (routeQuery.trim()) {
        const q = routeQuery.trim().toLowerCase();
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
  }, [favoriteIds, fleetKindFilter, onlyFavorites, regionFilter, routeQuery, routes]);

  const encodedQr = useMemo(
    () => (activeQrPass ? encodeQrMatrix(activeQrPass.qrPayload) : null),
    [activeQrPass],
  );

  const visibleMapVehicles = useMemo(() => {
    if (prefs.showLiveUnitsOnMap === false) return [];
    if (fleetKindFilter === 'ALL') return liveVehicles;
    return liveVehicles.filter(
      (v) => resolveFleetVisualKind(v.vehicleType, v.mode) === fleetKindFilter,
    );
  }, [fleetKindFilter, liveVehicles, prefs.showLiveUnitsOnMap]);

  const followedVehicle = useMemo(
    () => liveVehicles.find((v) => v.vehicleId === followedVehicleId) ?? null,
    [followedVehicleId, liveVehicles],
  );

  const fallbackDirectMinutes = selectedRoute
    ? Math.max(18, Math.round(selectedRoute.frequencyPeakMin * 3 + 11))
    : 35;

  const displayedMinutes = selectedItinerary?.totalDurationMinutes ?? fallbackDirectMinutes;
  const displayedFare = selectedItinerary?.totalFareMxn ?? selectedRoute?.fareMxn ?? 9;
  const displayedWalkKm = selectedItinerary
    ? (selectedItinerary.totalWalkMeters / 1000).toFixed(1)
    : '0.0';
  const displayedTitle = selectedItinerary
    ? `${activeRouteCode} · ${selectedRoute?.shortName ?? selectedItinerary.summaryTitle}`
    : selectedRoute
      ? `${selectedRoute.code} · ${selectedRoute.shortName}`
      : 'Red Estatal Edomex';
  const displayedBadge =
    selectedItinerary && selectedItinerary.transferCount > 0
      ? `${selectedItinerary.transferCount} transbordo · ${activeRouteCode}`
      : `Viaje directo • ${activeRouteCode}`;
  const displayedInstruction = (
    primaryTransitLeg?.instruction ??
    `Aborda ${activeRouteCode} (${origin.label} → ${destination.label}) · ${Math.max(1, displayedMinutes - 2)} min`
  ).replaceAll('->', '→');

  return (
    <div
      className="route-accent-scope relative h-screen w-screen overflow-hidden select-none"
      style={rootAccentVars}
      data-route-accent={routeAccent.hex}
      data-active-route-code={selectedRoute?.code ?? 'ALL'}
    >
      {/* MAPA URBANO 3D A PANTALLA COMPLETA (100vw x 100vh) */}
      <div className="fixed inset-0 z-0">
        <CitizenMap
          theme={theme}
          lowDataMode={prefs.lowDataMode}
          routes={routes}
          selectedRouteId={selectedRouteId}
          routeAccentHex={routeAccent.hex}
          directionId={directionId}
          selectedStopId={selectedStopId}
          selectedVehicleId={followedVehicleId}
          liveVehicles={visibleMapVehicles}
          followedVehicleId={followedVehicleId}
          pitch3d={pitch3d}
          selectedItinerary={tab === 'planner' ? selectedItinerary : null}
          originPoint={tab === 'planner' ? origin : null}
          destinationPoint={tab === 'planner' ? destination : null}
          mapClickMode={mapClickMode}
          mapActionsRef={mapActionsRef}
          onSelectRoute={(rId) => {
            setSelectedItineraryId(null);
            setSelectedRouteId(rId);
            setTab('routes');
            setSheetExpanded(true);
          }}
          onSelectStop={(sId, rId) => {
            void handleInspectStop(sId, rId);
            setSheetExpanded(true);
          }}
          onSelectVehicle={(vId) => setFollowedVehicleId(vId)}
          onMapPickCoordinate={(lat, lon) => {
            if (mapClickMode === 'SET_ORIGIN') {
              const nextOrig: GeoPointSelection = {
                label: `Punto (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
                latitude: lat,
                longitude: lon,
                source: 'MAP_PIN',
              };
              setOrigin(nextOrig);
              setMapClickMode('NONE');
              void executeTripPlan(nextOrig, destination, requireAccessible);
            } else if (mapClickMode === 'SET_DESTINATION') {
              const nextDest: GeoPointSelection = {
                label: `Destino (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
                latitude: lat,
                longitude: lon,
                source: 'MAP_PIN',
              };
              setDestination(nextDest);
              setMapClickMode('NONE');
              void executeTripPlan(origin, nextDest, requireAccessible);
            }
          }}
        />
      </div>

      {/* ZONA 1: CÁPSULA SUPERIOR FLOTANTE EXACTA (EM + EDEN MOVILIDAD + Pasajero | Cabina) */}
      <header className="pointer-events-none fixed top-3 right-3 left-3 z-30 mx-auto flex max-w-[440px] flex-col gap-2.5 md:right-auto md:left-4 md:mx-0 md:w-[404px]">
        <div className="glass-sheet exact-top-capsule pointer-events-auto flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <div className="exact-emblem flex shrink-0 flex-col items-center justify-center leading-none">
              <TrainSimple size={19} weight="duotone" />
              <span className="mt-0.5 font-mono-tabular text-[9px] font-extrabold tracking-tight">
                EM
              </span>
            </div>
            <div className="min-w-0">
              <div className="truncate text-[14.5px] font-extrabold tracking-wide" style={{ color: 'var(--ink-primary)' }}>
                EDEN MOVILIDAD
              </div>
              <div className="flex items-center gap-1.5 truncate text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: routeAccent.hex,
                    boxShadow: `0 0 8px ${routeAccent.hex}`,
                  }}
                />
                <span className="truncate">
                  {routes.length || 22} Líneas Edomex · {selectedRoute?.code ?? 'Toda la red'}
                </span>
              </div>
            </div>
          </div>

          {/* Switch segmentado Pasajero | Cabina (idéntico 1:1 sin truncar EDEN MOVILIDAD) */}
          <div className="exact-mode-switch shrink-0" role="group" aria-label="Cambiar aplicación">
            <button
              type="button"
              data-active="true"
              className="exact-mode-btn"
              onClick={() => setTab('planner')}
            >
              Pasajero
            </button>
            <button
              type="button"
              data-active="false"
              className="exact-mode-btn"
              onClick={() => {
                window.location.href = DRIVER_APP_URL;
              }}
            >
              Cabina
            </button>
          </div>
        </div>

        {/* ZONA 2: TARJETA FLOTANTE 'RUTA ACTIVA • <CÓDIGO>' CON LÍNEA PUNTEADA ORIGEN -> DESTINO */}
        <section
          aria-label="Ruta activa y origen destino"
          className="glass-sheet exact-route-card pointer-events-auto p-3.5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12px] font-extrabold tracking-wider uppercase" style={{ color: 'var(--ink-primary)' }}>
              <Bus size={16} weight="duotone" style={{ color: 'var(--ink-secondary)' }} />
              <span>RUTA ACTIVA • {activeRouteCode}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Abrir ajustes"
                onClick={() => setSettingsModalOpen(true)}
                className="glass-nested flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-bold cursor-pointer"
                style={{ color: 'var(--ink-secondary)' }}
              >
                <GearSix size={13} weight="bold" />
                <span>Ajustes</span>
              </button>
              <button
                type="button"
                aria-label="Ver las 22 líneas estatales"
                onClick={() => {
                  setSelectedRouteId(null);
                  setSelectedItineraryId(null);
                  setTab('routes');
                  setSheetExpanded(true);
                  mapActionsRef.current?.fitAllNetwork();
                }}
                className="exact-badge-22 cursor-pointer"
              >
                {routes.length || 22}
              </button>
            </div>
          </div>

          <div className="flex gap-3">
            {/* Línea de tiempo vertical punteada Origen (verde) -> Destino (coral) */}
            <div className="flex flex-col items-center py-1.5" aria-hidden="true">
              <span className="exact-od-dot-origin" />
              <span className="exact-od-line my-1.5" />
              <span className="exact-od-dot-dest" />
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingPoint((p) => (p === 'ORIGIN' ? null : 'ORIGIN'));
                  setStopSearchText('');
                }}
                className="cursor-pointer border-0 bg-transparent p-0 text-left"
              >
                <div className="text-[10px] font-bold tracking-widest uppercase" style={{ color: 'var(--ink-muted)' }}>
                  ORIGEN
                </div>
                <div className="truncate text-[15.5px] font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                  {origin.label}
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const prevOrig = origin;
                    setOrigin(destination);
                    setDestination(prevOrig);
                    void executeTripPlan(destination, prevOrig, requireAccessible, selectedRoute?.code);
                  }}
                  className="glass-nested flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-bold"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  <ArrowsDownUp size={13} />
                  Invertir
                </button>
                <button
                  type="button"
                  aria-pressed={requireAccessible}
                  onClick={() => {
                    const next = !requireAccessible;
                    setRequireAccessible(next);
                    void executeTripPlan(origin, destination, next, selectedRoute?.code);
                  }}
                  className="glass-nested flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-bold"
                  style={{
                    color: requireAccessible ? routeAccent.gradientEnd : 'var(--ink-primary)',
                    borderColor: requireAccessible ? routeAccent.border : undefined,
                  }}
                >
                  <Wheelchair size={14} weight={requireAccessible ? 'fill' : 'regular'} />
                  Accesible
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingPoint((p) => (p === 'DESTINATION' ? null : 'DESTINATION'));
                  setStopSearchText('');
                }}
                className="cursor-pointer border-0 bg-transparent p-0 text-left"
              >
                <div className="text-[10px] font-bold tracking-widest uppercase" style={{ color: 'var(--ink-muted)' }}>
                  DESTINO
                </div>
                <div className="truncate text-[15.5px] font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                  {destination.label}
                </div>
              </button>
            </div>
          </div>

          {/* Selector esmerilado desplegable para elegir cualquiera de las 117 estaciones o tocar el mapa */}
          {editingPoint && (
            <div className="glass-nested mt-3 flex flex-col gap-2 p-2.5">
              <div className="flex items-center gap-1.5">
                <input
                  autoFocus
                  aria-label={editingPoint === 'ORIGIN' ? 'Buscar estación de origen' : 'Buscar estación de destino'}
                  className="glass-input min-h-[36px] flex-1 px-3 text-xs font-medium"
                  placeholder={editingPoint === 'ORIGIN' ? 'Buscar origen...' : 'Buscar destino...'}
                  value={stopSearchText}
                  onChange={(e) => setStopSearchText(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    setMapClickMode(editingPoint === 'ORIGIN' ? 'SET_ORIGIN' : 'SET_DESTINATION');
                    setEditingPoint(null);
                  }}
                  className="glass-nested min-h-[36px] cursor-pointer px-2.5 text-[11px] font-bold"
                >
                  Mapa
                </button>
                <button
                  type="button"
                  aria-label="Cerrar buscador"
                  onClick={() => setEditingPoint(null)}
                  className="cursor-pointer border-0 bg-transparent p-1"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="civic-scroll flex max-h-40 flex-col divide-y divide-white/10 overflow-y-auto">
                {filteredStopOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const nextSel: GeoPointSelection = {
                        label: opt.label,
                        latitude: opt.latitude,
                        longitude: opt.longitude,
                        source: opt.kind,
                      };
                      if (editingPoint === 'ORIGIN') {
                        setOrigin(nextSel);
                        void executeTripPlan(nextSel, destination, requireAccessible, opt.routeCode);
                      } else {
                        setDestination(nextSel);
                        void executeTripPlan(origin, nextSel, requireAccessible, opt.routeCode);
                      }
                      setEditingPoint(null);
                    }}
                    className="flex cursor-pointer items-center justify-between gap-2 border-0 bg-transparent px-1.5 py-2 text-left text-xs hover:bg-white/5"
                    style={{ color: 'var(--ink-primary)' }}
                  >
                    <span className="truncate font-semibold">{opt.label}</span>
                    {opt.routeCode && (
                      <span
                        className="rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white"
                        style={{ backgroundColor: `#${opt.routeColorHex ?? '14B89A'}` }}
                      >
                        {opt.routeCode}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Avisos discretos flotantes (Web Push / SOS / Red) */}
        {(banner || errorMsg || isOfflineCacheMode || publicAdvisories.length > 0) && (
          <div
            role="status"
            className="glass-pill pointer-events-auto flex w-fit max-w-full items-center gap-2 px-3.5 py-1.5 text-[11.5px] font-semibold"
            style={{
              color: errorMsg
                ? 'var(--status-critical)'
                : isOfflineCacheMode && !banner
                  ? 'var(--status-warning)'
                  : routeAccent.gradientEnd,
            }}
          >
            {isOfflineCacheMode && !banner && <WifiSlash size={14} />}
            <span className="truncate">
              {errorMsg ??
                banner ??
                (isOfflineCacheMode
                  ? 'Modo sin red (catálogo local)'
                  : `Aviso vial: ${publicAdvisories[0]?.title}`)}
            </span>
            {(banner || errorMsg) && (
              <button
                type="button"
                aria-label="Cerrar notificación"
                className="cursor-pointer border-0 bg-transparent p-0.5"
                style={{ color: 'inherit' }}
                onClick={() => {
                  setBanner(null);
                  setErrorMsg(null);
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}
      </header>

      {/* ZONA 3: COLUMNA DERECHA EXACTA DE 3 CONTROLES DE VIDRIO LIMPIO ([22], [+], [Capas]) */}
      <div className="fixed top-[40.5%] right-3 z-30 flex -translate-y-1/2 flex-col gap-2">
        <button
          type="button"
          data-active={!selectedRouteId}
          aria-label="Alternar vista de las 22 líneas estatales"
          onClick={() => {
            if (selectedRouteId) {
              setSelectedRouteId(null);
              setSelectedItineraryId(null);
              mapActionsRef.current?.fitAllNetwork();
            } else {
              const first = routes.find((r) => r.code === 'MXB-L1') ?? routes[0];
              if (first) setSelectedRouteId(first.id);
            }
          }}
          className="exact-map-ctrl font-mono-tabular text-[13px] font-extrabold"
        >
          {routes.length || 22}
        </button>

        <button
          type="button"
          aria-label="Acercar mapa"
          onClick={() => mapActionsRef.current?.zoomIn()}
          className="exact-map-ctrl"
        >
          <Plus size={19} weight="bold" />
        </button>

        <div className="relative">
          <button
            type="button"
            data-active={layersPopoverOpen}
            aria-label="Opciones de capas cartográficas"
            onClick={() => setLayersPopoverOpen((v) => !v)}
            className="exact-map-ctrl"
          >
            <Stack size={19} weight="duotone" />
          </button>

          {layersPopoverOpen && (
            <div className="glass-sheet absolute top-0 right-13 z-40 flex w-44 flex-col gap-1.5 rounded-2xl p-2.5 text-xs">
              <button
                type="button"
                onClick={() => mapActionsRef.current?.zoomOut()}
                className="glass-nested flex min-h-[36px] cursor-pointer items-center justify-between px-2.5 font-bold"
              >
                <span className="flex items-center gap-1.5">
                  <Minus size={14} /> Alejar mapa
                </span>
                <span>−</span>
              </button>
              <button
                type="button"
                onClick={() => setPitch3d((p) => !p)}
                className="glass-nested flex min-h-[36px] cursor-pointer items-center justify-between px-2.5 font-bold"
              >
                <span className="flex items-center gap-1.5">
                  <Cube size={14} /> Vista 3D
                </span>
                <span style={{ color: pitch3d ? routeAccent.gradientEnd : 'var(--ink-muted)' }}>
                  {pitch3d ? 'Activa' : '2D'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'night' ? 'solar' : 'night'))}
                className="glass-nested flex min-h-[36px] cursor-pointer items-center justify-between px-2.5 font-bold"
              >
                <span className="flex items-center gap-1.5">
                  {theme === 'night' ? <Sun size={14} /> : <Moon size={14} />} Tema
                </span>
                <span>{theme === 'night' ? 'Noche' : 'Solar'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = { ...prefs, lowDataMode: !prefs.lowDataMode };
                  setPrefs(next);
                  savePreferences(next);
                }}
                className="glass-nested flex min-h-[36px] cursor-pointer items-center justify-between px-2.5 font-bold"
              >
                <span className="flex items-center gap-1.5">
                  <Leaf size={14} /> Ahorro
                </span>
                <span>{prefs.lowDataMode ? 'Sí' : 'No'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* TARJETA COMPACTA DE UNIDAD 3D EN SEGUIMIENTO (SOLO EN ESCRITORIO SI SIGUES UNA UNIDAD) */}
      {followedVehicle && (
        <div className="glass-sheet fixed right-16 bottom-6 z-20 hidden items-center gap-3 rounded-[24px] p-3.5 md:flex">
          <VehicleStudioRender
            kind={resolveFleetVisualKind(followedVehicle.vehicleType, followedVehicle.mode)}
            accentHex={followedVehicle.routeColorHex}
            size="sm"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span
                className="rounded-md px-2 py-0.5 font-mono-tabular text-[10.5px] font-extrabold text-white"
                style={{ backgroundColor: `#${followedVehicle.routeColorHex}` }}
              >
                {followedVehicle.economicNumber}
              </span>
              <span className="text-xs font-extrabold">{followedVehicle.routeCode}</span>
            </div>
            <div className="mt-0.5 font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
              {Math.round(followedVehicle.speedKmh)} km/h ·{' '}
              {humanizeSignalFreshness(
                computeEffectiveFreshness(followedVehicle.signalFreshness, followedVehicle.recordedAt),
              )}{' '}
              ({formatAgeSeconds(followedVehicle.recordedAt).label})
            </div>
          </div>
          <button
            type="button"
            aria-label="Dejar de seguir unidad"
            onClick={() => setFollowedVehicleId(null)}
            className="glass-nested cursor-pointer p-1.5"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ZONA 4: LÁMINA INFERIOR FLOTANTE DE CRISTAL (30px + TIRADOR + 4 PESTAÑAS + 2 BOTONES GRANDES) */}
      <aside
        aria-label="Panel ciudadano"
        className="glass-sheet exact-bottom-sheet fixed right-3 bottom-3 left-3 z-30 mx-auto flex max-w-[440px] flex-col p-3.5 pt-2 md:right-auto md:bottom-4 md:left-4 md:mx-0 md:w-[404px]"
      >
        {/* Tirador superior táctil */}
        <button
          type="button"
          aria-label={sheetExpanded ? 'Minimizar lámina inferior' : 'Expandir lámina inferior'}
          onClick={() => setSheetExpanded((e) => !e)}
          className="mx-auto mb-2.5 flex h-3 w-20 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
        >
          <span className="h-1 w-11 rounded-full bg-white/30" />
        </button>

        {/* Barra cápsula de 4 pestañas Viajar | 22 Líneas | Pase QR | Seguridad */}
        <div role="tablist" aria-label="Navegación principal ciudadana" className="exact-tabbar">
          {(
            [
              { id: 'planner', label: 'Viajar' },
              { id: 'routes', label: `${routes.length || 22} Líneas` },
              { id: 'wallet', label: 'Pase QR' },
              { id: 'safety', label: 'Seguridad' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => {
                setTab(item.id);
                setSheetExpanded(true);
              }}
              className="exact-tab"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* CONTENIDO DE LA PESTAÑA ACTIVA */}
        {sheetExpanded && (
          <div className="civic-scroll mt-3 max-h-[38vh] overflow-y-auto md:max-h-[42vh]">
            {/* TAB 1: VIAJAR (RÉPLICA 1:1 DE LA REFERENCIA) */}
            {tab === 'planner' && (
              <div className="flex flex-col gap-3">
                {/* Sub-tarjeta destacada del viaje directo */}
                <div className="glass-nested rounded-[20px] p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="route-accent-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                        <Bus size={12} weight="fill" />
                        <span>{displayedBadge}</span>
                      </span>
                      <div className="mt-2 truncate text-[16px] font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                        {displayedTitle}
                      </div>
                      <div className="mt-0.5 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                        {formatMxn(displayedFare)} · Caminata {displayedWalkKm} km
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-display-hero route-accent-hero text-[42px]">
                        {displayedMinutes}
                      </div>
                      <div className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                        min
                      </div>
                    </div>
                  </div>

                  <div
                    className="mt-2.5 flex items-start gap-2.5 border-t pt-2.5 text-[12px]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--ink-secondary)' }}
                  >
                    <div className="mt-1 flex flex-col items-center" aria-hidden="true">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: '#cbd5e1' }}
                      />
                      <span className="mt-1 h-4 w-[1.5px] border-l border-dashed border-white/35" />
                    </div>
                    <span className="leading-snug">{displayedInstruction}</span>
                  </div>
                </div>

                {/* Fila horizontal de lugares guardados (Casa / Trabajo / Escuela) y viajes rápidos */}
                <div className="civic-scroll flex items-center gap-2 overflow-x-auto pb-0.5">
                  {(
                    [
                      prefs.homePlace ? { title: 'Ir a Mi Casa', dest: prefs.homePlace } : null,
                      prefs.workPlace ? { title: 'Ir a Mi Trabajo', dest: prefs.workPlace } : null,
                      prefs.schoolPlace ? { title: 'Ir a Escuela', dest: prefs.schoolPlace } : null,
                    ] as const
                  )
                    .filter((item): item is NonNullable<typeof item> => item !== null)
                    .map((saved) => (
                      <button
                        key={saved.title}
                        type="button"
                        onClick={() => {
                          setDestination(saved.dest);
                          void executeTripPlan(origin, saved.dest, requireAccessible);
                        }}
                        className="glass-nested shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-[11.5px] font-extrabold whitespace-nowrap"
                        style={{
                          borderColor: routeAccent.border,
                          background: routeAccent.tintBg,
                          color: routeAccent.gradientEnd,
                        }}
                      >
                        {saved.title}
                      </button>
                    ))}
                  {PRESET_JOURNEYS.slice(0, 3).map((pj) => {
                    const isMatch = origin.label === pj.origin.label && destination.label === pj.destination.label;
                    return (
                      <button
                        key={pj.id}
                        type="button"
                        onClick={() => {
                          setOrigin(pj.origin);
                          setDestination(pj.destination);
                          void executeTripPlan(pj.origin, pj.destination, requireAccessible, pj.preferredRouteCode);
                        }}
                        className="glass-nested shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-[11.5px] font-bold whitespace-nowrap"
                        style={{
                          borderColor: isMatch ? routeAccent.border : undefined,
                          color: isMatch ? routeAccent.gradientEnd : 'var(--ink-primary)',
                        }}
                      >
                        {pj.title}
                      </button>
                    );
                  })}
                </div>

                {/* Fila inferior de 2 botones grandes lado a lado: [Campana] Avisar arribo | [QR] Abrir Pase QR */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={() => void handleToggleArrivalPush()}
                    className="glass-nested flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-[18px] px-3 text-left"
                    style={{
                      borderColor: isArrivalAlertActive ? routeAccent.border : 'var(--border-strong)',
                    }}
                  >
                    {isArrivalAlertActive ? (
                      <BellRinging size={19} weight="fill" style={{ color: routeAccent.gradientEnd }} />
                    ) : (
                      <Bell size={19} weight="duotone" style={{ color: 'var(--ink-primary)' }} />
                    )}
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-[12px] font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                        {isArrivalAlertActive ? 'Aviso activo' : 'Avisar arribo'}
                      </div>
                      <div className="font-mono-tabular text-[10.5px]" style={{ color: 'var(--ink-muted)' }}>
                        {`${prefs.alertMinutesBefore ?? 3} min antes`}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenQrTab}
                    className="cta-route-accent flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-[18px] px-3 text-[13.5px] font-extrabold"
                  >
                    <QrCode size={19} weight="bold" />
                    <span>Abrir Pase QR</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: 22 LÍNEAS (CADA LÍNEA CAMBIA DINÁMICAMENTE --route-accent) */}
            {tab === 'routes' && (
              <div className="flex flex-col gap-2.5">
                <div className="flex gap-1.5">
                  <input
                    aria-label="Buscar línea o municipio"
                    className="glass-input min-h-[38px] flex-1 px-3 text-xs font-medium"
                    placeholder="Buscar entre las 22 líneas..."
                    value={routeQuery}
                    onChange={(e) => setRouteQuery(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setOnlyFavorites((f) => !f)}
                    className="glass-nested flex min-h-[38px] cursor-pointer items-center px-2.5"
                    aria-label="Filtrar rutas favoritas"
                    style={{
                      color: onlyFavorites ? 'var(--status-critical)' : 'var(--ink-secondary)',
                    }}
                  >
                    <Heart size={16} weight={onlyFavorites ? 'fill' : 'regular'} />
                  </button>
                </div>

                {/* Chips compactos de modalidad */}
                <div className="civic-scroll flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      ['ALL', 'Toda'],
                      ['MEXIBUS', 'Mexibús'],
                      ['TROLEBUS', 'Trolebús'],
                      ['CAMION', 'Camión'],
                      ['MICROBUS', 'Microbús'],
                      ['COMBI', 'Combi'],
                    ] as const
                  ).map(([kindId, lbl]) => {
                    const active = fleetKindFilter === kindId;
                    return (
                      <button
                        key={kindId}
                        type="button"
                        onClick={() => setFleetKindFilter(kindId)}
                        className="glass-nested shrink-0 cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold"
                        style={{
                          background: active ? routeAccent.tintStrong : undefined,
                          borderColor: active ? routeAccent.border : undefined,
                          color: active ? '#f8fafc' : 'var(--ink-secondary)',
                        }}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Filtrar región"
                    className="glass-input min-h-[36px] px-2.5 text-[11.5px] font-medium"
                    value={regionFilter}
                    onChange={(e) => setRegionFilter(e.target.value)}
                  >
                    <option value="ALL">6 Regiones Edomex</option>
                    {Object.entries(REGION_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.short}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-1">
                    {([0, 1] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setDirectionId(dir)}
                        className="glass-nested min-h-[36px] cursor-pointer rounded-xl text-[11.5px] font-bold"
                        style={{
                          background: directionId === dir ? routeAccent.tintStrong : undefined,
                          borderColor: directionId === dir ? routeAccent.border : undefined,
                        }}
                      >
                        {dir === 0 ? 'Ida' : 'Vuelta'}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedStopId && selectedRoute && stopArrivals[0] && (
                  <div
                    className="glass-nested flex items-center justify-between gap-2 p-3"
                    style={{ borderColor: routeAccent.border }}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-extrabold">
                        {selectedRoute.variants
                          .flatMap((v) => v.stops)
                          .find((s) => s.stopId === selectedStopId)?.name ?? 'Estación'}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        {stopArrivals[0].economicNumber} · {OCCUPANCY_LABELS[stopArrivals[0].occupancyLevel].label}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-display-hero route-accent-hero text-[26px]">
                        {formatEtaSeconds(stopArrivals[0].etaSeconds)}
                      </span>
                      <button
                        type="button"
                        aria-label="Activar alerta Web Push en estación"
                        onClick={() => {
                          const stName =
                            selectedRoute.variants
                              .flatMap((v) => v.stops)
                              .find((s) => s.stopId === selectedStopId)?.name ?? 'Estación';
                          void handleToggleArrivalPush(selectedStopId, stName, selectedRoute);
                        }}
                        className="glass-nested flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl"
                      >
                        <Bell size={15} style={{ color: routeAccent.gradientEnd }} />
                      </button>
                    </div>
                  </div>
                )}

                {stopPromotions[0] && selectedStopId && (
                  <div className="glass-nested flex items-center gap-2 px-3 py-2 text-[11px]">
                    <Storefront size={14} style={{ color: routeAccent.gradientEnd }} />
                    <span className="truncate">
                      <strong>{stopPromotions[0].merchantName}:</strong> {stopPromotions[0].offerTitle}
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  {filteredRoutes.map((r) => {
                    const isSel = r.id === selectedRouteId;
                    const isFav = favoriteIds.includes(r.id);
                    const variant =
                      r.variants.find((v) => v.directionId === directionId) ?? r.variants[0]!;
                    return (
                      <div
                        key={r.id}
                        className="glass-nested p-2.5"
                        style={{
                          borderColor: isSel ? `#${r.colorHex}` : undefined,
                          background: isSel ? `rgba(${resolveRouteAccentPalette(r.colorHex).rgb}, 0.14)` : undefined,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            data-route-code={r.code}
                            onClick={() => {
                              setItineraries([]);
                              setSelectedItineraryId(null);
                              setSelectedRouteId(r.id);
                              setOrigin({
                                label: variant.stops[0]?.name ?? r.originName,
                                latitude: variant.stops[0]?.latitude ?? 19.53,
                                longitude: variant.stops[0]?.longitude ?? -99.03,
                                source: 'STATION',
                              });
                              setDestination({
                                label:
                                  variant.stops[variant.stops.length - 1]?.name ??
                                  r.destinationName,
                                latitude: variant.stops[variant.stops.length - 1]?.latitude ?? 19.61,
                                longitude:
                                  variant.stops[variant.stops.length - 1]?.longitude ?? -99.01,
                                source: 'STATION',
                              });
                            }}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left"
                          >
                            <VehicleStudioRender
                              kind={routeModeToVisualKind(r.mode)}
                              accentHex={r.colorHex}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] font-extrabold text-white"
                                  style={{ backgroundColor: `#${r.colorHex}` }}
                                >
                                  {r.code}
                                </span>
                                <span className="truncate text-xs font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                                  {r.shortName}
                                </span>
                              </div>
                              <div className="truncate text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                                {TRANSIT_MODE_LABELS[r.mode]} · {variant.stops.length} paradas
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular text-xs font-extrabold">
                              {formatMxn(r.fareMxn)}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleFavoriteRoute(r.id)}
                              aria-label="Guardar ruta favorita"
                              className="cursor-pointer border-0 bg-transparent p-1"
                              style={{ color: isFav ? 'var(--status-critical)' : 'var(--ink-muted)' }}
                            >
                              <Heart size={14} weight={isFav ? 'fill' : 'regular'} />
                            </button>
                          </div>
                        </div>

                        {isSel && (
                          <div className="mt-2 flex flex-wrap gap-1 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                            {variant.stops.slice(0, 8).map((s) => (
                              <button
                                key={s.stopId}
                                type="button"
                                onClick={() => void handleInspectStop(s.stopId, r.id)}
                                className="glass-nested flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                              >
                                <MapPin size={10} style={{ color: `#${r.colorHex}` }} />
                                {s.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: PASE QR ED25519 + BILLETERA + CFDI 4.0 */}
            {tab === 'wallet' && (
              <div className="flex flex-col gap-2.5">
                <div className="glass-nested flex items-center justify-between p-3.5">
                  <div>
                    <div className="text-[11px] font-bold" style={{ color: 'var(--ink-secondary)' }}>
                      Mi saldo disponible
                    </div>
                    <div className="font-display-hero route-accent-hero mt-0.5 text-[32px]">
                      {formatMinorMxn(walletBalanceMinor)}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Sin señal: {offlineTripsLeft} viajes
                  </div>
                </div>

                <div className="flex gap-1.5">
                  {[20, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmountPesos(amt)}
                      className="glass-nested min-h-[38px] flex-1 cursor-pointer rounded-xl font-mono-tabular text-xs font-bold"
                      style={{
                        borderColor: topupAmountPesos === amt ? routeAccent.border : undefined,
                      }}
                    >
                      +${amt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => void handleTopupWallet()}
                    className="cta-route-accent min-h-[38px] cursor-pointer rounded-xl px-3.5 text-xs font-extrabold"
                  >
                    Recargar
                  </button>
                </div>

                <div className="glass-nested flex flex-col items-center gap-2 p-3">
                  <div className="flex w-full items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold">
                      <QrCode size={15} style={{ color: routeAccent.gradientEnd }} />
                      Pase QR para subir
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleIssueDynamicQr()}
                      className="cta-route-accent min-h-[32px] cursor-pointer rounded-full px-3 text-[11.5px] font-extrabold"
                    >
                      Nuevo pase
                    </button>
                  </div>

                  {activeQrPass && encodedQr && (
                    <>
                      <div className="rounded-2xl bg-white p-2.5 shadow-sm">
                        <svg
                          viewBox={`-2 -2 ${encodedQr.size + 4} ${encodedQr.size + 4}`}
                          className="h-36 w-36"
                          role="img"
                          aria-label="Código QR para subir al transporte"
                        >
                          <rect
                            x="-2"
                            y="-2"
                            width={encodedQr.size + 4}
                            height={encodedQr.size + 4}
                            fill="#FFFFFF"
                          />
                          <path d={encodedQr.svgPath} fill="#0F1720" />
                        </svg>
                      </div>
                      <div className="font-mono-tabular text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                        Muéstralo al subir · Protegido contra cobro doble
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(activeQrPass.qrPayload);
                          setBanner('Pase copiado listo para mostrar.');
                        }}
                        className="glass-nested flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                      >
                        <Copy size={14} />
                        Copiar mi pase
                      </button>
                    </>
                  )}
                </div>

                <CitizenCfdiSheet
                  apiBase={API_BASE}
                  walletId={PUBLIC_DEMO_WALLET_ID}
                  onNotify={(msg) => setBanner(msg)}
                />

                {walletTxs.slice(0, 4).map((tx) => (
                  <div
                    key={tx.id}
                    className="glass-nested flex items-center justify-between px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{humanizeLedgerTxType(tx.txType)}</div>
                      <div className="text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                        {humanizeLedgerStatus(tx.status)}
                      </div>
                    </div>
                    <span className="font-mono-tabular font-bold">
                      {formatMinorMxn(tx.amountMinorMxn)}
                    </span>
                  </div>
                ))}

                <div className="glass-nested flex flex-col gap-1.5 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-bold">
                    <UserCircle size={15} style={{ color: routeAccent.gradientEnd }} />
                    Cuenta opcional
                  </div>
                  {authSession ? (
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <CheckCircle size={14} style={{ color: routeAccent.gradientEnd }} />
                        {authSession.user.fullName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthSession(null);
                          saveAuthSession(null);
                        }}
                        className="glass-nested cursor-pointer px-2.5 py-1 text-[11px] font-bold"
                      >
                        Salir
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        className="glass-input min-h-[36px] px-2.5 text-xs"
                        placeholder="Nombre o alias"
                        value={regFullName}
                        onChange={(e) => setRegFullName(e.target.value)}
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          className="glass-input min-h-[36px] px-2.5 text-xs"
                          placeholder="Usuario"
                          value={regUsername}
                          onChange={(e) => setRegUsername(e.target.value)}
                        />
                        <input
                          type="password"
                          className="glass-input min-h-[36px] px-2.5 text-xs"
                          placeholder="Contraseña"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRegisterOptionalCitizen()}
                        className="glass-nested min-h-[36px] cursor-pointer text-xs font-bold"
                      >
                        Activar cuenta
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: SEGURIDAD (SOS + WHATSAPP/SMS TRK-* + OTP 6 DÍGITOS + REPORTES) */}
            {tab === 'safety' && (
              <div className="flex flex-col gap-2.5">
                <div
                  className="glass-nested flex items-center justify-between gap-2 p-3"
                  style={{ borderColor: 'var(--status-critical)' }}
                >
                  <button
                    type="button"
                    onClick={() => void handleTriggerPassengerSos()}
                    className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-0 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--status-critical)' }}
                  >
                    <ShieldWarning size={16} weight="fill" />
                    SOS Silencioso
                  </button>
                  <a
                    href="tel:911"
                    className="glass-nested flex min-h-[42px] items-center gap-1 px-3 text-xs font-extrabold text-white no-underline"
                    style={{ borderColor: 'var(--status-critical)' }}
                  >
                    911
                  </a>
                </div>
                {sosHistory[0] && (
                  <div className="px-1 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Folio: <strong className="font-mono-tabular">{sosHistory[0].folio}</strong> ·{' '}
                    {humanizeSosStatus(sosHistory[0].status)}
                  </div>
                )}

                {/* Viaje Compartido TRK-* con despacho WhatsApp / SMS */}
                <div className="glass-nested flex flex-col gap-2 p-3">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span className="flex items-center gap-1.5">
                      <ShareNetwork size={15} style={{ color: routeAccent.gradientEnd }} />
                      Viaje compartido
                    </span>
                    <div className="flex gap-1">
                      {(['WHATSAPP', 'SMS'] as const).map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => setShareChannel(ch)}
                          className="glass-nested cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            borderColor: shareChannel === ch ? routeAccent.border : undefined,
                          }}
                        >
                          {ch === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      aria-label="Contacto de confianza"
                      className="glass-input min-h-[36px] px-2.5 text-xs"
                      placeholder="Contacto"
                      value={shareContactName}
                      onChange={(e) => setShareContactName(e.target.value)}
                    />
                    <input
                      aria-label="Teléfono WhatsApp o SMS"
                      className="glass-input min-h-[36px] px-2.5 font-mono-tabular text-xs"
                      placeholder="+52 55 0000 0000"
                      value={shareContactPhone}
                      onChange={(e) => setShareContactPhone(e.target.value)}
                    />
                  </div>
                  <input
                    aria-label="Destino del viaje"
                    className="glass-input min-h-[36px] px-2.5 text-xs"
                    placeholder="Destino"
                    value={shareDestName}
                    onChange={(e) => setShareDestName(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateSharedTrip()}
                    className="cta-route-accent min-h-[38px] cursor-pointer rounded-xl text-xs font-extrabold"
                  >
                    Compartir enlace ({shareChannel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'})
                  </button>
                  {sharedTrips[0] && (
                    <div className="font-mono-tabular text-[11px]" style={{ color: routeAccent.gradientEnd }}>
                      Activo: <strong>{sharedTrips[0].shareToken}</strong>
                    </div>
                  )}
                  <div className="flex gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                    <input
                      aria-label="Consultar código TRK"
                      className="glass-input min-h-[34px] flex-1 px-2.5 font-mono-tabular text-xs"
                      placeholder="Consultar TRK-..."
                      value={verifyShareTokenInput}
                      onChange={(e) => setVerifyShareTokenInput(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => void handleVerifySharedTrip()}
                      className="glass-nested min-h-[34px] cursor-pointer px-3 text-xs font-bold"
                    >
                      Ver
                    </button>
                  </div>
                  {verifiedSharedTripInfo && (
                    <div className="rounded-lg p-2 text-[11px]" style={{ background: routeAccent.tintBg }}>
                      {verifiedSharedTripInfo}
                    </div>
                  )}
                </div>

                {/* Confirmación sencilla de celular de 6 números */}
                <div className="glass-nested flex flex-col gap-1.5 p-3">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>Confirmar mi celular</span>
                    {phoneVerificationToken && (
                      <span className="text-[10.5px]" style={{ color: routeAccent.gradientEnd }}>
                        ● Confirmado
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      aria-label="Mi número celular"
                      className="glass-input min-h-[36px] flex-1 px-2.5 font-mono-tabular text-xs"
                      placeholder="10 dígitos (ej. 55 1234 5678)"
                      value={otpPhone}
                      onChange={(e) => setOtpPhone(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={otpBusy}
                      onClick={() => void handleSendOtp()}
                      className="glass-nested min-h-[36px] cursor-pointer px-3 text-[11px] font-bold"
                    >
                      Enviar código
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      aria-label="Código de 6 números recibido"
                      className="glass-input min-h-[36px] flex-1 px-2.5 font-mono-tabular text-xs tracking-widest"
                      placeholder="6 números"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={otpBusy}
                      onClick={() => void handleVerifyOtp()}
                      className="glass-nested min-h-[36px] cursor-pointer px-3 text-[11px] font-bold"
                    >
                      Confirmar
                    </button>
                  </div>
                  {otpPreviewCode && (
                    <div className="font-mono-tabular text-[10.5px]" style={{ color: routeAccent.gradientEnd }}>
                      Código recibido: {otpPreviewCode}
                    </div>
                  )}
                </div>

                {/* Reporte ciudadano anónimo (6 estados) */}
                <div className="glass-nested flex flex-col gap-2 p-3">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>Reporte anónimo</span>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((st) => (
                        <button
                          key={st}
                          type="button"
                          aria-label={`${st} estrellas`}
                          onClick={() => setReportRating(st)}
                          className="cursor-pointer border-0 bg-transparent p-0.5"
                          style={{ color: st <= reportRating ? '#fbbf24' : 'var(--ink-muted)' }}
                        >
                          <Star size={14} weight={st <= reportRating ? 'fill' : 'regular'} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <select
                    aria-label="Categoría del reporte"
                    className="glass-input min-h-[36px] px-2.5 text-xs"
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value)}
                  >
                    {Object.entries(TRUST_CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    aria-label="Descripción del reporte"
                    className="glass-input rounded-xl p-2 text-xs"
                    placeholder="Cuéntanos qué pasó (tu nombre nunca se muestra al chofer)..."
                    value={reportDesc}
                    onChange={(e) => setReportDesc(e.target.value)}
                  />
                  <label className="flex items-center gap-1.5 text-[10.5px]" style={{ color: 'var(--ink-secondary)' }}>
                    <input
                      type="checkbox"
                      checked={consentLocation}
                      onChange={(e) => setConsentLocation(e.target.checked)}
                    />
                    Confirmar hora y ruta automáticamente
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSubmitCitizenReport()}
                    className="glass-nested min-h-[38px] cursor-pointer text-xs font-extrabold"
                  >
                    Enviar reporte con folio
                  </button>
                  <div className="flex gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                    <input
                      aria-label="Consultar folio"
                      className="glass-input min-h-[34px] flex-1 px-2.5 font-mono-tabular text-xs"
                      placeholder="Folio TS-..."
                      value={folioLookup}
                      onChange={(e) => setFolioLookup(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => void handleLookupFolio()}
                      className="glass-nested min-h-[34px] cursor-pointer px-3 text-xs font-bold"
                    >
                      Ver
                    </button>
                  </div>
                  {folioLookupResult && (
                    <div className="font-mono-tabular text-[11px]" style={{ color: routeAccent.gradientEnd }}>
                      {folioLookupResult.folio}:{' '}
                      {TRUST_STATUS_STEPS.find((s) => s.status === folioLookupResult.status)?.label ??
                        'En revisión humana'}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>

      <CitizenSettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        prefs={prefs}
        onUpdatePrefs={(next) => {
          setPrefs(next);
          savePreferences(next);
          setRequireAccessible(next.requireAccessibleDefault);
        }}
        theme={theme}
        onSetTheme={setTheme}
        pitch3d={pitch3d}
        onSetPitch3d={setPitch3d}
        currentDestination={destination}
        accentHex={routeAccent.hex}
        accentBorder={routeAccent.border}
        accentTintStrong={routeAccent.tintStrong}
        onTestVoice={() =>
          speakFriendlyMessage(
            `Tu transporte ${activeRouteCode} llega en ${prefs.alertMinutesBefore ?? 3} minutos a ${origin.label}.`,
          )
        }
        onNotify={(msg) => setBanner(msg)}
      />
    </div>
  );
}
