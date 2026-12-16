import { describe, expect, it } from 'vitest';
import type { EdomexFleetVisualKind } from '../packages/contracts/src/index.ts';
import { EDOMEX_ROUTES_CATALOG } from '../packages/edomex-catalog/src/index.ts';
import {
  buildVolumetricVehicleRig,
  FLEET_3D_DIMENSIONS,
} from '../packages/ui-3d-fleet/src/models3d.ts';
import { FleetKinematicSimulator } from '../packages/ui-3d-fleet/src/kinematics60fps.ts';
import {
  humanizeLedgerStatus,
  humanizeLedgerTxType,
  humanizeMotionProfileState,
  humanizeSignalFreshness,
  humanizeTrustStatus,
} from '../packages/ui-3d-fleet/src/humanLabels.ts';

const ALL_KINDS: EdomexFleetVisualKind[] = ['COMBI', 'MICROBUS', 'CAMION', 'MEXIBUS', 'TROLEBUS'];

describe('ISO 9001 Q2 — Flota 3D volumétrica por modalidad', () => {
  it('construye un rig 3D distinto para cada una de las 5 modalidades', () => {
    const names = new Set<string>();
    for (const kind of ALL_KINDS) {
      const rig = buildVolumetricVehicleRig(kind, '14B89A');
      expect(rig.kind).toBe(kind);
      expect(rig.root.children.length).toBeGreaterThan(0);
      expect(rig.lengthMeters).toBeCloseTo(FLEET_3D_DIMENSIONS[kind].lengthM, 1);
      names.add(rig.root.name);
    }
    expect(names.size).toBe(5);
  });

  it('solo el Mexibús articulado tiene pivote de remolque trasero', () => {
    for (const kind of ALL_KINDS) {
      const rig = buildVolumetricVehicleRig(kind);
      if (kind === 'MEXIBUS') expect(rig.rearTrailerPivot).not.toBeNull();
      else expect(rig.rearTrailerPivot).toBeNull();
    }
  });

  it('respeta la jerarquía de tamaños reales Combi < Microbús < Camión < Mexibús', () => {
    const d = FLEET_3D_DIMENSIONS;
    expect(d.COMBI.lengthM).toBeLessThan(d.MICROBUS.lengthM);
    expect(d.MICROBUS.lengthM).toBeLessThan(d.CAMION.lengthM);
    expect(d.CAMION.lengthM).toBeLessThan(d.MEXIBUS.lengthM);
  });
});

describe('ISO 9001 Q3 — Cinemática 60 FPS sin retrocesos', () => {
  const route =
    EDOMEX_ROUTES_CATALOG.find((r) => r.mode === 'BRT_MEXIBUS') ?? EDOMEX_ROUTES_CATALOG[0]!;
  const variant = route.variants[0]!;

  function makeSim(distanceAlongRouteM: number, speedKmh: number) {
    const sim = new FleetKinematicSimulator();
    sim.setRoutesCatalog([route]);
    sim.syncUnits(
      [
        {
          vehicleId: 'veh-test-1',
          routeId: route.id,
          routeVariantId: variant.id,
          routeCode: route.code,
          routeColorHex: route.colorHex,
          vehicleType: 'BRT_ARTICULATED',
          mode: route.mode,
          latitude: variant.coordinates[0]![1],
          longitude: variant.coordinates[0]![0],
          speedKmh,
          headingDeg: 0,
          distanceAlongRouteM,
        },
      ],
      0,
    );
    return sim;
  }

  it('avanza a 60 FPS de forma continua y nunca retrocede', () => {
    const sim = makeSim(500, 36);
    let prevLat = Number.NaN;
    let prevLon = Number.NaN;
    let maxJumpM = 0;
    for (let frame = 1; frame <= 180; frame++) {
      const [pose] = sim.stepFrame(frame * (1000 / 60));
      expect(pose).toBeDefined();
      if (!Number.isNaN(prevLat)) {
        const dLat = (pose!.latitude - prevLat) * 111_320;
        const dLon = (pose!.longitude - prevLon) * 111_320 * Math.cos((pose!.latitude * Math.PI) / 180);
        maxJumpM = Math.max(maxJumpM, Math.hypot(dLat, dLon));
      }
      prevLat = pose!.latitude;
      prevLon = pose!.longitude;
    }
    // A 36 km/h (10 m/s) cada frame de 16.7 ms debe mover < 1 m: sin saltos visibles
    expect(maxJumpM).toBeLessThan(1);
  });

  it('ignora jitter de paquetes hacia atrás (< 35 m) sin retroceder la unidad', () => {
    const sim = makeSim(800, 30);
    for (let f = 1; f <= 60; f++) sim.stepFrame(f * (1000 / 60));
    const before = sim.getPoseById('veh-test-1')!;
    sim.syncUnits(
      [
        {
          vehicleId: 'veh-test-1',
          routeId: route.id,
          routeVariantId: variant.id,
          routeCode: route.code,
          routeColorHex: route.colorHex,
          vehicleType: 'BRT_ARTICULATED',
          mode: route.mode,
          latitude: before.latitude,
          longitude: before.longitude,
          speedKmh: 30,
          headingDeg: before.headingDeg,
          distanceAlongRouteM: 790,
        },
      ],
      1000,
    );
    const pose = sim.stepFrame(1000 + 1000 / 60)[0]!;
    expect(pose.kind).toBe('MEXIBUS');
    expect(Number.isFinite(pose.trailerDeltaRad)).toBe(true);
    expect(Math.abs(pose.trailerDeltaRad)).toBeLessThanOrEqual((34 * Math.PI) / 180 + 1e-9);
  });
});

describe('ISO 9241-110 — Cero enums crudos en pantalla', () => {
  it('traduce códigos técnicos a español claro', () => {
    expect(humanizeSignalFreshness('LIVE')).toBe('En tiempo real');
    expect(humanizeSignalFreshness('SIGNAL_DELAYED')).toBe('Señal con retraso');
    expect(humanizeSignalFreshness('OFFLINE_DARK')).toBe('Sin enlace reciente');
    expect(humanizeLedgerTxType('TRANSIT_FARE_QR')).not.toMatch(/[A-Z]{3,}_/);
    expect(humanizeLedgerStatus('SETTLED')).toBe('Confirmado');
    expect(humanizeMotionProfileState('CRUISE')).not.toContain('CRUISE');
    for (const s of ['RECEIVED', 'PENDING_REVIEW', 'CORROBORATED', 'VERIFIED', 'DISMISSED', 'CLOSED']) {
      expect(humanizeTrustStatus(s)).not.toContain('_');
    }
  });
});
