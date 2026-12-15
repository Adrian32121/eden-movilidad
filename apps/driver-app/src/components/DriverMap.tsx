import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import type { TransitRoute, VehicleType } from '@eden/contracts';
import { getVehicleSpriteId, registerEdenTransitVehicleSprites } from '../lib/vehicleSprites.ts';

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

export function DriverMap(props: DriverMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const onSelectRouteRef = useRef(props.onSelectRoute);
  onSelectRouteRef.current = props.onSelectRoute;

  const ensureLayers = (map: maplibregl.Map, currentTheme: 'dark' | 'light') => {
    const casingColor = currentTheme === 'dark' ? '#05080c' : '#ffffff';
    registerEdenTransitVehicleSprites(map);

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
    if (!map.getSource('driver-unit-src')) {
      map.addSource('driver-unit-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!map.getLayer('driver-routes-casing')) {
      map.addLayer({
        id: 'driver-routes-casing',
        type: 'line',
        source: 'driver-routes-src',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 10.5, 4.8],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.28, 0.94],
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
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 6.2, 2.8],
          'line-opacity': ['case', ['boolean', ['get', 'dimmed'], false], 0.26, 0.98],
        },
      });
    }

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
          'circle-radius': 5.6,
          'circle-color': '#ffffff',
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2.8,
        },
      });
    }

    if (!map.getLayer('driver-unit-halo')) {
      map.addLayer({
        id: 'driver-unit-halo',
        type: 'circle',
        source: 'driver-unit-src',
        paint: {
          'circle-radius': 24,
          'circle-color': [
            'case',
            ['boolean', ['get', 'isOffRoute'], false],
            'rgba(239, 68, 68, 0.36)',
            'rgba(20, 184, 154, 0.30)',
          ],
          'circle-pitch-alignment': 'map',
        },
      });
    }

    if (!map.getLayer('driver-unit-symbol')) {
      map.addLayer({
        id: 'driver-unit-symbol',
        type: 'symbol',
        source: 'driver-unit-src',
        layout: {
          'icon-image': ['get', 'spriteId'],
          'icon-size': 1.15,
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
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
      center: [-99.6557, 19.2826],
      zoom: 12.2,
      pitch: 42,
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
    map.on('styleimagemissing', () => registerEdenTransitVehicleSprites(map));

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

      if (map.getLayer('driver-routes-core')) {
        const routeFeats = map.queryRenderedFeatures(e.point, { layers: ['driver-routes-core'] });
        if (routeFeats.length > 0) {
          const rId = routeFeats[0]?.properties?.routeId as string | undefined;
          if (rId) onSelectRouteRef.current(rId);
        }
      }
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      readyRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    readyRef.current = false;
    map.setStyle(props.theme === 'dark' ? STYLE_DARK : STYLE_LIGHT);
    map.once('style.load', () => ensureLayers(map, props.theme));
  }, [props.theme]);

  // Pintar catálogo completo de líneas en el mapa y resaltar la línea activa del conductor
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
              isHub: s.isTerminal || s.isTransferHub,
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
    const t2 = setTimeout(paint, 1600);
    const map = mapRef.current;
    map?.once('load', paint);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [props.routes, props.selectedRoute, props.directionId, props.theme]);

  // Encuadrar automáticamente el recorrido cuando el conductor selecciona una línea
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !props.selectedRoute) return;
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
      { padding: 55, duration: reduced ? 0 : 750 },
    );
  }, [props.selectedRoute?.id, props.directionId]);

  // Actualizar marcador Top-Down de cabina con rumbo estilo DiDi
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource('driver-unit-src') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    if (!props.driverPosition) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const lon = props.driverPosition.isOffRoute
      ? props.driverPosition.longitude
      : props.driverPosition.snappedLon;
    const lat = props.driverPosition.isOffRoute
      ? props.driverPosition.latitude
      : props.driverPosition.snappedLat;

    const spriteId = getVehicleSpriteId(
      props.vehicleType ?? 'BUS_STANDARD',
      props.selectedRoute?.mode,
      props.driverPosition.isOffRoute,
    );

    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            isOffRoute: props.driverPosition.isOffRoute,
            speedKmh: props.driverPosition.speedKmh,
            bearing: props.driverPosition.headingDeg,
            spriteId,
          },
          geometry: {
            type: 'Point',
            coordinates: [lon, lat],
          },
        },
      ],
    });

    if (props.followCabin) {
      map.easeTo({
        center: [lon, lat],
        zoom: Math.max(map.getZoom(), 14.2),
        pitch: 46,
        duration: 750,
      });
    }
  }, [props.driverPosition, props.followCabin, props.selectedRoute?.mode, props.vehicleType]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      role="region"
      aria-label="Mapa de líneas y navegación de cabina del conductor"
    />
  );
}
