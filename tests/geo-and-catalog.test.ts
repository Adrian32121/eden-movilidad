import { describe, expect, it } from 'vitest';
import {
  ALL_EDOMEX_JURISDICTIONS,
  EDOMEX_ALL_125_MUNICIPALITY_NAMES,
  EDOMEX_ORGANIZATIONS,
  EDOMEX_ROUTES_CATALOG,
} from '@eden/edomex-catalog';
import {
  computeUpcomingStopEtas,
  encodeGeohash,
  haversineMeters,
  planOriginDestinationTrips,
  slicePolylineBetweenMeters,
  snapPointToPolyline,
  validateKinematics,
} from '@eden/geo-engine';

describe('Eden Movilidad — Catálogo Estatal Edomex y Motor Geoespacial', () => {
  it('incluye los 125 municipios oficiales del Estado de México, 6 regiones y 22 corredores (mexibús, camiones, microbuses y combis)', () => {
    expect(EDOMEX_ALL_125_MUNICIPALITY_NAMES.length).toBe(125);
    const regions = ALL_EDOMEX_JURISDICTIONS.filter((j) => j.level === 'REGION');
    expect(regions.length).toBe(6);
    expect(EDOMEX_ORGANIZATIONS.length).toBeGreaterThanOrEqual(7);
    expect(EDOMEX_ROUTES_CATALOG.length).toBe(22);
    expect(EDOMEX_ROUTES_CATALOG.some((r) => r.mode === 'COMBI_ALIMENTADORA')).toBe(true);
    expect(EDOMEX_ROUTES_CATALOG.some((r) => r.mode === 'MICROBUS_CONCESIONADO')).toBe(true);

    // Verifica que las rutas terrestres sigan calles reales de OpenStreetMap (>150 vértices por corredor)
    const mexibusL1 = EDOMEX_ROUTES_CATALOG.find((r) => r.code === 'MXB-L1')!;
    expect(mexibusL1.variants[0]!.coordinates.length).toBeGreaterThan(200);
    expect(mexibusL1.variants[0]!.totalLengthM).toBeGreaterThan(20_000);
  });

  it('proyecta coordenadas sobre polilíneas reales (snap-to-route) y detecta desviaciones de corredor', () => {
    const tollocan = EDOMEX_ROUTES_CATALOG.find((r) => r.code === 'TOL-01')!;
    const variant = tollocan.variants[0]!;
    const stop2 = variant.stops[1]!;

    const onRoute = snapPointToPolyline(stop2.latitude, stop2.longitude, variant.coordinates);
    expect(onRoute.perpendicularDistanceM).toBeLessThan(120);
    expect(onRoute.progressRatio).toBeGreaterThan(0);
    expect(onRoute.progressRatio).toBeLessThan(1);

    // Punto desplazado ~1.1 km al norte de Paseo Tollocan -> fuera de corredor
    const offRoute = snapPointToPolyline(stop2.latitude + 0.01, stop2.longitude, variant.coordinates);
    expect(offRoute.perpendicularDistanceM).toBeGreaterThan(tollocan.corridorBufferM);
  });

  it('detecta fraude Fake GPS (mockLocation), incoherencia IMU y saltos cinemáticos imposibles', () => {
    const mockRes = validateKinematics({
      curr: {
        latitude: 19.285,
        longitude: -99.655,
        timestampMs: 1_700_000_005_000,
        speedKmh: 35,
        accuracyM: 6,
        isMockLocation: true,
      },
    });
    expect(mockRes.valid).toBe(false);
    expect(mockRes.quarantine).toBe(true);
    expect(mockRes.reasonCode).toBe('MOCK_LOCATION_QUARANTINED');

    const imuSpoof = validateKinematics({
      curr: {
        latitude: 19.285,
        longitude: -99.655,
        timestampMs: 1_700_000_005_000,
        speedKmh: 45,
        accuracyM: 5,
        isMockLocation: false,
        imuMotionEnergy: 0.0001,
      },
    });
    expect(imuSpoof.valid).toBe(false);
    expect(imuSpoof.quarantine).toBe(true);

    // Salto de ~11 km en 3 segundos (> 13,000 km/h) -> teletransportación imposible
    const jumpRes = validateKinematics({
      prev: {
        latitude: 19.285,
        longitude: -99.655,
        timestampMs: 1_700_000_000_000,
        speedKmh: 30,
      },
      curr: {
        latitude: 19.385,
        longitude: -99.655,
        timestampMs: 1_700_000_003_000,
        speedKmh: 30,
        accuracyM: 8,
        isMockLocation: false,
      },
    });
    expect(jumpRes.valid).toBe(false);
    expect(jumpRes.quarantine).toBe(true);
    expect(jumpRes.reasonCode).toBe('KINEMATIC_IMPOSSIBLE_JUMP');
  });

  it('calcula ETAs con histéresis suave y planifica viajes Origen-Destino directos y con transbordo', () => {
    const ins = EDOMEX_ROUTES_CATALOG.find((r) => r.code === 'INS-C1')!;
    const variant = ins.variants[0]!;
    const etas = computeUpcomingStopEtas({
      vehicleDistanceAlongRouteM: 1200,
      observedSpeedKmh: 28,
      historicalCorridorSpeedKmh: 25,
      stops: variant.stops,
    });
    expect(etas.length).toBeGreaterThanOrEqual(4);
    expect(etas[0]!.etaSeconds).toBeLessThan(etas[etas.length - 1]!.etaSeconds);

    // Viaje con transbordo: Toreo Cuatro Caminos -> Las Américas Ecatepec
    const itineraries = planOriginDestinationTrips({
      originLat: 19.4596,
      originLon: -99.2158,
      destLat: 19.5824,
      destLon: -99.0168,
      routes: EDOMEX_ROUTES_CATALOG,
    });
    expect(itineraries.length).toBeGreaterThanOrEqual(1);
    const first = itineraries[0]!;
    expect(first.legs.some((l) => l.legType === 'TRANSIT')).toBe(true);
    const transitLeg = first.legs.find((l) => l.legType === 'TRANSIT')!;
    expect(transitLeg.coordinates.length).toBeGreaterThan(5);

    const sliced = slicePolylineBetweenMeters(variant.coordinates, 500, 4500);
    expect(sliced.length).toBeGreaterThan(3);
    expect(encodeGeohash(19.2925, -99.6557, 6)).toHaveLength(6);
    expect(haversineMeters(19.2925, -99.6557, 19.2774, -99.6428)).toBeGreaterThan(1500);
  });
});
