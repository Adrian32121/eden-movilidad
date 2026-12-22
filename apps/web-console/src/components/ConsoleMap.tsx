import { useEffect, useMemo, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { LiveVehicleState, TransitRoute } from '@eden/contracts';
import {
  createEdenFleet3dCustomLayer,
  type EdenFleet3dLayerController,
  enableSubtle3dBuildings,
  enhanceLuminousMapUnderGlass,
  ensureAerialMexicableLayers,
  ensureLuminousRouteGlowLayer,
} from '@eden/ui-3d-fleet';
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
  const fleet3dRef = useRef<EdenFleet3dLayerController | null>(null);

  const builderActiveRef = useRef(props.routeBuilderActive);
  builderActiveRef.current = props.routeBuilderActive;

  const onAddStopRef = useRef(props.onMapClickAddStop);
  onAddStopRef.current = props.onMapClickAddStop;
  const onSelectVehRef = useRef(props.onSelectVehicle);
  onSelectVehRef.current = props.onSelectVehicle;
  const onSelectRouteRef = useRef(props.onSelectRoute);
  onSelectRouteRef.current = props.onSelectRoute;

  const routesById = useMemo(() => {
    const m = new Map<string, TransitRoute>();
    for (const r of props.routes) {
      m.set(r.id, r);
    }
    return m;
  }, [props.routes]);

  if (!fleet3dRef.current) {
    fleet3dRef.current = createEdenFleet3dCustomLayer('console-fleet-3d-layer');
  }

  const ensureLayers = (map: maplibregl.Map, currentTheme: ConsoleTheme) => {
    const isDark = currentTheme === 'dark';
    const casingColor = isDark ? '#05080c' : '#ffffff';

    for (const srcId of ['routes-src', 'stops-src', 'heatmap-src', 'replay-src', 'draft-src']) {
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
    }

    enhanceLuminousMapUnderGlass(map, isDark);
    enableSubtle3dBuildings(map, isDark);
    ensureLuminousRouteGlowLayer(map, 'routes-glow', 'routes-src');

    // 1. Trazos terrestres OSRM (excluye Mexicable aéreo)
    if (!map.getLayer('routes-casing')) {
      map.addLayer({
        id: 'routes-casing',
        type: 'line',
        source: 'routes-src',
        filter: ['!=', ['get', 'isAerial'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 10, 5.2],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.3, 0.92],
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
        filter: ['!=', ['get', 'isAerial'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 5.8, 3.1],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.28, 0.96],
        },
      });
    }

    // 1.B Línea aérea explícita para Teleférico Mexicable
    ensureAerialMexicableLayers(map, 'console-mexicable', 'routes-src', isDark);

    // 2. Estela de Replay Histórico Forense
    if (!map.getLayer('replay-line')) {
      map.addLayer({
        id: 'replay-line',
        type: 'line',
        source: 'replay-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f59e0b',
          'line-width': 4.8,
          'line-dasharray': [2, 1.5],
        },
      });
    }

    // 3. Creador interactivo de rutas sobre calles OSM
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

    // 4. Estaciones y Nodos de Transbordo
    if (!map.getLayer('stops-hub-ring')) {
      map.addLayer({
        id: 'stops-hub-ring',
        type: 'circle',
        source: 'stops-src',
        filter: ['==', ['get', 'isHub'], true],
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'selectedRoute'], false], 8.8, 6.2],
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
          'circle-radius': ['case', ['boolean', ['get', 'selectedRoute'], false], 5.4, 3.6],
          'circle-color': '#ffffff',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': ['case', ['boolean', ['get', 'selectedRoute'], false], 2.8, 1.9],
        },
      });
    }

    // 5. Mapa de Calor Gubernamental (actualizado solo cuando showHeatmap === true, nunca a 60 Hz)
    if (!map.getLayer('fleet-heatmap')) {
      map.addLayer({
        id: 'fleet-heatmap',
        type: 'heatmap',
        source: 'heatmap-src',
        layout: { visibility: props.showHeatmap ? 'visible' : 'none' },
        paint: {
          'heatmap-weight': 1,
          'heatmap-intensity': 1.4,
          'heatmap-radius': 34,
          'heatmap-opacity': 0.72,
        },
      });
    }

    // 6. Capa 3D Volumétrica Three.js a 60 FPS reales (cero setData por frame)
    if (fleet3dRef.current && !map.getLayer(fleet3dRef.current.layer.id)) {
      map.addLayer(fleet3dRef.current.layer);
    }

    readyRef.current = true;
    map.triggerRepaint();
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let usedFallback = false;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: props.theme === 'dark' ? STYLE_DARK : STYLE_LIGHT,
      center: [-99.26, 19.45],
      zoom: 10.4,
      pitch: props.pitch3d ? 50 : 0,
      maxPitch: 65,
      attributionControl: false,
    });
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      'bottom-right',
    );

    map.on('load', () => ensureLayers(map, props.theme));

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

      const picked3d = fleet3dRef.current?.pickVehicleAtScreenPoint(e.point, 34);
      if (picked3d) {
        onSelectVehRef.current(picked3d.vehicleId);
        return;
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
                <div style="opacity:0.82;">Línea <strong>${String(p.routeCode ?? '')}</strong> · Parada #${String(p.seq ?? '')}</div>
                ${p.transfer ? `<div style="color:#14b89a;margin-top:3px;font-weight:600;">Nodo: ${String(p.transfer)}</div>` : ''}
              </div>`,
            )
            .addTo(map);
          return;
        }
      }

      const routeHitLayers = ['routes-core', 'console-mexicable-aerial-cable'].filter((id) =>
        Boolean(map.getLayer(id)),
      );
      if (routeHitLayers.length > 0) {
        const routeFeatures = map.queryRenderedFeatures(e.point, { layers: routeHitLayers });
        if (routeFeatures.length > 0) {
          const rId = routeFeatures[0]?.properties?.routeId as string | undefined;
          if (rId) onSelectRouteRef.current(rId);
        }
      }
    });

    (window as unknown as { __edenConsoleMap?: maplibregl.Map }).__edenConsoleMap = map;
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      readyRef.current = false;
    };
  }, []);

  useEffect(() => {
    fleet3dRef.current?.simulator.setRoutesCatalog(props.routes);
  }, [props.routes]);

  useEffect(() => {
    fleet3dRef.current?.setFollowedVehicleId(
      props.followSelectedVehicle ? props.selectedVehicleId : null,
    );
  }, [props.followSelectedVehicle, props.selectedVehicleId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({
      pitch: props.pitch3d ? 50 : 0,
      duration: reduced ? 0 : 520,
    });
  }, [props.pitch3d]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    readyRef.current = false;
    map.setStyle(props.theme === 'dark' ? STYLE_DARK : STYLE_LIGHT);
    map.once('style.load', () => ensureLayers(map, props.theme));
  }, [props.theme]);

  useEffect(() => {
    fleet3dRef.current?.simulator.syncFromLiveVehicles(props.liveVehicles, {
      selectedVehicleId: props.selectedVehicleId,
      followedVehicleId: props.followSelectedVehicle ? props.selectedVehicleId : null,
      routesById,
    });
    mapRef.current?.triggerRepaint();

    if (props.showHeatmap && mapRef.current && readyRef.current) {
      const heatSrc = mapRef.current.getSource('heatmap-src') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (heatSrc) {
        heatSrc.setData({
          type: 'FeatureCollection',
          features: props.liveVehicles.map((v) => ({
            type: 'Feature' as const,
            properties: {},
            geometry: {
              type: 'Point' as const,
              coordinates: [v.snappedLongitude, v.snappedLatitude],
            },
          })),
        });
      }
    }
  }, [props.liveVehicles, props.selectedVehicleId, props.followSelectedVehicle, props.showHeatmap, routesById]);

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
            isAerial: r.mode === 'TELEFERICO_MEXICABLE',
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
            isHub: s.isTerminal || s.isTransferHub || r.mode === 'TELEFERICO_MEXICABLE',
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
    const t1 = setTimeout(paintRoutes, 480);
    const t2 = setTimeout(paintRoutes, 1500);
    const map = mapRef.current;
    map?.once('load', paintRoutes);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [props.routes, props.selectedRouteId, props.selectedDirection, props.theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !map.getLayer('fleet-heatmap')) return;
    map.setLayoutProperty('fleet-heatmap', 'visibility', props.showHeatmap ? 'visible' : 'none');
  }, [props.showHeatmap]);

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

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !props.focusTarget) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (props.focusTarget.bbox) {
      map.fitBounds(props.focusTarget.bbox, {
        padding: { top: 100, bottom: 80, left: 440, right: 80 },
        duration: reducedMotion ? 0 : 850,
      });
    } else {
      map.flyTo({
        center: props.focusTarget.center,
        zoom: props.focusTarget.zoom ?? 12.6,
        duration: reducedMotion ? 0 : 850,
      });
    }
  }, [props.focusTarget]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      role="region"
      aria-label="Escenario cartográfico 3D operativo en tiempo real del Estado de México"
    />
  );
}
