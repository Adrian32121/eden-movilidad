import { useEffect, useMemo, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { LiveVehicleState, TransitRoute } from '@eden/contracts';
import { interpolateBearingDeg, samplePointAlongPolyline } from '@eden/geo-engine';
import {
  getVehicleKindLabel,
  getVehicleSpriteId,
  registerEdenTransitVehicleSprites,
} from '../lib/vehicleSprites.ts';
import type { ConsoleTheme, DraftRouteStop, MapViewportFocus } from '../types/console.ts';

const STYLE_DARK =
  import.meta.env.VITE_MAP_STYLE_DARK ||
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const STYLE_LIGHT =
  import.meta.env.VITE_MAP_STYLE_LIGHT ||
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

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

interface InterpEntry {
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

export interface ConsoleMapProps {
  theme: ConsoleTheme;
  routes: TransitRoute[];
  selectedRouteId: string | null;
  selectedDirection: 0 | 1;
  liveVehicles: LiveVehicleState[];
  selectedVehicleId: string | null;
  followSelectedVehicle?: boolean;
  pitch3d?: boolean;
  showHeatmap: boolean;
  focusTarget: MapViewportFocus | null;
  replayCoords: [number, number][];
  routeBuilderActive: boolean;
  draftStops: DraftRouteStop[];
  onSelectVehicle: (vehicleId: string) => void;
  onSelectRoute: (routeId: string) => void;
  onMapClickAddStop: (lat: number, lon: number) => void;
}

export function ConsoleMap(props: ConsoleMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const interpRef = useRef<Map<string, InterpEntry>>(new Map());
  const rafRef = useRef<number | null>(null);

  const builderActiveRef = useRef(props.routeBuilderActive);
  builderActiveRef.current = props.routeBuilderActive;
  const followRef = useRef(Boolean(props.followSelectedVehicle));
  followRef.current = Boolean(props.followSelectedVehicle);
  const selectedVehIdRef = useRef(props.selectedVehicleId);
  selectedVehIdRef.current = props.selectedVehicleId;

  const onAddStopRef = useRef(props.onMapClickAddStop);
  onAddStopRef.current = props.onMapClickAddStop;
  const onSelectVehRef = useRef(props.onSelectVehicle);
  onSelectVehRef.current = props.onSelectVehicle;
  const onSelectRouteRef = useRef(props.onSelectRoute);
  onSelectRouteRef.current = props.onSelectRoute;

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

  const ensureLayers = (map: maplibregl.Map, currentTheme: ConsoleTheme) => {
    const casingColor = currentTheme === 'dark' ? '#05080c' : '#ffffff';
    registerEdenTransitVehicleSprites(map);

    for (const srcId of ['routes-src', 'stops-src', 'vehicles-src', 'replay-src', 'draft-src']) {
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
    }

    // 1. Doble trazo estilo Google Maps Transit (Casing exterior + Núcleo de color)
    if (!map.getLayer('routes-casing')) {
      map.addLayer({
        id: 'routes-casing',
        type: 'line',
        source: 'routes-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 9.5, 5.2],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.35, 0.92],
        },
      });
    } else {
      map.setPaintProperty('routes-casing', 'line-color', casingColor);
    }

    if (!map.getLayer('routes-core')) {
      map.addLayer({
        id: 'routes-core',
        type: 'line',
        source: 'routes-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 5.6, 3.1],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.32, 0.96],
        },
      });
    }

    // 2. Estela de Replay Histórico Forense
    if (!map.getLayer('replay-line')) {
      map.addLayer({
        id: 'replay-line',
        type: 'line',
        source: 'replay-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f59e0b',
          'line-width': 4.5,
          'line-dasharray': [2, 1.5],
        },
      });
    }

    // 3. Trazo en construcción (Creador interactivo de rutas)
    if (!map.getLayer('draft-line')) {
      map.addLayer({
        id: 'draft-line',
        type: 'line',
        source: 'draft-src',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#14b89a',
          'line-width': 4.5,
          'line-dasharray': [2, 1],
        },
      });
    }
    if (!map.getLayer('draft-points')) {
      map.addLayer({
        id: 'draft-points',
        type: 'circle',
        source: 'draft-src',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 7,
          'circle-color': '#14b89a',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });
    }

    // 4. Estaciones y Nodos de Transbordo (CETRAM / Terminales)
    if (!map.getLayer('stops-hub-ring')) {
      map.addLayer({
        id: 'stops-hub-ring',
        type: 'circle',
        source: 'stops-src',
        filter: ['==', ['get', 'isHub'], true],
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'selectedRoute'], false], 8.5, 6],
          'circle-color': 'transparent',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-opacity': 0.85,
        },
      });
    }

    if (!map.getLayer('stops-circle')) {
      map.addLayer({
        id: 'stops-circle',
        type: 'circle',
        source: 'stops-src',
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'selectedRoute'], false], 5.2, 3.4],
          'circle-color': '#ffffff',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': ['case', ['boolean', ['get', 'selectedRoute'], false], 2.6, 1.8],
        },
      });
    }

    // 5. Mapa de Calor Gubernamental
    if (!map.getLayer('fleet-heatmap')) {
      map.addLayer({
        id: 'fleet-heatmap',
        type: 'heatmap',
        source: 'vehicles-src',
        layout: { visibility: props.showHeatmap ? 'visible' : 'none' },
        paint: {
          'heatmap-weight': 1,
          'heatmap-intensity': 1.4,
          'heatmap-radius': 34,
          'heatmap-opacity': 0.72,
        },
      });
    }

    // 6. Halo de unidad seleccionada / desvío + Vehículo Top-Down tipo DiDi rotatorio a 60 FPS
    if (!map.getLayer('vehicles-halo')) {
      map.addLayer({
        id: 'vehicles-halo',
        type: 'circle',
        source: 'vehicles-src',
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 22, 13],
          'circle-color': [
            'case',
            ['boolean', ['get', 'isOffRoute'], false],
            'rgba(239, 68, 68, 0.36)',
            ['boolean', ['get', 'selected'], false],
            'rgba(20, 184, 154, 0.34)',
            'rgba(20, 184, 154, 0.10)',
          ],
          'circle-pitch-alignment': 'map',
        },
      });
    }

    if (!map.getLayer('vehicles-symbol')) {
      map.addLayer({
        id: 'vehicles-symbol',
        type: 'symbol',
        source: 'vehicles-src',
        layout: {
          'icon-image': ['get', 'spriteId'],
          'icon-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            7.5,
            0.52,
            10,
            0.74,
            13,
            0.96,
            15.5,
            1.16,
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
      style: props.theme === 'dark' ? STYLE_DARK : STYLE_LIGHT,
      center: [-99.36, 19.44],
      zoom: 9.2,
      pitch: props.pitch3d ? 44 : 0,
      maxPitch: 60,
      attributionControl: false,
    });
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      'bottom-right',
    );

    map.on('load', () => {
      ensureLayers(map, props.theme);
    });

    map.on('styleimagemissing', () => {
      registerEdenTransitVehicleSprites(map);
    });

    map.on('error', () => {
      if (!usedFallback) {
        usedFallback = true;
        map.setStyle(OSM_FALLBACK_STYLE);
        map.once('styledata', () => ensureLayers(map, props.theme));
      }
    });

    map.on('click', (e) => {
      if (builderActiveRef.current) {
        onAddStopRef.current(
          Number(e.lngLat.lat.toFixed(5)),
          Number(e.lngLat.lng.toFixed(5)),
        );
        return;
      }

      const hitLayers = ['vehicles-symbol', 'vehicles-halo'].filter((l) => map.getLayer(l));
      if (hitLayers.length > 0) {
        const vehFeatures = map.queryRenderedFeatures(e.point, { layers: hitLayers });
        if (vehFeatures.length > 0) {
          const p = vehFeatures[0]?.properties ?? {};
          const vId = p.vehicleId as string | undefined;
          if (vId) {
            onSelectVehRef.current(vId);
            return;
          }
        }
      }

      if (map.getLayer('stops-circle')) {
        const stopFeatures = map.queryRenderedFeatures(e.point, { layers: ['stops-circle'] });
        if (stopFeatures.length > 0) {
          const p = stopFeatures[0]!.properties ?? {};
          new maplibregl.Popup({ closeButton: true, maxWidth: '260px' })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-size:12px;">
                <div style="font-weight:700;margin-bottom:2px;">${String(p.name ?? '')}</div>
                <div style="opacity:0.8;">Línea <strong>${String(p.routeCode ?? '')}</strong> · Parada #${String(p.seq ?? '')}</div>
                ${p.transfer ? `<div style="color:#14b89a;margin-top:3px;font-weight:600;">Nodo: ${String(p.transfer)}</div>` : ''}
              </div>`,
            )
            .addTo(map);
          return;
        }
      }

      if (map.getLayer('routes-core')) {
        const routeFeatures = map.queryRenderedFeatures(e.point, { layers: ['routes-core'] });
        if (routeFeatures.length > 0) {
          const rId = routeFeatures[0]?.properties?.routeId as string | undefined;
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

  // Inclinación 3D perspectiva urbana estilo DiDi
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({
      pitch: props.pitch3d ? 46 : 0,
      duration: reduced ? 0 : 550,
    });
  }, [props.pitch3d]);

  // Cambio de tema claro/oscuro
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    readyRef.current = false;
    map.setStyle(props.theme === 'dark' ? STYLE_DARK : STYLE_LIGHT);
    map.once('style.load', () => {
      ensureLayers(map, props.theme);
    });
  }, [props.theme]);

  // Actualizar polilíneas viales reales y estaciones
  useEffect(() => {
    const paintRoutes = () => {
      const map = mapRef.current;
      if (!map || !readyRef.current) return;
      const routeSrc = map.getSource('routes-src') as maplibregl.GeoJSONSource | undefined;
      const stopSrc = map.getSource('stops-src') as maplibregl.GeoJSONSource | undefined;
      if (!routeSrc || !stopSrc) return;

      const hasSelected = Boolean(props.selectedRouteId);
      const routeFeatures = props.routes.map((r) => {
        const variant =
          r.variants.find((v) => v.directionId === props.selectedDirection) ?? r.variants[0]!;
        const isSelected = r.id === props.selectedRouteId;
        return {
          type: 'Feature' as const,
          properties: {
            routeId: r.id,
            code: r.code,
            color: `#${r.colorHex}`,
            selected: isSelected,
            dimmed: hasSelected && !isSelected,
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: variant.coordinates,
          },
        };
      });

      const stopFeatures = props.routes.flatMap((r) => {
        const isSelected = r.id === props.selectedRouteId;
        if (hasSelected && !isSelected) return [];
        const variant =
          r.variants.find((v) => v.directionId === props.selectedDirection) ?? r.variants[0]!;
        return variant.stops.map((s) => ({
          type: 'Feature' as const,
          properties: {
            stopId: s.stopId,
            name: s.name,
            seq: s.sequence,
            routeCode: r.code,
            color: `#${r.colorHex}`,
            isHub: s.isTerminal || s.isTransferHub,
            transfer: s.transferNotes ?? (s.isTerminal ? 'Terminal' : ''),
            selectedRoute: isSelected,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [s.longitude, s.latitude],
          },
        }));
      });

      routeSrc.setData({ type: 'FeatureCollection', features: routeFeatures });
      stopSrc.setData({ type: 'FeatureCollection', features: stopFeatures });
    };

    paintRoutes();
    const t1 = setTimeout(paintRoutes, 500);
    const t2 = setTimeout(paintRoutes, 1600);
    const map = mapRef.current;
    map?.once('load', paintRoutes);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [props.routes, props.selectedRouteId, props.selectedDirection, props.theme]);

  // Visibilidad de mapa de calor gubernamental
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !map.getLayer('fleet-heatmap')) return;
    map.setLayoutProperty('fleet-heatmap', 'visibility', props.showHeatmap ? 'visible' : 'none');
  }, [props.showHeatmap]);

  // Replay histórico y borrador de nueva ruta
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const replaySrc = map.getSource('replay-src') as maplibregl.GeoJSONSource | undefined;
    if (replaySrc) {
      replaySrc.setData({
        type: 'FeatureCollection',
        features:
          props.replayCoords.length >= 2
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: { type: 'LineString', coordinates: props.replayCoords },
                },
              ]
            : [],
      });
    }

    const draftSrc = map.getSource('draft-src') as maplibregl.GeoJSONSource | undefined;
    if (draftSrc) {
      const pts = props.draftStops.map((s) => ({
        type: 'Feature' as const,
        properties: { name: s.name },
        geometry: { type: 'Point' as const, coordinates: [s.longitude, s.latitude] },
      }));
      const line =
        props.draftStops.length >= 2
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: {
                  type: 'LineString' as const,
                  coordinates: props.draftStops.map((s) => [s.longitude, s.latitude]),
                },
              },
            ]
          : [];
      draftSrc.setData({ type: 'FeatureCollection', features: [...line, ...pts] });
    }
  }, [props.replayCoords, props.draftStops]);

  // Sincronizar objetivos cinemáticos sobre polilínea cuando entran paquetes WebSocket
  useEffect(() => {
    const now = performance.now();
    const activeIds = new Set<string>();
    for (const v of props.liveVehicles) {
      activeIds.add(v.vehicleId);
      const prev = interpRef.current.get(v.vehicleId);
      const targetLat = v.snappedLatitude || v.latitude;
      const targetLon = v.snappedLongitude || v.longitude;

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
        const prevProgress = Math.min(1, (now - prev.startedAtMs) / prev.durationMs);
        const curLat = prev.fromLat + (prev.toLat - prev.fromLat) * prevProgress;
        const curLon = prev.fromLon + (prev.toLon - prev.fromLon) * prevProgress;
        const curRatio = prev.fromRatio + (prev.toRatio - prev.fromRatio) * prevProgress;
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
    for (const id of Array.from(interpRef.current.keys())) {
      if (!activeIds.has(id)) interpRef.current.delete(id);
    }
  }, [props.liveVehicles]);

  // Motor de planeo continuo a 60 FPS sobre las curvas reales de la calle (estilo DiDi)
  useEffect(() => {
    let lastFollowCameraMs = 0;

    const step = () => {
      const map = mapRef.current;
      if (map && readyRef.current) {
        const vehSrc = map.getSource('vehicles-src') as maplibregl.GeoJSONSource | undefined;
        if (vehSrc) {
          const now = performance.now();
          let followedLngLat: [number, number] | null = null;

          const features = Array.from(interpRef.current.values()).map((entry) => {
            const isLive = entry.vehicle.signalFreshness === 'LIVE';
            const t = isLive ? Math.min(1, (now - entry.startedAtMs) / entry.durationMs) : 1;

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

            // Giro progresivo de volante a 60 FPS
            entry.visualBearing = interpolateBearingDeg(entry.visualBearing, desiredHeading, 0.22);

            const isSelected = entry.vehicle.vehicleId === selectedVehIdRef.current;
            if (isSelected && followRef.current) {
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
                color: `#${entry.vehicle.routeColorHex}`,
                bearing: entry.visualBearing,
                isOffRoute: entry.vehicle.isOffRoute,
                freshness: entry.vehicle.signalFreshness,
                selected: isSelected,
              },
              geometry: {
                type: 'Point' as const,
                coordinates: [lon, lat],
              },
            };
          });

          vehSrc.setData({ type: 'FeatureCollection', features });

          if (followedLngLat && now - lastFollowCameraMs > 120) {
            lastFollowCameraMs = now;
            map.easeTo({
              center: followedLngLat,
              duration: 130,
              easing: (x) => x,
            });
          }
        }
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Vuelo suave de cámara a región / municipio respetando prefers-reduced-motion
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !props.focusTarget) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (props.focusTarget.bbox) {
      map.fitBounds(props.focusTarget.bbox, {
        padding: 60,
        duration: reducedMotion ? 0 : 850,
      });
    } else {
      map.flyTo({
        center: props.focusTarget.center,
        zoom: props.focusTarget.zoom ?? 12.2,
        duration: reducedMotion ? 0 : 850,
      });
    }
  }, [props.focusTarget]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      role="region"
      aria-label="Mapa operativo en tiempo real del Estado de México"
    />
  );
}
