import {
  EDOMEX_MOBILE_ROUTES,
  type MobileCatalogRoute,
  type MobileCatalogStop,
} from '../data/edomexFullCatalog.ts';
import { haversineDistanceM } from './compactTelemetry.ts';

export interface MobilePlannedLeg {
  type: 'WALK' | 'TRANSIT';
  label: string;
  routeCode?: string;
  colorHex?: string;
  minutes: number;
  distanceKm: number;
  fareMxn: number;
  coords: Array<[number, number]>;
}

export interface MobilePlannedItinerary {
  id: string;
  title: string;
  badge: string;
  totalMinutes: number;
  totalFareMxn: number;
  totalWalkMeters: number;
  transferCount: number;
  accessible: boolean;
  primaryRouteId: string;
  legs: MobilePlannedLeg[];
}

export interface FlattenedStopOption extends MobileCatalogStop {
  routeId: string;
  routeCode: string;
  regionCode: string;
}

export function listUniqueCatalogStops(): FlattenedStopOption[] {
  const seen = new Set<string>();
  const out: FlattenedStopOption[] = [];
  for (const r of EDOMEX_MOBILE_ROUTES) {
    for (const s of r.stops) {
      const key = s.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        ...s,
        routeId: r.id,
        routeCode: r.code,
        regionCode: r.regionCode,
      });
    }
  }
  return out;
}

function slicePolylineBetween(
  pts: ReadonlyArray<[number, number]>,
  a: MobileCatalogStop,
  b: MobileCatalogStop,
): Array<[number, number]> {
  if (pts.length < 2) {
    return [
      [a.latitude, a.longitude],
      [b.latitude, b.longitude],
    ];
  }
  let idxA = 0;
  let bestA = Number.POSITIVE_INFINITY;
  let idxB = pts.length - 1;
  let bestB = Number.POSITIVE_INFINITY;

  for (let i = 0; i < pts.length; i++) {
    const [lat, lon] = pts[i]!;
    const da = haversineDistanceM(lat, lon, a.latitude, a.longitude);
    const db = haversineDistanceM(lat, lon, b.latitude, b.longitude);
    if (da < bestA) {
      bestA = da;
      idxA = i;
    }
    if (db < bestB) {
      bestB = db;
      idxB = i;
    }
  }

  if (idxA <= idxB) {
    const sub = pts.slice(idxA, idxB + 1);
    return sub.length >= 2 ? sub : [[a.latitude, a.longitude], [b.latitude, b.longitude]];
  }
  const rev = pts.slice(idxB, idxA + 1).reverse();
  return rev.length >= 2 ? rev : [[a.latitude, a.longitude], [b.latitude, b.longitude]];
}

function nearestStopOnRoute(
  route: MobileCatalogRoute,
  lat: number,
  lon: number,
): { stop: MobileCatalogStop; distM: number; index: number } {
  let best = route.stops[0]!;
  let bestDist = Number.POSITIVE_INFINITY;
  let bestIdx = 0;
  for (let i = 0; i < route.stops.length; i++) {
    const s = route.stops[i]!;
    const d = haversineDistanceM(lat, lon, s.latitude, s.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = s;
      bestIdx = i;
    }
  }
  return { stop: best, distM: bestDist, index: bestIdx };
}

/**
 * Planificador multimodal puerta a puerta Origen -> Destino sobre las 22 líneas reales del Edomex.
 * Evalúa viajes directos y combinaciones con 1 transbordo, caminata de acceso y tarifa oficial MXN.
 */
export function planMobileDoorToDoorTrips(params: {
  origin: MobileCatalogStop;
  destination: MobileCatalogStop;
  accessibleOnly?: boolean;
}): MobilePlannedItinerary[] {
  const candidates: MobilePlannedItinerary[] = [];
  const routes = params.accessibleOnly
    ? EDOMEX_MOBILE_ROUTES.filter((r) => r.isAccessible)
    : EDOMEX_MOBILE_ROUTES;

  // 1. Corredores directos más cercanos al origen y destino
  for (const r of routes) {
    const nearO = nearestStopOnRoute(r, params.origin.latitude, params.origin.longitude);
    const nearD = nearestStopOnRoute(r, params.destination.latitude, params.destination.longitude);
    if (nearO.stop.stopId === nearD.stop.stopId) continue;
    if (nearO.distM > 14_000 || nearD.distM > 14_000) continue;

    const walk1M = Math.round(nearO.distM);
    const walk2M = Math.round(nearD.distM);
    const totalWalkM = walk1M + walk2M;
    const transitDistM = Math.max(
      1200,
      haversineDistanceM(
        nearO.stop.latitude,
        nearO.stop.longitude,
        nearD.stop.latitude,
        nearD.stop.longitude,
      ) * 1.24,
    );
    const walk1Min = Math.max(1, Math.round(walk1M / 76));
    const walk2Min = Math.max(1, Math.round(walk2M / 76));
    const waitMin = Math.max(2, Math.round(r.frequencyPeakMin * 0.5));
    const rideMin = Math.max(4, Math.round((transitDistM / 1000 / 24) * 60));
    const totalMinutes = walk1Min + waitMin + rideMin + walk2Min;

    const legs: MobilePlannedLeg[] = [];
    if (walk1M > 60) {
      legs.push({
        type: 'WALK',
        label: `Camina a ${nearO.stop.name}`,
        minutes: walk1Min,
        distanceKm: Number((walk1M / 1000).toFixed(2)),
        fareMxn: 0,
        coords: [
          [params.origin.latitude, params.origin.longitude],
          [nearO.stop.latitude, nearO.stop.longitude],
        ],
      });
    }
    legs.push({
      type: 'TRANSIT',
      label: `Aborda ${r.code} (${nearO.stop.name} → ${nearD.stop.name})`,
      routeCode: r.code,
      colorHex: r.colorHex,
      minutes: rideMin + waitMin,
      distanceKm: Number((transitDistM / 1000).toFixed(1)),
      fareMxn: r.fareMxn,
      coords: slicePolylineBetween(r.idaPts, nearO.stop, nearD.stop),
    });
    if (walk2M > 60) {
      legs.push({
        type: 'WALK',
        label: `Camina desde ${nearD.stop.name} a tu destino`,
        minutes: walk2Min,
        distanceKm: Number((walk2M / 1000).toFixed(2)),
        fareMxn: 0,
        coords: [
          [nearD.stop.latitude, nearD.stop.longitude],
          [params.destination.latitude, params.destination.longitude],
        ],
      });
    }

    candidates.push({
      id: `direct-${r.id}`,
      title: `${r.code} · ${r.shortName}`,
      badge: 'Viaje directo',
      totalMinutes,
      totalFareMxn: r.fareMxn,
      totalWalkMeters: totalWalkM,
      transferCount: 0,
      accessible: r.isAccessible,
      primaryRouteId: r.id,
      legs,
    });
  }

  // 2. Opciones con 1 transbordo entre corredores que se conectan a < 2.2 km
  for (let i = 0; i < routes.length; i++) {
    const r1 = routes[i]!;
    const nearO = nearestStopOnRoute(r1, params.origin.latitude, params.origin.longitude);
    if (nearO.distM > 9000) continue;

    for (let j = 0; j < routes.length; j++) {
      if (i === j) continue;
      const r2 = routes[j]!;
      const nearD = nearestStopOnRoute(r2, params.destination.latitude, params.destination.longitude);
      if (nearD.distM > 9000) continue;

      // Buscar mejor nodo de intercambio entre r1 y r2
      let bestHubA = r1.stops[0]!;
      let bestHubB = r2.stops[0]!;
      let bestTransferM = Number.POSITIVE_INFINITY;
      for (const sA of r1.stops) {
        if (sA.stopId === nearO.stop.stopId) continue;
        for (const sB of r2.stops) {
          if (sB.stopId === nearD.stop.stopId) continue;
          const d = haversineDistanceM(sA.latitude, sA.longitude, sB.latitude, sB.longitude);
          if (d < bestTransferM) {
            bestTransferM = d;
            bestHubA = sA;
            bestHubB = sB;
          }
        }
      }
      if (bestTransferM > 2200) continue;

      const d1M = Math.max(
        1000,
        haversineDistanceM(
          nearO.stop.latitude,
          nearO.stop.longitude,
          bestHubA.latitude,
          bestHubA.longitude,
        ) * 1.22,
      );
      const d2M = Math.max(
        1000,
        haversineDistanceM(
          bestHubB.latitude,
          bestHubB.longitude,
          nearD.stop.latitude,
          nearD.stop.longitude,
        ) * 1.22,
      );
      const walkTotalM = Math.round(nearO.distM + bestTransferM + nearD.distM);
      const ride1Min = Math.max(4, Math.round((d1M / 1000 / 25) * 60)) + 2;
      const ride2Min = Math.max(4, Math.round((d2M / 1000 / 25) * 60)) + 3;
      const walkMin = Math.max(2, Math.round(walkTotalM / 76));
      const totalMinutes = ride1Min + ride2Min + walkMin;

      candidates.push({
        id: `xfer-${r1.id}-${r2.id}`,
        title: `${r1.code} + ${r2.code}`,
        badge: '1 transbordo',
        totalMinutes,
        totalFareMxn: r1.fareMxn + r2.fareMxn,
        totalWalkMeters: walkTotalM,
        transferCount: 1,
        accessible: r1.isAccessible && r2.isAccessible,
        primaryRouteId: r1.id,
        legs: [
          {
            type: 'TRANSIT',
            label: `${r1.code}: ${nearO.stop.name} → ${bestHubA.name}`,
            routeCode: r1.code,
            colorHex: r1.colorHex,
            minutes: ride1Min,
            distanceKm: Number((d1M / 1000).toFixed(1)),
            fareMxn: r1.fareMxn,
            coords: slicePolylineBetween(r1.idaPts, nearO.stop, bestHubA),
          },
          {
            type: 'WALK',
            label: `Transbordo en ${bestHubB.name}`,
            minutes: Math.max(2, Math.round(bestTransferM / 76)),
            distanceKm: Number((bestTransferM / 1000).toFixed(2)),
            fareMxn: 0,
            coords: [
              [bestHubA.latitude, bestHubA.longitude],
              [bestHubB.latitude, bestHubB.longitude],
            ],
          },
          {
            type: 'TRANSIT',
            label: `${r2.code}: ${bestHubB.name} → ${nearD.stop.name}`,
            routeCode: r2.code,
            colorHex: r2.colorHex,
            minutes: ride2Min,
            distanceKm: Number((d2M / 1000).toFixed(1)),
            fareMxn: r2.fareMxn,
            coords: slicePolylineBetween(r2.idaPts, bestHubB, nearD.stop),
          },
        ],
      });
    }
  }

  candidates.sort((a, b) => a.totalMinutes - b.totalMinutes || a.transferCount - b.transferCount);
  return candidates.slice(0, 4);
}
