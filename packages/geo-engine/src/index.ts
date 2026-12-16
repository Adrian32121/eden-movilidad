import type {
  LiveVehicleState,
  RouteStopEntry,
  StopEtaPrediction,
  TransitRoute,
  TripItinerary,
  TripLeg,
} from '@eden/contracts';

const EARTH_RADIUS_M = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const GEOHASH_BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

/**
 * Distancia geodésica exacta sobre esfera media WGS84 (Haversine) en metros.
 */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

/**
 * Rumbo (azimut inicial) en grados [0, 360) desde P1 hacia P2.
 */
export function bearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLambda = (lon2 - lon1) * DEG_TO_RAD;

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x) * RAD_TO_DEG;
  return ((theta % 360) + 360) % 360;
}

/**
 * Diferencia angular mínima absoluta en grados [0, 180].
 */
export function minAngularDeltaDeg(degA: number, degB: number): number {
  const diff = Math.abs((((degA - degB) % 360) + 540) % 360 - 180);
  return diff;
}

/**
 * Interpola el ángulo de rumbo por el arco más corto para animación a 60 FPS.
 */
export function interpolateBearingDeg(fromDeg: number, toDeg: number, t: number): number {
  const delta = ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
  return (((fromDeg + delta * t) % 360) + 360) % 360;
}

/**
 * Codifica coordenada en Geohash de precisión configurable (por defecto 6: ~1.2km x 0.61km).
 */
export function encodeGeohash(lat: number, lon: number, precision = 6): string {
  let minLat = -90;
  let maxLat = 90;
  let minLon = -180;
  let maxLon = 180;
  let hash = '';
  let isEven = true;
  let bit = 0;
  let ch = 0;

  while (hash.length < precision) {
    if (isEven) {
      const mid = (minLon + maxLon) / 2;
      if (lon >= mid) {
        ch = (ch << 1) | 1;
        minLon = mid;
      } else {
        ch = ch << 1;
        maxLon = mid;
      }
    } else {
      const mid = (minLat + maxLat) / 2;
      if (lat >= mid) {
        ch = (ch << 1) | 1;
        minLat = mid;
      } else {
        ch = ch << 1;
        maxLat = mid;
      }
    }
    isEven = !isEven;
    bit++;
    if (bit === 5) {
      hash += GEOHASH_BASE32[ch] ?? '0';
      bit = 0;
      ch = 0;
    }
  }
  return hash;
}

/**
 * Longitud total en metros de una polilínea GeoJSON ([lon, lat][]).
 */
export function polylineLengthMeters(coordinates: readonly [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const prev = coordinates[i - 1]!;
    const curr = coordinates[i]!;
    total += haversineMeters(prev[1], prev[0], curr[1], curr[0]);
  }
  return total;
}

export interface SnapToRouteResult {
  snappedLat: number;
  snappedLon: number;
  perpendicularDistanceM: number;
  distanceAlongRouteM: number;
  totalLengthM: number;
  progressRatio: number;
  segmentIndex: number;
  segmentBearingDeg: number;
}

/**
 * Proyecta un punto WGS84 (lat, lon) sobre el segmento más cercano de un trazo de ruta
 * ([lon, lat][]) utilizando proyección métrica tangente local (equivalente a UTM local).
 */
export function snapPointToPolyline(
  lat: number,
  lon: number,
  coordinates: readonly [number, number][],
): SnapToRouteResult {
  if (coordinates.length === 0) {
    return {
      snappedLat: lat,
      snappedLon: lon,
      perpendicularDistanceM: 0,
      distanceAlongRouteM: 0,
      totalLengthM: 0,
      progressRatio: 0,
      segmentIndex: 0,
      segmentBearingDeg: 0,
    };
  }
  if (coordinates.length === 1) {
    const only = coordinates[0]!;
    const dist = haversineMeters(lat, lon, only[1], only[0]);
    return {
      snappedLat: only[1],
      snappedLon: only[0],
      perpendicularDistanceM: dist,
      distanceAlongRouteM: 0,
      totalLengthM: 0,
      progressRatio: 0,
      segmentIndex: 0,
      segmentBearingDeg: 0,
    };
  }

  const indexed = getIndexedPolyline(coordinates);
  return indexed.snapPoint(lat, lon);
}

export interface PolylineSamplePoint {
  latitude: number;
  longitude: number;
  headingDeg: number;
  distanceM: number;
  progressRatio: number;
  segmentIndex: number;
}

/**
 * Polilínea pre-indexada sobre arreglos tipados Float64Array para muestreo cinemático a 60 FPS
 * en O(log N) mediante búsqueda binaria y cero asignaciones de basura en el bucle de animación.
 */
export class IndexedPolyline {
  public readonly count: number;
  public readonly totalLengthM: number;
  private readonly lons: Float64Array;
  private readonly lats: Float64Array;
  private readonly cumDistM: Float64Array;
  private readonly segBearingsDeg: Float64Array;

  constructor(coordinates: readonly [number, number][]) {
    const n = coordinates.length;
    this.count = n;
    this.lons = new Float64Array(Math.max(1, n));
    this.lats = new Float64Array(Math.max(1, n));
    this.cumDistM = new Float64Array(Math.max(1, n));
    this.segBearingsDeg = new Float64Array(Math.max(1, n - 1));

    if (n === 0) {
      this.lons[0] = -99.6557;
      this.lats[0] = 19.2826;
      this.totalLengthM = 0;
      return;
    }

    this.lons[0] = coordinates[0]![0];
    this.lats[0] = coordinates[0]![1];
    this.cumDistM[0] = 0;

    let acc = 0;
    for (let i = 1; i < n; i++) {
      const prevLon = this.lons[i - 1]!;
      const prevLat = this.lats[i - 1]!;
      const currLon = coordinates[i]![0];
      const currLat = coordinates[i]![1];
      this.lons[i] = currLon;
      this.lats[i] = currLat;

      const d = haversineMeters(prevLat, prevLon, currLat, currLon);
      acc += d;
      this.cumDistM[i] = acc;
      this.segBearingsDeg[i - 1] =
        d > 0.05
          ? bearingDegrees(prevLat, prevLon, currLat, currLon)
          : i >= 2
            ? this.segBearingsDeg[i - 2]!
            : 0;
    }

    this.totalLengthM = acc;
  }

  /**
   * Proyección ortogonal rápida O(N) sin llamadas trigonométricas por segmento sobre Float64Array,
   * evaluando Haversine exacto únicamente sobre el punto proyectado ganador.
   */
  public snapPoint(lat: number, lon: number): SnapToRouteResult {
    const n = this.count;
    if (n <= 1) {
      const pLon = this.lons[0]!;
      const pLat = this.lats[0]!;
      return {
        snappedLat: pLat,
        snappedLon: pLon,
        perpendicularDistanceM: Math.round(haversineMeters(lat, lon, pLat, pLon) * 100) / 100,
        distanceAlongRouteM: 0,
        totalLengthM: 0,
        progressRatio: 0,
        segmentIndex: 0,
        segmentBearingDeg: 0,
      };
    }

    const cosLat = Math.cos(lat * DEG_TO_RAD);
    const metersPerDegLat = 111_132.92;
    const metersPerDegLon = 111_412.84 * cosLat;

    let bestDistSq = Number.POSITIVE_INFINITY;
    let bestSegIdx = 0;
    let bestT = 0;

    let ax = (this.lons[0]! - lon) * metersPerDegLon;
    let ay = (this.lats[0]! - lat) * metersPerDegLat;

    for (let i = 0; i < n - 1; i++) {
      const bx = (this.lons[i + 1]! - lon) * metersPerDegLon;
      const by = (this.lats[i + 1]! - lat) * metersPerDegLat;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;

      let t = 0;
      if (lenSq > 1e-9) {
        const rawT = -(ax * dx + ay * dy) / lenSq;
        t = rawT <= 0 ? 0 : rawT >= 1 ? 1 : rawT;
      }

      const px = ax + t * dx;
      const py = ay + t * dy;
      const dSq = px * px + py * py;

      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSegIdx = i;
        bestT = t;
      }

      ax = bx;
      ay = by;
    }

    const lonA = this.lons[bestSegIdx]!;
    const latA = this.lats[bestSegIdx]!;
    const lonB = this.lons[bestSegIdx + 1]!;
    const latB = this.lats[bestSegIdx + 1]!;

    const bestLon = lonA + bestT * (lonB - lonA);
    const bestLat = latA + bestT * (latB - latA);
    const bestDistM = haversineMeters(lat, lon, bestLat, bestLon);
    const segStartM = this.cumDistM[bestSegIdx]!;
    const segLenM = this.cumDistM[bestSegIdx + 1]! - segStartM;
    const bestAlongM = segStartM + bestT * segLenM;
    const progressRatio =
      this.totalLengthM > 0 ? Math.max(0, Math.min(1, bestAlongM / this.totalLengthM)) : 0;

    return {
      snappedLat: bestLat,
      snappedLon: bestLon,
      perpendicularDistanceM: Math.round(bestDistM * 100) / 100,
      distanceAlongRouteM: Math.round(bestAlongM * 1000) / 1000,
      totalLengthM: Math.round(this.totalLengthM * 1000) / 1000,
      progressRatio,
      segmentIndex: bestSegIdx,
      segmentBearingDeg: this.segBearingsDeg[bestSegIdx] ?? 0,
    };
  }

  /**
   * Muestreo O(log N) por distancia acumulada en metros con suavizado angular continuo en vértices.
   * Si se pasa `out`, muta el objeto existente sin crear basura en GC durante render() a 60 Hz.
   */
  public sampleAtDistance(
    targetDistanceM: number,
    out?: PolylineSamplePoint,
  ): PolylineSamplePoint {
    const dest: PolylineSamplePoint = out ?? {
      latitude: 0,
      longitude: 0,
      headingDeg: 0,
      distanceM: 0,
      progressRatio: 0,
      segmentIndex: 0,
    };

    if (this.count <= 1 || this.totalLengthM <= 0) {
      dest.latitude = this.lats[0]!;
      dest.longitude = this.lons[0]!;
      dest.headingDeg = 0;
      dest.distanceM = 0;
      dest.progressRatio = 0;
      dest.segmentIndex = 0;
      return dest;
    }

    const clampedM =
      targetDistanceM <= 0
        ? 0
        : targetDistanceM >= this.totalLengthM
          ? this.totalLengthM
          : targetDistanceM;

    // Búsqueda binaria sobre cumDistM: encuentra i tal que cumDistM[i] <= clampedM <= cumDistM[i + 1]
    let lo = 0;
    let hi = this.count - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.cumDistM[mid]! <= clampedM) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }

    const segStartM = this.cumDistM[lo]!;
    const segEndM = this.cumDistM[lo + 1]!;
    const segLen = segEndM - segStartM;
    const localM = clampedM - segStartM;
    const localT = segLen > 1e-6 ? localM / segLen : 0;

    const lonA = this.lons[lo]!;
    const latA = this.lats[lo]!;
    const lonB = this.lons[lo + 1]!;
    const latB = this.lats[lo + 1]!;

    dest.longitude = lonA + localT * (lonB - lonA);
    dest.latitude = latA + localT * (latB - latA);
    dest.distanceM = clampedM;
    dest.progressRatio = clampedM / this.totalLengthM;
    dest.segmentIndex = lo;

    // Suavizado cinemático de giro en esquinas (ventana de anticipación/salida de 9 m)
    const baseBearing = this.segBearingsDeg[lo]!;
    const cornerBlendZoneM = Math.min(9, segLen * 0.42);
    if (cornerBlendZoneM > 0.4 && localM < cornerBlendZoneM && lo > 0) {
      const prevBearing = this.segBearingsDeg[lo - 1]!;
      const blend = 0.5 + 0.5 * (localM / cornerBlendZoneM);
      dest.headingDeg = interpolateBearingDeg(prevBearing, baseBearing, blend);
    } else if (
      cornerBlendZoneM > 0.4 &&
      segLen - localM < cornerBlendZoneM &&
      lo + 1 < this.count - 1
    ) {
      const nextBearing = this.segBearingsDeg[lo + 1]!;
      const blend = 0.5 * (1 - (segLen - localM) / cornerBlendZoneM);
      dest.headingDeg = interpolateBearingDeg(baseBearing, nextBearing, blend);
    } else {
      dest.headingDeg = baseBearing;
    }

    return dest;
  }

  public sampleAtRatio(ratio: number, out?: PolylineSamplePoint): PolylineSamplePoint {
    const r = ratio <= 0 ? 0 : ratio >= 1 ? 1 : ratio;
    return this.sampleAtDistance(r * this.totalLengthM, out);
  }
}

const POLYLINE_INDEX_CACHE = new WeakMap<readonly [number, number][], IndexedPolyline>();

export function getIndexedPolyline(coordinates: readonly [number, number][]): IndexedPolyline {
  let cached = POLYLINE_INDEX_CACHE.get(coordinates);
  if (!cached) {
    cached = new IndexedPolyline(coordinates);
    POLYLINE_INDEX_CACHE.set(coordinates, cached);
  }
  return cached;
}

/**
 * Obtiene una coordenada interpolada [lat, lon] y rumbo en una fracción [0..1] de un trazo real
 * utilizando búsqueda binaria O(log N) sobre IndexedPolyline.
 */
export function samplePointAlongPolyline(
  coordinates: readonly [number, number][],
  ratio: number,
): { latitude: number; longitude: number; headingDeg: number; distanceM: number } {
  const indexed = getIndexedPolyline(coordinates);
  const sample = indexed.sampleAtRatio(ratio);
  return {
    latitude: sample.latitude,
    longitude: sample.longitude,
    headingDeg: sample.headingDeg,
    distanceM: sample.distanceM,
  };
}

export interface KinematicCheckInput {
  prev?: {
    latitude: number;
    longitude: number;
    timestampMs: number;
    speedKmh: number;
  };
  curr: {
    latitude: number;
    longitude: number;
    timestampMs: number;
    speedKmh: number;
    accuracyM: number;
    isMockLocation: boolean;
    imuMotionEnergy?: number;
  };
}

export interface KinematicValidationResult {
  valid: boolean;
  quarantine: boolean;
  reasonCode?:
    | 'OUT_OF_MEXICO_BOUNDS'
    | 'EXCESSIVE_INACCURACY'
    | 'MOCK_LOCATION_QUARANTINED'
    | 'KINEMATIC_IMPOSSIBLE_JUMP';
  detail?: string;
  impliedSpeedKmh: number;
}

/**
 * Motor anti-spoofing y validación cinemática de telemetría GPS para transporte público.
 */
export function validateKinematics(input: KinematicCheckInput): KinematicValidationResult {
  const { curr, prev } = input;

  // 1. Frontera geográfica nacional razonable (Centro de México / territorio nacional)
  if (curr.latitude < 14.0 || curr.latitude > 33.0 || curr.longitude < -118.5 || curr.longitude > -86.0) {
    return {
      valid: false,
      quarantine: false,
      reasonCode: 'OUT_OF_MEXICO_BOUNDS',
      detail: `Coordenada fuera de rango territorial (${curr.latitude.toFixed(4)}, ${curr.longitude.toFixed(4)})`,
      impliedSpeedKmh: 0,
    };
  }

  // 2. Precisión horizontal excesivamente degradada (> 250 m)
  if (curr.accuracyM > 250) {
    return {
      valid: false,
      quarantine: false,
      reasonCode: 'EXCESSIVE_INACCURACY',
      detail: `Incertidumbre horizontal ${curr.accuracyM.toFixed(1)} m excede umbral de 250 m`,
      impliedSpeedKmh: curr.speedKmh,
    };
  }

  // 3. Bandera explícita de proveedor simulado (Fake GPS) o incoherencia GPS vs IMU
  if (curr.isMockLocation) {
    return {
      valid: false,
      quarantine: true,
      reasonCode: 'MOCK_LOCATION_QUARANTINED',
      detail: 'Proveedor de ubicación simulada (Mock GPS) detectado en dispositivo',
      impliedSpeedKmh: curr.speedKmh,
    };
  }

  if (curr.imuMotionEnergy !== undefined && curr.speedKmh > 25 && curr.imuMotionEnergy < 0.005) {
    return {
      valid: false,
      quarantine: true,
      reasonCode: 'MOCK_LOCATION_QUARANTINED',
      detail: 'Incoherencia multisensor: velocidad GPS > 25 km/h con energía inercial IMU nula',
      impliedSpeedKmh: curr.speedKmh,
    };
  }

  // 4. Validación cinemática contra el último punto verificado del mismo turno
  if (prev && curr.timestampMs > prev.timestampMs) {
    const dtSec = (curr.timestampMs - prev.timestampMs) / 1000;
    const distM = haversineMeters(prev.latitude, prev.longitude, curr.latitude, curr.longitude);
    const impliedSpeedKmh = dtSec > 0 ? (distM / dtSec) * 3.6 : 0;

    // Salto instantáneo > 550 m en <= 5 s o velocidad implícita > 135 km/h (con holgura por ruido GPS)
    if ((dtSec <= 5 && distM > 550) || (dtSec >= 2 && distM > 120 && impliedSpeedKmh > 135)) {
      return {
        valid: false,
        quarantine: true,
        reasonCode: 'KINEMATIC_IMPOSSIBLE_JUMP',
        detail: `Salto cinemático inviable: ${distM.toFixed(0)} m en ${dtSec.toFixed(1)} s (${impliedSpeedKmh.toFixed(1)} km/h)`,
        impliedSpeedKmh,
      };
    }

    return {
      valid: true,
      quarantine: false,
      impliedSpeedKmh,
    };
  }

  return {
    valid: true,
    quarantine: false,
    impliedSpeedKmh: curr.speedKmh,
  };
}

export interface ComputeEtasInput {
  vehicleDistanceAlongRouteM: number;
  observedSpeedKmh: number;
  historicalCorridorSpeedKmh: number;
  stops: readonly RouteStopEntry[];
  nowMs?: number;
  previousEtasByStopId?: ReadonlyMap<string, { etaSeconds: number; emittedAtMs: number }>;
}

/**
 * Calcula ETAs hacia las paradas restantes del derrotero combinando velocidad observada EWMA,
 * velocidad histórica del corredor, tiempo de ascenso/descenso (dwell) y amortiguación asimétrica
 * anti-saltos erráticos.
 */
export function computeUpcomingStopEtas(input: ComputeEtasInput): StopEtaPrediction[] {
  const nowMs = input.nowMs ?? Date.now();
  const upcoming = input.stops.filter(
    (s) => s.distanceAlongRouteM >= input.vehicleDistanceAlongRouteM - 30,
  );

  // Fusión EWMA: si el vehículo está detenido momentáneamente en semáforo, evita dividir entre 0
  const liveClamped = Math.max(6, Math.min(75, input.observedSpeedKmh));
  const histClamped = Math.max(12, Math.min(60, input.historicalCorridorSpeedKmh));
  const hasLiveMovement = input.observedSpeedKmh >= 4;
  const effectiveSpeedKmh = hasLiveMovement
    ? 0.65 * liveClamped + 0.35 * histClamped
    : 0.25 * liveClamped + 0.75 * histClamped;
  const effectiveSpeedMps = effectiveSpeedKmh / 3.6;

  const predictions: StopEtaPrediction[] = [];
  let cumulativeDwellSec = 0;

  for (let i = 0; i < upcoming.length; i++) {
    const stop = upcoming[i]!;
    const remainingM = Math.max(0, stop.distanceAlongRouteM - input.vehicleDistanceAlongRouteM);
    const rawEtaSec = remainingM / effectiveSpeedMps + cumulativeDwellSec;

    let smoothedEtaSec = rawEtaSec;
    const prev = input.previousEtasByStopId?.get(stop.stopId);
    if (prev) {
      const elapsedSec = Math.max(0, (nowMs - prev.emittedAtMs) / 1000);
      const expectedSec = Math.max(0, prev.etaSeconds - elapsedSec);
      // Amortiguación asimétrica: absorbe semáforos breves sin disparar el reloj hacia arriba
      smoothedEtaSec =
        rawEtaSec > expectedSec
          ? 0.35 * rawEtaSec + 0.65 * expectedSec
          : 0.60 * rawEtaSec + 0.40 * expectedSec;
    }

    const finalEtaSec = Math.max(5, Math.round(smoothedEtaSec));
    const uncertaintySec = Math.max(15, Math.round(finalEtaSec * 0.12));

    predictions.push({
      stopId: stop.stopId,
      stopCode: stop.code,
      stopName: stop.name,
      stopSequence: stop.sequence,
      remainingDistanceM: Math.round(remainingM),
      etaSeconds: finalEtaSec,
      estimatedArrivalAt: new Date(nowMs + finalEtaSec * 1000).toISOString(),
      uncertaintySeconds: uncertaintySec,
      confidence: hasLiveMovement ? 'HIGH_LIVE_TRAFFIC' : 'HISTORICAL_PROFILE',
    });

    cumulativeDwellSec += stop.dwellSeconds || 20;
  }

  return predictions;
}

/**
 * Extrae el sub-tramo exacto de una polilínea vial entre startM y endM (en metros)
 * para dibujar sobre el mapa únicamente el recorrido que abordará el pasajero, igual que Google Maps.
 */
export function slicePolylineBetweenMeters(
  coordinates: readonly [number, number][],
  startM: number,
  endM: number,
): [number, number][] {
  if (coordinates.length < 2) return [...coordinates];
  const lo = Math.max(0, Math.min(startM, endM));
  const hi = Math.max(lo + 1, Math.max(startM, endM));

  const startSample = samplePointAlongPolyline(
    coordinates,
    lo / Math.max(1, polylineLengthMeters(coordinates)),
  );
  const endSample = samplePointAlongPolyline(
    coordinates,
    hi / Math.max(1, polylineLengthMeters(coordinates)),
  );

  const sliced: [number, number][] = [[startSample.longitude, startSample.latitude]];
  let acc = 0;

  for (let i = 0; i < coordinates.length - 1; i++) {
    const a = coordinates[i]!;
    const b = coordinates[i + 1]!;
    const segLen = haversineMeters(a[1], a[0], b[1], b[0]);
    const nextAcc = acc + segLen;
    if (nextAcc > lo && nextAcc < hi) {
      sliced.push([b[0], b[1]]);
    }
    acc = nextAcc;
  }

  sliced.push([endSample.longitude, endSample.latitude]);
  return sliced;
}

/**
 * Planificador multimodal Origen-Destino sobre la red real del Estado de México:
 * Evalúa rutas directas y rutas con 1 transbordo, generando tramos de caminata punteados
 * y sub-polilíneas viales exactas entre las estaciones de ascenso y descenso.
 */
export function planOriginDestinationTrips(params: {
  originLat: number;
  originLon: number;
  destLat: number;
  destLon: number;
  routes: readonly TransitRoute[];
  liveVehicles?: readonly LiveVehicleState[];
  requireAccessible?: boolean;
  maxWalkMeters?: number;
}): TripItinerary[] {
  const maxWalkM = params.maxWalkMeters ?? 4500;
  const walkSpeedMpm = 72; // ~4.3 km/h caminata urbana
  const results: TripItinerary[] = [];

  interface CandidateBoard {
    route: TransitRoute;
    variantId: string;
    directionId: 0 | 1;
    headsign: string;
    coordinates: [number, number][];
    stops: RouteStopEntry[];
    stopIdx: number;
    stop: RouteStopEntry;
    walkM: number;
  }

  const nearOrigin: CandidateBoard[] = [];
  const nearDestByStopName = new Map<string, CandidateBoard[]>();

  for (const route of params.routes) {
    if (route.status !== 'ACTIVE') continue;
    for (const variant of route.variants) {
      variant.stops.forEach((stop, idx) => {
        if (params.requireAccessible && !stop.wheelchairAccessible) return;
        const dOrig = haversineMeters(params.originLat, params.originLon, stop.latitude, stop.longitude);
        if (dOrig <= maxWalkM && idx < variant.stops.length - 1) {
          nearOrigin.push({
            route,
            variantId: variant.id,
            directionId: variant.directionId,
            headsign: variant.headsign,
            coordinates: variant.coordinates,
            stops: variant.stops,
            stopIdx: idx,
            stop,
            walkM: Math.round(dOrig),
          });
        }

        const dDest = haversineMeters(params.destLat, params.destLon, stop.latitude, stop.longitude);
        if (dDest <= maxWalkM && idx > 0) {
          const list = nearDestByStopName.get(variant.id) ?? [];
          list.push({
            route,
            variantId: variant.id,
            directionId: variant.directionId,
            headsign: variant.headsign,
            coordinates: variant.coordinates,
            stops: variant.stops,
            stopIdx: idx,
            stop,
            walkM: Math.round(dDest),
          });
          nearDestByStopName.set(variant.id, list);
        }
      });
    }
  }

  const estimateWait = (route: TransitRoute, variantId: string, boardStop: RouteStopEntry) => {
    const liveOnVariant = (params.liveVehicles ?? []).filter(
      (v) =>
        v.routeVariantId === variantId &&
        v.signalFreshness !== 'OFFLINE_DARK' &&
        v.distanceAlongRouteM <= boardStop.distanceAlongRouteM + 80,
    );
    if (liveOnVariant.length > 0) {
      let bestSec = Number.POSITIVE_INFINITY;
      for (const v of liveOnVariant) {
        const pred = v.upcomingStops.find((p) => p.stopId === boardStop.stopId);
        if (pred && pred.etaSeconds < bestSec) bestSec = pred.etaSeconds;
      }
      if (Number.isFinite(bestSec)) {
        return { waitMin: Math.max(1, Math.round(bestSec / 60)), confidence: 'LIVE_GPS' as const };
      }
    }
    return {
      waitMin: Math.max(2, Math.round(route.frequencyPeakMin * 0.6)),
      confidence: 'SCHEDULED_HEADWAY' as const,
    };
  };

  // 1. Evaluar viajes DIRECTOS
  for (const board of nearOrigin) {
    const destCandidates = nearDestByStopName.get(board.variantId) ?? [];
    for (const alight of destCandidates) {
      if (alight.stopIdx <= board.stopIdx) continue;
      const rideDistM = Math.max(
        200,
        alight.stop.distanceAlongRouteM - board.stop.distanceAlongRouteM,
      );
      const speedKmh = board.route.mode === 'RUTA_INTERMUNICIPAL' ? 46 : 24;
      const rideMin = Math.max(
        3,
        Math.round((rideDistM / 1000 / speedKmh) * 60 + (alight.stopIdx - board.stopIdx) * 0.45),
      );
      const walk1Min = Math.max(1, Math.round(board.walkM / walkSpeedMpm));
      const walk2Min = Math.max(1, Math.round(alight.walkM / walkSpeedMpm));
      const wait = estimateWait(board.route, board.variantId, board.stop);

      const legs: TripLeg[] = [];
      if (board.walkM > 35) {
        legs.push({
          legType: 'WALK',
          instruction: `Camina hacia la estación ${board.stop.name}`,
          durationMinutes: walk1Min,
          distanceMeters: board.walkM,
          fareMxn: 0,
          colorHex: '64748B',
          dashed: true,
          coordinates: [
            [params.originLon, params.originLat],
            [board.stop.longitude, board.stop.latitude],
          ],
        });
      }

      legs.push({
        legType: 'TRANSIT',
        instruction: `Aborda ${board.route.shortName} (${board.headsign})`,
        durationMinutes: rideMin,
        distanceMeters: Math.round(rideDistM),
        fareMxn: board.route.fareMxn,
        colorHex: board.route.colorHex,
        dashed: false,
        coordinates: slicePolylineBetweenMeters(
          board.coordinates,
          board.stop.distanceAlongRouteM,
          alight.stop.distanceAlongRouteM,
        ),
        routeId: board.route.id,
        routeCode: board.route.code,
        routeShortName: board.route.shortName,
        mode: board.route.mode,
        headsign: board.headsign,
        boardStopName: board.stop.name,
        alightStopName: alight.stop.name,
        intermediateStopsCount: alight.stopIdx - board.stopIdx,
        liveWaitMinutes: wait.waitMin,
        waitConfidence: wait.confidence,
      });

      if (alight.walkM > 35) {
        legs.push({
          legType: 'WALK',
          instruction: `Camina desde ${alight.stop.name} hasta tu destino`,
          durationMinutes: walk2Min,
          distanceMeters: alight.walkM,
          fareMxn: 0,
          colorHex: '64748B',
          dashed: true,
          coordinates: [
            [alight.stop.longitude, alight.stop.latitude],
            [params.destLon, params.destLat],
          ],
        });
      }

      results.push({
        id: `direct-${board.variantId}-${board.stopIdx}-${alight.stopIdx}`,
        summaryTitle: `${board.route.shortName} directo`,
        itineraryType: 'DIRECT',
        totalDurationMinutes: walk1Min + wait.waitMin + rideMin + walk2Min,
        totalWalkMeters: board.walkM + alight.walkM,
        totalFareMxn: board.route.fareMxn,
        transferCount: 0,
        accessible: true,
        legs,
      });
    }
  }

  // 2. Evaluar viajes con 1 TRANSBORDO ordenando primero las estaciones más cercanas al origen
  nearOrigin.sort((a, b) => a.walkM - b.walkM);
  const allDestLegs = Array.from(nearDestByStopName.values())
    .flat()
    .sort((a, b) => a.walkM - b.walkM);
  for (const board1 of nearOrigin.slice(0, 20)) {
    for (let midIdx1 = board1.stopIdx + 1; midIdx1 < board1.stops.length; midIdx1++) {
      const midStop1 = board1.stops[midIdx1]!;
      for (const alight2 of allDestLegs) {
        if (alight2.route.id === board1.route.id) continue;
        for (let midIdx2 = 0; midIdx2 < alight2.stopIdx; midIdx2++) {
          const midStop2 = alight2.stops[midIdx2]!;
          const transferDistM = haversineMeters(
            midStop1.latitude,
            midStop1.longitude,
            midStop2.latitude,
            midStop2.longitude,
          );
          if (transferDistM > 2900) continue;

          const ride1M = Math.max(200, midStop1.distanceAlongRouteM - board1.stop.distanceAlongRouteM);
          const ride2M = Math.max(200, alight2.stop.distanceAlongRouteM - midStop2.distanceAlongRouteM);
          const ride1Min = Math.max(3, Math.round((ride1M / 1000 / 24) * 60));
          const ride2Min = Math.max(3, Math.round((ride2M / 1000 / 24) * 60));
          const walk1Min = Math.max(1, Math.round(board1.walkM / walkSpeedMpm));
          const walkTxMin = Math.max(2, Math.round(transferDistM / walkSpeedMpm) + 2);
          const walk2Min = Math.max(1, Math.round(alight2.walkM / walkSpeedMpm));
          const wait1 = estimateWait(board1.route, board1.variantId, board1.stop);
          const wait2 = estimateWait(alight2.route, alight2.variantId, midStop2);

          const legs: TripLeg[] = [];
          if (board1.walkM > 35) {
            legs.push({
              legType: 'WALK',
              instruction: `Camina hacia ${board1.stop.name}`,
              durationMinutes: walk1Min,
              distanceMeters: board1.walkM,
              fareMxn: 0,
              colorHex: '64748B',
              dashed: true,
              coordinates: [
                [params.originLon, params.originLat],
                [board1.stop.longitude, board1.stop.latitude],
              ],
            });
          }
          legs.push({
            legType: 'TRANSIT',
            instruction: `Tramo 1: ${board1.route.shortName} hacia ${midStop1.name}`,
            durationMinutes: ride1Min,
            distanceMeters: Math.round(ride1M),
            fareMxn: board1.route.fareMxn,
            colorHex: board1.route.colorHex,
            dashed: false,
            coordinates: slicePolylineBetweenMeters(
              board1.coordinates,
              board1.stop.distanceAlongRouteM,
              midStop1.distanceAlongRouteM,
            ),
            routeId: board1.route.id,
            routeCode: board1.route.code,
            routeShortName: board1.route.shortName,
            mode: board1.route.mode,
            headsign: board1.headsign,
            boardStopName: board1.stop.name,
            alightStopName: midStop1.name,
            intermediateStopsCount: midIdx1 - board1.stopIdx,
            liveWaitMinutes: wait1.waitMin,
            waitConfidence: wait1.confidence,
          });
          if (transferDistM > 25) {
            legs.push({
              legType: 'WALK',
              instruction: `Transborda hacia ${midStop2.name}`,
              durationMinutes: walkTxMin,
              distanceMeters: Math.round(transferDistM),
              fareMxn: 0,
              colorHex: '64748B',
              dashed: true,
              coordinates: [
                [midStop1.longitude, midStop1.latitude],
                [midStop2.longitude, midStop2.latitude],
              ],
            });
          }
          legs.push({
            legType: 'TRANSIT',
            instruction: `Tramo 2: ${alight2.route.shortName} hacia ${alight2.stop.name}`,
            durationMinutes: ride2Min,
            distanceMeters: Math.round(ride2M),
            fareMxn: alight2.route.fareMxn,
            colorHex: alight2.route.colorHex,
            dashed: false,
            coordinates: slicePolylineBetweenMeters(
              alight2.coordinates,
              midStop2.distanceAlongRouteM,
              alight2.stop.distanceAlongRouteM,
            ),
            routeId: alight2.route.id,
            routeCode: alight2.route.code,
            routeShortName: alight2.route.shortName,
            mode: alight2.route.mode,
            headsign: alight2.headsign,
            boardStopName: midStop2.name,
            alightStopName: alight2.stop.name,
            intermediateStopsCount: alight2.stopIdx - midIdx2,
            liveWaitMinutes: wait2.waitMin,
            waitConfidence: wait2.confidence,
          });
          if (alight2.walkM > 35) {
            legs.push({
              legType: 'WALK',
              instruction: `Camina desde ${alight2.stop.name} a tu destino`,
              durationMinutes: walk2Min,
              distanceMeters: alight2.walkM,
              fareMxn: 0,
              colorHex: '64748B',
              dashed: true,
              coordinates: [
                [alight2.stop.longitude, alight2.stop.latitude],
                [params.destLon, params.destLat],
              ],
            });
          }

          results.push({
            id: `tx-${board1.route.code}-${alight2.route.code}-${midIdx1}-${midIdx2}`,
            summaryTitle: `${board1.route.shortName} + ${alight2.route.shortName}`,
            itineraryType: 'ONE_TRANSFER',
            totalDurationMinutes:
              walk1Min + wait1.waitMin + ride1Min + walkTxMin + wait2.waitMin + ride2Min + walk2Min,
            totalWalkMeters: Math.round(board1.walkM + transferDistM + alight2.walkM),
            totalFareMxn: board1.route.fareMxn + alight2.route.fareMxn,
            transferCount: 1,
            accessible: true,
            legs,
          });
        }
      }
    }
  }

  // Deduplicar por par de rutas conservando la alternativa más rápida
  const bestBySignature = new Map<string, TripItinerary>();
  for (const it of results) {
    const sig = it.legs
      .filter((l) => l.legType === 'TRANSIT')
      .map((l) => l.routeCode)
      .join('->');
    const existing = bestBySignature.get(sig);
    if (!existing || it.totalDurationMinutes < existing.totalDurationMinutes) {
      bestBySignature.set(sig, it);
    }
  }

  return Array.from(bestBySignature.values())
    .sort((a, b) => a.totalDurationMinutes - b.totalDurationMinutes)
    .slice(0, 5);
}

