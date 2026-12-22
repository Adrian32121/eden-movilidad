import type {
  SharedTripSession,
  SosEmergencyRecord,
  TransitRoute,
  TrustSafetyCase,
} from '@eden/contracts';
import { EDOMEX_ROUTES_CATALOG } from '@eden/edomex-catalog';
import type {
  ArrivalWatchRule,
  CitizenAuthSession,
  CitizenPreferences,
  CivicThemeMode,
  TripSearchHistoryEntry,
  WalletOverview,
} from '../types/citizen.ts';

const KEYS = {
  THEME: 'eden_citizen_theme_v1',
  PREFS: 'eden_citizen_prefs_v1',
  ROUTES_CACHE: 'eden_citizen_routes_cache_osrm_v2',
  FAVORITE_ROUTES: 'eden_citizen_fav_routes_v1',
  TRIP_HISTORY: 'eden_citizen_trip_history_v1',
  ARRIVAL_WATCHES: 'eden_citizen_arrival_watches_v1',
  WALLET_CACHE: 'eden_citizen_wallet_v1',
  WALLET_ID: 'eden_citizen_wallet_id_v1',
  DEVICE_FINGERPRINT: 'eden_citizen_device_ref_v1',
  AUTH_SESSION: 'eden_citizen_auth_v1',
  SOS_RECORDS: 'eden_citizen_sos_records_v1',
  SHARED_TRIPS: 'eden_citizen_shared_trips_v1',
  TRUST_CASES: 'eden_citizen_trust_cases_v1',
  DISMISSED_PROMOS: 'eden_citizen_dismissed_promos_v1',
} as const;

export interface CachedRoutesEnvelope {
  savedAt: string;
  source: 'LIVE_API' | 'BUNDLED_CATALOG';
  routes: TransitRoute[];
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Si la cuota de localStorage está llena, degradar silenciosamente sin bloquear al ciudadano
  }
}

export const DEFAULT_PREFERENCES: CitizenPreferences = {
  passengerAlias: 'Pasajero Edomex',
  trustedContactName: '',
  trustedContactPhone: '',
  defaultRegion: 'ALL',
  requireAccessibleDefault: false,
  lowDataMode: false,
  schematicOnlyInLowData: false,
  arrivalSoundEnabled: true,
  themePreference: 'night',
  fontScale: 'normal',
  reducedMotion: false,
  travelPriority: 'fastest',
  alertMinutesBefore: 3,
  voiceAnnouncements: false,
  showLiveUnitsOnMap: true,
  silentEmergencyMode: true,
  homePlace: null,
  workPlace: null,
  schoolPlace: null,
};

export function loadThemeMode(): CivicThemeMode {
  try {
    const raw = window.localStorage.getItem(KEYS.THEME);
    if (raw === 'night' || raw === 'solar') return raw;
  } catch {
    // ignore
  }
  return 'night';
}

export function saveThemeMode(mode: CivicThemeMode): void {
  try {
    window.localStorage.setItem(KEYS.THEME, mode);
  } catch {
    // ignore
  }
}

export function loadPreferences(): CitizenPreferences {
  const stored = safeReadJson<Partial<CitizenPreferences>>(KEYS.PREFS, {});
  return { ...DEFAULT_PREFERENCES, ...stored };
}

export function savePreferences(prefs: CitizenPreferences): void {
  safeWriteJson(KEYS.PREFS, prefs);
}

export function loadCachedRoutes(): CachedRoutesEnvelope {
  const cached = safeReadJson<CachedRoutesEnvelope | null>(KEYS.ROUTES_CACHE, null);
  if (cached && Array.isArray(cached.routes) && cached.routes.length > 0) {
    return cached;
  }
  const initial: CachedRoutesEnvelope = {
    savedAt: new Date().toISOString(),
    source: 'BUNDLED_CATALOG',
    routes: EDOMEX_ROUTES_CATALOG,
  };
  safeWriteJson(KEYS.ROUTES_CACHE, initial);
  return initial;
}

export function saveCachedRoutes(routes: TransitRoute[], source: 'LIVE_API' | 'BUNDLED_CATALOG'): CachedRoutesEnvelope {
  const envelope: CachedRoutesEnvelope = {
    savedAt: new Date().toISOString(),
    source,
    routes,
  };
  safeWriteJson(KEYS.ROUTES_CACHE, envelope);
  return envelope;
}

export function loadFavoriteRouteIds(): string[] {
  return safeReadJson<string[]>(KEYS.FAVORITE_ROUTES, ['route-mxb-l1', 'route-tol-01']);
}

export function saveFavoriteRouteIds(ids: string[]): void {
  safeWriteJson(KEYS.FAVORITE_ROUTES, Array.from(new Set(ids)));
}

export function loadTripSearchHistory(): TripSearchHistoryEntry[] {
  return safeReadJson<TripSearchHistoryEntry[]>(KEYS.TRIP_HISTORY, []);
}

export function pushTripSearchHistory(entry: TripSearchHistoryEntry): TripSearchHistoryEntry[] {
  const existing = loadTripSearchHistory();
  const deduped = existing.filter(
    (item) =>
      !(
        Math.abs(item.origin.latitude - entry.origin.latitude) < 0.0005 &&
        Math.abs(item.origin.longitude - entry.origin.longitude) < 0.0005 &&
        Math.abs(item.destination.latitude - entry.destination.latitude) < 0.0005 &&
        Math.abs(item.destination.longitude - entry.destination.longitude) < 0.0005 &&
        item.requireAccessible === entry.requireAccessible
      ),
  );
  const next = [entry, ...deduped].slice(0, 12);
  safeWriteJson(KEYS.TRIP_HISTORY, next);
  return next;
}

export function clearTripSearchHistory(): void {
  safeWriteJson(KEYS.TRIP_HISTORY, []);
}

export function loadArrivalWatches(): ArrivalWatchRule[] {
  return safeReadJson<ArrivalWatchRule[]>(KEYS.ARRIVAL_WATCHES, []);
}

export function saveArrivalWatches(rules: ArrivalWatchRule[]): void {
  safeWriteJson(KEYS.ARRIVAL_WATCHES, rules);
}

export function getOrCreateAnonymousWalletId(): string {
  try {
    const existing = window.localStorage.getItem(KEYS.WALLET_ID);
    if (existing && existing.length >= 8) return existing;
    const randomPart = Array.from(crypto.getRandomValues(new Uint8Array(6)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const created = `wal-edomex-${randomPart}`;
    window.localStorage.setItem(KEYS.WALLET_ID, created);
    return created;
  } catch {
    return 'wal-edomex-local01';
  }
}

export function getOrCreateAnonDeviceRef(): string {
  try {
    const existing = window.localStorage.getItem(KEYS.DEVICE_FINGERPRINT);
    if (existing && existing.length >= 8) return existing;
    const randomPart = Array.from(crypto.getRandomValues(new Uint8Array(8)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const created = `cit-anon-${randomPart}`;
    window.localStorage.setItem(KEYS.DEVICE_FINGERPRINT, created);
    return created;
  } catch {
    return 'cit-anon-fallback';
  }
}

export function loadCachedWallet(): WalletOverview {
  const walletId = getOrCreateAnonymousWalletId();
  const fallback: WalletOverview = {
    walletId,
    holderAlias: 'Billetera Ciudadana Anónima',
    balanceMinorMxn: 4500, // $45.00 MXN saldo inicial demostrativo si no hay API conectada
    currency: 'MXN',
    offlineAllowanceRemainingTrips: 3,
    offlineMaxFareMinorMxn: 2000,
    updatedAt: new Date().toISOString(),
    transactions: [],
    activePass: null,
  };
  const stored = safeReadJson<WalletOverview | null>(KEYS.WALLET_CACHE, null);
  if (!stored) return fallback;
  return { ...fallback, ...stored, walletId: stored.walletId || walletId };
}

export function saveCachedWallet(wallet: WalletOverview): void {
  safeWriteJson(KEYS.WALLET_CACHE, wallet);
}

export function loadAuthSession(): CitizenAuthSession | null {
  return safeReadJson<CitizenAuthSession | null>(KEYS.AUTH_SESSION, null);
}

export function saveAuthSession(session: CitizenAuthSession | null): void {
  if (!session) {
    try {
      window.localStorage.removeItem(KEYS.AUTH_SESSION);
    } catch {
      // ignore
    }
    return;
  }
  safeWriteJson(KEYS.AUTH_SESSION, session);
}

export function loadSosRecords(): SosEmergencyRecord[] {
  return safeReadJson<SosEmergencyRecord[]>(KEYS.SOS_RECORDS, []);
}

export function prependSosRecord(record: SosEmergencyRecord): SosEmergencyRecord[] {
  const existing = loadSosRecords().filter((r) => r.folio !== record.folio);
  const next = [record, ...existing].slice(0, 10);
  safeWriteJson(KEYS.SOS_RECORDS, next);
  return next;
}

export function loadSharedTrips(): SharedTripSession[] {
  return safeReadJson<SharedTripSession[]>(KEYS.SHARED_TRIPS, []);
}

export function upsertSharedTrip(session: SharedTripSession): SharedTripSession[] {
  const existing = loadSharedTrips().filter((s) => s.shareToken !== session.shareToken);
  const next = [session, ...existing].slice(0, 10);
  safeWriteJson(KEYS.SHARED_TRIPS, next);
  return next;
}

export function loadTrustCases(): TrustSafetyCase[] {
  return safeReadJson<TrustSafetyCase[]>(KEYS.TRUST_CASES, []);
}

export function upsertTrustCase(trustCase: TrustSafetyCase): TrustSafetyCase[] {
  const existing = loadTrustCases().filter((c) => c.folio !== trustCase.folio);
  const next = [trustCase, ...existing].slice(0, 15);
  safeWriteJson(KEYS.TRUST_CASES, next);
  return next;
}

export function loadDismissedPromoIds(): string[] {
  return safeReadJson<string[]>(KEYS.DISMISSED_PROMOS, []);
}

export function dismissPromoId(id: string): string[] {
  const next = Array.from(new Set([...loadDismissedPromoIds(), id]));
  safeWriteJson(KEYS.DISMISSED_PROMOS, next);
  return next;
}
