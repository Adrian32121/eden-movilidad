export type MobileMotionState = 'APPROACH_OR_TURN' | 'CRUISE' | 'STATIONARY_DWELL';
export type MobileFleetKind = 'COMBI' | 'MICROBUS' | 'CAMION' | 'MEXIBUS' | 'TROLEBUS';

export interface MobileStopCoord {
  stopId: string;
  name: string;
  latitude: number;
  longitude: number;
}

export interface MobileTelemetrySample {
  clientSeq: number;
  recordedAtEpochSec: number;
  latitude: number;
  longitude: number;
  accuracyM: number;
  speedKmh: number;
  headingDeg: number;
  batteryLevel: number;
  isCharging: boolean;
  motionState: MobileMotionState;
  wasBufferedOffline: boolean;
  sourceMode: 'HARDWARE_GNSS' | 'CONTROLLED_ROUTE_TEST';
}

export interface AdaptiveSamplingDecision {
  state: MobileMotionState;
  sampleIntervalMs: number;
  flushIntervalMs: number;
  humanLabel: string;
}

export interface CompactMobileBatch {
  /** idempotencyKey */
  k: string;
  /** shiftId */
  s: string;
  /** vehicleId */
  v: string;
  /** deviceId */
  d: string;
  /** baseTimestampEpochSec */
  t0: number;
  /** queueDepthRemaining */
  q: number;
  /**
   * Tuplas enteras compatibles 1:1 con CompactTelemetryBatchSchema de POST /api/v1/telemetry/compact:
   * [clientSeq, tsOffsetSec, latE6, lonE6, speedDeciKmh, headingDeg, accuracyM, batteryPct, flagsBitmask]
   * flagsBitmask: bit0(1)=isCharging, bit1(2)=wasBufferedOffline, bit2(4)=isMockLocation, bit3(8)=controlledTest
   */
  p: Array<[number, number, number, number, number, number, number, number, number]>;
}

const EARTH_R_M = 6_371_000;

export function haversineDistanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Muestreo cinemático adaptativo de 3 estados para ahorro de batería y datos celulares.
 */
export function evaluateMobileAdaptiveSampling(params: {
  latitude: number;
  longitude: number;
  speedKmh: number;
  headingDeg: number;
  prevHeadingDeg: number | null;
  stationarySec: number;
  stops: readonly MobileStopCoord[];
}): AdaptiveSamplingDecision {
  let minStopDistM = Number.POSITIVE_INFINITY;
  for (const s of params.stops) {
    const d = haversineDistanceM(params.latitude, params.longitude, s.latitude, s.longitude);
    if (d < minStopDistM) minStopDistM = d;
  }

  const headingDelta =
    params.prevHeadingDeg === null
      ? 0
      : Math.abs(((((params.headingDeg - params.prevHeadingDeg) % 360) + 540) % 360) - 180);

  if (params.speedKmh < 2.2 && params.stationarySec >= 10) {
    return {
      state: 'STATIONARY_DWELL',
      sampleIntervalMs: 8000,
      flushIntervalMs: 16000,
      humanLabel: 'En parada (8.0 s)',
    };
  }

  if (minStopDistM <= 190 || headingDelta >= 22) {
    return {
      state: 'APPROACH_OR_TURN',
      sampleIntervalMs: 2200,
      flushIntervalMs: 4400,
      humanLabel: 'Aproximación (2.2 s)',
    };
  }

  return {
    state: 'CRUISE',
    sampleIntervalMs: 4000,
    flushIntervalMs: 8000,
    humanLabel: 'Marcha continua (4.0 s)',
  };
}

/**
 * Serializa muestras GPS al protocolo compacto delta-codificado compatible con
 * POST /api/v1/telemetry/compact (~72% de ahorro frente a JSON verboso).
 */
export function buildCompactMobileTelemetryBatch(params: {
  shiftId: string;
  vehicleId: string;
  deviceId: string;
  samples: readonly MobileTelemetrySample[];
  queueDepthRemaining: number;
}): {
  batch: CompactMobileBatch;
  compactBytes: number;
  verboseBytes: number;
  savedPct: number;
} {
  if (params.samples.length === 0) {
    throw new Error('Se requiere al menos una muestra GPS para construir un lote compacto.');
  }

  const first = params.samples[0]!;
  const baseEpochSec = Math.round(first.recordedAtEpochSec);

  const p: CompactMobileBatch['p'] = [];

  for (let i = 0; i < params.samples.length; i++) {
    const s = params.samples[i]!;
    const ep = Math.round(s.recordedAtEpochSec);
    const tsOffsetSec = ep - baseEpochSec;
    const latE6 = Math.round(s.latitude * 1_000_000);
    const lonE6 = Math.round(s.longitude * 1_000_000);
    const rawPct = s.batteryLevel <= 1 ? s.batteryLevel * 100 : s.batteryLevel;
    const batteryPct = Math.max(0, Math.min(100, Math.round(rawPct)));

    const flags =
      (s.isCharging ? 1 : 0) |
      (s.wasBufferedOffline ? 2 : 0) |
      (s.sourceMode === 'CONTROLLED_ROUTE_TEST' ? 8 : 0);

    p.push([
      s.clientSeq,
      tsOffsetSec,
      latE6,
      lonE6,
      Math.round(Math.max(0, s.speedKmh) * 10),
      Math.round(((s.headingDeg % 360) + 360) % 360),
      Math.round(Math.max(1, s.accuracyM)),
      batteryPct,
      flags,
    ]);
  }

  const lastSeq = params.samples[params.samples.length - 1]!.clientSeq;
  const idempotencyKey = `mob-${params.shiftId}-${first.clientSeq}-${lastSeq}`;
  const batch: CompactMobileBatch = {
    k: idempotencyKey,
    s: params.shiftId,
    v: params.vehicleId,
    d: params.deviceId,
    t0: baseEpochSec,
    q: Math.max(0, params.queueDepthRemaining),
    p,
  };

  const compactJson = JSON.stringify(batch);
  const verboseJson = JSON.stringify({
    protocolVersion: 'verbose-legacy-v1',
    idempotencyKey,
    shiftIdentifier: params.shiftId,
    vehicleIdentifier: params.vehicleId,
    hardwareDeviceIdentifier: params.deviceId,
    remainingOfflineQueueDepth: params.queueDepthRemaining,
    telemetryCoordinateSamples: params.samples.map((s) => ({
      clientSequenceNumber: s.clientSeq,
      recordedTimestampIso8601: new Date(s.recordedAtEpochSec * 1000).toISOString(),
      wgs84LatitudeDegrees: Number(s.latitude.toFixed(6)),
      wgs84LongitudeDegrees: Number(s.longitude.toFixed(6)),
      horizontalAccuracyMeters: s.accuracyM,
      groundSpeedKilometersPerHour: s.speedKmh,
      compassHeadingDegrees: s.headingDeg,
      deviceBatteryChargeRatio: s.batteryLevel,
      powerChargingActive: s.isCharging,
      adaptiveMotionProfileState: s.motionState,
      bufferedInOfflineOutbox: s.wasBufferedOffline,
      gnssTelemetrySourceClassification: s.sourceMode,
    })),
  });

  const compactBytes = compactJson.length;
  const verboseBytes = Math.max(compactBytes + 1, verboseJson.length);
  const savedPct = Math.max(0, Math.round(((verboseBytes - compactBytes) / verboseBytes) * 1000) / 10);

  return { batch, compactBytes, verboseBytes, savedPct };
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64Utf8(padded: string): string {
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  const clean = padded.replace(/=+$/, '');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_ALPHABET.indexOf(clean[i] ?? 'A');
    const c1 = B64_ALPHABET.indexOf(clean[i + 1] ?? 'A');
    const c2 = i + 2 < clean.length ? B64_ALPHABET.indexOf(clean[i + 2]!) : -1;
    const c3 = i + 3 < clean.length ? B64_ALPHABET.indexOf(clean[i + 3]!) : -1;
    const triple = (c0 << 18) | (c1 << 12) | (Math.max(0, c2) << 6) | Math.max(0, c3);
    out.push((triple >> 16) & 0xff);
    if (c2 >= 0) out.push((triple >> 8) & 0xff);
    if (c3 >= 0) out.push(triple & 0xff);
  }
  return new TextDecoder().decode(new Uint8Array(out));
}

/**
 * Verificación estructural local de pases dinámicos firmados Ed25519 (EDENQR1.<payload>.<sig>)
 * antes de validar en línea o admitir en cola antifraude sin conexión.
 */
export function parseEdenQrPassPayload(rawQr: string): {
  valid: boolean;
  reason?: string;
  nonce?: string;
  walletId?: string;
  maxFareMinorMxn?: number;
  expiresAtEpochSec?: number;
} {
  const trimmed = rawQr.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'EDENQR1') {
    return { valid: false, reason: 'Formato QR inválido; se esperaba pase EDENQR1.' };
  }
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64 || sigB64.length < 40) {
    return { valid: false, reason: 'Firma Ed25519 ausente o truncada.' };
  }

  try {
    const normalized = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const jsonStr = decodeBase64Utf8(padded);
    const parsed = JSON.parse(jsonStr) as {
      nonce?: string;
      jti?: string;
      walletId?: string;
      wid?: string;
      maxFareMinorMxn?: number;
      max?: number;
      expiresAtEpochSec?: number;
      exp?: number;
    };

    const nonce = parsed.nonce ?? parsed.jti;
    const walletId = parsed.walletId ?? parsed.wid;
    const maxFareMinorMxn = parsed.maxFareMinorMxn ?? parsed.max ?? 2000;
    const expiresAtEpochSec = parsed.expiresAtEpochSec ?? parsed.exp;

    if (!nonce || !walletId) {
      return { valid: false, reason: 'Pase QR sin identificador único anti-replay.' };
    }
    if (
      typeof expiresAtEpochSec === 'number' &&
      expiresAtEpochSec < Math.floor(Date.now() / 1000)
    ) {
      return { valid: false, reason: 'Pase QR expirado; solicite regenerar en App Ciudadana.' };
    }

    return {
      valid: true,
      nonce,
      walletId,
      maxFareMinorMxn,
      expiresAtEpochSec,
    };
  } catch {
    return { valid: false, reason: 'No fue posible decodificar el pase EDENQR1.' };
  }
}
