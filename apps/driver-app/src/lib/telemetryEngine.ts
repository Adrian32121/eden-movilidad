import type {
  CompactTelemetryBatch,
  CompactTelemetryTuple,
  MotionState,
  RouteStopEntry,
  RouteVariant,
  StopEtaPrediction,
  TelemetryBatchRequest,
  TelemetryPointInput,
  TelemetrySourceMode,
  TransitRoute,
} from '@eden/contracts';
import {
  computeUpcomingStopEtas,
  haversineMeters,
  minAngularDeltaDeg,
  snapPointToPolyline,
  validateKinematics,
} from '@eden/geo-engine';

const OUTBOX_STORAGE_KEY = 'eden.driver.telemetryOutbox.v1';
const CLIENT_SEQ_STORAGE_KEY = 'eden.driver.clientSeq.v1';
const BANDWIDTH_STATS_KEY = 'eden.driver.bandwidthStats.v1';
const SHIFT_HISTORY_KEY = 'eden.driver.shiftHistory.v1';
const FARE_OUTBOX_KEY = 'eden.driver.fareOutbox.v1';
const USED_FARE_NONCES_KEY = 'eden.driver.usedFareNonces.v1';
const DEVICE_ID_KEY = 'eden.driver.deviceId.v1';

export interface StoredOutboxRecord {
  shiftId: string;
  vehicleId: string;
  point: TelemetryPointInput;
  enqueuedAtMs: number;
  retryCount: number;
}

export interface BandwidthSavingsStats {
  totalPointsSent: number;
  compactBytesSent: number;
  verboseEquivalentBytes: number;
  savedBytes: number;
  savedPercentage: number;
  batchesAcked: number;
}

export interface ShiftHistorySummary {
  shiftId: string;
  routeCode: string;
  routeShortName: string;
  headsign: string;
  vehicleEconomic: string;
  operatorName: string;
  startedAt: string;
  endedAt: string;
  pointsSent: number;
  kbSaved: number;
  offRouteEvents: number;
}

export interface PendingOfflineFareRecord {
  idempotencyKey: string;
  mediaType: 'QR_DYNAMIC' | 'NFC_CARD';
  qrPayloadOrCardUid: string;
  routeId: string;
  routeCode: string;
  vehicleId: string;
  shiftId?: string;
  fareMinorMxn: number;
  capturedAt: string;
}

export interface LocalCabinGuidance {
  snappedLat: number;
  snappedLon: number;
  offRouteDistanceM: number;
  isOutsideBufferInstant: boolean;
  isConfirmedOffRoute: boolean;
  consecutiveOffRouteCount: number;
  distanceAlongRouteM: number;
  progressRatio: number;
  nextStop: RouteStopEntry | null;
  distanceToNextStopM: number | null;
  etaNextStopSeconds: number | null;
  upcomingPredictions: StopEtaPrediction[];
  isNearOfficialStop: boolean;
  kinematicValid: boolean;
  kinematicNote?: string;
}

export interface MotionProfileConfig {
  state: MotionState;
  sampleIntervalMs: number;
  flushIntervalMs: number;
  label: string;
  powerDetail: string;
}

export function getOrCreateCabinDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    const created = `CABIN-EDOMEX-${suffix}`;
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return 'CABIN-EDOMEX-PRIMARY';
  }
}

export function nextMonotonicClientSeq(): number {
  try {
    const raw = localStorage.getItem(CLIENT_SEQ_STORAGE_KEY);
    const prev = raw ? Number.parseInt(raw, 10) : 0;
    const next = Number.isFinite(prev) && prev >= 0 ? prev + 1 : 1;
    localStorage.setItem(CLIENT_SEQ_STORAGE_KEY, String(next));
    return next;
  } catch {
    return Math.floor(Date.now() / 1000);
  }
}

export function loadTelemetryOutbox(): StoredOutboxRecord[] {
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredOutboxRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveTelemetryOutbox(records: StoredOutboxRecord[]): void {
  try {
    // Tope defensivo de 5,000 registros en localStorage web (~2.5 MB; en Expo SQLite WAL >100,000)
    const bounded = records.length > 5000 ? records.slice(records.length - 5000) : records;
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // En caso de cuota llena en navegador restringido, conserva la mitad más reciente
    try {
      const trimmed = records.slice(Math.floor(records.length / 2));
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Silencioso
    }
  }
}

export function appendPointToDiskOutbox(
  shiftId: string,
  vehicleId: string,
  point: TelemetryPointInput,
): StoredOutboxRecord[] {
  const current = loadTelemetryOutbox();
  const updated: StoredOutboxRecord[] = [
    ...current,
    {
      shiftId,
      vehicleId,
      point,
      enqueuedAtMs: Date.now(),
      retryCount: 0,
    },
  ];
  saveTelemetryOutbox(updated);
  return updated;
}

export function purgeAckedFromOutbox(
  shiftId: string,
  ackedClientSeqSet: ReadonlySet<number>,
): StoredOutboxRecord[] {
  const current = loadTelemetryOutbox();
  const remaining = current.filter(
    (rec) => !(rec.shiftId === shiftId && ackedClientSeqSet.has(rec.point.clientSeq)),
  );
  saveTelemetryOutbox(remaining);
  return remaining;
}

export function loadBandwidthStats(): BandwidthSavingsStats {
  const fallback: BandwidthSavingsStats = {
    totalPointsSent: 0,
    compactBytesSent: 0,
    verboseEquivalentBytes: 0,
    savedBytes: 0,
    savedPercentage: 72.4,
    batchesAcked: 0,
  };
  try {
    const raw = localStorage.getItem(BANDWIDTH_STATS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BandwidthSavingsStats>;
    return {
      totalPointsSent: parsed.totalPointsSent ?? 0,
      compactBytesSent: parsed.compactBytesSent ?? 0,
      verboseEquivalentBytes: parsed.verboseEquivalentBytes ?? 0,
      savedBytes: parsed.savedBytes ?? 0,
      savedPercentage: parsed.savedPercentage ?? 72.4,
      batchesAcked: parsed.batchesAcked ?? 0,
    };
  } catch {
    return fallback;
  }
}

export function recordBandwidthMeasurement(params: {
  pointsCount: number;
  actualSentBytes: number;
  verboseEquivalentBytes: number;
}): BandwidthSavingsStats {
  const prev = loadBandwidthStats();
  const totalPointsSent = prev.totalPointsSent + params.pointsCount;
  const compactBytesSent = prev.compactBytesSent + params.actualSentBytes;
  const verboseEquivalentBytes = prev.verboseEquivalentBytes + params.verboseEquivalentBytes;
  const savedBytes = Math.max(0, verboseEquivalentBytes - compactBytesSent);
  const savedPercentage =
    verboseEquivalentBytes > 0
      ? Math.round((savedBytes / verboseEquivalentBytes) * 1000) / 10
      : 72.4;

  const updated: BandwidthSavingsStats = {
    totalPointsSent,
    compactBytesSent,
    verboseEquivalentBytes,
    savedBytes,
    savedPercentage,
    batchesAcked: prev.batchesAcked + 1,
  };
  try {
    localStorage.setItem(BANDWIDTH_STATS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage error
  }
  return updated;
}

export function buildTelemetryPayloads(params: {
  shiftId: string;
  vehicleId: string;
  deviceId: string;
  records: StoredOutboxRecord[];
  queueDepthRemaining: number;
}): {
  idempotencyKey: string;
  compactBatch: CompactTelemetryBatch;
  verboseBatch: TelemetryBatchRequest;
  compactByteSize: number;
  verboseByteSize: number;
} {
  const points = params.records.map((r) => r.point);
  const firstSeq = points[0]?.clientSeq ?? 0;
  const lastSeq = points[points.length - 1]?.clientSeq ?? 0;
  const idempotencyKey = `tel-${params.shiftId}-${firstSeq}-${lastSeq}`;

  const firstTsSec = Math.max(
    1,
    Math.floor(new Date(points[0]?.deviceTimestamp ?? new Date().toISOString()).getTime() / 1000),
  );

  const tuples: CompactTelemetryTuple[] = points.map((p) => {
    const pointSec = Math.floor(new Date(p.deviceTimestamp).getTime() / 1000);
    const tsOffsetSec = pointSec - firstTsSec;
    const latE6 = Math.round(p.latitude * 1_000_000);
    const lonE6 = Math.round(p.longitude * 1_000_000);
    const speedDeciKmh = Math.max(0, Math.round(p.speedKmh * 10));
    const headingDeg = Math.min(360, Math.max(0, Math.round(p.headingDeg)));
    const accuracyM = Math.max(0, Math.round(p.accuracyM));
    const batteryPct = Math.min(100, Math.max(0, Math.round(p.batteryLevel * 100)));
    const flagsBitmask =
      (p.isCharging ? 1 : 0) |
      (p.wasBufferedOffline ? 2 : 0) |
      (p.isMockLocation ? 4 : 0) |
      (p.sourceMode === 'CONTROLLED_ROUTE_TEST' ? 8 : 0);

    return [
      p.clientSeq,
      tsOffsetSec,
      latE6,
      lonE6,
      speedDeciKmh,
      headingDeg,
      accuracyM,
      batteryPct,
      flagsBitmask,
    ];
  });

  const compactBatch: CompactTelemetryBatch = {
    k: idempotencyKey,
    s: params.shiftId,
    v: params.vehicleId,
    d: params.deviceId,
    t0: firstTsSec,
    q: params.queueDepthRemaining,
    p: tuples,
  };

  const verboseBatch: TelemetryBatchRequest = {
    idempotencyKey,
    shiftId: params.shiftId,
    vehicleId: params.vehicleId,
    device: {
      deviceId: params.deviceId,
      platform: 'WEB_CABIN',
      appVersion: '1.0.0',
      queueDepthRemaining: params.queueDepthRemaining,
    },
    points,
  };

  const encoder = new TextEncoder();
  const compactByteSize = encoder.encode(JSON.stringify(compactBatch)).length;
  const verboseByteSize = encoder.encode(JSON.stringify(verboseBatch)).length;

  return {
    idempotencyKey,
    compactBatch,
    verboseBatch,
    compactByteSize,
    verboseByteSize,
  };
}

export function evaluateMotionProfile(params: {
  lat: number;
  lon: number;
  speedKmh: number;
  headingDeg: number;
  prevHeadingDeg: number | null;
  stationaryDurationSec: number;
  stops: readonly RouteStopEntry[];
}): MotionProfileConfig {
  const nearestStopDistanceM = params.stops.reduce((best, stop) => {
    const dist = haversineMeters(params.lat, params.lon, stop.latitude, stop.longitude);
    return dist < best ? dist : best;
  }, Number.POSITIVE_INFINITY);

  const angularDelta =
    params.prevHeadingDeg !== null
      ? minAngularDeltaDeg(params.prevHeadingDeg, params.headingDeg)
      : 0;

  if (params.speedKmh < 2.5 && params.stationaryDurationSec >= 10) {
    return {
      state: 'STATIONARY_DWELL',
      sampleIntervalMs: 8000,
      flushIntervalMs: 16000,
      label: 'STATIONARY_DWELL',
      powerDetail: 'Reposo en parada/detención · Latido reducido (-70% batería)',
    };
  }

  if (nearestStopDistanceM < 150 || (params.speedKmh >= 4 && angularDelta > 15)) {
    return {
      state: 'APPROACH_OR_TURN',
      sampleIntervalMs: 2200,
      flushIntervalMs: 4400,
      label: 'APPROACH_OR_TURN',
      powerDetail:
        nearestStopDistanceM < 150
          ? `Aproximación a parada (${Math.round(nearestStopDistanceM)} m) · Muestreo 2.2 s`
          : `Giro vial detectado (${Math.round(angularDelta)}°) · Muestreo 2.2 s`,
    };
  }

  return {
    state: 'CRUISE',
    sampleIntervalMs: 4000,
    flushIntervalMs: 8000,
    label: 'CRUISE',
    powerDetail: 'Crucero continuo · Lote agrupado (-50% encendido radio celular)',
  };
}

export function computeLocalCabinGuidance(params: {
  lat: number;
  lon: number;
  speedKmh: number;
  accuracyM: number;
  route: TransitRoute;
  variant: RouteVariant;
  prevOffRouteCount: number;
  prevPoint?: {
    latitude: number;
    longitude: number;
    timestampMs: number;
    speedKmh: number;
  };
  previousEtasByStopId?: ReadonlyMap<string, { etaSeconds: number; emittedAtMs: number }>;
}): LocalCabinGuidance {
  const nowMs = Date.now();
  const snap = snapPointToPolyline(params.lat, params.lon, params.variant.coordinates);

  const isOutsideBufferInstant =
    params.accuracyM <= 45 && snap.perpendicularDistanceM > params.route.corridorBufferM;

  // Histéresis anti-falsos positivos: exige 3 lecturas consecutivas fuera del buffer
  const consecutiveOffRouteCount = isOutsideBufferInstant
    ? params.prevOffRouteCount + 1
    : 0;
  const isConfirmedOffRoute = consecutiveOffRouteCount >= 3;

  const historicalCorridorSpeedKmh =
    params.route.mode === 'RUTA_INTERMUNICIPAL'
      ? 45
      : params.route.mode === 'BRT_MEXIBUS'
        ? 26
        : 22;

  const upcomingPredictions = computeUpcomingStopEtas({
    vehicleDistanceAlongRouteM: snap.distanceAlongRouteM,
    observedSpeedKmh: params.speedKmh,
    historicalCorridorSpeedKmh,
    stops: params.variant.stops,
    nowMs,
    previousEtasByStopId: params.previousEtasByStopId,
  });

  const firstPrediction = upcomingPredictions[0] ?? null;
  const nextStop = firstPrediction
    ? (params.variant.stops.find((s) => s.stopId === firstPrediction.stopId) ?? null)
    : (params.variant.stops[params.variant.stops.length - 1] ?? null);

  const isNearOfficialStop = params.variant.stops.some(
    (s) => haversineMeters(params.lat, params.lon, s.latitude, s.longitude) <= 85,
  );

  const kin = validateKinematics({
    prev: params.prevPoint,
    curr: {
      latitude: params.lat,
      longitude: params.lon,
      timestampMs: nowMs,
      speedKmh: params.speedKmh,
      accuracyM: params.accuracyM,
      isMockLocation: false,
    },
  });

  return {
    snappedLat: snap.snappedLat,
    snappedLon: snap.snappedLon,
    offRouteDistanceM: snap.perpendicularDistanceM,
    isOutsideBufferInstant,
    isConfirmedOffRoute,
    consecutiveOffRouteCount,
    distanceAlongRouteM: snap.distanceAlongRouteM,
    progressRatio: snap.progressRatio,
    nextStop,
    distanceToNextStopM: firstPrediction ? firstPrediction.remainingDistanceM : null,
    etaNextStopSeconds: firstPrediction ? firstPrediction.etaSeconds : null,
    upcomingPredictions,
    isNearOfficialStop,
    kinematicValid: kin.valid,
    kinematicNote: kin.detail,
  };
}

export function createTelemetryPoint(params: {
  latitude: number;
  longitude: number;
  accuracyM: number;
  speedKmh: number;
  headingDeg: number;
  batteryLevel: number;
  isCharging: boolean;
  motionState: MotionState;
  wasBufferedOffline: boolean;
  sourceMode: TelemetrySourceMode;
}): TelemetryPointInput {
  const clientSeq = nextMonotonicClientSeq();
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return {
    clientSeq,
    pointId: `pt-${Date.now()}-${clientSeq}-${randomSuffix}`,
    deviceTimestamp: new Date().toISOString(),
    latitude: Number(params.latitude.toFixed(6)),
    longitude: Number(params.longitude.toFixed(6)),
    accuracyM: Math.round(params.accuracyM * 10) / 10,
    speedKmh: Math.round(params.speedKmh * 10) / 10,
    headingDeg: Math.round(((params.headingDeg % 360) + 360) % 360),
    batteryLevel: Math.min(1, Math.max(0, Number(params.batteryLevel.toFixed(2)))),
    isCharging: params.isCharging,
    isMockLocation: false,
    motionState: params.motionState,
    wasBufferedOffline: params.wasBufferedOffline,
    sourceMode: params.sourceMode,
  };
}

export function loadShiftHistory(): ShiftHistorySummary[] {
  try {
    const raw = localStorage.getItem(SHIFT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ShiftHistorySummary[]) : [];
  } catch {
    return [];
  }
}

export function appendShiftHistory(entry: ShiftHistorySummary): ShiftHistorySummary[] {
  const prev = loadShiftHistory();
  const updated = [entry, ...prev].slice(0, 25);
  try {
    localStorage.setItem(SHIFT_HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage error
  }
  return updated;
}

export function loadPendingOfflineFares(): PendingOfflineFareRecord[] {
  try {
    const raw = localStorage.getItem(FARE_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PendingOfflineFareRecord[]) : [];
  } catch {
    return [];
  }
}

export function savePendingOfflineFares(records: PendingOfflineFareRecord[]): void {
  try {
    localStorage.setItem(FARE_OUTBOX_KEY, JSON.stringify(records.slice(0, 200)));
  } catch {
    // Ignore storage error
  }
}

export function isOfflineFareNonceUsed(nonceOrToken: string): boolean {
  try {
    const raw = localStorage.getItem(USED_FARE_NONCES_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as string[];
    return Array.isArray(list) && list.includes(nonceOrToken);
  } catch {
    return false;
  }
}

export function markOfflineFareNonceUsed(nonceOrToken: string): void {
  try {
    const raw = localStorage.getItem(USED_FARE_NONCES_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    const updated = [nonceOrToken, ...(Array.isArray(list) ? list : [])].slice(0, 300);
    localStorage.setItem(USED_FARE_NONCES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore
  }
}
