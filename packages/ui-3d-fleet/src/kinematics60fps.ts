import type {
  EdomexFleetVisualKind,
  LiveVehicleState,
  TransitMode,
  TransitRoute,
  VehicleType,
} from '@eden/contracts';
import { resolveFleetVisualKind } from '@eden/contracts';
import {
  getIndexedPolyline,
  type IndexedPolyline,
  interpolateBearingDeg,
  type PolylineSamplePoint,
  snapPointToPolyline,
} from '@eden/geo-engine';

export interface KinematicUnitInput {
  vehicleId: string;
  routeId: string;
  routeVariantId: string;
  routeCode: string;
  routeColorHex: string;
  vehicleType: VehicleType;
  mode?: TransitMode;
  latitude: number;
  longitude: number;
  speedKmh: number;
  headingDeg: number;
  distanceAlongRouteM?: number;
  isOffRoute?: boolean;
  isSelected?: boolean;
  isFollowed?: boolean;
  isOfflineDark?: boolean;
  rawVehicle?: LiveVehicleState;
}

export interface KinematicUnitPose {
  vehicleId: string;
  kind: EdomexFleetVisualKind;
  routeColorHex: string;
  latitude: number;
  longitude: number;
  headingDeg: number;
  trailerDeltaRad: number;
  speedKmh: number;
  isOffRoute: boolean;
  isSelected: boolean;
  isFollowed: boolean;
  isOfflineDark: boolean;
  rawVehicle?: LiveVehicleState;
}

interface InternalTrackedUnit {
  input: KinematicUnitInput;
  kind: EdomexFleetVisualKind;
  variantId: string;
  visualDistanceM: number;
  targetServerDistanceM: number;
  serverTimestampMs: number;
  serverSpeedMps: number;
  visualLat: number;
  visualLon: number;
  visualHeadingDeg: number;
  trailerDeltaRad: number;
}

function shortestSignedAngleDeg(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

/**
 * Integrador cinemático Dead-Reckoning + Corrección de Fase Críticamente Amortiguada a 60 FPS.
 * Cero asignaciones por frame en muestreo y cero llamadas a GeoJSONSource.setData.
 */
export class FleetKinematicSimulator {
  private readonly variantPolylines = new Map<string, IndexedPolyline>();
  private readonly routeModeById = new Map<string, TransitMode>();
  private readonly units = new Map<string, InternalTrackedUnit>();
  private readonly scratchLead: PolylineSamplePoint = {
    latitude: 0,
    longitude: 0,
    headingDeg: 0,
    distanceM: 0,
    progressRatio: 0,
    segmentIndex: 0,
  };
  private readonly scratchTrailer: PolylineSamplePoint = {
    latitude: 0,
    longitude: 0,
    headingDeg: 0,
    distanceM: 0,
    progressRatio: 0,
    segmentIndex: 0,
  };

  private lastFrameMs = 0;

  public setRoutesCatalog(routes: readonly TransitRoute[]): void {
    this.variantPolylines.clear();
    this.routeModeById.clear();
    for (const r of routes) {
      this.routeModeById.set(r.id, r.mode);
      for (const v of r.variants) {
        if (v.coordinates.length >= 2) {
          this.variantPolylines.set(v.id, getIndexedPolyline(v.coordinates));
        }
      }
    }
  }

  public syncUnits(incoming: readonly KinematicUnitInput[], nowMs = performance.now()): void {
    const activeIds = new Set<string>();

    for (const item of incoming) {
      activeIds.add(item.vehicleId);
      const mode = item.mode ?? this.routeModeById.get(item.routeId);
      const kind = resolveFleetVisualKind(item.vehicleType, mode);
      const poly = this.variantPolylines.get(item.routeVariantId);

      let serverDistM = item.distanceAlongRouteM ?? 0;
      if (poly && (item.distanceAlongRouteM === undefined || item.distanceAlongRouteM < 0)) {
        // Solo al recibir paquete nuevo (~1 Hz), jamás por frame
        serverDistM = item.distanceAlongRouteM ?? 0;
      }

      const speedMps = Math.max(0, Math.min(36, item.speedKmh / 3.6));
      const existing = this.units.get(item.vehicleId);

      if (!existing || existing.variantId !== item.routeVariantId) {
        let initLat = item.latitude;
        let initLon = item.longitude;
        let initHeading = item.headingDeg;
        if (poly && poly.totalLengthM > 0 && serverDistM > 0) {
          poly.sampleAtDistance(serverDistM, this.scratchLead);
          initLat = this.scratchLead.latitude;
          initLon = this.scratchLead.longitude;
          initHeading = this.scratchLead.headingDeg;
        }
        this.units.set(item.vehicleId, {
          input: item,
          kind,
          variantId: item.routeVariantId,
          visualDistanceM: serverDistM,
          targetServerDistanceM: serverDistM,
          serverTimestampMs: nowMs,
          serverSpeedMps: speedMps,
          visualLat: initLat,
          visualLon: initLon,
          visualHeadingDeg: initHeading,
          trailerDeltaRad: 0,
        });
      } else {
        existing.input = item;
        existing.kind = kind;
        existing.serverSpeedMps = speedMps;

        if (poly && poly.totalLengthM > 0) {
          const jumpDelta = serverDistM - existing.visualDistanceM;
          // Si la unidad reinició vuelta en la terminal (salto inverso > 45% de la ruta), reanclar limpiamente
          if (Math.abs(jumpDelta) > poly.totalLengthM * 0.45) {
            existing.visualDistanceM = serverDistM;
          }
          // Nunca retroceder por jitter menor de paquetes
          existing.targetServerDistanceM =
            jumpDelta < 0 && jumpDelta > -35
              ? existing.visualDistanceM
              : serverDistM;
          existing.serverTimestampMs = nowMs;
        } else {
          existing.visualLat = item.latitude;
          existing.visualLon = item.longitude;
          existing.serverTimestampMs = nowMs;
        }
      }
    }

    for (const id of this.units.keys()) {
      if (!activeIds.has(id)) {
        this.units.delete(id);
      }
    }
  }

  public syncFromLiveVehicles(
    vehicles: readonly LiveVehicleState[],
    opts?: {
      selectedVehicleId?: string | null;
      followedVehicleId?: string | null;
      routesById?: ReadonlyMap<string, TransitRoute>;
    },
  ): void {
    const mapped: KinematicUnitInput[] = vehicles.map((v) => {
      const route = opts?.routesById?.get(v.routeId);
      const poly = this.variantPolylines.get(v.routeVariantId);
      let distM = v.distanceAlongRouteM;
      if (
        (distM === undefined || distM <= 0) &&
        poly &&
        route
      ) {
        const variant = route.variants.find((vr) => vr.id === v.routeVariantId);
        if (variant) {
          distM = snapPointToPolyline(v.snappedLatitude, v.snappedLongitude, variant.coordinates)
            .distanceAlongRouteM;
        }
      }
      return {
        vehicleId: v.vehicleId,
        routeId: v.routeId,
        routeVariantId: v.routeVariantId,
        routeCode: v.routeCode,
        routeColorHex: v.routeColorHex,
        vehicleType: v.vehicleType,
        mode: route?.mode,
        latitude: v.snappedLatitude,
        longitude: v.snappedLongitude,
        speedKmh: v.speedKmh,
        headingDeg: v.headingDeg,
        distanceAlongRouteM: distM,
        isOffRoute: v.isOffRoute,
        isSelected: opts?.selectedVehicleId === v.vehicleId,
        isFollowed: opts?.followedVehicleId === v.vehicleId,
        isOfflineDark: v.signalFreshness === 'OFFLINE_DARK',
        rawVehicle: v,
      };
    });
    this.syncUnits(mapped);
  }

  public get unitCount(): number {
    return this.units.size;
  }

  /**
   * Avanza la simulación física un paso dt (clampeado a <= 0.05 s para estabilidad)
   * y devuelve las poses listas para escribir directo en matrices Three.js.
   */
  public stepFrame(nowMs = performance.now(), reducedMotion = false): KinematicUnitPose[] {
    const rawDtSec = this.lastFrameMs > 0 ? (nowMs - this.lastFrameMs) / 1000 : 1 / 60;
    this.lastFrameMs = nowMs;
    const dt = Math.max(0.001, Math.min(0.05, rawDtSec));

    const poses: KinematicUnitPose[] = [];

    for (const u of this.units.values()) {
      const poly = this.variantPolylines.get(u.variantId);

      if (poly && poly.totalLengthM > 0 && !u.input.isOffRoute) {
        if (reducedMotion) {
          u.visualDistanceM = u.targetServerDistanceM;
        } else {
          // Proyección dead-reckoning donde debería ir el servidor ahora mismo
          const ageSincePacketSec = Math.min(2.4, Math.max(0, (nowMs - u.serverTimestampMs) / 1000));
          const projectedTargetM = Math.min(
            poly.totalLengthM,
            u.targetServerDistanceM + u.serverSpeedMps * ageSincePacketSec,
          );

          // Convergencia de fase suavemente amortiguada (~1.05 s de constante de tiempo)
          const phaseErrorM = projectedTargetM - u.visualDistanceM;
          const correctionGain = 1.0 / 1.05;
          let stepVelocityMps = u.serverSpeedMps + phaseErrorM * correctionGain;
          // Nunca retroceder mientras la unidad reporta avance positivo
          if (u.serverSpeedMps > 0.3 && stepVelocityMps < 0) {
            stepVelocityMps = u.serverSpeedMps * 0.15;
          }
          // Tope físico razonable para evitar acelerones artificiales
          stepVelocityMps = Math.max(-8, Math.min(42, stepVelocityMps));
          u.visualDistanceM = Math.max(
            0,
            Math.min(poly.totalLengthM, u.visualDistanceM + stepVelocityMps * dt),
          );
        }

        poly.sampleAtDistance(u.visualDistanceM, this.scratchLead);
        u.visualLat = this.scratchLead.latitude;
        u.visualLon = this.scratchLead.longitude;

        const headingAlpha = reducedMotion ? 1 : 1 - Math.exp(-11 * dt);
        u.visualHeadingDeg = interpolateBearingDeg(
          u.visualHeadingDeg,
          this.scratchLead.headingDeg,
          headingAlpha,
        );

        // Articulación realista del remolque trasero del Mexibús (tangente 8.4 m atrás en la polilínea)
        if (u.kind === 'MEXIBUS') {
          const rearSampleM = Math.max(0, u.visualDistanceM - 8.4);
          poly.sampleAtDistance(rearSampleM, this.scratchTrailer);
          const deltaDeg = shortestSignedAngleDeg(
            u.visualHeadingDeg,
            this.scratchTrailer.headingDeg,
          );
          const clampedDeg = Math.max(-34, Math.min(34, deltaDeg));
          u.trailerDeltaRad = (clampedDeg * Math.PI) / 180;
        } else {
          u.trailerDeltaRad = 0;
        }
      } else {
        // Fuera de ruta o sin polilínea indexada: amortiguamiento exponencial directo en WGS84
        const posAlpha = reducedMotion ? 1 : 1 - Math.exp(-7.5 * dt);
        u.visualLat += (u.input.latitude - u.visualLat) * posAlpha;
        u.visualLon += (u.input.longitude - u.visualLon) * posAlpha;
        u.visualHeadingDeg = interpolateBearingDeg(
          u.visualHeadingDeg,
          u.input.headingDeg,
          posAlpha,
        );
        u.trailerDeltaRad = 0;
      }

      poses.push({
        vehicleId: u.input.vehicleId,
        kind: u.kind,
        routeColorHex: u.input.routeColorHex,
        latitude: u.visualLat,
        longitude: u.visualLon,
        headingDeg: u.visualHeadingDeg,
        trailerDeltaRad: u.trailerDeltaRad,
        speedKmh: u.input.speedKmh,
        isOffRoute: Boolean(u.input.isOffRoute),
        isSelected: Boolean(u.input.isSelected),
        isFollowed: Boolean(u.input.isFollowed),
        isOfflineDark: Boolean(u.input.isOfflineDark),
        rawVehicle: u.input.rawVehicle,
      });
    }

    return poses;
  }

  public getPoseById(vehicleId: string): KinematicUnitPose | null {
    const u = this.units.get(vehicleId);
    if (!u) return null;
    return {
      vehicleId: u.input.vehicleId,
      kind: u.kind,
      routeColorHex: u.input.routeColorHex,
      latitude: u.visualLat,
      longitude: u.visualLon,
      headingDeg: u.visualHeadingDeg,
      trailerDeltaRad: u.trailerDeltaRad,
      speedKmh: u.input.speedKmh,
      isOffRoute: Boolean(u.input.isOffRoute),
      isSelected: Boolean(u.input.isSelected),
      isFollowed: Boolean(u.input.isFollowed),
      isOfflineDark: Boolean(u.input.isOfflineDark),
      rawVehicle: u.input.rawVehicle,
    };
  }
}
