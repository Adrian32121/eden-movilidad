import { useEffect, useMemo, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { LiveVehicleState, TransitRoute, TripItinerary } from '@eden/contracts';
import { interpolateBearingDeg, samplePointAlongPolyline } from '@eden/geo-engine';
import { computeEffectiveFreshness, formatAgeSeconds } from '../lib/formatters.ts';
import {
  getVehicleKindLabel,
  getVehicleSpriteId,
  registerEdenTransitVehicleSprites,
} from '../lib/vehicleSprites.ts';
import type { CivicThemeMode, GeoPointSelection, MapClickMode } from '../types/citizen.ts';

const STYLE_SOLAR =
  import.meta.env.VITE_MAP_STYLE_LIGHT ||
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
const STYLE_NIGHT =
  import.meta.env.VITE_MAP_STYLE_DARK ||
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const OSM_FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm' }],
};

interface InterpVehicle {
  fromLat: number;
  fromLon: number;
  toLat: number;
  toLon: number;
  fromRatio: number;
  toRatio: number;
  visualBearing: number;
  targetBearing: number;
  startedAtMs: number;
  durationMs: number;
  vehicle: LiveVehicleState;
}

export interface CitizenMapProps {
  theme: CivicThemeMode;
  lowDataMode: boolean;
  routes: TransitRoute[];
  selectedRouteId: string | null;
  directionId: 0 | 1;
  selectedStopId: string | null;
  liveVehicles: LiveVehicleState[];
  followedVehicleId?: string | null;
  pitch3d?: boolean;
  selectedItinerary: TripItinerary | null;
  originPoint: GeoPointSelection | null;
  destinationPoint: GeoPointSelection | null;
  mapClickMode: MapClickMode;
  onSelectRoute: (routeId: string) => void;
  onSelectStop: (stopId: string, routeId: string) => void;
  onSelectVehicle?: (vehicleId: string) => void;
  onMapPickCoordinate: (lat: number, lon: number) => void;
}

export function CitizenMap(props: CitizenMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const interpRef = useRef<Map<string, InterpVehicle>>(new Map());
  const rafRef = useRef<number | null>(null);

  const clickModeRef = useRef(props.mapClickMode);
  clickModeRef.current = props.mapClickMode;
  const followedIdRef = useRef(props.followedVehicleId ?? null);
  followedIdRef.current = props.followedVehicleId ?? null;

  const onPickRef = useRef(props.onMapPickCoordinate);
  onPickRef.current = props.onMapPickCoordinate;
  const onSelectStopRef = useRef(props.onSelectStop);
  onSelectStopRef.current = props.onSelectStop;
  const onSelectRouteRef = useRef(props.onSelectRoute);
  onSelectRouteRef.current = props.onSelectRoute;
  const onSelectVehRef = useRef(props.onSelectVehicle);
  onSelectVehRef.current = props.onSelectVehicle;

  const variantCoordsById = useMemo(() => {
    const map = new Map<string, [number, number][]>();
    for (const r of props.routes) {
      for (const v of r.variants) {
        map.set(v.id, v.coordinates);
      }
    }
    return map;
  }, [props.routes]);

  const variantCoordsRef = useRef(variantCoordsById);
  variantCoordsRef.current = variantCoordsById;

  const ensureLayers = (map: maplibregl.Map, mode: CivicThemeMode) => {
    const casingColor = mode === 'night' ? '#05080c' : '#ffffff';
    registerEdenTransitVehicleSprites(map);

    for (const srcId of [
      'cit-routes-src',
      'cit-stops-src',
      'cit-itinerary-transit-src',
      'cit-itinerary-walk-src',
      'cit-pins-src',
      'cit-vehicles-src',
    ]) {
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
    }

    // 1. Red completa de líneas sobre calles OSM (doble trazo Google Maps Transit)
    if (!map.getLayer('cit-routes-casing')) {
      map.addLayer({
        id: 'cit-routes-casing',
        type: 'line',
        source: 'cit-routes-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 9.5, 4.8],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.24, 0.9],
        },
      });
    } else {
      map.setPaintProperty('cit-routes-casing', 'line-color', casingColor);
    }

    if (!map.getLayer('cit-routes-core')) {
      map.addLayer({
        id: 'cit-routes-core',
        type: 'line',
        source: 'cit-routes-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 5.6, 2.8],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.22, 0.95],
        },
      });
    }

    // 2. Itinerario Origen-Destino: tramos en transporte público
    if (!map.getLayer('cit-itin-casing')) {
      map.addLayer({
        id: 'cit-itin-casing',
        type: 'line',
        source: 'cit-itinerary-transit-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': 11,
        },
      });
    } else {
      map.setPaintProperty('cit-itin-casing', 'line-color', casingColor);
    }

    if (!map.getLayer('cit-itin-core')) {
      map.addLayer({
        id: 'cit-itin-core',
        type: 'line',
        source: 'cit-itinerary-transit-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 6.6,
        },
      });
    }

    // 3. Itinerario Origen-Destino: tramos peatonales punteados
    if (!map.getLayer('cit-itin-walk')) {
      map.addLayer({
        id: 'cit-itin-walk',
        type: 'line',
        source: 'cit-itinerary-walk-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': mode === 'night' ? '#94A3B8' : '#334155',
          'line-width': 4.2,
          'line-dasharray': [1.6, 1.8],
        },
      });
    }

    // 4. Estaciones y CETRAM
    if (!map.getLayer('cit-stops-hub')) {
      map.addLayer({
        id: 'cit-stops-hub',
        type: 'circle',
        source: 'cit-stops-src',
        filter: ['==', ['get', 'isHub'], true],
        paint: {
          'circle-radius': 8,
          'circle-color': 'transparent',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2,
        },
      });
    }

    if (!map.getLayer('cit-stops-circle')) {
      map.addLayer({
        id: 'cit-stops-circle',
        type: 'circle',
        source: 'cit-stops-src',
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 7, 4.4],
          'circle-color': '#ffffff',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': ['case', ['boolean', ['get', 'selected'], false], 3.2, 2.1],
        },
      });
    }

    // 5. Pines de Origen (A) y Destino (B)
    if (!map.getLayer('cit-pins-circle')) {
      map.addLayer({
        id: 'cit-pins-circle',
        type: 'circle',
        source: 'cit-pins-src',
        paint: {
          'circle-radius': 9,
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.8,
        },
      });
    }

    // 6. Unidades Top-Down tipo DiDi (Camiones, Combis, Microbuses, Mexibuses) rotando a 60 FPS
    if (!map.getLayer('cit-veh-halo')) {
      map.addLayer({
        id: 'cit-veh-halo',
        type: 'circle',
        source: 'cit-vehicles-src',
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'followed'], false], 24, 14],
          'circle-color': [
            'case',
            ['boolean', ['get', 'followed'], false],
            'rgba(11, 110, 95, 0.34)',
            'rgba(11, 110, 95, 0.12)',
          ],
          'circle-pitch-alignment': 'map',
        },
      });
    }

    if (!map.getLayer('cit-veh-symbol')) {
      map.addLayer({
        id: 'cit-veh-symbol',
        type: 'symbol',
        source: 'cit-vehicles-src',
        layout: {
          'icon-image': ['get', 'spriteId'],
          'icon-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            7.5,
            0.55,
            10,
            0.78,
            13,
            1.02,
            15.5,
            1.22,
          ],
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': ['case', ['==', ['get', 'freshness'], 'OFFLINE_DARK'], 0.48, 1],
        },
      });
    }

    readyRef.current = true;
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let usedFallback = false;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: props.theme === 'night' ? STYLE_NIGHT : STYLE_SOLAR,
      center: [-99.45, 19.42],
      zoom: 9.4,
      pitch: props.pitch3d ? 45 : 0,
      maxPitch: 60,
      attributionControl: false,
    });
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      'bottom-right',
    );

    map.on('load', () => ensureLayers(map, props.theme));
    map.on('styleimagemissing', () => registerEdenTransitVehicleSprites(map));

    map.on('error', () => {
      if (!usedFallback) {
        usedFallback = true;
        map.setStyle(OSM_FALLBACK_STYLE);
        map.once('styledata', () => ensureLayers(map, props.theme));
      }
    });

    map.on('click', (e) => {
      if (clickModeRef.current === 'SET_ORIGIN' || clickModeRef.current === 'SET_DESTINATION') {
        onPickRef.current(
          Number(e.lngLat.lat.toFixed(5)),
          Number(e.lngLat.lng.toFixed(5)),
        );
        return;
      }

      const vehHitLayers = ['cit-veh-symbol', 'cit-veh-halo'].filter((l) => map.getLayer(l));
      if (vehHitLayers.length > 0) {
        const vehs = map.queryRenderedFeatures(e.point, { layers: vehHitLayers });
        if (vehs.length > 0) {
          const p = vehs[0]!.properties ?? {};
          if (p.vehicleId && onSelectVehRef.current) {
            onSelectVehRef.current(String(p.vehicleId));
          }
          new maplibregl.Popup({ closeButton: true, maxWidth: '270px' })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-size:12px;">
                <div style="font-weight:800;">${String(p.kindLabel ?? 'Unidad')} · Línea ${String(p.routeCode ?? '')} (${String(p.economicNumber ?? '')})</div>
                <div style="margin-top:2px;">Destino: ${String(p.headsign ?? '')}</div>
                <div style="margin-top:3px;font-family:monospace;font-size:11px;opacity:0.85;">
                  ${String(p.speedKmh ?? '0')} km/h · GPS ${String(p.ageLabel ?? '')}
                </div>
              </div>`,
            )
            .addTo(map);
          return;
        }
      }

      if (map.getLayer('cit-stops-circle')) {
        const stops = map.queryRenderedFeatures(e.point, { layers: ['cit-stops-circle'] });
        if (stops.length > 0) {
          const p = stops[0]!.properties ?? {};
          if (p.stopId && p.routeId) {
            onSelectStopRef.current(String(p.stopId), String(p.routeId));
            return;
          }
        }
      }

      if (map.getLayer('cit-routes-core')) {
        const rts = map.queryRenderedFeatures(e.point, { layers: ['cit-routes-core'] });
        if (rts.length > 0) {
          const rId = rts[0]?.properties?.routeId as string | undefined;
          if (rId) onSelectRouteRef.current(rId);
        }
      }
    });

    mapRef.current = map;
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      map.remove();
      mapRef.current = null;
      readyRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({
      pitch: props.pitch3d ? 46 : 0,
      zoom: props.followedVehicleId ? Math.max(map.getZoom(), 14.2) : map.getZoom(),
      duration: reduced ? 0 : 550,
    });
  }, [props.pitch3d, props.followedVehicleId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    readyRef.current = false;
    map.setStyle(props.theme === 'night' ? STYLE_NIGHT : STYLE_SOLAR);
    map.once('style.load', () => ensureLayers(map, props.theme));
  }, [props.theme]);

  // Pintar líneas viales, paradas e itinerario Origen-Destino activo
  useEffect(() => {
    const paint = () => {
      const map = mapRef.current;
      if (!map || !readyRef.current) return;

      const routeSrc = map.getSource('cit-routes-src') as maplibregl.GeoJSONSource | undefined;
      const stopSrc = map.getSource('cit-stops-src') as maplibregl.GeoJSONSource | undefined;
      const itinTransitSrc = map.getSource('cit-itinerary-transit-src') as
        | maplibregl.GeoJSONSource
        | undefined;
      const itinWalkSrc = map.getSource('cit-itinerary-walk-src') as
        | maplibregl.GeoJSONSource
        | undefined;
      const pinsSrc = map.getSource('cit-pins-src') as maplibregl.GeoJSONSource | undefined;

      if (!routeSrc || !stopSrc || !itinTransitSrc || !itinWalkSrc || !pinsSrc) return;

      const hasItinerary = Boolean(props.selectedItinerary);
      const hasSelectedRoute = Boolean(props.selectedRouteId);

      const routeFeatures = props.routes.map((r) => {
        const variant =
          r.variants.find((v) => v.directionId === props.directionId) ?? r.variants[0]!;
        const isSel = !hasItinerary && r.id === props.selectedRouteId;
        return {
          type: 'Feature' as const,
          properties: {
            routeId: r.id,
            code: r.code,
            color: `#${r.colorHex}`,
            selected: isSel,
            dimmed: hasItinerary || (hasSelectedRoute && !isSel),
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: variant.coordinates,
          },
        };
      });

      const stopFeatures = props.routes.flatMap((r) => {
        const isSelRoute = r.id === props.selectedRouteId;
        if (hasSelectedRoute && !isSelRoute && !hasItinerary) return [];
        const variant =
          r.variants.find((v) => v.directionId === props.directionId) ?? r.variants[0]!;
        return variant.stops.map((s) => ({
          type: 'Feature' as const,
          properties: {
            stopId: s.stopId,
            routeId: r.id,
            name: s.name,
            color: `#${r.colorHex}`,
            isHub: s.isTerminal || s.isTransferHub,
            selected: s.stopId === props.selectedStopId,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [s.longitude, s.latitude],
          },
        }));
      });

      const transitLegFeatures = (props.selectedItinerary?.legs ?? [])
        .filter((l) => l.legType === 'TRANSIT' && l.coordinates.length >= 2)
        .map((l) => ({
          type: 'Feature' as const,
          properties: {
            color: `#${l.colorHex.replace('#', '')}`,
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: l.coordinates,
          },
        }));

      const walkLegFeatures = (props.selectedItinerary?.legs ?? [])
        .filter((l) => l.legType === 'WALK' && l.coordinates.length >= 2)
        .map((l) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: {
            type: 'LineString' as const,
            coordinates: l.coordinates,
          },
        }));

      const pinFeatures = [
        ...(props.originPoint
          ? [
              {
                type: 'Feature' as const,
                properties: { label: 'Origen', color: '#0B6E5F' },
                geometry: {
                  type: 'Point' as const,
                  coordinates: [props.originPoint.longitude, props.originPoint.latitude],
                },
              },
            ]
          : []),
        ...(props.destinationPoint
          ? [
              {
                type: 'Feature' as const,
                properties: { label: 'Destino', color: '#DC2626' },
                geometry: {
                  type: 'Point' as const,
                  coordinates: [props.destinationPoint.longitude, props.destinationPoint.latitude],
                },
              },
            ]
          : []),
      ];

      routeSrc.setData({ type: 'FeatureCollection', features: routeFeatures });
      stopSrc.setData({ type: 'FeatureCollection', features: stopFeatures });
      itinTransitSrc.setData({ type: 'FeatureCollection', features: transitLegFeatures });
      itinWalkSrc.setData({ type: 'FeatureCollection', features: walkLegFeatures });
      pinsSrc.setData({ type: 'FeatureCollection', features: pinFeatures });
    };

    paint();
    const t1 = setTimeout(paint, 450);
    const t2 = setTimeout(paint, 1600);
    const map = mapRef.current;
    map?.once('load', paint);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [
    props.routes,
    props.selectedRouteId,
    props.directionId,
    props.selectedStopId,
    props.selectedItinerary,
    props.originPoint,
    props.destinationPoint,
    props.theme,
  ]);

  // Encuadrar itinerario Origen-Destino o ruta seleccionada
  useEffect(() => {
    const map = mapRef.current;
    if (!map || props.followedVehicleId) return;

    const coords: [number, number][] = [];
    if (props.selectedItinerary) {
      for (const leg of props.selectedItinerary.legs) {
        coords.push(...leg.coordinates);
      }
    } else if (props.selectedRouteId) {
      const r = props.routes.find((rt) => rt.id === props.selectedRouteId);
      const v = r?.variants.find((vr) => vr.directionId === props.directionId) ?? r?.variants[0];
      if (v) coords.push(...v.coordinates);
    }

    if (coords.length < 2) return;
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of coords) {
      if (lon < minLon) minLon = lon;
      if (lat < minLat) minLat = lat;
      if (lon > maxLon) maxLon = lon;
      if (lat > maxLat) maxLat = lat;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      { padding: 55, duration: reduced ? 0 : 750 },
    );
  }, [props.selectedItinerary?.id, props.selectedRouteId, props.directionId]);

  // Actualizar objetivos cinemáticos de unidades en vivo
  useEffect(() => {
    const now = performance.now();
    const active = new Set<string>();
    for (const v of props.liveVehicles) {
      active.add(v.vehicleId);
      const targetLat = v.snappedLatitude || v.latitude;
      const targetLon = v.snappedLongitude || v.longitude;
      const prev = interpRef.current.get(v.vehicleId);
      if (!prev) {
        interpRef.current.set(v.vehicleId, {
          fromLat: targetLat,
          fromLon: targetLon,
          toLat: targetLat,
          toLon: targetLon,
          fromRatio: v.routeProgressRatio,
          toRatio: v.routeProgressRatio,
          visualBearing: v.headingDeg,
          targetBearing: v.headingDeg,
          startedAtMs: now,
          durationMs: 1380,
          vehicle: v,
        });
      } else {
        const prevT = Math.min(1, (now - prev.startedAtMs) / prev.durationMs);
        const curLat = prev.fromLat + (prev.toLat - prev.fromLat) * prevT;
        const curLon = prev.fromLon + (prev.toLon - prev.fromLon) * prevT;
        const curRatio = prev.fromRatio + (prev.toRatio - prev.fromRatio) * prevT;
        const measuredDelta = Math.max(950, Math.min(2800, (now - prev.startedAtMs) * 1.06));

        interpRef.current.set(v.vehicleId, {
          fromLat: curLat,
          fromLon: curLon,
          toLat: targetLat,
          toLon: targetLon,
          fromRatio: curRatio,
          toRatio: v.routeProgressRatio,
          visualBearing: prev.visualBearing,
          targetBearing: v.headingDeg,
          startedAtMs: now,
          durationMs: measuredDelta,
          vehicle: v,
        });
      }
    }
    for (const k of Array.from(interpRef.current.keys())) {
      if (!active.has(k)) interpRef.current.delete(k);
    }
  }, [props.liveVehicles]);

  // Animación continua a 60 FPS deslizando cada Camión/Combi/Microbús/Mexibús sobre la calle real
  useEffect(() => {
    let lastFollowMs = 0;

    const renderVehicles = () => {
      const map = mapRef.current;
      if (map && readyRef.current) {
        const src = map.getSource('cit-vehicles-src') as maplibregl.GeoJSONSource | undefined;
        if (src) {
          const perfNow = performance.now();
          const wallNow = Date.now();
          let followedLngLat: [number, number] | null = null;

          const features = Array.from(interpRef.current.values()).map((entry) => {
            const effFresh = computeEffectiveFreshness(
              entry.vehicle.signalFreshness,
              entry.vehicle.recordedAt,
              wallNow,
            );
            const t =
              !props.lowDataMode && effFresh === 'LIVE'
                ? Math.min(1, (perfNow - entry.startedAtMs) / entry.durationMs)
                : 1;

            let lat: number;
            let lon: number;
            let desiredHeading = entry.targetBearing;

            const poly = variantCoordsRef.current.get(entry.vehicle.routeVariantId);
            const ratioDelta = entry.toRatio - entry.fromRatio;
            if (
              !entry.vehicle.isOffRoute &&
              poly &&
              poly.length >= 2 &&
              ratioDelta >= 0 &&
              ratioDelta < 0.14
            ) {
              const curRatio = entry.fromRatio + ratioDelta * t;
              const sampled = samplePointAlongPolyline(poly, curRatio);
              lat = sampled.latitude;
              lon = sampled.longitude;
              desiredHeading = sampled.headingDeg;
            } else {
              lat = entry.fromLat + (entry.toLat - entry.fromLat) * t;
              lon = entry.fromLon + (entry.toLon - entry.fromLon) * t;
            }

            entry.visualBearing = interpolateBearingDeg(entry.visualBearing, desiredHeading, 0.22);
            const age = formatAgeSeconds(entry.vehicle.recordedAt, wallNow);
            const isFollowed = entry.vehicle.vehicleId === followedIdRef.current;
            if (isFollowed) {
              followedLngLat = [lon, lat];
            }

            const spriteId = getVehicleSpriteId(
              entry.vehicle.vehicleType,
              entry.vehicle.mode,
              entry.vehicle.isOffRoute,
            );
            const kindLabel = getVehicleKindLabel(entry.vehicle.vehicleType, entry.vehicle.mode);

            return {
              type: 'Feature' as const,
              properties: {
                vehicleId: entry.vehicle.vehicleId,
                economicNumber: entry.vehicle.economicNumber,
                routeCode: entry.vehicle.routeCode,
                kindLabel,
                spriteId,
                headsign: entry.vehicle.headsign,
                speedKmh: Math.round(entry.vehicle.speedKmh),
                color: `#${entry.vehicle.routeColorHex}`,
                bearing: entry.visualBearing,
                freshness: effFresh,
                ageLabel: age.label,
                followed: isFollowed,
              },
              geometry: {
                type: 'Point' as const,
                coordinates: [lon, lat],
              },
            };
          });

          src.setData({ type: 'FeatureCollection', features });

          if (followedLngLat && perfNow - lastFollowMs > 120) {
            lastFollowMs = perfNow;
            map.easeTo({
              center: followedLngLat,
              duration: 130,
              easing: (x) => x,
            });
          }
        }
      }
    };

    if (props.lowDataMode) {
      renderVehicles();
      const timer = setInterval(renderVehicles, 2500);
      return () => clearInterval(timer);
    }

    const loop = () => {
      renderVehicles();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [props.lowDataMode]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      role="region"
      aria-label="Mapa público interactivo de rutas y transporte del Estado de México"
    />
  );
}
