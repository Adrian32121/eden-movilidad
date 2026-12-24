import { BlurView } from 'expo-blur';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { EDOMEX_MOBILE_ROUTES } from '../data/edomexFullCatalog.ts';
import {
  MOBILE_OPTICAL_GLASS,
  resolveMobileGlassSurface,
  resolveMobileRouteAccent,
} from '../theme/glassTokens.ts';
import {
  EdomexLuminousMapCanvas,
  type EdomexLuminousMapCanvasProps,
} from './EdomexLuminousMapCanvas.tsx';

export interface RealStreetsMapViewProps extends EdomexLuminousMapCanvasProps {
  offlineMode?: boolean;
  lowDataSaver?: boolean;
  onSelectRouteFromMap?: (routeId: string) => void;
}

const STYLE_DARK = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const STYLE_LIGHT = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

function buildMapHtml(): string {
  const routesPayload = EDOMEX_MOBILE_ROUTES.map((r) => ({
    id: r.id,
    code: r.code,
    econ: r.economicNumber,
    color: r.colorHex,
    ida: r.idaPts.map(([lat, lon]) => [Number(lon.toFixed(5)), Number(lat.toFixed(5))]),
    vuelta: r.vueltaPts.map(([lat, lon]) => [Number(lon.toFixed(5)), Number(lat.toFixed(5))]),
    stops: r.stops.map((s) => ({
      id: s.stopId,
      name: s.name,
      lng: Number(s.longitude.toFixed(5)),
      lat: Number(s.latitude.toFixed(5)),
    })),
  }));
  const serialized = JSON.stringify(routesPayload).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" />
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #08101c; touch-action: none; }
  .eden-unit-marker {
    display: flex; flex-direction: column; align-items: center; pointer-events: none;
  }
  .eden-unit-tag {
    padding: 2px 7px; border-radius: 999px; background: #08101c; color: #f8fafc;
    font: 800 10px/1.2 sans-serif; border: 1.5px solid #14b89a; margin-bottom: 3px; white-space: nowrap;
  }
  .eden-unit-orb {
    width: 24px; height: 24px; border-radius: 999px; background: rgba(8,16,28,0.92);
    border: 2.5px solid #14b89a; box-shadow: 0 0 14px rgba(20,184,154,0.65);
    display: flex; align-items: center; justify-content: center;
  }
  .eden-unit-core { width: 8px; height: 8px; border-radius: 999px; background: #f8fafc; }
</style>
</head>
<body>
<div id="map"></div>
<script>
(function() {
  var ROUTES = ${serialized};
  var STYLE_DARK = ${JSON.stringify(STYLE_DARK)};
  var STYLE_LIGHT = ${JSON.stringify(STYLE_LIGHT)};
  var post = function(obj) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(obj));
    }
  };
  if (typeof maplibregl === 'undefined') {
    post({ type: 'MAP_ERROR', reason: 'lib-missing' });
    return;
  }
  var state = {
    themeMode: 'DARK',
    activeRouteId: ROUTES[0] ? ROUTES[0].id : '',
    direction: 'IDA',
    showAllNetwork: false,
    largeLabels: false,
    showLiveVehicles: true,
    reducedMotion: false,
    accentHex: '#14B89A',
    pitch3d: false
  };
  var map = new maplibregl.Map({
    container: 'map',
    style: STYLE_DARK,
    center: [-99.03, 19.56],
    zoom: 11.4,
    pitch: 0,
    maxPitch: 60,
    attributionControl: false
  });
  var ready = false;
  var unitMarker = null;
  var unitTagEl = null;
  var unitOrbEl = null;
  var animPhase = 0.3;
  var lastFrameMs = 0;

  function makeUnitMarker() {
    if (unitMarker) return;
    var wrap = document.createElement('div');
    wrap.className = 'eden-unit-marker';
    unitTagEl = document.createElement('div');
    unitTagEl.className = 'eden-unit-tag';
    unitOrbEl = document.createElement('div');
    unitOrbEl.className = 'eden-unit-orb';
    var core = document.createElement('div');
    core.className = 'eden-unit-core';
    unitOrbEl.appendChild(core);
    wrap.appendChild(unitTagEl);
    wrap.appendChild(unitOrbEl);
    unitMarker = new maplibregl.Marker({ element: wrap, anchor: 'bottom' }).setLngLat([-99.03, 19.56]).addTo(map);
  }

  function ensureLayers() {
    var isLight = state.themeMode === 'LIGHT';
    if (!map.getSource('routes-src')) {
      map.addSource('routes-src', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    }
    if (!map.getSource('stops-src')) {
      map.addSource('stops-src', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    }
    if (!map.getLayer('routes-bg')) {
      map.addLayer({
        id: 'routes-bg', type: 'line', source: 'routes-src',
        filter: ['!=', ['get', 'active'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['boolean', ['get', 'allNet'], false], 2.8, 1.4],
          'line-opacity': ['case', ['boolean', ['get', 'allNet'], false], 0.72, 0.25]
        }
      });
    }
    if (!map.getLayer('routes-glow')) {
      map.addLayer({
        id: 'routes-glow', type: 'line', source: 'routes-src',
        filter: ['==', ['get', 'active'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 14, 'line-blur': 7, 'line-opacity': 0.45 }
      });
    }
    if (!map.getLayer('routes-core')) {
      map.addLayer({
        id: 'routes-core', type: 'line', source: 'routes-src',
        filter: ['==', ['get', 'active'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4.4, 'line-opacity': 0.98 }
      });
    }
    if (!map.getLayer('stops-circle')) {
      map.addLayer({
        id: 'stops-circle', type: 'circle', source: 'stops-src',
        paint: {
          'circle-radius': ['case', ['any', ['get', 'isOrigin'], ['get', 'isDest']], 7.2, 5.2],
          'circle-color': ['case', ['get', 'isOrigin'], '#22C55E', ['get', 'isDest'], '#EF4444', isLight ? '#FFFFFF' : '#08101C'],
          'circle-stroke-color': isLight ? '#0F172A' : '#FFFFFF',
          'circle-stroke-width': 2.2
        }
      });
    }
    if (!map.getLayer('stops-label')) {
      map.addLayer({
        id: 'stops-label', type: 'symbol', source: 'stops-src',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': state.largeLabels ? 13 : 10.5,
          'text-offset': [0.85, 0],
          'text-anchor': 'left',
          'text-max-width': 11
        },
        paint: {
          'text-color': isLight ? '#0F172A' : '#F8FAFC',
          'text-halo-color': isLight ? '#FFFFFF' : '#08101C',
          'text-halo-width': 1.8
        }
      });
    }
    makeUnitMarker();
  }

  function paintData(shouldFit) {
    if (!ready) return;
    ensureLayers();
    var rSrc = map.getSource('routes-src');
    var sSrc = map.getSource('stops-src');
    if (!rSrc || !sSrc) return;
    var active = ROUTES.find(function(r) { return r.id === state.activeRouteId; }) || ROUTES[0];
    var rFeats = ROUTES.map(function(r) {
      var isAct = r.id === active.id;
      var coords = isAct && state.direction === 'VUELTA' ? r.vuelta : r.ida;
      return {
        type: 'Feature',
        properties: { id: r.id, color: r.color, active: isAct, allNet: state.showAllNetwork },
        geometry: { type: 'LineString', coordinates: coords }
      };
    });
    var sFeats = (active.stops || []).map(function(s, idx, arr) {
      return {
        type: 'Feature',
        properties: {
          id: s.id,
          name: s.name,
          isOrigin: idx === 0,
          isDest: idx === arr.length - 1
        },
        geometry: { type: 'Point', coordinates: [s.lng, s.lat] }
      };
    });
    rSrc.setData({ type: 'FeatureCollection', features: rFeats });
    sSrc.setData({ type: 'FeatureCollection', features: sFeats });

    if (unitTagEl && unitOrbEl) {
      unitTagEl.textContent = active.econ;
      unitTagEl.style.borderColor = state.accentHex;
      unitOrbEl.style.borderColor = state.accentHex;
      unitOrbEl.style.boxShadow = '0 0 14px ' + state.accentHex;
      unitMarker.getElement().style.display = state.showLiveVehicles ? 'flex' : 'none';
    }

    if (shouldFit) {
      var pts = state.showAllNetwork
        ? ROUTES.reduce(function(acc, r) { return acc.concat(r.ida); }, [])
        : (state.direction === 'VUELTA' ? active.vuelta : active.ida);
      if (pts && pts.length >= 2) {
        var minLng = 180, maxLng = -180, minLat = 90, maxLat = -90;
        for (var i = 0; i < pts.length; i++) {
          var p = pts[i];
          if (p[0] < minLng) minLng = p[0];
          if (p[0] > maxLng) maxLng = p[0];
          if (p[1] < minLat) minLat = p[1];
          if (p[1] > maxLat) maxLat = p[1];
        }
        map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
          padding: { top: 240, bottom: 340, left: 42, right: 64 },
          duration: state.reducedMotion ? 0 : 620
        });
      }
    }
  }

  function animate(ts) {
    if (ready && unitMarker && state.showLiveVehicles) {
      var dt = lastFrameMs ? Math.min(80, ts - lastFrameMs) : 16;
      lastFrameMs = ts;
      if (!state.reducedMotion) {
        animPhase += dt * 0.000032;
        if (animPhase > 0.96) animPhase = 0.04;
      }
      var active = ROUTES.find(function(r) { return r.id === state.activeRouteId; }) || ROUTES[0];
      var coords = state.direction === 'VUELTA' ? active.vuelta : active.ida;
      if (coords && coords.length >= 2) {
        var segs = coords.length - 1;
        var scaled = animPhase * segs;
        var i = Math.min(segs - 1, Math.floor(scaled));
        var t = scaled - i;
        var a = coords[i], b = coords[i + 1];
        unitMarker.setLngLat([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    requestAnimationFrame(animate);
  }

  map.on('load', function() {
    ready = true;
    paintData(true);
    post({ type: 'MAP_READY' });
    requestAnimationFrame(animate);
  });
  map.on('error', function() {
    if (!ready) post({ type: 'MAP_ERROR', reason: 'tile-error' });
  });
  map.on('click', function(e) {
    if (map.getLayer('stops-circle')) {
      var stops = map.queryRenderedFeatures(e.point, { layers: ['stops-circle'] });
      if (stops.length > 0 && stops[0].properties && stops[0].properties.id) {
        post({ type: 'STOP_TAPPED', stopId: String(stops[0].properties.id) });
        return;
      }
    }
    var rLayers = ['routes-core', 'routes-bg'].filter(function(id) { return !!map.getLayer(id); });
    if (rLayers.length > 0) {
      var rts = map.queryRenderedFeatures(e.point, { layers: rLayers });
      if (rts.length > 0 && rts[0].properties && rts[0].properties.id) {
        post({ type: 'ROUTE_TAPPED', routeId: String(rts[0].properties.id) });
      }
    }
  });

  window.updateEdenState = function(next) {
    var prevTheme = state.themeMode;
    var prevRoute = state.activeRouteId;
    var prevDir = state.direction;
    var prevAll = state.showAllNetwork;
    Object.assign(state, next);
    if (ready && prevTheme !== state.themeMode) {
      document.body.style.background = state.themeMode === 'LIGHT' ? '#e6eef4' : '#08101c';
      map.setStyle(state.themeMode === 'LIGHT' ? STYLE_LIGHT : STYLE_DARK);
      map.once('style.load', function() {
        paintData(false);
      });
      return;
    }
    var shouldFit = prevRoute !== state.activeRouteId || prevDir !== state.direction || prevAll !== state.showAllNetwork;
    paintData(shouldFit);
  };
  window.edenMapCmd = function(cmd) {
    if (!ready) return;
    if (cmd === 'ZOOM_IN') map.zoomIn({ duration: 240 });
    else if (cmd === 'ZOOM_OUT') map.zoomOut({ duration: 240 });
    else if (cmd === 'RESET_VIEW') paintData(true);
    else if (cmd === 'TOGGLE_PITCH') {
      state.pitch3d = !state.pitch3d;
      map.easeTo({ pitch: state.pitch3d ? 48 : 0, duration: 420 });
    }
  };
})();
</script>
</body>
</html>`;
}

/**
 * Mapa interactivo de calles reales a 60 FPS (MapLibre GL en WebView con Carto dark-matter / positron).
 * Si no hay internet o el usuario activa ahorro de datos, cede el control al instante a EdomexLuminousMapCanvas.
 */
export function RealStreetsMapView(props: RealStreetsMapViewProps) {
  const {
    activeRoute,
    accentHex,
    direction,
    showAllNetwork,
    onToggleNetwork,
    themeMode = 'DARK',
    largeLabels = false,
    showLiveVehicles = true,
    reducedMotion = false,
    offlineMode = false,
    lowDataSaver = false,
    onSelectStopFromMap,
    onSelectRouteFromMap,
    onOpenSettings,
  } = props;

  const webViewRef = useRef<{ injectJavaScript: (script: string) => void } | null>(null);
  const [webReady, setWebReady] = useState(false);
  const [webFailed, setWebFailed] = useState(false);

  const shouldUseWebMap = !offlineMode && !lowDataSaver && !webFailed;
  const html = useMemo(() => buildMapHtml(), []);
  const accent = useMemo(() => resolveMobileRouteAccent(accentHex), [accentHex]);
  const surface = useMemo(() => resolveMobileGlassSurface(themeMode), [themeMode]);

  // Timeout de respaldo: si la red está lenta o sin internet, mantiene el mapa local instantáneo
  useEffect(() => {
    if (!shouldUseWebMap || webReady) return;
    const t = setTimeout(() => {
      if (!webReady) setWebFailed(true);
    }, 6500);
    return () => clearTimeout(t);
  }, [shouldUseWebMap, webReady]);

  // Recuperar automáticamente al volver a tener red
  useEffect(() => {
    if (!offlineMode && !lowDataSaver && webFailed) {
      setWebFailed(false);
      setWebReady(false);
    }
  }, [offlineMode, lowDataSaver]);

  // Sincronizar estado reactivo hacia MapLibre sin recargar el WebView
  useEffect(() => {
    if (!shouldUseWebMap || !webReady) return;
    const payload = JSON.stringify({
      themeMode,
      activeRouteId: activeRoute.id,
      direction,
      showAllNetwork,
      largeLabels,
      showLiveVehicles,
      reducedMotion,
      accentHex: accent.hex,
    });
    webViewRef.current?.injectJavaScript(`window.updateEdenState && window.updateEdenState(${payload}); true;`);
  }, [
    shouldUseWebMap,
    webReady,
    themeMode,
    activeRoute.id,
    direction,
    showAllNetwork,
    largeLabels,
    showLiveVehicles,
    reducedMotion,
    accent.hex,
  ]);

  const handleMessage = (ev: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(ev.nativeEvent.data) as {
        type?: string;
        stopId?: string;
        routeId?: string;
      };
      if (msg.type === 'MAP_READY') setWebReady(true);
      else if (msg.type === 'MAP_ERROR') setWebFailed(true);
      else if (msg.type === 'STOP_TAPPED' && msg.stopId) onSelectStopFromMap?.(msg.stopId);
      else if (msg.type === 'ROUTE_TAPPED' && msg.routeId) onSelectRouteFromMap?.(msg.routeId);
    } catch {
      // Ignora mensajes no estructurados
    }
  };

  return (
    <View style={styles.root}>
      {/* Capa base / fallback instantáneo sin internet */}
      <EdomexLuminousMapCanvas {...props} />

      {/* Mapa real interactivo de calles a 60 FPS cuando hay conexión */}
      {shouldUseWebMap ? (
        <View
          style={[StyleSheet.absoluteFill, { opacity: webReady ? 1 : 0 }]}
          pointerEvents={webReady ? 'auto' : 'none'}
        >
          <WebView
            ref={webViewRef}
            source={{ html, baseUrl: 'https://unpkg.com' }}
            style={StyleSheet.absoluteFill}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            mixedContentMode="compatibility"
            androidLayerType="hardware"
            overScrollMode="never"
            bounces={false}
            scrollEnabled={false}
            onMessage={handleMessage}
            onError={() => setWebFailed(true)}
            onHttpError={() => setWebFailed(true)}
          />
        </View>
      ) : null}

      {/* Columna derecha de 4 botones de vidrio real cuando MapLibre está activo */}
      {shouldUseWebMap && webReady ? (
        <View style={styles.controlsCol}>
          {onOpenSettings ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir ajustes"
              onPress={onOpenSettings}
              style={[
                styles.ctrlBtn,
                {
                  backgroundColor: surface.isLight
                    ? 'rgba(255, 255, 255, 0.56)'
                    : 'rgba(14, 24, 39, 0.42)',
                  borderColor: surface.specularBorder,
                },
              ]}
            >
              <BlurView
                intensity={52}
                tint={surface.blurTint}
                experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
                style={StyleSheet.absoluteFill}
              />
              <Svg width={19} height={19} viewBox="0 0 24 24">
                <Circle cx="12" cy="12" r="3" fill="none" stroke={surface.inkPrimary} strokeWidth="2" />
                <Path
                  d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"
                  stroke={surface.inkPrimary}
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver todas las rutas"
            onPress={onToggleNetwork}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: showAllNetwork
                  ? accent.tintStrong
                  : surface.isLight
                    ? 'rgba(255, 255, 255, 0.56)'
                    : 'rgba(14, 24, 39, 0.42)',
                borderColor: showAllNetwork ? accent.border : surface.specularBorder,
              },
            ]}
          >
            <BlurView
              intensity={52}
              tint={surface.blurTint}
              experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
              style={StyleSheet.absoluteFill}
            />
            <Text style={[styles.ctrlBadge, { color: surface.isLight ? accent.darkerHex : accent.lighterHex }]}>
              22
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Acercar mapa"
            onPress={() => webViewRef.current?.injectJavaScript(`window.edenMapCmd && window.edenMapCmd('ZOOM_IN'); true;`)}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: surface.isLight
                  ? 'rgba(255, 255, 255, 0.56)'
                  : 'rgba(14, 24, 39, 0.42)',
                borderColor: surface.specularBorder,
              },
            ]}
          >
            <BlurView
              intensity={52}
              tint={surface.blurTint}
              experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
              style={StyleSheet.absoluteFill}
            />
            <Text style={[styles.ctrlPlus, { color: surface.inkPrimary }]}>+</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Inclinar o recentrar mapa"
            onPress={() => webViewRef.current?.injectJavaScript(`window.edenMapCmd && window.edenMapCmd('TOGGLE_PITCH'); true;`)}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: surface.isLight
                  ? 'rgba(255, 255, 255, 0.56)'
                  : 'rgba(14, 24, 39, 0.42)',
                borderColor: surface.specularBorder,
              },
            ]}
          >
            <BlurView
              intensity={52}
              tint={surface.blurTint}
              experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
              style={StyleSheet.absoluteFill}
            />
            <Svg width={19} height={19} viewBox="0 0 24 24">
              <Path
                d="M12 3 3 8l9 5 9-5-9-5Z"
                fill="none"
                stroke={surface.inkPrimary}
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              <Path
                d="m3 13 9 5 9-5"
                fill="none"
                stroke={surface.inkPrimary}
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
  },
  controlsCol: {
    position: 'absolute',
    right: 12,
    top: '38%',
    gap: 10,
    zIndex: 15,
  },
  ctrlBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ctrlBadge: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 13.5,
  },
  ctrlPlus: {
    fontSize: 22,
    fontWeight: '600',
  },
});
