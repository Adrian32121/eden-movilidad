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
import { MOBILE_OPTICAL_GLASS } from '../theme/glassTokens.ts';

export interface EdomexLuminousMapCanvasProps {
  activeRoute: MobileCatalogRoute;
  direction: 'IDA' | 'VUELTA';
  shiftActive: boolean;
  showAllNetwork: boolean;
  onToggleNetwork: () => void;
  onSelectRouteId?: (routeId: string) => void;
  activeItinerary?: MobilePlannedItinerary | null;
}

const MUNICIPAL_HUBS: ReadonlyArray<{ label: string; lat: number; lon: number }> = [
  { label: 'TOLUCA', lat: 19.2925, lon: -99.6569 },
  { label: 'METEPEC', lat: 19.2564, lon: -99.6048 },
  { label: 'LERMA', lat: 19.2847, lon: -99.5121 },
  { label: 'ZINACANTEPEC', lat: 19.2861, lon: -99.7339 },
  { label: 'ECATEPEC', lat: 19.5998, lon: -99.0489 },
  { label: 'AIFA · ZUMPANGO', lat: 19.7412, lon: -99.0156 },
  { label: 'NAUCALPAN', lat: 19.4769, lon: -99.2345 },
  { label: 'TLALNEPANTLA', lat: 19.5389, lon: -99.1952 },
  { label: 'CUAUTITLÁN IZCALLI', lat: 19.6524, lon: -99.2124 },
  { label: 'NEZAHUALCÓYOTL', lat: 19.4005, lon: -99.0148 },
  { label: 'CHALCO · IXTAPALUCA', lat: 19.2647, lon: -98.8975 },
  { label: 'TEXCOCO', lat: 19.5119, lon: -98.8829 },
  { label: 'ATLACOMULCO', lat: 19.7995, lon: -99.8739 },
  { label: 'VALLE DE BRAVO', lat: 19.1951, lon: -100.1319 },
  { label: 'TEJUPILCO', lat: 18.9056, lon: -100.1528 },
];

/**
 * Mapa cartográfico interactivo táctil (arrastre + zoom +/- + red estatal de 22 corredores OSRM
 * + 22 unidades animadas en vivo + itinerario multimodal Origen-Destino).
 * Dibuja directamente sobre RenderNode nativo para que BlurView (dimezisBlurView en Android e iOS)
 * desenfoque las vialidades y rutas reales detrás de las tarjetas y cuadros de texto.
 */
export function EdomexLuminousMapCanvas({
  activeRoute,
  direction,
  shiftActive,
  showAllNetwork,
  onToggleNetwork,
  activeItinerary,
}: EdomexLuminousMapCanvasProps) {
  const [phase, setPhase] = useState(0.22);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });

  // Al cambiar de ruta o modo red estatal, recentrar suavemente
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activeRoute.id, showAllNetwork, activeItinerary?.id]);

  useEffect(() => {
    const stepMs = shiftActive ? 85 : 140;
    const delta = shiftActive ? 0.0048 : 0.0024;
    const timer = setInterval(() => {
      setPhase((prev) => {
        const next = prev + delta;
        return next > 1 ? 0.02 : next;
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

    // Determinar encuadre geográfico base (ruta activa, itinerario O-D o red completa 22 líneas)
    const bboxSourcePts: Array<[number, number]> = [];
    if (activeItinerary && activeItinerary.legs.length > 0) {
      for (const leg of activeItinerary.legs) {
        for (const pt of leg.coords) bboxSourcePts.push(pt);
      }
    } else if (showAllNetwork) {
      for (const r of EDOMEX_MOBILE_ROUTES) {
        // Enfocar Cuenca ZMVM + Valle de Toluca principal para que las 22 líneas llenen el lienzo
        for (const pt of r.idaPts) {
          if (pt[0] >= 19.15 && pt[0] <= 19.82 && pt[1] >= -99.85 && pt[1] <= -98.82) {
            bboxSourcePts.push(pt);
          }
        }
      }
    } else {
      for (const pt of activePts) bboxSourcePts.push(pt);
    }

    if (bboxSourcePts.length < 2) {
      bboxSourcePts.push([19.24, -99.74], [19.34, -99.49]);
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
    const baseSpan = Math.max(0.032, Math.max(maxLat - minLat, (maxLon - minLon) * 0.94) * 1.42);
    const span = baseSpan / Math.max(0.55, zoom);

    const toXY = (lat: number, lon: number): [number, number] => {
      const nx = (lon - (centerLon - span * 0.5)) / span;
      const ny = 1 - (lat - (centerLat - span * 0.85)) / (span * 1.7);
      const x = 16 + nx * 368 + pan.x * 0.88;
      const y = 78 + ny * 660 + pan.y * 0.88;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };

    // Retícula vial luminosa geográfica (ejes cada ~1.8 km que se mueven con el zoom/paneo y brillan bajo el vidrio)
    const gridLines: Array<{ key: string; x1: number; y1: number; x2: number; y2: number; major: boolean }> = [];
    const stepDeg = span / 9;
    const lat0 = Math.floor((centerLat - span) / stepDeg) * stepDeg;
    const lon0 = Math.floor((centerLon - span) / stepDeg) * stepDeg;
    for (let k = 0; k <= 18; k++) {
      const gLat = lat0 + k * stepDeg;
      const gLon = lon0 + k * stepDeg;
      const [hx1, hy1] = toXY(gLat, centerLon - span * 1.2);
      const [hx2, hy2] = toXY(gLat, centerLon + span * 1.2);
      const [vx1, vy1] = toXY(centerLat - span * 1.3, gLon);
      const [vx2, vy2] = toXY(centerLat + span * 1.3, gLon);
      gridLines.push({
        key: `h-${k}`,
        x1: hx1,
        y1: hy1,
        x2: hx2,
        y2: hy2,
        major: k % 4 === 0,
      });
      gridLines.push({
        key: `v-${k}`,
        x1: vx1,
        y1: vy1,
        x2: vx2,
        y2: vy2,
        major: k % 4 === 0,
      });
    }

    // Proyectar los 22 corredores reales OSRM y sus unidades vivas
    const backgroundRoutes = EDOMEX_MOBILE_ROUTES.map((r, idx) => {
      const pts = r.id === activeRoute.id && direction === 'VUELTA' ? r.vueltaPts : r.idaPts;
      const xy = pts.map(([lat, lon]) => toXY(lat, lon));
      const attr = xy.map(([x, y]) => `${x},${y}`).join(' ');

      const unitPhase = (phase + idx * 0.137) % 1;
      const segCount = Math.max(1, xy.length - 1);
      const scaled = unitPhase * segCount;
      const segIdx = Math.min(segCount - 1, Math.floor(scaled));
      const t = scaled - segIdx;
      const a = xy[segIdx] ?? [200, 420];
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

    const activeProjected =
      backgroundRoutes.find((r) => r.isActive) ?? backgroundRoutes[0]!;

    const reversePts = direction === 'VUELTA' ? activeRoute.idaPts : activeRoute.vueltaPts;
    const reverseAttr = reversePts
      .map(([lat, lon]) => {
        const [x, y] = toXY(lat, lon);
        return `${x},${y}`;
      })
      .join(' ');

    const stopsXY = activeRoute.stops.map((st, idx) => {
      const [x, y] = toXY(st.latitude, st.longitude);
      return { ...st, x, y, index: idx + 1 };
    });

    const hubsXY = MUNICIPAL_HUBS.map((h) => {
      const [x, y] = toXY(h.lat, h.lon);
      return { label: h.label, x, y };
    }).filter((h) => h.x >= -40 && h.x <= 440 && h.y >= 20 && h.y <= 840);

    const itineraryLegsXY = (activeItinerary?.legs ?? []).map((leg, i) => ({
      key: `leg-${i}`,
      type: leg.type,
      colorHex: leg.colorHex ?? '#38BDF8',
      attr: leg.coords
        .map(([lat, lon]) => {
          const [x, y] = toXY(lat, lon);
          return `${x},${y}`;
        })
        .join(' '),
    }));

    return {
      gridLines,
      backgroundRoutes,
      activeProjected,
      reverseAttr,
      stopsXY,
      hubsXY,
      itineraryLegsXY,
    };
  }, [activeRoute, direction, showAllNetwork, phase, zoom, pan, activeItinerary]);

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 860"
          preserveAspectRatio="xMidYMid slice"
        >
          <Defs>
            <LinearGradient id="edomexNightCanvas" x1="0" y1="0" x2="0.35" y2="1">
              <Stop offset="0%" stopColor="#050914" />
              <Stop offset="52%" stopColor="#081224" />
              <Stop offset="100%" stopColor="#040811" />
            </LinearGradient>
            <LinearGradient id="amberHighway" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#F59E0B" stopOpacity="0.48" />
              <Stop offset="100%" stopColor="#D97706" stopOpacity="0.24" />
            </LinearGradient>
            <LinearGradient id="cyanHighway" x1="1" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.44" />
              <Stop offset="100%" stopColor="#14B89A" stopOpacity="0.24" />
            </LinearGradient>
          </Defs>

          <Rect x="0" y="0" width="400" height="860" fill="url(#edomexNightCanvas)" />

          {/* Retícula vial geográfica dinámica (refracta luz real detrás de las tarjetas e inputs BlurView) */}
          <G>
            {scene.gridLines.map((gl) => (
              <Line
                key={gl.key}
                x1={gl.x1}
                y1={gl.y1}
                x2={gl.x2}
                y2={gl.y2}
                stroke={gl.major ? '#294872' : '#162742'}
                strokeWidth={gl.major ? '1.8' : '0.95'}
                opacity={gl.major ? '0.78' : '0.62'}
              />
            ))}
          </G>

          {/* Arterias metropolitanas cálidas/cian en zona superior e inferior para máximo efecto de vidrio óptico */}
          <G fill="none" strokeLinecap="round">
            <Path
              d={`M ${-30 + pan.x * 0.35} ${86 + pan.y * 0.35} Q 150 132 280 92 T 435 128`}
              stroke="url(#amberHighway)"
              strokeWidth="3.2"
            />
            <Path
              d={`M ${-25 + pan.x * 0.35} ${648 + pan.y * 0.35} Q 145 598 255 668 T 430 622`}
              stroke="url(#amberHighway)"
              strokeWidth="3.6"
            />
            <Path
              d={`M ${-20 + pan.x * 0.35} ${748 + pan.y * 0.35} Q 170 712 296 772 T 425 735`}
              stroke="url(#cyanHighway)"
              strokeWidth="3.2"
            />
          </G>

          {/* Toponimia municipal real del Estado de México */}
          <G fill="#64748B" opacity="0.72" fontSize="8.8" fontWeight="700">
            {scene.hubsXY.map((h) => (
              <SvgText key={h.label} x={h.x} y={h.y}>
                {h.label}
              </SvgText>
            ))}
          </G>

          {/* Red completa de los 22 corredores viales OSRM del Estado de México */}
          <G>
            {scene.backgroundRoutes.map((r) =>
              r.isActive ? null : (
                <G key={r.id}>
                  <SvgPolyline
                    points={r.attr}
                    fill="none"
                    stroke={r.colorHex}
                    strokeOpacity={showAllNetwork ? '0.24' : '0.14'}
                    strokeWidth={showAllNetwork ? '5.5' : '3.5'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <SvgPolyline
                    points={r.attr}
                    fill="none"
                    stroke={r.colorHex}
                    strokeOpacity={showAllNetwork ? '0.82' : '0.38'}
                    strokeWidth={showAllNetwork ? '2.2' : '1.4'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Unidades vivas moviéndose en los 22 corredores */}
                  {r.ux >= -20 && r.ux <= 420 && r.uy >= 20 && r.uy <= 840 ? (
                    <G>
                      <Circle cx={r.ux} cy={r.uy} r="6.5" fill={r.colorHex} opacity="0.24" />
                      <Circle
                        cx={r.ux}
                        cy={r.uy}
                        r="3.4"
                        fill={r.colorHex}
                        stroke="#F8FAFC"
                        strokeWidth="1.2"
                      />
                    </G>
                  ) : null}
                </G>
              ),
            )}
          </G>

          {/* Sentido opuesto (Ida/Vuelta OSRM independiente) en trazo fino */}
          <SvgPolyline
            points={scene.reverseAttr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeOpacity="0.34"
            strokeWidth="2.1"
            strokeDasharray="5,5"
            strokeLinecap="round"
          />

          {/* Corredor OSRM activo con triple halo luminoso */}
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeOpacity="0.20"
            strokeWidth="18"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeOpacity="0.45"
            strokeWidth="9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <SvgPolyline
            points={scene.activeProjected.attr}
            fill="none"
            stroke={activeRoute.colorHex}
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Trazo multimodal puerta a puerta (caminata punteada + transbordo) si hay ruta calculada */}
          {scene.itineraryLegsXY.map((leg) => (
            <SvgPolyline
              key={leg.key}
              points={leg.attr}
              fill="none"
              stroke={leg.type === 'WALK' ? '#38BDF8' : leg.colorHex}
              strokeWidth={leg.type === 'WALK' ? '3.2' : '5.2'}
              strokeDasharray={leg.type === 'WALK' ? '4,5' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Estaciones oficiales del corredor seleccionado */}
          {scene.stopsXY.map((st) => (
            <G key={st.stopId}>
              <Circle
                cx={st.x}
                cy={st.y}
                r={st.isTransferHub ? '9' : '6.8'}
                fill={activeRoute.colorHex}
                opacity="0.28"
              />
              <Circle
                cx={st.x}
                cy={st.y}
                r={st.isTransferHub ? '4.8' : '3.8'}
                fill="#050811"
                stroke="#F8FAFC"
                strokeWidth="2"
              />
              <SvgText
                x={Math.min(295, Math.max(8, st.x + 8))}
                y={st.y + 3}
                fill="#E2E8F0"
                fontSize="8.8"
                fontWeight="700"
              >
                {st.name.length > 22 ? `${st.name.slice(0, 21)}…` : st.name}
              </SvgText>
            </G>
          ))}

          {/* Unidad protagonista activa con pulso cinemático */}
          <G>
            <Circle
              cx={scene.activeProjected.ux}
              cy={scene.activeProjected.uy}
              r={shiftActive ? '21' : '15'}
              fill="#2DD4BF"
              opacity="0.25"
            />
            <Circle
              cx={scene.activeProjected.ux}
              cy={scene.activeProjected.uy}
              r="7.8"
              fill={activeRoute.colorHex}
              stroke="#F8FAFC"
              strokeWidth="2.5"
            />
            <Rect
              x={scene.activeProjected.ux - 26}
              y={scene.activeProjected.uy - 24}
              width="52"
              height="13"
              rx="6.5"
              fill="#071120"
              stroke="#5EEAD4"
              strokeWidth="1"
              opacity="0.9"
            />
            <SvgText
              x={scene.activeProjected.ux - 20}
              y={scene.activeProjected.uy - 15}
              fill="#5EEAD4"
              fontSize="8.4"
              fontWeight="700"
            >
              {activeRoute.economicNumber}
            </SvgText>
          </G>
        </Svg>
      </View>

      {/* Controles flotantes derechos de Zoom / Red 22 Líneas / Recentrar */}
      <View style={styles.mapControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Alternar vista de las 22 líneas estatales"
          onPress={onToggleNetwork}
          style={[styles.ctrlBtn, showAllNetwork ? styles.ctrlBtnActive : null]}
        >
          <Text style={styles.ctrlBadgeText}>{showAllNetwork ? '22' : '1L'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Acercar mapa"
          onPress={() => setZoom((z) => Math.min(3.4, Number((z * 1.32).toFixed(2))))}
          style={styles.ctrlBtn}
        >
          <Text style={styles.ctrlText}>+</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Alejar mapa"
          onPress={() => setZoom((z) => Math.max(0.6, Number((z / 1.32).toFixed(2))))}
          style={styles.ctrlBtn}
        >
          <Text style={styles.ctrlText}>−</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Recentrar corredor en mapa"
          onPress={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          style={styles.ctrlBtn}
        >
          <Text style={styles.ctrlBadgeText}>◎</Text>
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
    top: '26%',
    gap: 7,
  },
  ctrlBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(11, 18, 32, 0.52)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnActive: {
    borderColor: 'rgba(45, 212, 191, 0.7)',
    backgroundColor: 'rgba(20, 184, 154, 0.28)',
  },
  ctrlText: {
    color: '#F8FAFC',
    fontSize: 19,
    fontWeight: '700',
  },
  ctrlBadgeText: {
    color: '#5EEAD4',
    fontSize: 11.5,
    fontWeight: '800',
  },
});
