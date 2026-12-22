import { BlurView } from 'expo-blur';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { MOBILE_OPTICAL_GLASS, resolveMobileRouteAccent } from '../theme/glassTokens.ts';

export interface EdomexLuminousMapCanvasProps {
  activeRoute: MobileCatalogRoute;
  accentHex: string;
  direction: 'IDA' | 'VUELTA';
  shiftActive: boolean;
  showAllNetwork: boolean;
  onToggleNetwork: () => void;
  activeItinerary?: MobilePlannedItinerary | null;
}

/**
 * Mapa urbano nocturno azul-pizarra profundo (#08101C) a pantalla completa:
 * calca docs/design-reference/mobile-citizen-ui-exact-target.jpg con trazo neón
 * de doble capa, paradas circulares blancas con centro oscuro, unidad luminosa
 * con etiqueta superior ([MXB-101]) y 3 controles flotantes derechos ([22], [+], [Capas]).
 */
export function EdomexLuminousMapCanvas({
  activeRoute,
  accentHex,
  direction,
  shiftActive,
  showAllNetwork,
  onToggleNetwork,
  activeItinerary,
}: EdomexLuminousMapCanvasProps) {
  const [phase, setPhase] = useState(0.32);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const panStartRef = useRef({ x: 0, y: 0 });

  const accent = useMemo(() => resolveMobileRouteAccent(accentHex), [accentHex]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activeRoute.id, showAllNetwork, activeItinerary?.id]);

  useEffect(() => {
    const stepMs = shiftActive ? 85 : 145;
    const delta = shiftActive ? 0.0045 : 0.002;
    const timer = setInterval(() => {
      setPhase((prev) => {
        const next = prev + delta;
        return next > 0.96 ? 0.06 : next;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [shiftActive]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 3 || Math.abs(g.dy) > 3,
        onPanResponderGrant: () => {
          panStartRef.current = { ...pan };
        },
        onPanResponderMove: (_, g) => {
          setPan({
            x: Math.max(-340, Math.min(340, panStartRef.current.x + g.dx)),
            y: Math.max(-460, Math.min(460, panStartRef.current.y + g.dy)),
          });
        },
      }),
    [pan],
  );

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
    const span = baseSpan / Math.max(0.55, zoom);

    // Centra el corredor activo en la ventana media libre entre la tarjeta superior y la lámina inferior
    const toXY = (lat: number, lon: number): [number, number] => {
      const nx = (lon - (centerLon - span * 0.5)) / span;
      const ny = 1 - (lat - (centerLat - span * 0.5)) / span;
      const x = 42 + nx * 316 + pan.x * 0.85;
      const y = 265 + ny * 260 + pan.y * 0.85;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };

    // Calles secundarias en diagonal y ortogonales azul-pizarra (fiel a la captura)
    const gridLines: Array<{ key: string; x1: number; y1: number; x2: number; y2: number; major: boolean }> = [];
    const stepDeg = span / 10;
    const lat0 = Math.floor((centerLat - span * 1.6) / stepDeg) * stepDeg;
    const lon0 = Math.floor((centerLon - span * 1.6) / stepDeg) * stepDeg;
    for (let k = 0; k <= 24; k++) {
      const gLat = lat0 + k * stepDeg;
      const gLon = lon0 + k * stepDeg;
      const [hx1, hy1] = toXY(gLat, centerLon - span * 1.5);
      const [hx2, hy2] = toXY(gLat, centerLon + span * 1.5);
      const [vx1, vy1] = toXY(centerLat - span * 1.8, gLon);
      const [vx2, vy2] = toXY(centerLat + span * 1.8, gLon);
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

    const stopsRaw = activeRoute.stops.slice(0, 6).map((st, idx, arr) => {
      const [x, y] = toXY(st.latitude, st.longitude);
      return {
        ...st,
        x,
        y,
        isOrigin: idx === 0,
        isDest: idx === arr.length - 1,
      };
    });

    // Evitar colisiones verticales de etiquetas manteniendo al menos 24px de separación
    const placedLabelYs: number[] = [];
    const stopsXY = stopsRaw.map((st) => {
      const alwaysShow = st.isOrigin || st.isDest;
      const collides = !alwaysShow && placedLabelYs.some((py) => Math.abs(py - st.y) < 24);
      if (!collides) placedLabelYs.push(st.y);
      return {
        ...st,
        showLabel: !collides,
        alignLeft: st.x > 250,
      };
    });

    const clampedUnitX = Math.max(34, Math.min(342, activeProjected.ux));
    const clampedUnitY = Math.max(220, Math.min(560, activeProjected.uy));

    return {
      gridLines,
      backgroundRoutes,
      activeProjected: { ...activeProjected, ux: clampedUnitX, uy: clampedUnitY },
      stopsXY,
    };
  }, [activeRoute, direction, showAllNetwork, phase, zoom, pan, activeItinerary]);

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <LinearGradient id="slateBg" x1="0" y1="0" x2="0.4" y2="1">
              <Stop offset="0%" stopColor="#091322" />
              <Stop offset="50%" stopColor="#101B2B" />
              <Stop offset="100%" stopColor="#08101C" />
            </LinearGradient>
          </Defs>

          <Rect x="0" y="0" width="400" height="860" fill="url(#slateBg)" />

          {/* Zonas de parque / cuerpo de agua verde-pizarra oscuro como en la referencia */}
          <Path d="M 18 355 Q 68 320 112 365 T 92 460 Q 45 470 18 420 Z" fill="#0F262F" opacity="0.78" />
          <Path d="M 248 395 Q 290 368 308 408 T 272 456 Q 238 442 248 395 Z" fill="#0E222B" opacity="0.82" />
          <Path d="M 285 275 Q 345 250 385 305 T 340 375 Z" fill="#0F252E" opacity="0.52" />

          {/* Retícula vial nocturna azul-pizarra */}
          {showGrid ? (
            <G>
              {scene.gridLines.map((gl) => (
                <Line
                  key={gl.key}
                  x1={gl.x1}
                  y1={gl.y1}
                  x2={gl.x2}
                  y2={gl.y2}
                  stroke={gl.major ? '#334663' : '#1E2D44'}
                  strokeWidth={gl.major ? '2.2' : '0.9'}
                  opacity={gl.major ? '0.68' : '0.48'}
                />
              ))}
              {/* Ejes diagonales sutiles para profundidad urbana realista */}
              <Line x1="-10" y1="290" x2="410" y2="515" stroke="#2D3F5B" strokeWidth="1.6" opacity="0.55" />
              <Line x1="35" y1="180" x2="365" y2="620" stroke="#24354E" strokeWidth="1.2" opacity="0.45" />
              <Line x1="380" y1="220" x2="30" y2="590" stroke="#24354E" strokeWidth="1.2" opacity="0.45" />
            </G>
          ) : null}

          {/* Otras rutas de la red estatal Edomex */}
          <G>
            {scene.backgroundRoutes.map((r) =>
              r.isActive ? null : (
                <SvgPolyline
                  key={r.id}
                  points={r.attr}
                  fill="none"
                  stroke={r.colorHex}
                  strokeOpacity={showAllNetwork ? '0.52' : '0.18'}
                  strokeWidth={showAllNetwork ? '1.8' : '1.1'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ),
            )}
          </G>

          {/* Trazo OSRM NEÓN de doble capa (glow + núcleo intenso del color de la ruta) */}
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeOpacity="0.22"
            strokeWidth="16"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeOpacity="0.55"
            strokeWidth="7.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Paradas circulares blancas con halo origen/destino y etiquetas sin empalmes */}
          {scene.stopsXY.map((st) => (
            <G key={st.stopId}>
              {st.isOrigin ? (
                <Circle cx={st.x} cy={st.y} r="10.5" fill="rgba(34, 197, 94, 0.28)" />
              ) : st.isDest ? (
                <Circle cx={st.x} cy={st.y} r="10.5" fill="rgba(239, 68, 68, 0.28)" />
              ) : null}
              <Circle
                cx={st.x}
                cy={st.y}
                r={st.isOrigin || st.isDest ? '6.2' : '5.5'}
                fill={st.isOrigin ? '#22C55E' : st.isDest ? '#EF4444' : '#08101C'}
                stroke="#FFFFFF"
                strokeWidth="2.4"
              />
              {st.showLabel ? (
                <SvgText
                  x={st.alignLeft ? st.x - 10 : Math.min(268, st.x + 10)}
                  y={st.y + 3.5}
                  textAnchor={st.alignLeft ? 'end' : 'start'}
                  fill="#F8FAFC"
                  fontSize="10.2"
                  fontWeight="700"
                >
                  {st.name.length > 24 ? `${st.name.slice(0, 23)}…` : st.name}
                </SvgText>
              ) : null}
            </G>
          ))}

          {/* Unidad en vivo circular luminosa con etiqueta flotante superior [MXB-101] */}
          <G>
            <Circle
              cx={scene.activeProjected.ux}
              cy={scene.activeProjected.uy}
              r={shiftActive ? '24' : '20'}
              fill={accent.hex}
              opacity="0.22"
            />
            <Circle
              cx={scene.activeProjected.ux}
              cy={scene.activeProjected.uy}
              r="13.5"
              fill="rgba(8, 16, 28, 0.88)"
              stroke={accent.hex}
              strokeWidth="2.2"
            />
            {/* Icono minimalista de autobús dentro del orbe */}
            <Rect
              x={scene.activeProjected.ux - 5}
              y={scene.activeProjected.uy - 5.5}
              width="10"
              height="9.5"
              rx="2"
              fill="#F8FAFC"
            />
            <Rect
              x={scene.activeProjected.ux - 3.6}
              y={scene.activeProjected.uy - 4}
              width="7.2"
              height="4"
              rx="0.8"
              fill="#08101C"
            />
            {/* Etiqueta superior tipo píldora [MXB-101] (siempre dentro del viewport) */}
            <Rect
              x={Math.max(8, Math.min(340, scene.activeProjected.ux - 26))}
              y={Math.max(180, scene.activeProjected.uy - 34)}
              width="52"
              height="16"
              rx="8"
              fill="#08101C"
              stroke={accent.hex}
              strokeWidth="1.5"
            />
            <SvgText
              x={Math.max(34, Math.min(366, scene.activeProjected.ux))}
              y={Math.max(191, scene.activeProjected.uy - 23)}
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize="8.8"
              fontWeight="800"
            >
              {activeRoute.economicNumber}
            </SvgText>
          </G>
        </Svg>
      </View>

      {/* Columna derecha exacta de 3 botones cuadrados redondeados de vidrio ([22], [+], [Capas]) */}
      <View style={styles.mapControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Alternar vista de las 22 líneas estatales"
          onPress={onToggleNetwork}
          style={[
            styles.ctrlBtn,
            {
              backgroundColor: showAllNetwork ? accent.tintStrong : 'rgba(14, 24, 39, 0.38)',
              borderColor: showAllNetwork ? accent.border : 'rgba(255, 255, 255, 0.22)',
            },
          ]}
        >
          <BlurView
            intensity={52}
            tint="dark"
            experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
            style={StyleSheet.absoluteFill}
          />
          <Text style={[styles.ctrlBadgeText, { color: accent.lighterHex }]}>22</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Acercar mapa"
          onPress={() =>
            setZoom((z) => (z < 1.3 ? 1.35 : z < 1.8 ? 1.85 : 1))
          }
          style={styles.ctrlBtn}
        >
          <BlurView
            intensity={52}
            tint="dark"
            experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.ctrlText}>{zoom > 1.7 ? '−' : '+'}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Alternar capas de mapa y recentrar"
          onPress={() => {
            setShowGrid((g) => !g);
            setPan({ x: 0, y: 0 });
          }}
          style={styles.ctrlBtn}
        >
          <BlurView
            intensity={52}
            tint="dark"
            experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
            style={StyleSheet.absoluteFill}
          />
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path
              d="M12 3 3 8l9 5 9-5-9-5Z"
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <Path
              d="m3 13 9 5 9-5"
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>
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
    top: '39%',
    gap: 10,
  },
  ctrlBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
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
