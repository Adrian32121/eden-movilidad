import { useEffect, useMemo, useRef } from 'react';
import type React from 'react';
import maplibregl from 'maplibre-gl';
import {
  FLEET_VISUAL_KIND_LABELS,
  type LiveVehicleState,
  type TransitRoute,
  type TripItinerary,
} from '@eden/contracts';
import {
  createEdenFleet3dCustomLayer,
  type EdenFleet3dLayerController,
  enableSubtle3dBuildings,
  enhanceLuminousMapUnderGlass,
  ensureAerialMexicableLayers,
  ensureLuminousRouteGlowLayer,
  humanizeSignalFreshness,
} from '@eden/ui-3d-fleet';
import { computeEffectiveFreshness, formatAgeSeconds } from '../lib/formatters.ts';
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

export interface CitizenMapActions {
  zoomIn: () => void;
  zoomOut: () => void;
  fitAllNetwork: () => void;
}

export interface CitizenMapProps {
  theme: CivicThemeMode;
  lowDataMode: boolean;
  routes: TransitRoute[];
  selectedRouteId: string | null;
  routeAccentHex?: string;
  directionId: 0 | 1;
  selectedStopId: string | null;
  selectedVehicleId?: string | null;
  liveVehicles: LiveVehicleState[];
  followedVehicleId?: string | null;
  pitch3d?: boolean;
  selectedItinerary: TripItinerary | null;
  originPoint: GeoPointSelection | null;
  destinationPoint: GeoPointSelection | null;
  mapClickMode: MapClickMode;
  mapActionsRef?: React.MutableRefObject<CitizenMapActions | null>;
  onSelectRoute: (routeId: string) => void;
  onSelectStop: (stopId: string, routeId: string) => void;
  onSelectVehicle?: (vehicleId: string) => void;
  onMapPickCoordinate: (lat: number, lon: number) => void;
}

export function CitizenMap(props: CitizenMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const fleet3dRef = useRef<EdenFleet3dLayerController | null>(null);

  const clickModeRef = useRef(props.mapClickMode);
  clickModeRef.current = props.mapClickMode;

  const onPickRef = useRef(props.onMapPickCoordinate);
  onPickRef.current = props.onMapPickCoordinate;
  const onSelectStopRef = useRef(props.onSelectStop);
  onSelectStopRef.current = props.onSelectStop;
  const onSelectRouteRef = useRef(props.onSelectRoute);
  onSelectRouteRef.current = props.onSelectRoute;
  const onSelectVehRef = useRef(props.onSelectVehicle);
  onSelectVehRef.current = props.onSelectVehicle;

  const routesById = useMemo(() => {
    const m = new Map<string, TransitRoute>();
    for (const r of props.routes) {
      m.set(r.id, r);
    }
    return m;
  }, [props.routes]);

  if (!fleet3dRef.current) {
    fleet3dRef.current = createEdenFleet3dCustomLayer('cit-fleet-3d-layer');
  }

  const ensureLayers = (map: maplibregl.Map, mode: CivicThemeMode) => {
    const isNight = mode === 'night';
    const casingColor = isNight ? '#05080c' : '#ffffff';

    for (const srcId of [
      'cit-routes-src',
      'cit-stops-src',
      'cit-itinerary-transit-src',
      'cit-itinerary-walk-src',
      'cit-pins-src',
      'cit-live-unit-src',
    ]) {
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
    }

    // Arterias luminosas y edificios 3D translúcidos bajo el vidrio óptico
    enhanceLuminousMapUnderGlass(map, isNight);
    enableSubtle3dBuildings(map, isNight);
    ensureLuminousRouteGlowLayer(map, 'cit-routes-glow', 'cit-routes-src');

    // 1. Red de líneas terrestres sobre calles reales OSRM (excluye teleférico aéreo)
    if (!map.getLayer('cit-routes-casing')) {
      map.addLayer({
        id: 'cit-routes-casing',
        type: 'line',
        source: 'cit-routes-src',
        filter: ['!=', ['get', 'isAerial'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 10, 5],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.22, 0.92],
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
        filter: ['!=', ['get', 'isAerial'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 6, 3],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.2, 0.96],
        },
      });
    }

    // 1.B Diferenciación visual honesta para Vía Aérea Mexicable (cables elevados + sombra proyectada)
    ensureAerialMexicableLayers(map, 'cit-mexicable', 'cit-routes-src', isNight);

    // 2. Itinerario Origen-Destino: tramos en transporte público
    if (!map.getLayer('cit-itin-casing')) {
      map.addLayer({
        id: 'cit-itin-casing',
        type: 'line',
        source: 'cit-itinerary-transit-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': 11.5,
        },
      });
    } else {
      map.setPaintProperty('cit-itin-casing', 'line-color', casingColor);
    }

    if (!map.getLayer('cit-itin-glow')) {
      map.addLayer({
        id: 'cit-itin-glow',
        type: 'line',
        source: 'cit-itinerary-transit-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 18,
          'line-blur': 8,
          'line-opacity': 0.42,
        },
      });
    }

    if (!map.getLayer('cit-itin-core')) {
      map.addLayer({
        id: 'cit-itin-core',
        type: 'line',
        source: 'cit-itinerary-transit-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 5.8,
        },
      });
    }

    // 3. Tramos peatonales punteados
    if (!map.getLayer('cit-itin-walk')) {
      map.addLayer({
        id: 'cit-itin-walk',
        type: 'line',
        source: 'cit-itinerary-walk-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isNight ? '#94A3B8' : '#334155',
          'line-width': 4.2,
          'line-dasharray': [1.6, 1.8],
        },
      });
    }

    // 4. Estaciones, CETRAM y pilonas de Mexicable (círculo blanco + centro oscuro + etiqueta limpia)
    if (!map.getLayer('cit-stops-hub')) {
      map.addLayer({
        id: 'cit-stops-hub',
        type: 'circle',
        source: 'cit-stops-src',
        filter: ['==', ['get', 'isHub'], true],
        paint: {
          'circle-radius': 8.5,
          'circle-color': 'transparent',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2.2,
        },
      });
    }

    if (!map.getLayer('cit-stops-circle')) {
      map.addLayer({
        id: 'cit-stops-circle',
        type: 'circle',
        source: 'cit-stops-src',
        paint: {
          'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 7.4, 5.4],
          'circle-color': isNight ? '#08101c' : '#ffffff',
          'circle-stroke-color': isNight ? '#f8fafc' : ['get', 'color'],
          'circle-stroke-width': ['case', ['boolean', ['get', 'selected'], false], 3.4, 2.5],
        },
      });
    }

    if (!map.getLayer('cit-stops-label')) {
      map.addLayer({
        id: 'cit-stops-label',
        type: 'symbol',
        source: 'cit-stops-src',
        minzoom: 9.8,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 11,
          'text-anchor': 'left',
          'text-offset': [0.85, 0],
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-max-width': 12,
        },
        paint: {
          'text-color': isNight ? '#f8fafc' : '#0f172a',
          'text-halo-color': isNight ? '#08101c' : '#ffffff',
          'text-halo-width': 1.8,
        },
      });
    }

    // 5. Pines de Origen y Destino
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

    // 5.B Marcador luminoso de la unidad activa + píldora superior ([MXB-101]) igual a la referencia 1:1
    if (!map.getLayer('cit-live-unit-glow')) {
      map.addLayer({
        id: 'cit-live-unit-glow',
        type: 'circle',
        source: 'cit-live-unit-src',
        paint: {
          'circle-radius': 22,
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.24,
          'circle-blur': 0.65,
        },
      });
    }

    if (!map.getLayer('cit-live-unit-orb')) {
      map.addLayer({
        id: 'cit-live-unit-orb',
        type: 'circle',
        source: 'cit-live-unit-src',
        paint: {
          'circle-radius': 11,
          'circle-color': isNight ? '#08101c' : '#ffffff',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2.6,
        },
      });
    }

    if (!map.getLayer('cit-live-unit-tag')) {
      map.addLayer({
        id: 'cit-live-unit-tag',
        type: 'symbol',
        source: 'cit-live-unit-src',
        layout: {
          'text-field': ['get', 'economicNumber'],
          'text-size': 11,
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-offset': [0, -1.75],
          'text-anchor': 'bottom',
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#f8fafc',
          'text-halo-color': ['get', 'color'],
          'text-halo-width': 2.2,
        },
      });
    }

    // 6. Capa WebGL 3D Volumétrica (Three.js + CustomLayerInterface a 60 FPS reales, 0 setData por frame)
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
      style: props.theme === 'night' ? STYLE_NIGHT : STYLE_SOLAR,
      center: [-99.22, 19.46],
      zoom: 10.6,
      pitch: props.pitch3d ? 52 : 0,
      maxPitch: 65,
      attributionControl: false,
    });

    map.on('load', () => ensureLayers(map, props.theme));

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

      // 1. Hit-test directo sobre unidades 3D volumétricas
      const picked3d = fleet3dRef.current?.pickVehicleAtScreenPoint(e.point, 34);
      if (picked3d) {
        if (onSelectVehRef.current) {
          onSelectVehRef.current(picked3d.vehicleId);
        }
        const raw = picked3d.rawVehicle;
        if (raw) {
          const effFresh = computeEffectiveFreshness(raw.signalFreshness, raw.recordedAt);
          const age = formatAgeSeconds(raw.recordedAt);
          const kindLabel = FLEET_VISUAL_KIND_LABELS[picked3d.kind];
          new maplibregl.Popup({ closeButton: true, maxWidth: '280px' })
            .setLngLat([picked3d.longitude, picked3d.latitude])
            .setHTML(
              `<div style="font-size:12px;line-height:1.45;">
                <div style="font-weight:800;">${kindLabel} · Línea ${raw.routeCode} (${raw.economicNumber})</div>
                <div style="margin-top:2px;">Hacia: ${raw.headsign}</div>
                <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-size:11px;opacity:0.88;">
                  ${Math.round(raw.speedKmh)} km/h · ${humanizeSignalFreshness(effFresh)} (${age.label})
                </div>
              </div>`,
            )
            .addTo(map);
        }
        return;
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

      const routeHitLayers = ['cit-routes-core', 'cit-mexicable-aerial-cable'].filter((id) =>
        Boolean(map.getLayer(id)),
      );
      if (routeHitLayers.length > 0) {
        const rts = map.queryRenderedFeatures(e.point, { layers: routeHitLayers });
        if (rts.length > 0) {
          const rId = rts[0]?.properties?.routeId as string | undefined;
          if (rId) onSelectRouteRef.current(rId);
        }
      }
    });

    // Exponer instancia y acciones táctiles para controles derechos ([22], [+], [Capas])
    (window as unknown as { __edenCitizenMap?: maplibregl.Map }).__edenCitizenMap = map;
    if (props.mapActionsRef) {
      props.mapActionsRef.current = {
        zoomIn: () => map.zoomIn({ duration: 240 }),
        zoomOut: () => map.zoomOut({ duration: 240 }),
        fitAllNetwork: () => {
          map.easeTo({
            center: [-99.26, 19.44],
            zoom: 9.8,
            pitch: props.pitch3d ? 46 : 0,
            duration: 600,
          });
        },
      };
    }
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
    fleet3dRef.current?.setFollowedVehicleId(props.followedVehicleId ?? null);
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({
      pitch: props.pitch3d ? 52 : 0,
      zoom: props.followedVehicleId ? Math.max(map.getZoom(), 15.2) : map.getZoom(),
      duration: reduced ? 0 : 520,
    });
  }, [props.pitch3d, props.followedVehicleId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    readyRef.current = false;
    map.setStyle(props.theme === 'night' ? STYLE_NIGHT : STYLE_SOLAR);
    map.once('style.load', () => ensureLayers(map, props.theme));
  }, [props.theme]);

  // Sincronizar objetivos con el simulador 60 FPS cuando entran paquetes WS (~1 Hz, cero setData)
  useEffect(() => {
    fleet3dRef.current?.simulator.syncFromLiveVehicles(props.liveVehicles, {
      selectedVehicleId: props.selectedVehicleId ?? props.followedVehicleId ?? null,
      followedVehicleId: props.followedVehicleId ?? null,
      routesById,
    });
    const map = mapRef.current;
    if (map && readyRef.current) {
      const unitSrc = map.getSource('cit-live-unit-src') as maplibregl.GeoJSONSource | undefined;
      if (unitSrc) {
        const activeUnit =
          (props.selectedVehicleId
            ? props.liveVehicles.find((v) => v.vehicleId === props.selectedVehicleId)
            : undefined) ??
          (props.selectedRouteId
            ? props.liveVehicles.find((v) => v.routeId === props.selectedRouteId)
            : props.liveVehicles[0]);
        if (activeUnit) {
          const accentColor = props.routeAccentHex ?? `#${activeUnit.routeColorHex}`;
          unitSrc.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {
                  economicNumber: activeUnit.economicNumber,
                  color: accentColor,
                },
                geometry: {
                  type: 'Point',
                  coordinates: [activeUnit.longitude, activeUnit.latitude],
                },
              },
            ],
          });
        } else {
          unitSrc.setData({ type: 'FeatureCollection', features: [] });
        }
      }
      map.triggerRepaint();
    }
  }, [
    props.liveVehicles,
    props.selectedVehicleId,
    props.followedVehicleId,
    props.selectedRouteId,
    props.routeAccentHex,
    routesById,
  ]);

  // Pintar polilíneas estáticas de rutas OSRM, Mexicable aéreo, estaciones e itinerario O-D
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
            isAerial: r.mode === 'TELEFERICO_MEXICABLE',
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
      if (hasItinerary && props.selectedRouteId && !isSelRoute) return [];
        const variant =
          r.variants.find((v) => v.directionId === props.directionId) ?? r.variants[0]!;
        return variant.stops.map((s) => ({
          type: 'Feature' as const,
          properties: {
            stopId: s.stopId,
            routeId: r.id,
            name: s.name,
            color: `#${r.colorHex}`,
            isHub: s.isTerminal || s.isTransferHub || r.mode === 'TELEFERICO_MEXICABLE',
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
                properties: { label: 'Origen', color: '#22C55E' },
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
                properties: { label: 'Destino', color: '#EF4444' },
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
    const t2 = setTimeout(paint, 1500);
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
    const isMobile = window.innerWidth < 768;
    const padding = isMobile
      ? { top: 270, bottom: 375, left: 44, right: 64 }
      : { top: 100, bottom: 100, left: 440, right: 80 };
    map.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      { padding, duration: reduced ? 0 : 760 },
    );
  }, [props.selectedItinerary?.id, props.selectedRouteId, props.directionId]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      role="region"
      aria-label="Escenario cartográfico 3D en tiempo real de rutas y transporte del Estado de México"
    />
  );
}
