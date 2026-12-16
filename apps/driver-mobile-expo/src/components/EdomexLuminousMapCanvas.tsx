import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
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
import { MOBILE_OPTICAL_GLASS } from '../theme/glassTokens.ts';

export interface LuminousMapCoord {
  latitude: number;
  longitude: number;
}

export interface LuminousMapStop extends LuminousMapCoord {
  stopId: string;
  name: string;
}

export interface EdomexLuminousMapCanvasProps {
  corridorCode: string;
  colorHex: string;
  polyline: readonly LuminousMapCoord[];
  stops: readonly LuminousMapStop[];
  shiftActive: boolean;
}

/**
 * Escenario cartográfico vectorial luminoso a pantalla completa (RenderNode nativo Android/iOS).
 * Dibuja autopistas, retícula arterial municipal, corredor OSRM activo y unidad en movimiento
 * directamente sobre Canvas nativo para que BlurView (dimezisBlurView en Android y UIBlurEffect en iOS)
 * refracte las calles luminosas detrás de cada tarjeta y cuadro de texto sin requerir llaves Google Maps.
 */
export function EdomexLuminousMapCanvas({
  corridorCode,
  colorHex,
  polyline,
  stops,
  shiftActive,
}: EdomexLuminousMapCanvasProps) {
  const [phase, setPhase] = useState(0.28);

  useEffect(() => {
    const stepMs = shiftActive ? 90 : 180;
    const delta = shiftActive ? 0.0045 : 0.0018;
    const timer = setInterval(() => {
      setPhase((prev) => {
        const next = prev + delta;
        return next > 1 ? 0.04 : next;
      });
    }, stepMs);
    return () => clearInterval(timer);
  }, [shiftActive]);

  const projected = useMemo(() => {
    const pts = polyline.length >= 2 ? polyline : [
      { latitude: 19.2861, longitude: -99.7339 },
      { latitude: 19.2847, longitude: -99.5121 },
    ];
    let minLat = Number.POSITIVE_INFINITY;
    let maxLat = Number.NEGATIVE_INFINITY;
    let minLon = Number.POSITIVE_INFINITY;
    let maxLon = Number.NEGATIVE_INFINITY;

    for (const p of pts) {
      if (p.latitude < minLat) minLat = p.latitude;
      if (p.latitude > maxLat) maxLat = p.latitude;
      if (p.longitude < minLon) minLon = p.longitude;
      if (p.longitude > maxLon) maxLon = p.longitude;
    }

    const latSpan = Math.max(0.018, maxLat - minLat);
    const lonSpan = Math.max(0.018, maxLon - minLon);

    const toXY = (c: LuminousMapCoord): [number, number] => {
      const nx = (c.longitude - minLon) / lonSpan;
      const ny = 1 - (c.latitude - minLat) / latSpan;
      const x = 58 + nx * 284;
      const y = 210 + ny * 390;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };

    const routeXY = pts.map(toXY);
    const routeAttr = routeXY.map(([x, y]) => `${x},${y}`).join(' ');
    const stopsXY = stops.map((s) => {
      const [x, y] = toXY(s);
      return { ...s, x, y };
    });

    // Interpolación continua de la unidad sobre la polilínea proyectada
    const segCount = Math.max(1, routeXY.length - 1);
    const scaled = phase * segCount;
    const segIdx = Math.min(segCount - 1, Math.floor(scaled));
    const t = scaled - segIdx;
    const a = routeXY[segIdx] ?? [200, 410];
    const b = routeXY[segIdx + 1] ?? a;
    const vehX = a[0] + (b[0] - a[0]) * t;
    const vehY = a[1] + (b[1] - a[1]) * t;

    return { routeAttr, stopsXY, vehX, vehY };
  }, [polyline, stops, phase]);

  return (
    <View style={styles.container} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="bgNight" x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0%" stopColor="#050914" />
            <Stop offset="50%" stopColor="#071020" />
            <Stop offset="100%" stopColor="#040812" />
          </LinearGradient>
          <LinearGradient id="arterialAmber" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#F59E0B" stopOpacity="0.62" />
            <Stop offset="100%" stopColor="#D97706" stopOpacity="0.34" />
          </LinearGradient>
          <LinearGradient id="arterialCyan" x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.52" />
            <Stop offset="100%" stopColor="#14B89A" stopOpacity="0.35" />
          </LinearGradient>
        </Defs>

        <Rect x="0" y="0" width="400" height="860" fill="url(#bgNight)" />

        {/* Retícula vial secundaria municipal (visible detrás de la barra superior y tarjetas inferiores) */}
        <G stroke="#1E3352" strokeWidth="1.2" opacity="0.72">
          <Line x1="0" y1="54" x2="400" y2="88" />
          <Line x1="0" y1="118" x2="400" y2="92" />
          <Line x1="0" y1="184" x2="400" y2="215" />
          <Line x1="0" y1="276" x2="400" y2="252" />
          <Line x1="0" y1="358" x2="400" y2="392" />
          <Line x1="0" y1="455" x2="400" y2="432" />
          <Line x1="0" y1="548" x2="400" y2="585" />
          <Line x1="0" y1="636" x2="400" y2="612" />
          <Line x1="0" y1="708" x2="400" y2="742" />
          <Line x1="0" y1="786" x2="400" y2="764" />
          <Line x1="48" y1="0" x2="76" y2="860" />
          <Line x1="122" y1="0" x2="98" y2="860" />
          <Line x1="196" y1="0" x2="218" y2="860" />
          <Line x1="278" y1="0" x2="256" y2="860" />
          <Line x1="348" y1="0" x2="366" y2="860" />
        </G>

        {/* Autopistas y ejes metropolitanos luminosos (refringencia cálida y cian bajo BlurView) */}
        <G fill="none" strokeLinecap="round">
          <Path
            d="M -20 72 Q 140 120 265 86 T 420 132"
            stroke="url(#arterialAmber)"
            strokeWidth="3.2"
          />
          <Path
            d="M -15 655 Q 125 605 240 672 T 418 625"
            stroke="url(#arterialAmber)"
            strokeWidth="3.8"
          />
          <Path
            d="M 24 -10 Q 112 280 86 520 T 164 875"
            stroke="url(#arterialCyan)"
            strokeWidth="2.8"
          />
          <Path
            d="M 352 -10 Q 296 260 318 540 T 248 875"
            stroke="url(#arterialAmber)"
            strokeWidth="2.6"
          />
          <Path
            d="M -10 755 Q 165 718 295 774 T 415 742"
            stroke="url(#arterialCyan)"
            strokeWidth="3.4"
          />
        </G>

        {/* Toponimia territorial discreta Edomex */}
        <G fill="#64748B" opacity="0.68" fontSize="9.5" fontWeight="700">
          <SvgText x="28" y="166">ZINACANTEPEC</SvgText>
          <SvgText x="164" y="242">TOLUCA CENTRO</SvgText>
          <SvgText x="274" y="336">METEPEC</SvgText>
          <SvgText x="282" y="488">LERMA</SvgText>
          <SvgText x="42" y="512">ECATEPEC · NEZA</SvgText>
        </G>

        {/* Halo atmosférico y trazo principal del corredor OSRM seleccionado */}
        <SvgPolyline
          points={projected.routeAttr}
          fill="none"
          stroke={colorHex}
          strokeOpacity="0.20"
          strokeWidth="18"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <SvgPolyline
          points={projected.routeAttr}
          fill="none"
          stroke={colorHex}
          strokeOpacity="0.42"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <SvgPolyline
          points={projected.routeAttr}
          fill="none"
          stroke={colorHex}
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Estaciones / paradas oficiales del corredor */}
        {projected.stopsXY.map((st) => (
          <G key={st.stopId}>
            <Circle cx={st.x} cy={st.y} r="8" fill={colorHex} opacity="0.26" />
            <Circle
              cx={st.x}
              cy={st.y}
              r="4.4"
              fill="#050811"
              stroke="#F8FAFC"
              strokeWidth="2"
            />
            <SvgText
              x={Math.min(315, st.x + 9)}
              y={st.y + 3}
              fill="#CBD5E1"
              fontSize="9.5"
              fontWeight="600"
            >
              {st.name}
            </SvgText>
          </G>
        ))}

        {/* Baliza cinemática en vivo de la unidad activa */}
        <G>
          <Circle
            cx={projected.vehX}
            cy={projected.vehY}
            r={shiftActive ? '20' : '14'}
            fill="#2DD4BF"
            opacity="0.22"
          />
          <Circle
            cx={projected.vehX}
            cy={projected.vehY}
            r="7.5"
            fill="#14B89A"
            stroke="#F8FAFC"
            strokeWidth="2.4"
          />
          <SvgText
            x={projected.vehX - 18}
            y={projected.vehY - 13}
            fill="#5EEAD4"
            fontSize="9.5"
            fontWeight="700"
          >
            {corridorCode}
          </SvgText>
        </G>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MOBILE_OPTICAL_GLASS.canvasBg,
  },
});
