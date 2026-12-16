import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { TransitRoute, VehicleType } from '@eden/contracts';
import { snapPointToPolyline } from '@eden/geo-engine';
import {
  createEdenFleet3dCustomLayer,
  type EdenFleet3dLayerController,
  enableSubtle3dBuildings,
  enhanceLuminousMapUnderGlass,
  ensureAerialMexicableLayers,
  ensureLuminousRouteGlowLayer,
} from '@eden/ui-3d-fleet';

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

export interface DriverPositionMarker {
  latitude: number;
  longitude: number;
  snappedLat: number;
  snappedLon: number;
  headingDeg: number;
  speedKmh: number;
  isOffRoute: boolean;
}

export interface DriverMapProps {
  theme: 'dark' | 'light';
  routes: TransitRoute[];
  selectedRoute: TransitRoute | null;
  vehicleType?: VehicleType;
  directionId: 0 | 1;
  driverPosition: DriverPositionMarker | null;
  followCabin: boolean;
  onSelectRoute: (routeId: string) => void;
}

const CABIN_VEHICLE_ID = 'cabin-own-3d-unit';

export function DriverMap(props: DriverMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const fleet3dRef = useRef<EdenFleet3dLayerController | null>(null);
  const onSelectRouteRef = useRef(props.onSelectRoute);
  onSelectRouteRef.current = props.onSelectRoute;

  if (!fleet3dRef.current) {
    fleet3dRef.current = createEdenFleet3dCustomLayer('driver-cabin-3d-layer');
  }

  const ensureLayers = (map: maplibregl.Map, currentTheme: 'dark' | 'light') => {
    const isDark = currentTheme === 'dark';
    const casingColor = isDark ? '#05080c' : '#ffffff';

    if (!map.getSource('driver-routes-src')) {
      map.addSource('driver-routes-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!map.getSource('driver-stops-src')) {
      map.addSource('driver-stops-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    enhanceLuminousMapUnderGlass(map, isDark);
    enableSubtle3dBuildings(map, isDark);
    ensureLuminousRouteGlowLayer(map, 'driver-routes-glow', 'driver-routes-src');

    if (!map.getLayer('driver-routes-casing')) {
      map.addLayer({
        id: 'driver-routes-casing',
        type: 'line',
        source: 'driver-routes-src',
        filter: ['!=', ['get', 'isAerial'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 11, 4.8],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.25, 0.94],
        },
      });
    } else {
      map.setPaintProperty('driver-routes-casing', 'line-color', casingColor);
    }

    if (!map.getLayer('driver-routes-core')) {
      map.addLayer({
        id: 'driver-routes-core',
        type: 'line',
        source: 'driver-routes-src',
        filter: ['!=', ['get', 'isAerial'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 6.4, 2.8],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.24, 0.98],
        },
      });
    }

    ensureAerialMexicableLayers(map, 'driver-mexicable', 'driver-routes-src', isDark);

    if (!map.getLayer('driver-stops-hub')) {
      map.addLayer({
        id: 'driver-stops-hub',
        type: 'circle',
        source: 'driver-stops-src',
        filter: ['==', ['get', 'isHub'], true],
        paint: {
          'circle-radius': 9,
          'circle-color': 'transparent',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2.2,
        },
      });
    }

    if (!map.getLayer('driver-stops-point')) {
      map.addLayer({
        id: 'driver-stops-point',
        type: 'circle',
        source: 'driver-stops-src',
        paint: {
          'circle-radius': 5.8,
          'circle-color': '#ffffff',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2.8,
        },
      });
    }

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
      center: [-99.6557, 19.2826],
      zoom: 13.4,
      pitch: 52,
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
      if (map.getLayer('driver-stops-point')) {
        const stopFeats = map.queryRenderedFeatures(e.point, { layers: ['driver-stops-point'] });
        if (stopFeats.length > 0) {
          const p = stopFeats[0]!.properties ?? {};
          new maplibregl.Popup({ closeButton: true, maxWidth: '240px' })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font-size:12px;">
                <div style="font-weight:700;">#${String(p.seq ?? '')} · ${String(p.name ?? '')}</div>
                <div style="opacity:0.8;margin-top:2px;">Línea ${String(p.routeCode ?? '')}</div>
              </div>`,
            )
            .addTo(map);
          return;
        }
      }

      const routeHitLayers = ['driver-routes-core', 'driver-mexicable-aerial-cable'].filter((id) =>
        Boolean(map.getLayer(id)),
      );
      if (routeHitLayers.length > 0) {
        const routeFeats = map.queryRenderedFeatures(e.point, { layers: routeHitLayers });
        if (routeFeats.length > 0) {
          const rId = routeFeats[0]?.properties?.routeId as string | undefined;
          if (rId) onSelectRouteRef.current(rId);
        }
      }
    });

    (window as unknown as { __edenDriverMap?: maplibregl.Map }).__edenDriverMap = map;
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
    const map = mapRef.current;
    if (!map) return;
    readyRef.current = false;
    map.setStyle(props.theme === 'dark' ? STYLE_DARK : STYLE_LIGHT);
    map.once('style.load', () => ensureLayers(map, props.theme));
  }, [props.theme]);

  useEffect(() => {
    const paint = () => {
      const map = mapRef.current;
      if (!map || !readyRef.current) return;
      const routeSrc = map.getSource('driver-routes-src') as maplibregl.GeoJSONSource | undefined;
      const stopSrc = map.getSource('driver-stops-src') as maplibregl.GeoJSONSource | undefined;
      if (!routeSrc || !stopSrc) return;

      const selectedId = props.selectedRoute?.id ?? null;
      const ordered = [...props.routes].sort((a, b) =>
        a.id === selectedId ? 1 : b.id === selectedId ? -1 : 0,
      );

      const routeFeatures = ordered.map((r) => {
        const variant =
          r.variants.find((v) => v.directionId === props.directionId) ?? r.variants[0]!;
        const isSel = r.id === selectedId;
        return {
          type: 'Feature' as const,
          properties: {
            routeId: r.id,
            code: r.code,
            color: `#${r.colorHex}`,
            isAerial: r.mode === 'TELEFERICO_MEXICABLE',
            selected: isSel,
            dimmed: Boolean(selectedId) && !isSel,
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: variant.coordinates,
          },
        };
      });

      const activeRoute = props.selectedRoute;
      const activeVar = activeRoute
        ? (activeRoute.variants.find((v) => v.directionId === props.directionId) ??
          activeRoute.variants[0]!)
        : null;

      const stopFeatures = activeVar
        ? activeVar.stops.map((s) => ({
            type: 'Feature' as const,
            properties: {
              stopId: s.stopId,
              name: s.name,
              seq: s.sequence,
              routeCode: activeRoute!.code,
              color: `#${activeRoute!.colorHex}`,
              isHub:
                s.isTerminal ||
                s.isTransferHub ||
                activeRoute!.mode === 'TELEFERICO_MEXICABLE',
            },
            geometry: {
              type: 'Point' as const,
              coordinates: [s.longitude, s.latitude],
            },
          }))
        : [];

      routeSrc.setData({ type: 'FeatureCollection', features: routeFeatures });
      stopSrc.setData({ type: 'FeatureCollection', features: stopFeatures });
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
  }, [props.routes, props.selectedRoute, props.directionId, props.theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !props.selectedRoute || props.driverPosition) return;
    const variant =
      props.selectedRoute.variants.find((v) => v.directionId === props.directionId) ??
      props.selectedRoute.variants[0]!;
    if (variant.coordinates.length < 2) return;

    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of variant.coordinates) {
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
      { padding: { top: 100, bottom: 220, left: 60, right: 60 }, duration: reduced ? 0 : 750 },
    );
  }, [props.selectedRoute?.id, props.directionId]);

  useEffect(() => {
    const ctrl = fleet3dRef.current;
    if (!ctrl) return;

    if (!props.driverPosition || !props.selectedRoute) {
      ctrl.simulator.syncUnits([]);
      ctrl.setFollowedVehicleId(null);
      mapRef.current?.triggerRepaint();
      return;
    }

    const activeVar =
      props.selectedRoute.variants.find((v) => v.directionId === props.directionId) ??
      props.selectedRoute.variants[0]!;

    const lon = props.driverPosition.isOffRoute
      ? props.driverPosition.longitude
      : props.driverPosition.snappedLon;
    const lat = props.driverPosition.isOffRoute
      ? props.driverPosition.latitude
      : props.driverPosition.snappedLat;

    const snap = snapPointToPolyline(lat, lon, activeVar.coordinates);

    ctrl.simulator.syncUnits([
      {
        vehicleId: CABIN_VEHICLE_ID,
        routeId: props.selectedRoute.id,
        routeVariantId: activeVar.id,
        routeCode: props.selectedRoute.code,
        routeColorHex: props.selectedRoute.colorHex,
        vehicleType: props.vehicleType ?? 'BUS_STANDARD',
        mode: props.selectedRoute.mode,
        latitude: lat,
        longitude: lon,
        speedKmh: props.driverPosition.speedKmh,
        headingDeg: props.driverPosition.headingDeg,
        distanceAlongRouteM: snap.distanceAlongRouteM,
        isOffRoute: props.driverPosition.isOffRoute,
        isSelected: true,
        isFollowed: props.followCabin,
      },
    ]);
    ctrl.setFollowedVehicleId(props.followCabin ? CABIN_VEHICLE_ID : null);

    if (props.followCabin && mapRef.current && mapRef.current.getZoom() < 15.2) {
      mapRef.current.easeTo({
        center: [lon, lat],
        zoom: 15.8,
        pitch: 54,
        duration: 550,
      });
    } else {
      mapRef.current?.triggerRepaint();
    }
  }, [
    props.driverPosition,
    props.followCabin,
    props.selectedRoute,
    props.directionId,
    props.vehicleType,
  ]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      role="region"
      aria-label="Escenario cartográfico 3D de navegación para cabina del conductor"
    />
  );
}
