import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowsDownUp,
  Bell,
  BellRinging,
  Bus,
  CaretDown,
  CaretUp,
  CheckCircle,
  Copy,
  Crosshair,
  Cube,
  Heart,
  Leaf,
  MapPin,
  MapTrifold,
  Moon,
  NavigationArrow,
  Path,
  PersonSimpleWalk,
  Phone,
  QrCode,
  ShareNetwork,
  ShieldWarning,
  Star,
  Storefront,
  Sun,
  UserCircle,
  Wallet,
  Wheelchair,
  WifiSlash,
  X,
} from '@phosphor-icons/react';
import {
  type AuthenticatedUser,
  type DynamicTransitPassQr,
  type EdomexFleetVisualKind,
  FLEET_VISUAL_KIND_LABELS,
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
import { haversineMeters, planOriginDestinationTrips } from '@eden/geo-engine';
import {
  humanizeLedgerStatus,
  humanizeLedgerTxType,
  humanizeSignalFreshness,
  humanizeSosStatus,
  VehicleStudioRender,
} from '@eden/ui-3d-fleet';
import { CitizenCfdiSheet } from './components/CitizenCfdiSheet.tsx';
import { CitizenMap } from './components/CitizenMap.tsx';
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
  loadTripSearchHistory,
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
const PUBLIC_DEMO_WALLET_ID = 'wallet-citizen-demo';

const PRESET_JOURNEYS: ReadonlyArray<{
  id: string;
  title: string;
  origin: GeoPointSelection;
  destination: GeoPointSelection;
}> = [
  {
    id: 'toluca-metepec',
    title: 'Toluca Centro -> Estación Metepec',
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
    id: 'toreo-americas',
    title: 'Toreo (Naucalpan) -> Las Américas (Ecatepec)',
    origin: {
      label: 'CETRAM Cuatro Caminos (Toreo)',
      latitude: 19.4596,
      longitude: -99.2159,
      source: 'STATION',
    },
    destination: {
      label: 'Las Américas Ecatepec',
      latitude: 19.5858,
      longitude: -99.0195,
      source: 'STATION',
    },
  },
  {
    id: 'azteca-aifa',
    title: 'Ciudad Azteca -> Terminal AIFA',
    origin: {
      label: 'Terminal Multimodal Ciudad Azteca',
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
    id: 'santamartha-chalco',
    title: 'Santa Martha -> Terminal Chalco Centro',
    origin: {
      label: 'CETRAM Santa Martha',
      latitude: 19.3598,
      longitude: -98.9995,
      source: 'STATION',
    },
    destination: {
      label: 'Terminal Chalco Centro',
      latitude: 19.2647,
      longitude: -98.8975,
      source: 'STATION',
    },
  },
];

export function App() {
  const [theme, setTheme] = useState<CivicThemeMode>(() => loadThemeMode());
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [tab, setTab] = useState<CitizenTabId>('planner');
  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOfflineCacheMode, setIsOfflineCacheMode] = useState(false);

  // Catálogo en caché offline-first + unidades en vivo
  const [routes, setRoutes] = useState<TransitRoute[]>(() => loadCachedRoutes().routes);
  const [cacheTimestamp, setCacheTimestamp] = useState<string>(() => loadCachedRoutes().savedAt);
  const [liveVehicles, setLiveVehicles] = useState<LiveVehicleState[]>([]);
  const [fleetKindFilter, setFleetKindFilter] = useState<'ALL' | EdomexFleetVisualKind>('ALL');
  const [followedVehicleId, setFollowedVehicleId] = useState<string | null>(null);
  const [pitch3d, setPitch3d] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [publicAdvisories, setPublicAdvisories] = useState<Incident[]>([]);
  const [, setTick] = useState(0);

  // Planificador Origen-Destino estilo Google Maps
  const [origin, setOrigin] = useState<GeoPointSelection>(PRESET_JOURNEYS[0]!.origin);
  const [destination, setDestination] = useState<GeoPointSelection>(
    PRESET_JOURNEYS[0]!.destination,
  );
  const [requireAccessible, setRequireAccessible] = useState(false);
  const [mapClickMode, setMapClickMode] = useState<MapClickMode>('NONE');
  const [itineraries, setItineraries] = useState<TripItinerary[]>([]);
  const [selectedItineraryId, setSelectedItineraryId] = useState<string | null>(null);
  const [tripHistory, setTripHistory] = useState(() => loadTripSearchHistory());

  // Explorador de rutas, favoritas, paradas y notificaciones de llegada
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteRouteIds());
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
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

  // Seguridad ciudadana: SOS prioritario, compartir viaje y reportes Trust & Safety
  const [sosHistory, setSosHistory] = useState<SosEmergencyRecord[]>(() => loadSosRecords());
  const [sharedTrips, setSharedTrips] = useState<SharedTripSession[]>(() => loadSharedTrips());
  const [shareContactName, setShareContactName] = useState('Familiar de Confianza');
  const [shareDestName, setShareDestName] = useState('Terminal Toluca');
  const [verifyShareTokenInput, setVerifyShareTokenInput] = useState('');
  const [verifiedSharedTripInfo, setVerifiedSharedTripInfo] = useState<string | null>(null);

  const [reportCategory, setReportCategory] = useState<string>('SERVICE_QUALITY');
  const [reportRating, setReportRating] = useState<number>(5);
  const [reportDesc, setReportDesc] = useState('');
  const [consentLocation, setConsentLocation] = useState(true);
  const [myTrustCases, setMyTrustCases] = useState<TrustSafetyCase[]>(() => loadTrustCases());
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
  }, [theme]);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // Índice de lugares (todas las estaciones oficiales + municipios Edomex)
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
          sublabel: `Estación ${r.code} (${r.shortName})`,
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

  // Carga inicial resiliente (funciona incluso sin servidor gracias al catálogo en caché)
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
          const env = saveCachedRoutes(data.routes, 'LIVE_API');
          setCacheTimestamp(env.savedAt);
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

  // Conexión WebSocket pública (se suspende si el usuario activa Modo Bajo Consumo de Datos)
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
        // ignore
      }
    };
    return () => {
      closed = true;
      ws.close();
    };
  }, [prefs.lowDataMode]);

  // Ejecutar planificación multimodal Origen-Destino (API en vivo + fallback local offline)
  const executeTripPlan = useCallback(
    async (orig: GeoPointSelection, dest: GeoPointSelection, accessibleOnly: boolean) => {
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
      setSelectedItineraryId(found[0]?.id ?? null);
      if (found[0]) {
        setSelectedRouteId(null);
        const updatedHist = pushTripSearchHistory({
          id: `hist-${Date.now()}`,
          origin: orig,
          destination: dest,
          requireAccessible: accessibleOnly,
          searchedAt: new Date().toISOString(),
          bestDurationMin: found[0].totalDurationMinutes,
          bestFareMxn: found[0].totalFareMxn,
        });
        setTripHistory(updatedHist);
      }
    },
    [liveVehicles, routes],
  );

  useEffect(() => {
    void executeTripPlan(origin, destination, requireAccessible);
  }, []);

  // Evaluar reglas de alerta de arribo próximo (<= 3 min)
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
              `Unidad ${lv.economicNumber} (${lv.routeCode}) a ${formatEtaSeconds(pred.etaSeconds)} de ${rule.stopName} (${formatDistanceMeters(pred.remainingDistanceM)})`,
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
        // Fallback offline basado en frecuencia programada del catálogo cacheado
      }
      const r = routes.find((rt) => rt.id === routeId);
      if (r) {
        setStopArrivals([
          {
            vehicleId: `offline-${r.code}`,
            economicNumber: 'CATÁLOGO OFFLINE',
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

  const handleToggleArrivalWatch = (stopId: string, stopName: string, route: TransitRoute) => {
    const exists = arrivalWatches.some((w) => w.stopId === stopId && w.routeId === route.id);
    const next = exists
      ? arrivalWatches.filter((w) => !(w.stopId === stopId && w.routeId === route.id))
      : [
          ...arrivalWatches,
          {
            id: `watch-${Date.now()}`,
            stopId,
            stopName,
            routeId: route.id,
            routeCode: route.code,
            routeShortName: route.shortName,
            routeColorHex: route.colorHex,
            thresholdSeconds: 180,
            soundEnabled: true,
            createdAt: new Date().toISOString(),
          },
        ];
    setArrivalWatches(next);
    saveArrivalWatches(next);
    setBanner(
      exists
        ? `Alerta de llegada desactivada en ${stopName}.`
        : `Alerta activada: te avisaremos cuando ${route.code} esté a <= 3 min de ${stopName}.`,
    );
  };

  // SOS Prioritario Ciudadano (sin exigir foto/video ni registro previo)
  const handleTriggerPassengerSos = async () => {
    setErrorMsg(null);
    const activeRoute = routes.find((r) => r.id === selectedRouteId) ?? routes[0];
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
          message: 'Botón SOS ciudadano activado desde aplicación móvil.',
        }),
      });
      if (!res.ok) throw new Error('Error al emitir SOS');
      const data = (await res.json()) as { sos: SosEmergencyRecord };
      setSosHistory(prependSosRecord(data.sos));
      setBanner(`Alerta SOS Prioritaria recibida (${data.sos.folio}). Si corre peligro marque 911.`);
    } catch {
      setErrorMsg('Sin conexión con el servidor; comuníquese directamente al 911.');
    }
  };

  const handleCreateSharedTrip = async () => {
    const r = routes.find((rt) => rt.id === selectedRouteId) ?? routes[0];
    if (!r) return;
    const nearVeh = liveVehicles.find((v) => v.routeId === r.id);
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
        }),
      });
      if (!res.ok) throw new Error('No fue posible generar enlace de viaje');
      const data = (await res.json()) as { sharedTrip: SharedTripSession };
      setSharedTrips(upsertSharedTrip(data.sharedTrip));
      setVerifyShareTokenInput(data.sharedTrip.shareToken);
      setBanner(`Código de viaje compartido creado: ${data.sharedTrip.shareToken}`);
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
        `${data.sharedTrip.passengerAlias} viaja en línea ${data.sharedTrip.routeCode} hacia ${data.sharedTrip.destinationName} (${data.sharedTrip.status})${
          data.liveVehicle
            ? ` · Unidad ${data.liveVehicle.economicNumber} a ${Math.round(data.liveVehicle.speedKmh)} km/h`
            : ''
        }`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo consultar el viaje');
    }
  };

  const handleSubmitCitizenReport = async () => {
    const r = routes.find((rt) => rt.id === selectedRouteId) ?? routes[0];
    if (!r || reportDesc.trim().length < 8) {
      setErrorMsg('Describa el reporte o calificación con al menos 8 caracteres.');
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
          reporterPhoneVerified: Boolean(authSession),
        }),
      });
      if (!res.ok) throw new Error('Error al registrar reporte');
      const data = (await res.json()) as { trustCase: TrustSafetyCase };
      setMyTrustCases(upsertTrustCase(data.trustCase));
      setFolioLookup(data.trustCase.folio);
      setReportDesc('');
      setBanner(
        `Reporte registrado con folio ${data.trustCase.folio} (identidad protegida, sujeto a revisión humana).`,
      );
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

  // Billetera: Recarga con token PSP certificado y emisión de pase QR Ed25519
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
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(err.detail || 'Error en recarga');
      }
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
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(err.detail || 'Error al generar QR');
      }
      const data = (await res.json()) as { pass: DynamicTransitPassQr };
      setActiveQrPass(data.pass);
      setBanner('Pase QR dinámico firmado con Ed25519 listo para abordar.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible emitir QR');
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
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(err.detail || 'Error al crear cuenta');
      }
      const data = (await res.json()) as { accessToken: string; user: AuthenticatedUser };
      const sess = {
        accessToken: data.accessToken,
        user: data.user,
        signedInAt: new Date().toISOString(),
      };
      setAuthSession(sess);
      saveAuthSession(sess);
      setBanner(`Cuenta ciudadana activada: ${data.user.fullName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error en registro opcional');
    }
  };

  const selectedItinerary = useMemo(
    () => itineraries.find((i) => i.id === selectedItineraryId) ?? null,
    [itineraries, selectedItineraryId],
  );

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? null,
    [routes, selectedRouteId],
  );

  const filteredRoutes = useMemo(() => {
    return routes.filter((r) => {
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
  }, [favoriteIds, onlyFavorites, regionFilter, routeQuery, routes]);

  const encodedQr = useMemo(
    () => (activeQrPass ? encodeQrMatrix(activeQrPass.qrPayload) : null),
    [activeQrPass],
  );

  // Distancia a la unidad en vivo más cercana al punto de origen
  const visibleMapVehicles = useMemo(() => {
    if (fleetKindFilter === 'ALL') return liveVehicles;
    return liveVehicles.filter(
      (v) => resolveFleetVisualKind(v.vehicleType, v.mode) === fleetKindFilter,
    );
  }, [fleetKindFilter, liveVehicles]);

  const followedVehicle = useMemo(
    () => liveVehicles.find((v) => v.vehicleId === followedVehicleId) ?? null,
    [followedVehicleId, liveVehicles],
  );

  const nearestLiveVehicleInfo = useMemo(() => {
    if (visibleMapVehicles.length === 0) return null;
    let best: { v: LiveVehicleState; distM: number } | null = null;
    for (const v of visibleMapVehicles) {
      if (v.signalFreshness === 'OFFLINE_DARK') continue;
      const d = haversineMeters(origin.latitude, origin.longitude, v.snappedLatitude, v.snappedLongitude);
      if (!best || d < best.distM) best = { v, distM: d };
    }
    return best;
  }, [visibleMapVehicles, origin.latitude, origin.longitude]);

  const routeModeToVisualKind = (mode: TransitRoute['mode']): EdomexFleetVisualKind => {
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
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden select-none">
      {/* ESCENARIO ESPACIAL PRINCIPAL: MAPA 3D VIVO 100VW x 100VH DE BORDE A BORDE */}
      <div className="fixed inset-0 z-0">
        <CitizenMap
          theme={theme}
          lowDataMode={prefs.lowDataMode}
          routes={routes}
          selectedRouteId={selectedRouteId}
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
          onSelectRoute={(rId) => {
            setSelectedItineraryId(null);
            setSelectedRouteId(rId);
            setTab('routes');
            setSheetOpen(true);
          }}
          onSelectStop={(sId, rId) => {
            void handleInspectStop(sId, rId);
            setSheetOpen(true);
          }}
          onSelectVehicle={(vId) => setFollowedVehicleId(vId)}
          onMapPickCoordinate={(lat, lon) => {
            if (mapClickMode === 'SET_ORIGIN') {
              const nextOrig: GeoPointSelection = {
                label: `Punto elegido (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
                latitude: lat,
                longitude: lon,
                source: 'MAP_PIN',
              };
              setOrigin(nextOrig);
              setMapClickMode('NONE');
              void executeTripPlan(nextOrig, destination, requireAccessible);
            } else if (mapClickMode === 'SET_DESTINATION') {
              const nextDest: GeoPointSelection = {
                label: `Destino elegido (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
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

      {/* CÁPSULA SUPERIOR FLOTANTE DE VIDRIO ÓPTICO ("¿A dónde vas?" + Píldoras de Modalidad + SOS) */}
      <header className="pointer-events-none fixed top-3 right-3 left-3 z-30 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Cápsula de marca + Disparador rápido "¿A dónde vas?" */}
          <div className="glass-pill pointer-events-auto flex max-w-full items-center gap-2 px-2.5 py-1.5">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
              style={{ backgroundColor: 'var(--accent-eden)' }}
            >
              <MapTrifold size={20} weight="fill" />
            </div>

            <button
              type="button"
              onClick={() => {
                setTab('planner');
                setSheetOpen(true);
              }}
              className="flex min-h-[44px] cursor-pointer flex-col justify-center border-0 bg-transparent px-2 text-left"
            >
              <span className="text-[11px] font-bold tracking-wide" style={{ color: 'var(--accent-eden)' }}>
                ¿A dónde vas hoy? · {liveVehicles.length} unidades en ruta
              </span>
              <span className="max-w-[230px] truncate text-xs font-bold sm:max-w-[340px]" style={{ color: 'var(--ink-primary)' }}>
                {origin.label} → {destination.label}
              </span>
            </button>
          </div>

          {/* Controles flotantes derechos (Ahorro datos, Vista 3D, Tema, SOS siempre accesible) */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            {isOfflineCacheMode && (
              <span
                className="glass-pill flex min-h-[44px] items-center gap-1.5 px-3 text-xs font-bold"
                style={{ color: 'var(--status-warning)' }}
              >
                <WifiSlash size={16} />
                <span className="hidden sm:inline">Modo sin red</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setPitch3d((p) => !p)}
              aria-label="Alternar perspectiva tridimensional del mapa"
              className="glass-pill civic-transition flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-1.5 px-3.5 text-xs font-bold"
              style={{
                color: pitch3d ? 'var(--accent-eden)' : 'var(--ink-secondary)',
              }}
            >
              <Cube size={18} weight={pitch3d ? 'fill' : 'regular'} />
              <span className="hidden sm:inline">{pitch3d ? '3D Activo' : '2D'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = { ...prefs, lowDataMode: !prefs.lowDataMode };
                setPrefs(next);
                savePreferences(next);
              }}
              aria-label="Alternar modo de ahorro de datos móviles"
              className="glass-pill civic-transition flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-1.5 px-3 text-xs font-bold"
              style={{
                color: prefs.lowDataMode ? 'var(--accent-eden)' : 'var(--ink-secondary)',
              }}
            >
              <Leaf size={17} weight={prefs.lowDataMode ? 'fill' : 'regular'} />
              <span className="hidden lg:inline">
                {prefs.lowDataMode ? 'Bajo consumo activo' : 'Bajo consumo'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'solar' ? 'night' : 'solar'))}
              className="glass-pill civic-transition flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center"
              aria-label="Cambiar entre vidrio solar claro y cristal nocturno"
            >
              {theme === 'solar' ? <Moon size={18} /> : <Sun size={18} />}
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('safety');
                setSheetOpen(true);
                void handleTriggerPassengerSos();
              }}
              className="civic-transition flex min-h-[48px] cursor-pointer items-center gap-1.5 rounded-full border-0 px-4 text-xs font-extrabold text-white shadow-lg"
              style={{ backgroundColor: 'var(--status-critical)' }}
            >
              <ShieldWarning size={18} weight="fill" />
              <span>SOS</span>
            </button>
          </div>
        </div>

        {/* Píldoras táctiles flotantes de modalidad con miniatura visual 3/4 */}
        <div className="civic-scroll pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'ALL', label: 'Toda la red', kind: null },
              { id: 'COMBI', label: 'Combi', kind: 'COMBI' },
              { id: 'MICROBUS', label: 'Microbús', kind: 'MICROBUS' },
              { id: 'CAMION', label: 'Camión', kind: 'CAMION' },
              { id: 'MEXIBUS', label: 'Mexibús', kind: 'MEXIBUS' },
              { id: 'TROLEBUS', label: 'Trolebús', kind: 'TROLEBUS' },
            ] as const
          ).map((item) => {
            const active = fleetKindFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFleetKindFilter(item.id)}
                className="glass-pill civic-transition flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 px-3.5 py-1 text-xs font-bold"
                style={{
                  background: active ? 'var(--accent-eden)' : undefined,
                  color: active ? '#FFFFFF' : 'var(--ink-primary)',
                  borderColor: active ? 'transparent' : undefined,
                }}
              >
                {item.kind && <VehicleStudioRender kind={item.kind} size="sm" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Avisos flotantes discretos de vidrio */}
        {(banner || errorMsg || publicAdvisories.length > 0) && (
          <div
            role="status"
            className="glass-pill pointer-events-auto flex w-fit max-w-xl items-center justify-between gap-3 px-4 py-2 text-xs font-semibold"
            style={{
              color: errorMsg
                ? 'var(--status-critical)'
                : banner
                  ? 'var(--accent-eden)'
                  : 'var(--status-warning)',
            }}
          >
            <span className="truncate">
              {errorMsg ??
                banner ??
                `Aviso vial: ${publicAdvisories[0]?.title} — ${publicAdvisories[0]?.description}`}
            </span>
            {(banner || errorMsg) && (
              <button
                type="button"
                aria-label="Cerrar notificación"
                className="cursor-pointer border-0 bg-transparent p-1"
                style={{ color: 'inherit' }}
                onClick={() => {
                  setBanner(null);
                  setErrorMsg(null);
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}
      </header>

      {/* TARJETA HEROICA DE UNIDAD 3D EN SEGUIMIENTO (Estilo DiDi con render 3/4 asimétrico y cifra gigante) */}
      {followedVehicle && (
        <div className="glass-sheet fixed top-36 right-3 z-20 flex w-[330px] max-w-[calc(100vw-1.5rem)] items-center justify-between gap-3 rounded-[26px] p-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className="rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px] font-extrabold text-white"
                style={{ backgroundColor: `#${followedVehicle.routeColorHex}` }}
              >
                {followedVehicle.routeCode}
              </span>
              <span className="truncate text-xs font-bold" style={{ color: 'var(--ink-secondary)' }}>
                {
                  FLEET_VISUAL_KIND_LABELS[
                    resolveFleetVisualKind(followedVehicle.vehicleType, followedVehicle.mode)
                  ]
                }
              </span>
            </div>
            <div className="font-display-hero mt-1 text-[42px]" style={{ color: 'var(--ink-primary)' }}>
              {followedVehicle.upcomingStops[0]
                ? formatEtaSeconds(followedVehicle.upcomingStops[0].etaSeconds)
                : `${Math.round(followedVehicle.speedKmh)} km/h`}
            </div>
            <div className="mt-1 truncate text-xs font-semibold">
              {followedVehicle.nextStopName
                ? `Próxima: ${followedVehicle.nextStopName}`
                : followedVehicle.headsign}
            </div>
            <div className="mt-0.5 font-mono-tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Unidad {followedVehicle.economicNumber} ·{' '}
              {humanizeSignalFreshness(
                computeEffectiveFreshness(followedVehicle.signalFreshness, followedVehicle.recordedAt),
              )}{' '}
              ({formatAgeSeconds(followedVehicle.recordedAt).label})
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <VehicleStudioRender
              kind={resolveFleetVisualKind(followedVehicle.vehicleType, followedVehicle.mode)}
              accentHex={followedVehicle.routeColorHex}
              size="md"
            />
            <button
              type="button"
              onClick={() => setFollowedVehicleId(null)}
              className="glass-nested min-h-[38px] cursor-pointer px-3 py-1 text-xs font-bold"
            >
              Dejar de seguir
            </button>
          </div>
        </div>
      )}

      {/* LÁMINA FLOTANTE RETRÁCTIL DE VIDRIO ÓPTICO (1 sola tarea primaria a la vez — ISO 9241) */}
      {sheetOpen && (
        <aside
          aria-label="Panel contextual de movilidad"
          className="glass-sheet civic-scroll fixed right-3 bottom-22 left-3 z-20 flex max-h-[52vh] flex-col overflow-y-auto rounded-[28px] p-4 md:top-36 md:right-auto md:bottom-24 md:left-4 md:max-h-none md:w-[415px]"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0 text-lg font-extrabold">
              {tab === 'planner'
                ? 'Planificar viaje'
                : tab === 'routes'
                  ? 'Corredores y llegadas'
                  : tab === 'wallet'
                    ? 'Pasaje digital QR'
                    : 'Seguridad y respaldo'}
            </h2>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              aria-label="Minimizar panel para ver el mapa 3D completo"
              className="glass-nested flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center"
            >
              <CaretDown size={18} />
            </button>
          </div>

          {/* TAREA 1: PLANIFICADOR ORIGEN - DESTINO */}
          {tab === 'planner' && (
            <div className="flex flex-col gap-3">
              <div className="glass-nested flex flex-col gap-2.5 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold" style={{ color: 'var(--accent-eden)' }}>
                    Origen y destino sobre calles reales
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const prevOrig = origin;
                      setOrigin(destination);
                      setDestination(prevOrig);
                      void executeTripPlan(destination, prevOrig, requireAccessible);
                    }}
                    className="glass-pill flex min-h-[36px] cursor-pointer items-center gap-1 px-3 text-[11px] font-bold"
                  >
                    <ArrowsDownUp size={13} />
                    Invertir
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <label htmlFor="cit-origin-select" className="truncate">
                      Desde: <strong>{origin.label}</strong>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setMapClickMode((m) => (m === 'SET_ORIGIN' ? 'NONE' : 'SET_ORIGIN'))
                      }
                      className="cursor-pointer border-0 bg-transparent p-0 text-xs font-bold underline"
                      style={{ color: 'var(--accent-eden)' }}
                    >
                      {mapClickMode === 'SET_ORIGIN' ? 'Toque el mapa...' : 'Marcar en mapa'}
                    </button>
                  </div>
                  <select
                    id="cit-origin-select"
                    className="civic-panel min-h-[44px] rounded-xl px-3 text-xs font-medium"
                    value=""
                    onChange={(e) => {
                      const opt = placeOptions.find((p) => p.id === e.target.value);
                      if (opt) {
                        const nextOrig: GeoPointSelection = {
                          label: opt.label,
                          latitude: opt.latitude,
                          longitude: opt.longitude,
                          source: opt.kind,
                        };
                        setOrigin(nextOrig);
                        void executeTripPlan(nextOrig, destination, requireAccessible);
                      }
                    }}
                  >
                    <option value="">Cambiar punto de partida...</option>
                    {placeOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.sublabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <label htmlFor="cit-dest-select" className="truncate">
                      Hasta: <strong>{destination.label}</strong>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setMapClickMode((m) =>
                          m === 'SET_DESTINATION' ? 'NONE' : 'SET_DESTINATION',
                        )
                      }
                      className="cursor-pointer border-0 bg-transparent p-0 text-xs font-bold underline"
                      style={{ color: 'var(--status-critical)' }}
                    >
                      {mapClickMode === 'SET_DESTINATION' ? 'Toque el mapa...' : 'Marcar en mapa'}
                    </button>
                  </div>
                  <select
                    id="cit-dest-select"
                    className="civic-panel min-h-[44px] rounded-xl px-3 text-xs font-medium"
                    value=""
                    onChange={(e) => {
                      const opt = placeOptions.find((p) => p.id === e.target.value);
                      if (opt) {
                        const nextDest: GeoPointSelection = {
                          label: opt.label,
                          latitude: opt.latitude,
                          longitude: opt.longitude,
                          source: opt.kind,
                        };
                        setDestination(nextDest);
                        void executeTripPlan(origin, nextDest, requireAccessible);
                      }
                    }}
                  >
                    <option value="">Cambiar destino...</option>
                    {placeOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.sublabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-1.5 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={requireAccessible}
                      onChange={(e) => {
                        setRequireAccessible(e.target.checked);
                        void executeTripPlan(origin, destination, e.target.checked);
                      }}
                    />
                    <Wheelchair size={16} />
                    Acceso universal
                  </label>

                  <button
                    type="button"
                    onClick={() => executeTripPlan(origin, destination, requireAccessible)}
                    className="min-h-[44px] cursor-pointer rounded-full border-0 px-5 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    Buscar opciones
                  </button>
                </div>
              </div>

              {/* Viajes rápidos en cápsulas */}
              <div className="civic-scroll flex gap-1.5 overflow-x-auto pb-1">
                {PRESET_JOURNEYS.map((pj) => (
                  <button
                    key={pj.id}
                    type="button"
                    onClick={() => {
                      setOrigin(pj.origin);
                      setDestination(pj.destination);
                      void executeTripPlan(pj.origin, pj.destination, requireAccessible);
                    }}
                    className="glass-nested shrink-0 cursor-pointer px-3 py-2 text-[11px] font-semibold"
                  >
                    {pj.title}
                  </button>
                ))}
              </div>

              {/* Tarjeta destacada de unidad 3D más cercana con render 3/4 */}
              {nearestLiveVehicleInfo && (
                <button
                  type="button"
                  onClick={() => setFollowedVehicleId(nearestLiveVehicleInfo.v.vehicleId)}
                  className="glass-nested civic-transition flex w-full cursor-pointer items-center justify-between gap-3 p-3.5 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: 'var(--accent-eden)' }}>
                      <Crosshair size={14} />
                      Unidad 3D más cercana a tu origen
                    </div>
                    <div className="mt-0.5 truncate text-sm font-extrabold">
                      {
                        FLEET_VISUAL_KIND_LABELS[
                          resolveFleetVisualKind(
                            nearestLiveVehicleInfo.v.vehicleType,
                            nearestLiveVehicleInfo.v.mode,
                          )
                        ]
                      }{' '}
                      · {nearestLiveVehicleInfo.v.routeCode}
                    </div>
                    <div className="font-mono-tabular text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                      A {formatDistanceMeters(nearestLiveVehicleInfo.distM)} · Toca para seguir en 3D
                    </div>
                  </div>
                  <VehicleStudioRender
                    kind={resolveFleetVisualKind(
                      nearestLiveVehicleInfo.v.vehicleType,
                      nearestLiveVehicleInfo.v.mode,
                    )}
                    accentHex={nearestLiveVehicleInfo.v.routeColorHex}
                    size="md"
                  />
                </button>
              )}

              {/* Resultados de Itinerarios con escala tipográfica editorial */}
              <div className="flex flex-col gap-2.5">
                {itineraries.length === 0 ? (
                  <div className="glass-nested p-3.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    No encontramos combinaciones directas a menos de 4.5 km. Selecciona otra estación o toca directamente sobre un corredor del mapa.
                  </div>
                ) : (
                  itineraries.map((it) => {
                    const selected = it.id === selectedItineraryId;
                    const primaryTransitLeg = it.legs.find((l) => l.legType === 'TRANSIT');
                    const visualKind = primaryTransitLeg?.mode
                      ? routeModeToVisualKind(primaryTransitLeg.mode)
                      : 'CAMION';

                    return (
                      <div
                        key={it.id}
                        onClick={() => setSelectedItineraryId(it.id)}
                        className="glass-nested civic-transition cursor-pointer p-3.5"
                        style={{
                          borderColor: selected ? 'var(--accent-eden)' : 'var(--border-subtle)',
                          borderWidth: selected ? '2px' : '1px',
                        }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-extrabold">{it.summaryTitle}</div>
                            <div className="mt-0.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                              {it.transferCount === 0 ? 'Viaje directo' : `${it.transferCount} transbordo`} ·{' '}
                              Caminata {formatDistanceMeters(it.totalWalkMeters)} · {formatMxn(it.totalFareMxn)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-display-hero text-[34px]" style={{ color: 'var(--accent-eden)' }}>
                              {it.totalDurationMinutes}
                              <span className="ml-0.5 text-xs font-bold">min</span>
                            </div>
                          </div>
                        </div>

                        {selected && (
                          <div className="mt-3 flex flex-col gap-2 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold" style={{ color: 'var(--ink-secondary)' }}>
                                Desglose puerta a puerta
                              </span>
                              <VehicleStudioRender
                                kind={visualKind}
                                accentHex={primaryTransitLeg?.colorHex ?? '0B6E5F'}
                                size="sm"
                              />
                            </div>
                            {it.legs.map((leg, idx) => (
                              <div key={idx} className="flex items-start gap-2 text-xs">
                                {leg.legType === 'WALK' ? (
                                  <PersonSimpleWalk size={16} className="mt-0.5 shrink-0" />
                                ) : (
                                  <Bus
                                    size={16}
                                    className="mt-0.5 shrink-0"
                                    style={{ color: `#${leg.colorHex.replace('#', '')}` }}
                                  />
                                )}
                                <div className="flex-1">
                                  <div className="font-semibold">{leg.instruction}</div>
                                  <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                                    {leg.durationMinutes} min · {formatDistanceMeters(leg.distanceMeters)}
                                    {leg.fareMxn > 0 ? ` · ${formatMxn(leg.fareMxn)}` : ''}
                                    {leg.liveWaitMinutes !== undefined
                                      ? ` · Espera ~${leg.liveWaitMinutes} min (${leg.waitConfidence === 'LIVE_GPS' ? 'en tiempo real' : 'frecuencia oficial'})`
                                      : ''}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAREA 2: CORREDORES, PARADAS Y ARRIBOS HEROICOS */}
          {tab === 'routes' && (
            <div className="flex flex-col gap-3">
              <div className="flex gap-1.5">
                <input
                  aria-label="Buscar línea o municipio"
                  className="glass-nested min-h-[44px] flex-1 px-3.5 text-xs font-medium"
                  placeholder="Buscar línea, destino, Mexibús, Combi..."
                  value={routeQuery}
                  onChange={(e) => setRouteQuery(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setOnlyFavorites((f) => !f)}
                  className="glass-nested flex min-h-[44px] cursor-pointer items-center gap-1 px-3 text-xs font-bold"
                  style={{
                    color: onlyFavorites ? 'var(--status-critical)' : 'var(--ink-secondary)',
                  }}
                >
                  <Heart size={16} weight={onlyFavorites ? 'fill' : 'regular'} />
                  Favoritas
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Filtrar región del Estado de México"
                  className="glass-nested min-h-[44px] px-2.5 text-xs font-medium"
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                >
                  <option value="ALL">Todas las regiones</option>
                  {Object.entries(REGION_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.short}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setDirectionId(0)}
                    className="min-h-[44px] cursor-pointer rounded-2xl border-0 text-xs font-bold"
                    style={{
                      backgroundColor:
                        directionId === 0 ? 'var(--accent-eden)' : 'var(--glass-nested-bg)',
                      color: directionId === 0 ? '#fff' : 'var(--ink-secondary)',
                    }}
                  >
                    Ida
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirectionId(1)}
                    className="min-h-[44px] cursor-pointer rounded-2xl border-0 text-xs font-bold"
                    style={{
                      backgroundColor:
                        directionId === 1 ? 'var(--accent-eden)' : 'var(--glass-nested-bg)',
                      color: directionId === 1 ? '#fff' : 'var(--ink-secondary)',
                    }}
                  >
                    Vuelta
                  </button>
                </div>
              </div>

              {selectedStopId && selectedRoute && (
                <div
                  className="glass-nested flex flex-col gap-2.5 p-3.5"
                  style={{ borderColor: 'var(--accent-eden)', borderWidth: '2px' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate text-sm font-extrabold">
                      {selectedRoute.variants
                        .flatMap((v) => v.stops)
                        .find((s) => s.stopId === selectedStopId)?.name ?? 'Estación'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const stName =
                          selectedRoute.variants
                            .flatMap((v) => v.stops)
                            .find((s) => s.stopId === selectedStopId)?.name ?? 'Estación';
                        handleToggleArrivalWatch(selectedStopId, stName, selectedRoute);
                      }}
                      className="glass-pill flex min-h-[38px] cursor-pointer items-center gap-1 px-3 text-[11px] font-bold"
                    >
                      {arrivalWatches.some(
                        (w) => w.stopId === selectedStopId && w.routeId === selectedRoute.id,
                      ) ? (
                        <>
                          <BellRinging size={14} weight="fill" style={{ color: 'var(--accent-eden)' }} />
                          Aviso activo
                        </>
                      ) : (
                        <>
                          <Bell size={14} />
                          Avisarme
                        </>
                      )}
                    </button>
                  </div>

                  {stopArrivals[0] && (
                    <div className="flex items-baseline justify-between">
                      <div>
                        <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                          Próxima unidad {stopArrivals[0].economicNumber}
                        </div>
                        <div className="font-display-hero text-[44px]" style={{ color: 'var(--accent-eden)' }}>
                          {formatEtaSeconds(stopArrivals[0].etaSeconds)}
                        </div>
                      </div>
                      <VehicleStudioRender
                        kind={routeModeToVisualKind(selectedRoute.mode)}
                        accentHex={selectedRoute.colorHex}
                        size="md"
                      />
                    </div>
                  )}

                  {stopArrivals.slice(1).map((arr) => (
                    <div
                      key={`${arr.vehicleId}-${arr.routeCode}`}
                      className="flex items-center justify-between border-t pt-2 text-xs"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div>
                        <span className="font-bold">{arr.economicNumber}</span> ·{' '}
                        <span style={{ color: 'var(--ink-secondary)' }}>
                          {OCCUPANCY_LABELS[arr.occupancyLevel].label}
                        </span>
                      </div>
                      <span className="font-mono-tabular font-extrabold" style={{ color: 'var(--accent-eden)' }}>
                        {formatEtaSeconds(arr.etaSeconds)}
                      </span>
                    </div>
                  ))}

                  {stopPromotions[0] && (
                    <div className="rounded-xl border border-dashed p-2.5 text-[11px]" style={{ borderColor: 'var(--border-strong)' }}>
                      <div className="flex items-center gap-1 font-bold">
                        <Storefront size={13} style={{ color: 'var(--accent-eden)' }} />
                        {stopPromotions[0].merchantName}
                      </div>
                      <div style={{ color: 'var(--ink-secondary)' }}>
                        {stopPromotions[0].offerTitle}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2">
                {filteredRoutes.map((r) => {
                  const isSel = r.id === selectedRouteId;
                  const isFav = favoriteIds.includes(r.id);
                  const variant =
                    r.variants.find((v) => v.directionId === directionId) ?? r.variants[0]!;
                  const vKind = routeModeToVisualKind(r.mode);
                  return (
                    <div
                      key={r.id}
                      className="glass-nested p-3.5"
                      style={{
                        borderColor: isSel ? `#${r.colorHex}` : 'var(--border-subtle)',
                        borderWidth: isSel ? '2px' : '1px',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedItineraryId(null);
                            setSelectedRouteId(isSel ? null : r.id);
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left"
                        >
                          <VehicleStudioRender kind={vKind} accentHex={r.colorHex} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="rounded-full px-2 py-0.5 font-mono-tabular text-[11px] font-extrabold text-white"
                                style={{ backgroundColor: `#${r.colorHex}` }}
                              >
                                {r.code}
                              </span>
                              <span className="truncate text-xs font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                                {r.shortName}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                              {r.mode === 'TELEFERICO_MEXICABLE' ? 'Vía Aérea Mexicable' : TRANSIT_MODE_LABELS[r.mode]} · {variant.headsign}
                            </div>
                          </div>
                        </button>

                        <div className="flex flex-col items-end gap-1">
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
                            <Heart size={16} weight={isFav ? 'fill' : 'regular'} />
                          </button>
                        </div>
                      </div>

                      {isSel && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                          {variant.stops.map((s) => (
                            <button
                              key={s.stopId}
                              type="button"
                              onClick={() => void handleInspectStop(s.stopId, r.id)}
                              className="civic-panel flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                            >
                              <MapPin size={12} style={{ color: `#${r.colorHex}` }} />
                              {s.sequence}. {s.name}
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

          {/* TAREA 3: BILLETERA Y PASE QR ED25519 (Cero enums crudos) */}
          {tab === 'wallet' && (
            <div className="flex flex-col gap-3">
              <div className="glass-nested flex flex-col gap-2 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold" style={{ color: 'var(--ink-secondary)' }}>
                    Saldo Movimex Digital
                  </span>
                  <span className="font-mono-tabular font-semibold">
                    Viajes sin red disponibles: {offlineTripsLeft}/3
                  </span>
                </div>
                <div className="font-display-hero text-[44px]" style={{ color: 'var(--accent-eden)' }}>
                  {formatMinorMxn(walletBalanceMinor)}
                </div>

                <div className="flex gap-1.5 pt-2">
                  {[20, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmountPesos(amt)}
                      className="civic-panel min-h-[44px] flex-1 cursor-pointer rounded-xl font-mono-tabular text-xs font-bold"
                      style={{
                        borderColor:
                          topupAmountPesos === amt ? 'var(--accent-eden)' : 'var(--border-subtle)',
                      }}
                    >
                      +${amt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleTopupWallet}
                    className="min-h-[44px] cursor-pointer rounded-xl border-0 px-4 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    Recargar ${topupAmountPesos}
                  </button>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  Protección PCI-DSS: recargas tokenizadas sin almacenar números de tarjeta ni códigos de seguridad.
                </div>
              </div>

              <div className="glass-nested flex flex-col items-center gap-2.5 p-4">
                <div className="flex w-full items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-extrabold">
                    <QrCode size={18} style={{ color: 'var(--accent-eden)' }} />
                    Pase dinámico firmado Ed25519
                  </span>
                  <button
                    type="button"
                    onClick={handleIssueDynamicQr}
                    className="min-h-[40px] cursor-pointer rounded-full border-0 px-4 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    Generar pase QR
                  </button>
                </div>

                {activeQrPass && encodedQr && (
                  <>
                    <div className="rounded-2xl bg-white p-3 shadow-sm">
                      <svg
                        viewBox={`-2 -2 ${encodedQr.size + 4} ${encodedQr.size + 4}`}
                        className="h-44 w-44"
                        role="img"
                        aria-label="Código QR dinámico firmado criptográficamente"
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
                    <div className="w-full text-center font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Tope autorizado: {formatMinorMxn(activeQrPass.maxFareMinorMxn)} · Protección anti-reuso activa
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(activeQrPass.qrPayload);
                        setBanner('Pase QR copiado para validar en la Cabina del Conductor.');
                      }}
                      className="civic-panel flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                    >
                      <Copy size={15} />
                      Copiar pase para validador a bordo
                    </button>
                  </>
                )}
              </div>

              <CitizenCfdiSheet
                apiBase={API_BASE}
                walletId={PUBLIC_DEMO_WALLET_ID}
                onNotify={(msg) => setBanner(msg)}
              />

              {walletTxs.length > 0 && (
                <div className="glass-nested flex flex-col gap-2 p-3.5 text-xs">
                  <div className="font-extrabold">Movimientos verificados</div>
                  {walletTxs.slice(0, 5).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between border-t pt-2"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div>
                        <div className="font-semibold">{humanizeLedgerTxType(tx.txType)}</div>
                        <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                          {humanizeLedgerStatus(tx.status)} · <span className="font-mono-tabular">{tx.id}</span>
                        </div>
                      </div>
                      <span className="font-mono-tabular font-bold">
                        {formatMinorMxn(tx.amountMinorMxn)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="glass-nested flex flex-col gap-2 p-3.5 text-xs">
                <div className="flex items-center gap-1.5 font-extrabold">
                  <UserCircle size={17} style={{ color: 'var(--accent-eden)' }} />
                  Cuenta ciudadana opcional
                </div>
                {authSession ? (
                  <div className="flex items-center justify-between">
                    <span>
                      <CheckCircle size={14} className="mr-1 inline" style={{ color: 'var(--accent-eden)' }} />
                      <strong>{authSession.user.fullName}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthSession(null);
                        saveAuthSession(null);
                      }}
                      className="civic-panel min-h-[38px] cursor-pointer rounded-lg px-3 text-xs font-semibold"
                    >
                      Cerrar sesión
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      aria-label="Nombre o alias"
                      className="civic-panel min-h-[42px] rounded-xl px-3 text-xs"
                      placeholder="Nombre o alias"
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        aria-label="Identificador de usuario"
                        className="civic-panel min-h-[42px] rounded-xl px-3 text-xs"
                        placeholder="Usuario"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                      />
                      <input
                        aria-label="Contraseña"
                        type="password"
                        className="civic-panel min-h-[42px] rounded-xl px-3 text-xs"
                        placeholder="Contraseña"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleRegisterOptionalCitizen}
                      className="civic-panel min-h-[44px] cursor-pointer rounded-xl text-xs font-bold"
                    >
                      Activar cuenta opcional
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAREA 4: SEGURIDAD SOS, VIAJE COMPARTIDO Y TRUST & SAFETY */}
          {tab === 'safety' && (
            <div className="flex flex-col gap-3">
              <div
                className="glass-nested flex flex-col gap-2.5 p-4"
                style={{ borderColor: 'var(--status-critical)', borderWidth: '1.5px' }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold" style={{ color: 'var(--status-critical)' }}>
                    Emergencia física prioritaria
                  </span>
                  <a
                    href="tel:911"
                    className="flex min-h-[38px] items-center gap-1 rounded-full px-3 text-xs font-extrabold text-white no-underline"
                    style={{ backgroundColor: 'var(--status-critical)' }}
                  >
                    <Phone size={14} weight="fill" />
                    Llamar 911
                  </a>
                </div>
                <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                  Envío inmediato al Centro de Monitoreo sin filtros bloqueantes ni inicio de sesión. No sustituye al 911 ni promete despacho policial automático.
                </p>
                <button
                  type="button"
                  onClick={handleTriggerPassengerSos}
                  className="min-h-[48px] cursor-pointer rounded-2xl border-0 text-sm font-extrabold text-white"
                  style={{ backgroundColor: 'var(--status-critical)' }}
                >
                  Enviar alerta SOS silenciosa
                </button>
                {sosHistory[0] && (
                  <div className="text-[11px]">
                    Último folio: <strong className="font-mono-tabular">{sosHistory[0].folio}</strong> ·{' '}
                    {humanizeSosStatus(sosHistory[0].status)}
                  </div>
                )}
              </div>

              <div className="glass-nested flex flex-col gap-2 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                  <ShareNetwork size={16} style={{ color: 'var(--accent-eden)' }} />
                  Compartir viaje en tiempo real
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    aria-label="Contacto de confianza"
                    className="civic-panel min-h-[42px] rounded-xl px-3 text-xs"
                    placeholder="Contacto de confianza"
                    value={shareContactName}
                    onChange={(e) => setShareContactName(e.target.value)}
                  />
                  <input
                    aria-label="Destino del viaje"
                    className="civic-panel min-h-[42px] rounded-xl px-3 text-xs"
                    placeholder="Mi destino"
                    value={shareDestName}
                    onChange={(e) => setShareDestName(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCreateSharedTrip}
                  className="min-h-[44px] cursor-pointer rounded-xl border-0 text-xs font-extrabold text-white"
                  style={{ backgroundColor: 'var(--accent-eden)' }}
                >
                  Crear código de acompañamiento
                </button>

                {sharedTrips[0] && (
                  <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--accent-eden)' }}>
                    Código activo: <strong>{sharedTrips[0].shareToken}</strong> · Línea {sharedTrips[0].routeCode}
                  </div>
                )}

                <div className="mt-1 flex gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <input
                    aria-label="Consultar código TRK"
                    className="civic-panel min-h-[42px] flex-1 rounded-xl px-3 font-mono-tabular text-xs"
                    placeholder="Verificar código TRK-..."
                    value={verifyShareTokenInput}
                    onChange={(e) => setVerifyShareTokenInput(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleVerifySharedTrip}
                    className="civic-panel min-h-[42px] cursor-pointer rounded-xl px-3 text-xs font-bold"
                  >
                    Consultar
                  </button>
                </div>
                {verifiedSharedTripInfo && (
                  <div className="rounded-xl p-2.5 text-xs" style={{ backgroundColor: 'var(--accent-eden-soft)' }}>
                    {verifiedSharedTripInfo}
                  </div>
                )}
              </div>

              <div className="glass-nested flex flex-col gap-2 p-3.5">
                <div className="text-xs font-extrabold">
                  Evaluar servicio o reportar incidencia (Identidad protegida)
                </div>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((st) => (
                    <button
                      key={st}
                      type="button"
                      aria-label={`Calificar con ${st} estrellas`}
                      onClick={() => setReportRating(st)}
                      className="min-h-[40px] min-w-[40px] cursor-pointer border-0 bg-transparent p-1"
                      style={{
                        color: st <= reportRating ? '#D97706' : 'var(--ink-muted)',
                      }}
                    >
                      <Star size={20} weight={st <= reportRating ? 'fill' : 'regular'} />
                    </button>
                  ))}
                  <span className="ml-1 text-xs font-bold">{reportRating} de 5</span>
                </div>

                <select
                  aria-label="Categoría del reporte"
                  className="civic-panel min-h-[42px] rounded-xl px-3 text-xs"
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
                  aria-label="Descripción de los hechos"
                  className="civic-panel rounded-xl p-2.5 text-xs"
                  placeholder="Describe lo ocurrido (tu identidad permanece anónima ante el operador)..."
                  value={reportDesc}
                  onChange={(e) => setReportDesc(e.target.value)}
                />

                <label className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={consentLocation}
                    onChange={(e) => setConsentLocation(e.target.checked)}
                  />
                  Autorizo corroborar horario y ubicación en el corredor
                </label>

                <button
                  type="button"
                  onClick={handleSubmitCitizenReport}
                  className="civic-panel min-h-[44px] cursor-pointer rounded-xl text-xs font-extrabold"
                >
                  Registrar reporte con folio
                </button>

                <div className="mt-1 flex gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <input
                    aria-label="Consultar folio TS"
                    className="civic-panel min-h-[42px] flex-1 rounded-xl px-3 font-mono-tabular text-xs"
                    placeholder="Seguimiento de folio TS-..."
                    value={folioLookup}
                    onChange={(e) => setFolioLookup(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleLookupFolio}
                    className="civic-panel min-h-[42px] cursor-pointer rounded-xl px-3 text-xs font-bold"
                  >
                    Revisar
                  </button>
                </div>

                {folioLookupResult && (
                  <div className="civic-panel rounded-xl p-2.5 text-xs">
                    <div className="font-mono-tabular font-bold">
                      {folioLookupResult.folio} · Línea {folioLookupResult.routeCode}
                    </div>
                    <div className="mt-0.5" style={{ color: 'var(--accent-eden)' }}>
                      Etapa:{' '}
                      <strong>
                        {TRUST_STATUS_STEPS.find((s) => s.status === folioLookupResult.status)
                          ?.label ?? 'En revisión humana'}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      )}

      {/* BARRA DE NAVEGACIÓN FLOTANTE INFERIOR (FLOATING GLASS DOCK DE 4 ICONOS CLAROS) */}
      <nav
        aria-label="Navegación principal ciudadana"
        className="glass-pill fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 p-1.5"
      >
        {(
          [
            { id: 'planner', label: 'Viajar', icon: NavigationArrow },
            { id: 'routes', label: 'Rutas', icon: Path },
            { id: 'wallet', label: 'Pase QR', icon: Wallet },
            { id: 'safety', label: 'Seguridad', icon: ShieldWarning },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = sheetOpen && tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (tab === item.id && sheetOpen) {
                  setSheetOpen(false);
                } else {
                  setTab(item.id);
                  setSheetOpen(true);
                }
              }}
              className="civic-transition flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border-0 px-4 text-xs font-bold"
              style={{
                backgroundColor: active ? 'var(--accent-eden)' : 'transparent',
                color: active ? '#FFFFFF' : 'var(--ink-primary)',
              }}
            >
              <Icon size={18} weight={active ? 'fill' : 'regular'} />
              <span>{item.label}</span>
            </button>
          );
        })}

        {!sheetOpen && (
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-label="Expandir panel activo"
            className="glass-nested flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full"
          >
            <CaretUp size={18} />
          </button>
        )}
      </nav>
    </div>
  );
}
