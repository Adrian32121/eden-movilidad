import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowsDownUp,
  Bell,
  BellRinging,
  Bus,
  CheckCircle,
  Copy,
  Crosshair,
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
import { CitizenMap } from './components/CitizenMap.tsx';
import { playArrivalChime } from './lib/audioAlert.ts';
import {
  CURATED_STATION_PROMOTIONS,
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

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      {/* BARRA SUPERIOR CÍVICA CIUDADANA */}
      <header className="civic-panel z-30 flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl font-extrabold text-white"
            style={{ backgroundColor: 'var(--accent-eden)' }}
          >
            <MapTrifold size={20} weight="fill" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight">EDEN MOVILIDAD</span>
              <span
                className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--accent-eden-soft)',
                  color: 'var(--accent-eden)',
                }}
              >
                Ciudadano · Estado de México
              </span>
            </div>
            <div className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
              {liveVehicles.length} unidades monitoreadas · {routes.length} líneas viales · Sin registro obligatorio
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOfflineCacheMode && (
            <span
              className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold"
              style={{
                backgroundColor: 'var(--status-warning-bg)',
                color: 'var(--status-warning)',
              }}
            >
              <WifiSlash size={15} />
              Catálogo Offline ({new Date(cacheTimestamp).toLocaleTimeString('es-MX')})
            </span>
          )}

          {/* Modo de Bajo Consumo de Datos */}
          <button
            type="button"
            onClick={() => {
              const next = { ...prefs, lowDataMode: !prefs.lowDataMode };
              setPrefs(next);
              savePreferences(next);
            }}
            className="civic-elevated civic-transition flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold"
            style={{
              borderColor: prefs.lowDataMode ? 'var(--accent-eden)' : 'var(--border-subtle)',
              color: prefs.lowDataMode ? 'var(--accent-eden)' : 'var(--ink-primary)',
            }}
          >
            <Leaf size={15} weight={prefs.lowDataMode ? 'fill' : 'regular'} />
            {prefs.lowDataMode ? 'Ahorro Datos Activo' : 'Modo Bajo Datos'}
          </button>

          {/* Botón SOS Rápido siempre visible */}
          <button
            type="button"
            onClick={() => {
              setTab('safety');
              void handleTriggerPassengerSos();
            }}
            className="civic-transition flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold text-white"
            style={{ backgroundColor: 'var(--status-critical)' }}
          >
            <ShieldWarning size={16} weight="fill" />
            SOS
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'solar' ? 'night' : 'solar'))}
            className="civic-elevated flex cursor-pointer items-center justify-center rounded-lg p-2"
            aria-label="Cambiar entre tema solar claro y nocturno"
          >
            {theme === 'solar' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>

      {/* Avisos o alertas de llegada */}
      {(banner || errorMsg || publicAdvisories.length > 0) && (
        <div
          className="z-30 flex items-center justify-between border-b px-4 py-1.5 text-xs font-semibold"
          style={{
            backgroundColor: errorMsg
              ? 'var(--status-critical-bg)'
              : banner
                ? 'var(--accent-eden-soft)'
                : 'var(--status-warning-bg)',
            color: errorMsg
              ? 'var(--status-critical)'
              : banner
                ? 'var(--accent-eden)'
                : 'var(--status-warning)',
            borderColor: 'var(--border-subtle)',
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
              className="ml-3 cursor-pointer border-0 bg-transparent p-0.5"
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

      {/* CONTENIDO PRINCIPAL: PANEL CIUDADANO + MAPA CON LÍNEAS TIPO GOOGLE MAPS */}
      <div className="relative flex flex-1 flex-col overflow-hidden md:flex-row">
        <aside className="civic-panel civic-scroll z-20 flex max-h-[48vh] w-full shrink-0 flex-col overflow-y-auto border-b p-3.5 md:max-h-none md:w-[390px] md:border-r md:border-b-0 lg:w-[430px]">
          {/* Navegación principal ciudadana */}
          <nav aria-label="Secciones ciudadanas" className="mb-3 grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'planner', label: 'Cómo Llegar', icon: NavigationArrow },
                { id: 'routes', label: 'Rutas y ETA', icon: Path },
                { id: 'safety', label: 'Seguridad', icon: ShieldWarning },
                { id: 'wallet', label: 'Pasaje QR', icon: Wallet },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className="civic-transition flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold"
                  style={{
                    backgroundColor: active ? 'var(--accent-eden)' : 'var(--surface-elevated)',
                    color: active ? '#FFFFFF' : 'var(--ink-secondary)',
                  }}
                >
                  <Icon size={17} weight={active ? 'fill' : 'regular'} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* SECCIÓN 1: PLANIFICADOR DE VIAJES ORIGEN-DESTINO ESTILO GOOGLE MAPS */}
          {tab === 'planner' && (
            <div className="flex flex-col gap-3">
              <div className="civic-elevated flex flex-col gap-2.5 rounded-2xl p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase" style={{ color: 'var(--accent-eden)' }}>
                    Planificador Multimodal Edomex
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const prevOrig = origin;
                      setOrigin(destination);
                      setDestination(prevOrig);
                      void executeTripPlan(destination, prevOrig, requireAccessible);
                    }}
                    className="civic-panel flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
                  >
                    <ArrowsDownUp size={13} />
                    Invertir
                  </button>
                </div>

                {/* Selección de Origen */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span>Origen (A): {origin.label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setMapClickMode((m) => (m === 'SET_ORIGIN' ? 'NONE' : 'SET_ORIGIN'))
                      }
                      className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-bold underline"
                      style={{ color: 'var(--accent-eden)' }}
                    >
                      {mapClickMode === 'SET_ORIGIN' ? 'Toque el mapa...' : 'Elegir en mapa'}
                    </button>
                  </div>
                  <select
                    aria-label="Seleccionar estación o municipio de origen"
                    className="civic-panel rounded-lg px-2.5 py-2 text-xs"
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
                    <option value="">Cambiar estación o municipio de origen...</option>
                    {placeOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.sublabel}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Selección de Destino */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span>Destino (B): {destination.label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setMapClickMode((m) =>
                          m === 'SET_DESTINATION' ? 'NONE' : 'SET_DESTINATION',
                        )
                      }
                      className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-bold underline"
                      style={{ color: 'var(--status-critical)' }}
                    >
                      {mapClickMode === 'SET_DESTINATION' ? 'Toque el mapa...' : 'Elegir en mapa'}
                    </button>
                  </div>
                  <select
                    aria-label="Seleccionar estación o municipio de destino"
                    className="civic-panel rounded-lg px-2.5 py-2 text-xs"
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
                    <option value="">Cambiar estación o municipio de destino...</option>
                    {placeOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.sublabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={requireAccessible}
                      onChange={(e) => {
                        setRequireAccessible(e.target.checked);
                        void executeTripPlan(origin, destination, e.target.checked);
                      }}
                    />
                    <Wheelchair size={15} />
                    Solo estaciones accesibles
                  </label>

                  <button
                    type="button"
                    onClick={() => executeTripPlan(origin, destination, requireAccessible)}
                    className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    Calcular Ruta
                  </button>
                </div>
              </div>

              {/* Viajes frecuentes de demostración en 1 toque */}
              <div className="flex flex-wrap gap-1.5">
                {PRESET_JOURNEYS.map((pj) => (
                  <button
                    key={pj.id}
                    type="button"
                    onClick={() => {
                      setOrigin(pj.origin);
                      setDestination(pj.destination);
                      void executeTripPlan(pj.origin, pj.destination, requireAccessible);
                    }}
                    className="civic-elevated cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  >
                    {pj.title}
                  </button>
                ))}
              </div>

              {nearestLiveVehicleInfo && (
                <button
                  type="button"
                  onClick={() => setFollowedVehicleId(nearestLiveVehicleInfo.v.vehicleId)}
                  className="civic-elevated flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs"
                  title="Toca para seguir esta unidad en vivo en 3D estilo DiDi"
                >
                  <span className="flex items-center gap-1.5">
                    <Crosshair size={15} style={{ color: 'var(--accent-eden)' }} />
                    <span>
                      <strong>
                        {
                          FLEET_VISUAL_KIND_LABELS[
                            resolveFleetVisualKind(
                              nearestLiveVehicleInfo.v.vehicleType,
                              nearestLiveVehicleInfo.v.mode,
                            )
                          ]
                        }
                      </strong>{' '}
                      más cercano: <strong>{nearestLiveVehicleInfo.v.routeCode}</strong> (
                      {nearestLiveVehicleInfo.v.economicNumber})
                    </span>
                  </span>
                  <span className="font-mono-tabular font-bold" style={{ color: 'var(--accent-eden)' }}>
                    a {formatDistanceMeters(nearestLiveVehicleInfo.distM)} · Seguir 3D
                  </span>
                </button>
              )}

              {/* Resultados de Alternativas de Transporte */}
              <div className="flex flex-col gap-2">
                {itineraries.length === 0 ? (
                  <div className="civic-elevated rounded-xl p-3 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    No se encontraron combinaciones directas o con 1 transbordo a menos de 2.8 km de los puntos seleccionados. Pruebe otro corredor o elija en el mapa.
                  </div>
                ) : (
                  itineraries.map((it) => {
                    const selected = it.id === selectedItineraryId;
                    return (
                      <div
                        key={it.id}
                        onClick={() => setSelectedItineraryId(it.id)}
                        className="civic-elevated cursor-pointer rounded-2xl p-3"
                        style={{
                          borderColor: selected ? 'var(--accent-eden)' : 'var(--border-subtle)',
                          borderWidth: selected ? '2px' : '1px',
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold">{it.summaryTitle}</span>
                          <span
                            className="rounded-md px-2 py-0.5 font-mono-tabular text-xs font-extrabold"
                            style={{
                              backgroundColor: 'var(--accent-eden-soft)',
                              color: 'var(--accent-eden)',
                            }}
                          >
                            {it.totalDurationMinutes} min · {formatMxn(it.totalFareMxn)}
                          </span>
                        </div>

                        <div className="mt-1 flex items-center gap-3 font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                          <span>Caminata total: {formatDistanceMeters(it.totalWalkMeters)}</span>
                          <span>
                            {it.transferCount === 0 ? 'Directo' : `${it.transferCount} transbordo`}
                          </span>
                          {it.accessible && <span>Accesible</span>}
                        </div>

                        {selected && (
                          <div className="mt-2.5 flex flex-col gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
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
                                      ? ` · Espera ~${leg.liveWaitMinutes}m (${leg.waitConfidence === 'LIVE_GPS' ? 'GPS en vivo' : 'frecuencia'})`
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

              {/* Historial reciente de búsquedas */}
              {tripHistory.length > 0 && (
                <div className="civic-elevated rounded-xl p-2.5 text-xs">
                  <div className="mb-1.5 font-bold">Búsquedas Recientes</div>
                  {tripHistory.slice(0, 3).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setOrigin(h.origin);
                        setDestination(h.destination);
                        void executeTripPlan(h.origin, h.destination, h.requireAccessible);
                      }}
                      className="block w-full cursor-pointer truncate border-0 bg-transparent py-1 text-left text-[11px] hover:underline"
                      style={{ color: 'var(--ink-secondary)' }}
                    >
                      {h.origin.label} -&gt; {h.destination.label} ({h.bestDurationMin} min)
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECCIÓN 2: CATÁLOGO DE LÍNEAS, SENTIDO, PARADAS, HORARIOS Y ALERTAS DE ARRIBO */}
          {tab === 'routes' && (
            <div className="flex flex-col gap-3">
              <div className="flex gap-1.5">
                <input
                  className="civic-elevated flex-1 rounded-xl px-3 py-2 text-xs"
                  placeholder="Buscar línea, destino, Mexibús, Toluca..."
                  value={routeQuery}
                  onChange={(e) => setRouteQuery(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setOnlyFavorites((f) => !f)}
                  className="civic-elevated flex cursor-pointer items-center gap-1 rounded-xl px-2.5 text-xs font-bold"
                  style={{
                    color: onlyFavorites ? 'var(--status-critical)' : 'var(--ink-secondary)',
                  }}
                >
                  <Heart size={15} weight={onlyFavorites ? 'fill' : 'regular'} />
                  Favs
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Filtrar región"
                  className="civic-elevated rounded-lg px-2 py-1.5 text-xs"
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                >
                  <option value="ALL">Todas las Regiones</option>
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
                    className="cursor-pointer rounded-lg text-xs font-bold"
                    style={{
                      backgroundColor:
                        directionId === 0 ? 'var(--accent-eden)' : 'var(--surface-elevated)',
                      color: directionId === 0 ? '#fff' : 'var(--ink-secondary)',
                    }}
                  >
                    Ida
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirectionId(1)}
                    className="cursor-pointer rounded-lg text-xs font-bold"
                    style={{
                      backgroundColor:
                        directionId === 1 ? 'var(--accent-eden)' : 'var(--surface-elevated)',
                      color: directionId === 1 ? '#fff' : 'var(--ink-secondary)',
                    }}
                  >
                    Vuelta
                  </button>
                </div>
              </div>

              {/* Tablero de llegadas en tiempo real para estación seleccionada */}
              {selectedStopId && selectedRoute && (
                <div
                  className="civic-elevated flex flex-col gap-2 rounded-2xl p-3"
                  style={{ borderColor: 'var(--accent-eden)', borderWidth: '2px' }}
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-extrabold">
                      Próximos Arribos ·{' '}
                      {selectedRoute.variants
                        .flatMap((v) => v.stops)
                        .find((s) => s.stopId === selectedStopId)?.name ?? selectedStopId}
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
                      className="civic-panel flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
                    >
                      {arrivalWatches.some(
                        (w) => w.stopId === selectedStopId && w.routeId === selectedRoute.id,
                      ) ? (
                        <>
                          <BellRinging size={14} weight="fill" style={{ color: 'var(--accent-eden)' }} />
                          Alerta Activa
                        </>
                      ) : (
                        <>
                          <Bell size={14} />
                          Avisarme (&lt;=3m)
                        </>
                      )}
                    </button>
                  </div>

                  {stopArrivals.map((arr) => (
                    <div
                      key={`${arr.vehicleId}-${arr.routeCode}`}
                      className="civic-panel flex items-center justify-between rounded-xl p-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className="rounded px-1.5 py-0.5 font-mono-tabular text-[11px] font-bold text-white"
                            style={{ backgroundColor: `#${arr.routeColorHex}` }}
                          >
                            {arr.routeCode}
                          </span>
                          <span className="font-bold">{arr.economicNumber}</span>
                        </div>
                        <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                          {OCCUPANCY_LABELS[arr.occupancyLevel].label} ·{' '}
                          {arr.confidence === 'HIGH_LIVE_TRAFFIC' ? 'GPS en vivo' : 'Frecuencia'}
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular">
                        <div className="text-sm font-extrabold" style={{ color: 'var(--accent-eden)' }}>
                          {formatEtaSeconds(arr.etaSeconds)}
                        </div>
                        {arr.remainingDistanceM > 0 && (
                          <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                            a {formatDistanceMeters(arr.remainingDistanceM)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {stopPromotions.length > 0 && (
                    <div className="rounded-xl border border-dashed p-2 text-[11px]" style={{ borderColor: 'var(--border-strong)' }}>
                      <div className="flex items-center gap-1 font-bold">
                        <Storefront size={13} style={{ color: 'var(--accent-eden)' }} />
                        Comercio Local Cercano: {stopPromotions[0]!.merchantName}
                      </div>
                      <div style={{ color: 'var(--ink-secondary)' }}>
                        {stopPromotions[0]!.offerTitle}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Lista de líneas y estaciones */}
              <div className="flex flex-col gap-2">
                {filteredRoutes.map((r) => {
                  const isSel = r.id === selectedRouteId;
                  const isFav = favoriteIds.includes(r.id);
                  const variant =
                    r.variants.find((v) => v.directionId === directionId) ?? r.variants[0]!;
                  return (
                    <div
                      key={r.id}
                      className="civic-elevated rounded-2xl p-3"
                      style={{
                        borderColor: isSel ? `#${r.colorHex}` : 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedItineraryId(null);
                            setSelectedRouteId(isSel ? null : r.id);
                          }}
                          className="flex flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left"
                        >
                          <span
                            className="rounded-md px-2 py-0.5 font-mono-tabular text-xs font-extrabold text-white"
                            style={{ backgroundColor: `#${r.colorHex}` }}
                          >
                            {r.code}
                          </span>
                          <span className="truncate text-xs font-extrabold" style={{ color: 'var(--ink-primary)' }}>
                            {r.shortName}
                          </span>
                        </button>

                        <span className="font-mono-tabular text-xs font-bold">
                          {formatMxn(r.fareMxn)}
                        </span>

                        <button
                          type="button"
                          onClick={() => toggleFavoriteRoute(r.id)}
                          aria-label="Marcar ruta favorita"
                          className="cursor-pointer border-0 bg-transparent p-1"
                          style={{ color: isFav ? 'var(--status-critical)' : 'var(--ink-muted)' }}
                        >
                          <Heart size={16} weight={isFav ? 'fill' : 'regular'} />
                        </button>
                      </div>

                      <div className="mt-1 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                        {TRANSIT_MODE_LABELS[r.mode]} · {variant.headsign}
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        Horario {r.operatingHours} · Frecuencia {r.frequencyPeakMin} min ·{' '}
                        {variant.stops.length} paradas
                      </div>

                      {isSel && (
                        <div className="mt-2 flex flex-wrap gap-1 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                          {variant.stops.map((s) => (
                            <button
                              key={s.stopId}
                              type="button"
                              onClick={() => void handleInspectStop(s.stopId, r.id)}
                              className="civic-panel flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold"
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

          {/* SECCIÓN 3: SEGURIDAD FÍSICA SOS, COMPARTIR VIAJE Y REPORTES TRUST & SAFETY */}
          {tab === 'safety' && (
            <div className="flex flex-col gap-3">
              {/* Botón SOS Prioritario */}
              <div
                className="civic-elevated flex flex-col gap-2 rounded-2xl p-3.5"
                style={{ borderColor: 'var(--status-critical)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold" style={{ color: 'var(--status-critical)' }}>
                    EMERGENCIA FÍSICA SOS PRIORITARIA
                  </span>
                  <a
                    href="tel:911"
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold text-white no-underline"
                    style={{ backgroundColor: 'var(--status-critical)' }}
                  >
                    <Phone size={14} weight="fill" />
                    Llamar 911
                  </a>
                </div>
                <p className="m-0 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                  Ingreso prioritario inmediato al Centro de Monitoreo sin exigir fotos, videos ni
                  inicio de sesión. Este botón no sustituye al 911 ni promete despacho policial automático.
                </p>
                <button
                  type="button"
                  onClick={handleTriggerPassengerSos}
                  className="cursor-pointer rounded-xl py-3 text-sm font-extrabold text-white"
                  style={{ backgroundColor: 'var(--status-critical)' }}
                >
                  ACTIVAR ALERTA SOS SILENCIOSA
                </button>
                {sosHistory[0] && (
                  <div className="font-mono-tabular text-[11px]">
                    Último acuse SOS: <strong>{sosHistory[0].folio}</strong> ({sosHistory[0].status})
                  </div>
                )}
              </div>

              {/* Compartir Viaje con Contacto de Confianza */}
              <div className="civic-elevated flex flex-col gap-2 rounded-2xl p-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                  <ShareNetwork size={16} style={{ color: 'var(--accent-eden)' }} />
                  Compartir Seguimiento de mi Viaje
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    className="civic-panel rounded-lg px-2.5 py-1.5 text-xs"
                    placeholder="Contacto de confianza"
                    value={shareContactName}
                    onChange={(e) => setShareContactName(e.target.value)}
                  />
                  <input
                    className="civic-panel rounded-lg px-2.5 py-1.5 text-xs"
                    placeholder="Mi destino"
                    value={shareDestName}
                    onChange={(e) => setShareDestName(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCreateSharedTrip}
                  className="cursor-pointer rounded-xl py-2 text-xs font-extrabold text-white"
                  style={{ backgroundColor: 'var(--accent-eden)' }}
                >
                  Generar Código de Viaje Compartido
                </button>

                {sharedTrips[0] && (
                  <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--accent-eden)' }}>
                    Código activo: <strong>{sharedTrips[0].shareToken}</strong> · Línea {sharedTrips[0].routeCode}
                  </div>
                )}

                <div className="mt-1 flex gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <input
                    className="civic-panel flex-1 rounded-lg px-2.5 py-1.5 font-mono-tabular text-xs"
                    placeholder="Consultar código TRK-..."
                    value={verifyShareTokenInput}
                    onChange={(e) => setVerifyShareTokenInput(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleVerifySharedTrip}
                    className="civic-panel cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  >
                    Verificar
                  </button>
                </div>
                {verifiedSharedTripInfo && (
                  <div className="rounded-lg p-2 text-xs" style={{ backgroundColor: 'var(--accent-eden-soft)' }}>
                    {verifiedSharedTripInfo}
                  </div>
                )}
              </div>

              {/* Calificación del Servicio y Reporte Ciudadano con Identidad Protegida */}
              <div className="civic-elevated flex flex-col gap-2 rounded-2xl p-3">
                <div className="text-xs font-extrabold">
                  Calificar Unidad o Reportar Irregularidad (Trust & Safety)
                </div>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setReportRating(st)}
                      className="cursor-pointer border-0 bg-transparent p-1"
                      style={{
                        color: st <= reportRating ? '#D97706' : 'var(--ink-muted)',
                      }}
                    >
                      <Star size={18} weight={st <= reportRating ? 'fill' : 'regular'} />
                    </button>
                  ))}
                  <span className="ml-1 text-xs font-semibold">{reportRating}/5</span>
                </div>

                <select
                  className="civic-panel rounded-lg px-2.5 py-2 text-xs"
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
                  className="civic-panel rounded-lg p-2 text-xs"
                  placeholder="Describa los hechos (su identidad jamás se revela al conductor)..."
                  value={reportDesc}
                  onChange={(e) => setReportDesc(e.target.value)}
                />

                <label className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={consentLocation}
                    onChange={(e) => setConsentLocation(e.target.checked)}
                  />
                  Autorizo corroboración contextual de horario y corredor
                </label>

                <button
                  type="button"
                  onClick={handleSubmitCitizenReport}
                  className="civic-panel cursor-pointer rounded-xl py-2 text-xs font-extrabold"
                >
                  Enviar Reporte con Folio Protegido
                </button>

                {/* Seguimiento de estado del reporte en los 6 estados */}
                <div className="mt-1 flex gap-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <input
                    className="civic-panel flex-1 rounded-lg px-2.5 py-1.5 font-mono-tabular text-xs"
                    placeholder="Consultar folio TS-..."
                    value={folioLookup}
                    onChange={(e) => setFolioLookup(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleLookupFolio}
                    className="civic-panel cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  >
                    Estado
                  </button>
                </div>

                {folioLookupResult && (
                  <div className="rounded-xl p-2 text-xs" style={{ backgroundColor: 'var(--surface-panel)' }}>
                    <div className="font-mono-tabular font-bold">
                      {folioLookupResult.folio} · Línea {folioLookupResult.routeCode}
                    </div>
                    <div className="mt-0.5" style={{ color: 'var(--accent-eden)' }}>
                      Estado actual:{' '}
                      <strong>
                        {TRUST_STATUS_STEPS.find((s) => s.status === folioLookupResult.status)
                          ?.label ?? folioLookupResult.status}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECCIÓN 4: BILLETERA DIGITAL MOVIMEX, PASE QR ED25519 Y CUENTA OPCIONAL */}
          {tab === 'wallet' && (
            <div className="flex flex-col gap-3">
              <div className="civic-elevated flex flex-col gap-2 rounded-2xl p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold" style={{ color: 'var(--ink-secondary)' }}>
                    Saldo Disponible Movimex Digital
                  </span>
                  <span className="font-mono-tabular text-xs font-semibold">
                    Cupo offline: {offlineTripsLeft}/3 viajes
                  </span>
                </div>
                <div className="font-mono-tabular text-2xl font-extrabold" style={{ color: 'var(--accent-eden)' }}>
                  {formatMinorMxn(walletBalanceMinor)}
                </div>

                <div className="flex gap-1.5 pt-1">
                  {[20, 50, 100].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmountPesos(amt)}
                      className="civic-panel flex-1 cursor-pointer rounded-lg py-1.5 font-mono-tabular text-xs font-bold"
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
                    className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    Recargar (Token PSP)
                  </button>
                </div>
                <div className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                  Cumplimiento PCI-DSS: Nunca almacenamos números de tarjeta ni CVV; toda recarga opera mediante tokens de proveedor certificado.
                </div>
              </div>

              {/* Emisor de Código QR Dinámico Firmado con Ed25519 */}
              <div className="civic-elevated flex flex-col items-center gap-2.5 rounded-2xl p-3.5">
                <div className="flex w-full items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-extrabold">
                    <QrCode size={17} style={{ color: 'var(--accent-eden)' }} />
                    Pase de Abordaje QR Ed25519
                  </span>
                  <button
                    type="button"
                    onClick={handleIssueDynamicQr}
                    className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold text-white"
                    style={{ backgroundColor: 'var(--accent-eden)' }}
                  >
                    Generar QR
                  </button>
                </div>

                {activeQrPass && encodedQr && (
                  <>
                    <div className="rounded-xl bg-white p-3">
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
                      Tope autorizado: {formatMinorMxn(activeQrPass.maxFareMinorMxn)} · Nonce único anti-replay
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(activeQrPass.qrPayload);
                        setBanner(
                          'Cadena EDENQR1 copiada. Péguela en el Validador de la App Conductor (:5174).',
                        );
                      }}
                      className="civic-panel flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold"
                    >
                      <Copy size={14} />
                      Copiar Cadena EDENQR1 para Validador (:5174)
                    </button>
                  </>
                )}
              </div>

              {/* Comprobantes recientes */}
              {walletTxs.length > 0 && (
                <div className="civic-elevated flex flex-col gap-1.5 rounded-2xl p-3 text-xs">
                  <div className="font-extrabold">Historial de Movimientos y Comprobantes</div>
                  {walletTxs.slice(0, 5).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between border-t pt-1.5"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div>
                        <div className="font-semibold">{tx.txType}</div>
                        <div className="font-mono-tabular text-[10px]" style={{ color: 'var(--ink-secondary)' }}>
                          {tx.id} · {tx.status}
                        </div>
                      </div>
                      <span className="font-mono-tabular font-bold">
                        {formatMinorMxn(tx.amountMinorMxn)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Registro ciudadano opcional */}
              <div className="civic-elevated flex flex-col gap-2 rounded-2xl p-3 text-xs">
                <div className="flex items-center gap-1.5 font-extrabold">
                  <UserCircle size={16} style={{ color: 'var(--accent-eden)' }} />
                  Perfil Ciudadano Opcional
                </div>
                {authSession ? (
                  <div className="flex items-center justify-between">
                    <span>
                      <CheckCircle size={14} className="mr-1 inline" style={{ color: 'var(--accent-eden)' }} />
                      Sesión activa: <strong>{authSession.user.fullName}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthSession(null);
                        saveAuthSession(null);
                      }}
                      className="civic-panel cursor-pointer rounded-lg px-2 py-1 text-[11px]"
                    >
                      Salir
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      className="civic-panel rounded-lg px-2.5 py-1.5 text-xs"
                      placeholder="Nombre o alias"
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        className="civic-panel rounded-lg px-2.5 py-1.5 text-xs"
                        placeholder="Usuario"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                      />
                      <input
                        type="password"
                        className="civic-panel rounded-lg px-2.5 py-1.5 text-xs"
                        placeholder="Contraseña (mín. 6)"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleRegisterOptionalCitizen}
                      className="civic-panel cursor-pointer rounded-xl py-2 text-xs font-bold"
                    >
                      Crear Cuenta Ciudadana Opcional
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* MAPA PÚBLICO INTERACTIVO CON LÍNEAS VIALES ESTILO GOOGLE MAPS Y UNIDADES TIPO DIDI */}
        <main className="relative flex-1 overflow-hidden">
          <CitizenMap
            theme={theme}
            lowDataMode={prefs.lowDataMode}
            routes={routes}
            selectedRouteId={selectedRouteId}
            directionId={directionId}
            selectedStopId={selectedStopId}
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
            }}
            onSelectStop={(sId, rId) => void handleInspectStop(sId, rId)}
            onSelectVehicle={(vId) => setFollowedVehicleId(vId)}
            onMapPickCoordinate={(lat, lon) => {
              if (mapClickMode === 'SET_ORIGIN') {
                const nextOrig: GeoPointSelection = {
                  label: `Punto en Mapa (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
                  latitude: lat,
                  longitude: lon,
                  source: 'MAP_PIN',
                };
                setOrigin(nextOrig);
                setMapClickMode('NONE');
                void executeTripPlan(nextOrig, destination, requireAccessible);
              } else if (mapClickMode === 'SET_DESTINATION') {
                const nextDest: GeoPointSelection = {
                  label: `Destino en Mapa (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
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

          {/* Selector flotante superior por tipo de unidad Edomex + Perspectiva 3D tipo DiDi */}
          <div className="civic-panel absolute top-3 left-3 right-3 z-10 flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs">
            {(
              [
                { id: 'ALL', label: 'Todos' },
                { id: 'MEXIBUS', label: 'Mexibús' },
                { id: 'CAMION', label: 'Camiones' },
                { id: 'MICROBUS', label: 'Microbuses' },
                { id: 'COMBI', label: 'Combis' },
              ] as const
            ).map((item) => {
              const active = fleetKindFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFleetKindFilter(item.id)}
                  className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold"
                  style={{
                    backgroundColor: active ? 'var(--accent-eden)' : 'var(--surface-elevated)',
                    color: active ? '#FFFFFF' : 'var(--ink-secondary)',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPitch3d((p) => !p)}
              className="civic-elevated cursor-pointer rounded-lg px-2 py-1 font-mono-tabular text-[11px] font-bold"
              style={{
                color: pitch3d ? 'var(--accent-eden)' : 'var(--ink-secondary)',
              }}
            >
              {pitch3d ? 'Vista 3D' : 'Vista 2D'}
            </button>
          </div>

          {/* Tarjeta flotante de seguimiento en tiempo real estilo DiDi cuando se toca una unidad */}
          {followedVehicle && (
            <div className="civic-panel absolute top-24 left-3 z-10 flex max-w-xs items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-xs">
              <div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="rounded px-1.5 py-0.5 font-mono-tabular text-[11px] font-extrabold text-white"
                    style={{ backgroundColor: `#${followedVehicle.routeColorHex}` }}
                  >
                    {followedVehicle.routeCode}
                  </span>
                  <span className="font-extrabold">
                    {
                      FLEET_VISUAL_KIND_LABELS[
                        resolveFleetVisualKind(followedVehicle.vehicleType, followedVehicle.mode)
                      ]
                    }{' '}
                    {followedVehicle.economicNumber}
                  </span>
                </div>
                <div className="mt-0.5 font-mono-tabular text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  {Math.round(followedVehicle.speedKmh)} km/h ·{' '}
                  {followedVehicle.nextStopName
                    ? `Próx: ${followedVehicle.nextStopName}`
                    : followedVehicle.headsign}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFollowedVehicleId(null)}
                className="civic-elevated cursor-pointer rounded-lg px-2 py-1 text-[11px] font-bold"
              >
                Soltar
              </button>
            </div>
          )}

          <div className="civic-panel absolute bottom-3 left-3 right-16 z-10 flex w-fit max-w-[calc(100%-5rem)] flex-wrap items-center gap-3 rounded-xl px-3 py-1.5 text-xs">
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#0B6E5F' }} />
              Origen / Unidad en vivo
            </span>
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#DC2626' }} />
              Destino
            </span>
            <span style={{ color: 'var(--ink-secondary)' }}>
              Toque cualquier estación para ver tiempos de arribo
            </span>
          </div>
        </main>
      </div>
    </div>
  );
}
