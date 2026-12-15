import type {
  AuthenticatedUser,
  DynamicTransitPassQr,
  EdomexRegionCode,
  LedgerTransactionEntry,
  RouteStopEntry,
  SharedTripSession,
  SosEmergencyRecord,
  TrustSafetyCase,
} from '@eden/contracts';

export type CivicThemeMode = 'solar' | 'night';

export type CitizenTabId = 'planner' | 'routes' | 'safety' | 'wallet';

export type MapClickMode = 'NONE' | 'SET_ORIGIN' | 'SET_DESTINATION' | 'NEARBY_STOPS';

export interface GeoPointSelection {
  label: string;
  sublabel?: string;
  latitude: number;
  longitude: number;
  source: 'STATION' | 'MUNICIPALITY' | 'GPS' | 'MAP_PIN';
  stopId?: string;
  municipalitySlug?: string;
}

export interface PlaceOption {
  id: string;
  label: string;
  sublabel: string;
  latitude: number;
  longitude: number;
  kind: 'STATION' | 'MUNICIPALITY';
  regionCode: EdomexRegionCode;
  routeCode?: string;
  routeColorHex?: string;
  wheelchairAccessible?: boolean;
}

export interface TripSearchHistoryEntry {
  id: string;
  origin: GeoPointSelection;
  destination: GeoPointSelection;
  requireAccessible: boolean;
  searchedAt: string;
  bestDurationMin?: number;
  bestFareMxn?: number;
}

export interface ArrivalWatchRule {
  id: string;
  stopId: string;
  stopName: string;
  routeId: string;
  routeCode: string;
  routeShortName: string;
  routeColorHex: string;
  thresholdSeconds: number; // default 180 (<= 3 min)
  soundEnabled: boolean;
  createdAt: string;
  lastTriggeredAt?: string;
}

export interface TriggeredArrivalAlert {
  watchId: string;
  stopName: string;
  routeShortName: string;
  routeColorHex: string;
  economicNumber: string;
  etaSeconds: number;
  remainingDistanceM: number;
  triggeredAt: string;
}

export interface CitizenPreferences {
  passengerAlias: string;
  trustedContactName: string;
  trustedContactPhone: string;
  defaultRegion: EdomexRegionCode | 'ALL';
  requireAccessibleDefault: boolean;
  lowDataMode: boolean;
  schematicOnlyInLowData: boolean;
  arrivalSoundEnabled: boolean;
}

export interface WalletOverview {
  walletId: string;
  holderAlias: string;
  balanceMinorMxn: number; // entero en centavos MXN
  currency: 'MXN';
  offlineAllowanceRemainingTrips: number;
  offlineMaxFareMinorMxn: number;
  updatedAt: string;
  transactions: LedgerTransactionEntry[];
  activePass: DynamicTransitPassQr | null;
}

export interface CitizenAuthSession {
  accessToken: string;
  user: AuthenticatedUser;
  signedInAt: string;
}

export interface NearbyStopMatch {
  stop: RouteStopEntry;
  routeId: string;
  routeCode: string;
  routeShortName: string;
  routeColorHex: string;
  directionId: 0 | 1;
  headsign: string;
  distanceMeters: number;
}

export interface StoredSafetyContext {
  sosRecords: SosEmergencyRecord[];
  sharedTrips: SharedTripSession[];
  trustCases: TrustSafetyCase[];
}
