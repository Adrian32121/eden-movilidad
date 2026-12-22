import { BlurView } from 'expo-blur';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Polyline as SvgPolyline,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import {
  EDOMEX_MOBILE_ROUTES,
  type MobileCatalogRoute,
} from '../data/edomexFullCatalog.ts';
import type { MobilePlannedItinerary } from '../services/mobileTripPlanner.ts';
import {
  MOBILE_OPTICAL_GLASS,
  resolveMobileGlassSurface,
  resolveMobileRouteAccent,
} from '../theme/glassTokens.ts';

export interface EdomexLuminousMapCanvasProps {
  activeRoute: MobileCatalogRoute;
  accentHex: string;
  direction: 'IDA' | 'VUELTA';
  shiftActive: boolean;
  showAllNetwork: boolean;
  onToggleNetwork: () => void;
  activeItinerary?: MobilePlannedItinerary | null;
  themeMode?: 'DARK' | 'LIGHT';
  largeLabels?: boolean;
  showLiveVehicles?: boolean;
  showSecondaryStreets?: boolean;
  reducedMotion?: boolean;
  onSelectStopFromMap?: (stopId: string) => void;
  onOpenSettings?: () => void;
}

function getTouchDistance(
  touches: ReadonlyArray<{ pageX: number; pageY: number }>,
): number {
  if (touches.length < 2) return 0;
  const a = touches[0]!;
  const b = touches[1]!;
  return Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
}

/**
 * Mapa interactivo multitáctil (arrastre libre con 1 dedo sin recrear PanResponder,
 * pellizco fluido con 2 dedos para zoom continuo 0.45x–4.8x y doble toque para acercar).
 * Soporta Modo Oscuro (Noche) y Modo Claro (Día bajo el sol).
 */
export function EdomexLuminousMapCanvas({
  activeRoute,
  accentHex,
  direction,
  shiftActive,
  showAllNetwork,
  onToggleNetwork,
  activeItinerary,
  themeMode = 'DARK',
  largeLabels = false,
  showLiveVehicles = true,
  showSecondaryStreets = true,
  reducedMotion = false,
  onOpenSettings,
}: EdomexLuminousMapCanvasProps) {
  const [phase, setPhase] = useState(0.32);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);

  // Referencias mutables estables para que PanResponder JAMÁS se destruya a mitad de un arrastre
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const gestureBasePanRef = useRef({ x: 0, y: 0 });
  const gestureOffsetDeltaRef = useRef({ dx: 0, dy: 0 });
  const pinchStartDistRef = useRef(0);
  const pinchStartZoomRef = useRef(1);
  const wasPinchingRef = useRef(false);
  const lastTapMsRef = useRef(0);

  const accent = useMemo(() => resolveMobileRouteAccent(accentHex), [accentHex]);
  const surface = useMemo(() => resolveMobileGlassSurface(themeMode), [themeMode]);

  const applyZoom = useCallback((nextZoom: number) => {
    const clamped = Math.max(0.48, Math.min(4.8, Number(nextZoom.toFixed(3))));
    zoomRef.current = clamped;
    setZoom(clamped);
  }, []);

  const applyPan = useCallback((nextX: number, nextY: number) => {
    const maxPan = 1450 * Math.max(1, zoomRef.current * 0.75);
    const clamped = {
      x: Math.max(-maxPan, Math.min(maxPan, nextX)),
      y: Math.max(-maxPan, Math.min(maxPan, nextY)),
    };
    panRef.current = clamped;
    setPan(clamped);
  }, []);

  const resetCamera = useCallback(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    resetCamera();
  }, [activeRoute.id, showAllNetwork, activeItinerary?.id, resetCamera]);

  useEffect(() => {
    if (reducedMotion) return;
    const stepMs = shiftActive ? 85 : 145;
    const delta = shiftActive ? 0.0045 : 0.002;
    const timer = setInterval(() => {
      setPhase((prev) => {
        const next = prev + delta;
        return next > 0.96 ? 0.06 : next;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [shiftActive, reducedMotion]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2 || g.numberActiveTouches >= 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches;
        gestureBasePanRef.current = { ...panRef.current };
        gestureOffsetDeltaRef.current = { dx: 0, dy: 0 };

        if (touches.length >= 2) {
          wasPinchingRef.current = true;
          pinchStartDistRef.current = Math.max(20, getTouchDistance(touches));
          pinchStartZoomRef.current = zoomRef.current;
          return;
        }

        wasPinchingRef.current = false;
        const now = Date.now();
        if (now - lastTapMsRef.current < 280) {
          // Doble toque sobre el mapa: acerca suavemente o regresa a vista completa
          const currentZ = zoomRef.current;
          const nextZ = currentZ < 1.45 ? 1.65 : currentZ < 2.3 ? 2.45 : 1;
          zoomRef.current = nextZ;
          setZoom(nextZ);
          if (nextZ === 1) {
            panRef.current = { x: 0, y: 0 };
            setPan({ x: 0, y: 0 });
          }
          lastTapMsRef.current = 0;
        } else {
          lastTapMsRef.current = now;
        }
      },
      onPanResponderMove: (evt, g) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length >= 2) {
          const dist = getTouchDistance(touches);
          if (!wasPinchingRef.current || pinchStartDistRef.current <= 0) {
            wasPinchingRef.current = true;
            pinchStartDistRef.current = Math.max(20, dist);
            pinchStartZoomRef.current = zoomRef.current;
            return;
          }
          const scale = dist / pinchStartDistRef.current;
          const nextZoom = Math.max(
            0.48,
            Math.min(4.8, Number((pinchStartZoomRef.current * scale).toFixed(3))),
          );
          zoomRef.current = nextZoom;
          setZoom(nextZoom);
          return;
        }

        // Si el usuario levantó un dedo tras hacer pinch, reanclar suavemente sin salto brusco
        if (wasPinchingRef.current) {
          wasPinchingRef.current = false;
          gestureBasePanRef.current = { ...panRef.current };
          gestureOffsetDeltaRef.current = { dx: g.dx, dy: g.dy };
        }

        const effDx = g.dx - gestureOffsetDeltaRef.current.dx;
        const effDy = g.dy - gestureOffsetDeltaRef.current.dy;
        const maxPan = 1450 * Math.max(1, zoomRef.current * 0.75);
        const nextPan = {
          x: Math.max(-maxPan, Math.min(maxPan, gestureBasePanRef.current.x + effDx)),
          y: Math.max(-maxPan, Math.min(maxPan, gestureBasePanRef.current.y + effDy)),
        };
        panRef.current = nextPan;
        setPan(nextPan);
      },
      onPanResponderRelease: () => {
        wasPinchingRef.current = false;
      },
    }),
  ).current;

  const scene = useMemo(() => {
    const activePts = direction === 'VUELTA' ? activeRoute.vueltaPts : activeRoute.idaPts;

    const bboxSourcePts: Array<[number, number]> = [];
    if (activeItinerary && activeItinerary.legs.length > 0) {
      for (const leg of activeItinerary.legs) {
        for (const pt of leg.coords) bboxSourcePts.push(pt);
      }
    } else if (showAllNetwork) {
      for (const r of EDOMEX_MOBILE_ROUTES) {
        for (const pt of r.idaPts) {
          if (pt[0] >= 19.18 && pt[0] <= 19.82 && pt[1] >= -99.82 && pt[1] <= -98.84) {
            bboxSourcePts.push(pt);
          }
        }
      }
    } else {
      for (const pt of activePts) bboxSourcePts.push(pt);
    }

    if (bboxSourcePts.length < 2) {
      bboxSourcePts.push([19.53, -99.03], [19.65, -99.0]);
    }

    let minLat = Number.POSITIVE_INFINITY;
    let maxLat = Number.NEGATIVE_INFINITY;
    let minLon = Number.POSITIVE_INFINITY;
    let maxLon = Number.NEGATIVE_INFINITY;
    for (const [lat, lon] of bboxSourcePts) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }

    const centerLat = (minLat + maxLat) * 0.5;
    const centerLon = (minLon + maxLon) * 0.5;
    const baseSpan = Math.max(0.03, Math.max(maxLat - minLat, (maxLon - minLon) * 0.96) * 1.48);
    const span = baseSpan / Math.max(0.48, zoom);

    const toXY = (lat: number, lon: number): [number, number] => {
      const nx = (lon - (centerLon - span * 0.5)) / span;
      const ny = 1 - (lat - (centerLat - span * 0.5)) / span;
      const x = 42 + nx * 316 + pan.x;
      const y = 258 + ny * 268 + pan.y;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };

    const gridLines: Array<{
      key: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      major: boolean;
    }> = [];
    const stepDeg = baseSpan / 10;
    const lat0 = Math.floor((centerLat - baseSpan * 2.4) / stepDeg) * stepDeg;
    const lon0 = Math.floor((centerLon - baseSpan * 2.4) / stepDeg) * stepDeg;
    for (let k = 0; k <= 36; k++) {
      const gLat = lat0 + k * stepDeg;
      const gLon = lon0 + k * stepDeg;
      const [hx1, hy1] = toXY(gLat, centerLon - baseSpan * 2.4);
      const [hx2, hy2] = toXY(gLat, centerLon + baseSpan * 2.4);
      const [vx1, vy1] = toXY(centerLat - baseSpan * 2.6, gLon);
      const [vx2, vy2] = toXY(centerLat + baseSpan * 2.6, gLon);
      gridLines.push({ key: `h-${k}`, x1: hx1, y1: hy1, x2: hx2, y2: hy2, major: k % 4 === 0 });
      gridLines.push({ key: `v-${k}`, x1: vx1, y1: vy1, x2: vx2, y2: vy2, major: k % 4 === 0 });
    }

    const backgroundRoutes = EDOMEX_MOBILE_ROUTES.map((r, idx) => {
      const pts = r.id === activeRoute.id && direction === 'VUELTA' ? r.vueltaPts : r.idaPts;
      const xy = pts.map(([lat, lon]) => toXY(lat, lon));
      const attr = xy.map(([x, y]) => `${x},${y}`).join(' ');

      const unitPhase = (phase + idx * 0.14) % 1;
      const segCount = Math.max(1, xy.length - 1);
      const scaled = unitPhase * segCount;
      const segIdx = Math.min(segCount - 1, Math.floor(scaled));
      const t = scaled - segIdx;
      const a = xy[segIdx] ?? [200, 395];
      const b = xy[segIdx + 1] ?? a;
      const ux = Math.round((a[0] + (b[0] - a[0]) * t) * 10) / 10;
      const uy = Math.round((a[1] + (b[1] - a[1]) * t) * 10) / 10;

      return {
        id: r.id,
        code: r.code,
        economicNumber: r.economicNumber,
        colorHex: r.colorHex,
        attr,
        ux,
        uy,
        isActive: r.id === activeRoute.id,
      };
    });

    const activeProjected = backgroundRoutes.find((r) => r.isActive) ?? backgroundRoutes[0]!;

    const maxStopsVisible = zoom > 1.5 ? activeRoute.stops.length : 7;
    const stopsRaw = activeRoute.stops.slice(0, maxStopsVisible).map((st, idx, arr) => {
      const [x, y] = toXY(st.latitude, st.longitude);
      return {
        ...st,
        x,
        y,
        isOrigin: idx === 0,
        isDest: idx === arr.length - 1,
      };
    });

    const minLabelGap = largeLabels ? 28 : 22;
    const placedLabelYs: number[] = [];
    const stopsXY = stopsRaw.map((st) => {
      const alwaysShow = st.isOrigin || st.isDest || zoom > 1.8;
      const collides = !alwaysShow && placedLabelYs.some((py) => Math.abs(py - st.y) < minLabelGap);
      if (!collides) placedLabelYs.push(st.y);
      return {
        ...st,
        showLabel: !collides,
        alignLeft: st.x > 250,
      };
    });

    return {
      gridLines,
      backgroundRoutes,
      activeProjected,
      stopsXY,
    };
  }, [activeRoute, direction, showAllNetwork, phase, zoom, pan, activeItinerary, largeLabels]);

  const labelFontSize = largeLabels ? '12.2' : '10.4';
  const isPannedOrZoomed = zoom !== 1 || Math.abs(pan.x) > 4 || Math.abs(pan.y) > 4;

  return (
    <View style={[styles.container, { backgroundColor: surface.canvasBg }]}>
      <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <LinearGradient id="mapCanvasGrad" x1="0" y1="0" x2="0.4" y2="1">
              <Stop offset="0%" stopColor={surface.mapGradientStart} />
              <Stop offset="50%" stopColor={surface.mapGradientMid} />
              <Stop offset="100%" stopColor={surface.mapGradientEnd} />
            </LinearGradient>
          </Defs>

          <Rect x="0" y="0" width="400" height="860" fill="url(#mapCanvasGrad)" />

          {/* Áreas verdes / parques que acompañan el movimiento del mapa */}
          <G transform={`translate(${pan.x * 0.65}, ${pan.y * 0.65})`}>
            <Path
              d="M 18 355 Q 68 320 112 365 T 92 460 Q 45 470 18 420 Z"
              fill={surface.mapParkBg}
              opacity="0.76"
            />
            <Path
              d="M 248 395 Q 290 368 308 408 T 272 456 Q 238 442 248 395 Z"
              fill={surface.mapParkBg}
              opacity="0.80"
            />
            <Path
              d="M 285 275 Q 345 250 385 305 T 340 375 Z"
              fill={surface.mapParkBg}
              opacity="0.52"
            />
          </G>

          {/* Retícula vial interactiva */}
          {showGrid && showSecondaryStreets ? (
            <G>
              {scene.gridLines.map((gl) => (
                <Line
                  key={gl.key}
                  x1={gl.x1}
                  y1={gl.y1}
                  x2={gl.x2}
                  y2={gl.y2}
                  stroke={gl.major ? surface.mapMajorRoad : surface.mapMinorRoad}
                  strokeWidth={gl.major ? '2.2' : '0.95'}
                  opacity={gl.major ? '0.72' : '0.50'}
                />
              ))}
              <Line
                x1={-60 + pan.x}
                y1={260 + pan.y}
                x2={460 + pan.x}
                y2={535 + pan.y}
                stroke={surface.mapDiagonalRoad}
                strokeWidth="1.7"
                opacity="0.55"
              />
              <Line
                x1={15 + pan.x}
                y1={150 + pan.y}
                x2={385 + pan.x}
                y2={650 + pan.y}
                stroke={surface.mapDiagonalRoad}
                strokeWidth="1.2"
                opacity="0.45"
              />
            </G>
          ) : null}

          {/* Otras rutas estatales Edomex */}
          <G>
            {scene.backgroundRoutes.map((r) =>
              r.isActive ? null : (
                <SvgPolyline
                  key={r.id}
                  points={r.attr}
                  fill="none"
                  stroke={r.colorHex}
                  strokeOpacity={showAllNetwork ? '0.58' : surface.isLight ? '0.26' : '0.18'}
                  strokeWidth={showAllNetwork ? '2.0' : '1.15'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ),
            )}
          </G>

          {/* Trazo OSRM luminoso de doble capa (glow + núcleo intenso del color oficial de la ruta) */}
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeOpacity={surface.isLight ? '0.28' : '0.24'}
            strokeWidth="16"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeOpacity="0.58"
            strokeWidth="7.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Paradas circulares con etiquetas legibles */}
          {scene.stopsXY.map((st) => (
            <G key={st.stopId}>
              {st.isOrigin ? (
                <Circle cx={st.x} cy={st.y} r="10.5" fill="rgba(34, 197, 94, 0.30)" />
              ) : st.isDest ? (
                <Circle cx={st.x} cy={st.y} r="10.5" fill="rgba(239, 68, 68, 0.30)" />
              ) : null}
              <Circle
                cx={st.x}
                cy={st.y}
                r={st.isOrigin || st.isDest ? '6.4' : '5.6'}
                fill={st.isOrigin ? '#22C55E' : st.isDest ? '#EF4444' : surface.mapStopCore}
                stroke={surface.isLight ? '#0F172A' : '#FFFFFF'}
                strokeWidth="2.4"
              />
              {st.showLabel ? (
                <SvgText
                  x={st.alignLeft ? st.x - 11 : st.x + 11}
                  y={st.y + 3.8}
                  textAnchor={st.alignLeft ? 'end' : 'start'}
                  fill={surface.mapLabelInk}
                  fontSize={labelFontSize}
                  fontWeight="700"
                >
                  {st.name.length > 26 ? `${st.name.slice(0, 25)}…` : st.name}
                </SvgText>
              ) : null}
            </G>
          ))}

          {/* Unidad en vivo anclada fielmente a su calle (sin recortes que la despeguen al mover el mapa) */}
          {showLiveVehicles ? (
            <G>
              <Circle
                cx={scene.activeProjected.ux}
                cy={scene.activeProjected.uy}
                r={shiftActive ? '24' : '20'}
                fill={accent.hex}
                opacity="0.24"
              />
              <Circle
                cx={scene.activeProjected.ux}
                cy={scene.activeProjected.uy}
                r="13.5"
                fill={surface.isLight ? '#FFFFFF' : 'rgba(8, 16, 28, 0.90)'}
                stroke={accent.hex}
                strokeWidth="2.3"
              />
              <Rect
                x={scene.activeProjected.ux - 5}
                y={scene.activeProjected.uy - 5.5}
                width="10"
                height="9.5"
                rx="2"
                fill={surface.isLight ? '#0F172A' : '#F8FAFC'}
              />
              <Rect
                x={scene.activeProjected.ux - 3.6}
                y={scene.activeProjected.uy - 4}
                width="7.2"
                height="4"
                rx="0.8"
                fill={surface.isLight ? '#FFFFFF' : '#08101C'}
              />
              <Rect
                x={scene.activeProjected.ux - 27}
                y={scene.activeProjected.uy - 34}
                width="54"
                height="16.5"
                rx="8.2"
                fill={surface.isLight ? '#0F172A' : '#08101C'}
                stroke={accent.hex}
                strokeWidth="1.5"
              />
              <SvgText
                x={scene.activeProjected.ux}
                y={scene.activeProjected.uy - 22.8}
                textAnchor="middle"
                fill="#F8FAFC"
                fontSize="8.9"
                fontWeight="800"
              >
                {activeRoute.economicNumber}
              </SvgText>
            </G>
          ) : null}
        </Svg>
      </View>

      {/* Columna derecha de controles flotantes de vidrio ([22], [+], [−], [Centrar/Capas]) */}
      <View style={styles.mapControls} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ver todas las rutas o solo mi ruta"
          onPress={onToggleNetwork}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: showAllNetwork
                ? accent.tintStrong
                : surface.isLight
                  ? 'rgba(255, 255, 255, 0.58)'
                  : 'rgba(14, 24, 39, 0.38)',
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
          <Text
            style={[
              styles.ctrlBadgeText,
              { color: surface.isLight ? accent.darkerHex : accent.lighterHex },
            ]}
          >
            22
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Acercar mapa"
          onPress={() => applyZoom(zoomRef.current * 1.32)}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: surface.isLight
                ? 'rgba(255, 255, 255, 0.58)'
                : 'rgba(14, 24, 39, 0.38)',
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
          <Text style={[styles.ctrlText, { color: surface.inkPrimary }]}>+</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Alejar mapa"
          onPress={() => applyZoom(zoomRef.current / 1.32)}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: surface.isLight
                ? 'rgba(255, 255, 255, 0.58)'
                : 'rgba(14, 24, 39, 0.38)',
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
          <Text style={[styles.ctrlText, { color: surface.inkPrimary }]}>−</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPannedOrZoomed ? 'Centrar mapa en mi ruta' : 'Cambiar detalle de calles'}
          onPress={() => {
            if (isPannedOrZoomed) {
              resetCamera();
            } else {
              setShowGrid((g) => !g);
            }
          }}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: isPannedOrZoomed
                ? accent.tintBg
                : surface.isLight
                  ? 'rgba(255, 255, 255, 0.58)'
                  : 'rgba(14, 24, 39, 0.38)',
              borderColor: isPannedOrZoomed ? accent.border : surface.specularBorder,
            },
          ]}
        >
          <BlurView
            intensity={52}
            tint={surface.blurTint}
            experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
            style={StyleSheet.absoluteFill}
          />
          <Svg width={20} height={20} viewBox="0 0 24 24">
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

        {onOpenSettings ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir ajustes"
            onPress={onOpenSettings}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: surface.isLight
                  ? 'rgba(255, 255, 255, 0.58)'
                  : 'rgba(14, 24, 39, 0.38)',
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
              <Circle
                cx="12"
                cy="12"
                r="3.3"
                fill="none"
                stroke={surface.inkPrimary}
                strokeWidth="2"
              />
              <Path
                d="M12 2.5v2.3M12 19.2v2.3M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.3M19.2 12h2.3M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"
                stroke={surface.inkPrimary}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </Svg>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MOBILE_OPTICAL_GLASS.canvasBg,
  },
  mapControls: {
    position: 'absolute',
    right: 12,
    top: '33.5%',
    gap: 7,
  },
  ctrlBtn: {
    width: 42,
    height: 42,
    borderRadius: 13.5,
    backgroundColor: 'rgba(14, 24, 39, 0.38)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ctrlText: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '600',
  },
  ctrlBadgeText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
});
