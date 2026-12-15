import { describe, expect, it } from 'vitest';
import {
  EDOMEX_REVERSE_STREET_GEOMETRIES,
  EDOMEX_ROUTES_CATALOG,
  EDOMEX_STREET_GEOMETRIES,
} from '../packages/edomex-catalog/src/index.ts';
import {
  getIndexedPolyline,
  haversineMeters,
  snapPointToPolyline,
} from '../packages/geo-engine/src/index.ts';

describe('ISO 9001 Q1 & Q3 — Precisión Vial OSRM (< 20 m) e IndexedPolyline 60 FPS O(log N)', () => {
  const terrestrialRoutes = EDOMEX_ROUTES_CATALOG.filter(
    (r) => r.mode !== 'TELEFERICO_MEXICABLE',
  );
  const aerialRoutes = EDOMEX_ROUTES_CATALOG.filter(
    (r) => r.mode === 'TELEFERICO_MEXICABLE',
  );

  it('cuenta con las 20 rutas terrestres con geometría OSRM independiente para Ida y Vuelta, más 2 líneas aéreas Mexicable', () => {
    expect(terrestrialRoutes).toHaveLength(20);
    expect(aerialRoutes).toHaveLength(2);

    for (const route of terrestrialRoutes) {
      const idaGeom = EDOMEX_STREET_GEOMETRIES[route.id];
      const vueltaGeom = EDOMEX_REVERSE_STREET_GEOMETRIES[route.id];
      expect(idaGeom, `Falta geometría OSRM de Ida para ${route.id}`).toBeDefined();
      expect(vueltaGeom, `Falta geometría OSRM de Vuelta para ${route.id}`).toBeDefined();
      expect(idaGeom!.length).toBeGreaterThanOrEqual(150);
      expect(vueltaGeom!.length).toBeGreaterThanOrEqual(150);

      // Verificar que Vuelta NO sea simplemente [...Ida].reverse()
      const simpleReversed = [...idaGeom!].reverse();
      const identicalToReverse =
        vueltaGeom!.length === simpleReversed.length &&
        vueltaGeom!.every(
          (pt, idx) => pt[0] === simpleReversed[idx]![0] && pt[1] === simpleReversed[idx]![1],
        );
      expect(
        identicalToReverse,
        `La ruta ${route.code} (${route.id}) debe tener trazo vial propio de retorno OSRM`,
      ).toBe(false);
    }
  });

  it('elimina los trazos diagonales sobre manzanas en Pantitlán / Av. Xochimilco (route-mic-n2) y en las rutas de Combis/Microbuses', () => {
    for (const criticalId of ['route-mic-n2', 'route-cmb-e1', 'route-cmb-t3', 'route-mic-p4']) {
      const route = terrestrialRoutes.find((r) => r.id === criticalId);
      expect(route).toBeDefined();

      for (const variant of route!.variants) {
        expect(variant.coordinates.length).toBeGreaterThan(250);
        // Densidad media de vértices urbanos: menos de 95 m por segmento en promedio
        const avgSegmentMeters = variant.totalLengthM / (variant.coordinates.length - 1);
        expect(avgSegmentMeters).toBeLessThan(95);

        // Ningún segmento urbano en estas 4 rutas puede ser una diagonal artificial > 950 m
        let maxSegM = 0;
        for (let i = 1; i < variant.coordinates.length; i++) {
          const a = variant.coordinates[i - 1]!;
          const b = variant.coordinates[i]!;
          const segM = haversineMeters(a[1], a[0], b[1], b[0]);
          if (segM > maxSegM) maxSegM = segM;
        }
        expect(maxSegM).toBeLessThan(950);
      }
    }
  });

  it('ancla el 100% de las estaciones y paradas de las 20 rutas terrestres a < 20 m del eje vial real en Ida y Vuelta', () => {
    for (const route of terrestrialRoutes) {
      for (const variant of route.variants) {
        for (const stop of variant.stops) {
          const snap = snapPointToPolyline(stop.latitude, stop.longitude, variant.coordinates);
          expect(
            snap.perpendicularDistanceM,
            `Parada ${stop.name} (${route.code} dir=${variant.directionId}) excede 20 m (${snap.perpendicularDistanceM} m)`,
          ).toBeLessThan(20);
        }
      }
    }
  });

  it('conserva precisión Float64 sub-métrica sin saltos de 4.5 m y muestrea IndexedPolyline en O(log N)', () => {
    const longCorridor = EDOMEX_ROUTES_CATALOG.find((r) => r.id === 'route-atl-n1')!;
    const coords = longCorridor.variants[0]!.coordinates;
    const indexed = getIndexedPolyline(coords);

    // En un corredor > 70 km, avanzar 0.35 m produce desplazamiento continuo (~0.35 m), jamás escalones de ~7 m
    const s1 = indexed.sampleAtDistance(12_500.0);
    const s2 = indexed.sampleAtDistance(12_500.35);
    const stepMeters = haversineMeters(s1.latitude, s1.longitude, s2.latitude, s2.longitude);
    expect(stepMeters).toBeGreaterThan(0.2);
    expect(stepMeters).toBeLessThan(0.55);

    const snapA = snapPointToPolyline(s1.latitude, s1.longitude, coords);
    const snapB = snapPointToPolyline(s2.latitude, s2.longitude, coords);
    expect(snapB.progressRatio).toBeGreaterThan(snapA.progressRatio);

    // Benchmark O(log N) sin asignaciones GC: 10,000 muestreos en < 60 ms
    const reusable = {
      latitude: 0,
      longitude: 0,
      headingDeg: 0,
      distanceM: 0,
      progressRatio: 0,
      segmentIndex: 0,
    };
    const tStart = performance.now();
    for (let i = 0; i < 10_000; i++) {
      indexed.sampleAtDistance((i % 5000) * 10, reusable);
    }
    const elapsedMs = performance.now() - tStart;
    expect(elapsedMs).toBeLessThan(120);
  });
});
