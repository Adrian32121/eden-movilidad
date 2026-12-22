import React from 'react';
import Svg, { Circle, Ellipse, Line, Rect } from 'react-native-svg';
import type { MobileFleetKind } from '../services/compactTelemetry.ts';

export interface MobileVehicleRenderProps {
  kind: MobileFleetKind;
  accentHex?: string;
  size?: 'sm' | 'md';
}

/**
 * Ilustración vectorial isométrica 3/4 en SVG nativo (react-native-svg)
 * para selector táctil por modalidad Edomex (Combi, Microbús, Camión, Mexibús, Trolebús).
 */
export function MobileVehicleRender({
  kind,
  accentHex = '#14B89A',
  size = 'md',
}: MobileVehicleRenderProps) {
  const accent = accentHex.startsWith('#') ? accentHex : `#${accentHex}`;
  const width = size === 'sm' ? 54 : 84;
  const height = size === 'sm' ? 32 : 48;

  return (
    <Svg width={width} height={height} viewBox="0 0 120 68">
      <Ellipse cx="60" cy="58" rx="46" ry="6" fill="rgba(2, 6, 23, 0.45)" />
      {kind === 'MEXIBUS' ? (
        <>
          <Rect x="10" y="20" width="44" height="28" rx="6" fill="#EF233C" />
          <Rect x="54" y="21" width="7" height="26" rx="2" fill="#334155" />
          <Rect x="61" y="20" width="48" height="28" rx="6" fill="#EF233C" />
          <Rect x="14" y="24" width="36" height="10" rx="3" fill="#0F172A" />
          <Rect x="66" y="24" width="38" height="10" rx="3" fill="#0F172A" />
          <Circle cx="24" cy="50" r="6" fill="#18181B" />
          <Circle cx="44" cy="50" r="6" fill="#18181B" />
          <Circle cx="94" cy="50" r="6" fill="#18181B" />
        </>
      ) : kind === 'MICROBUS' ? (
        <>
          <Rect x="18" y="18" width="84" height="30" rx="7" fill="#F8FAFC" />
          <Rect x="18" y="33" width="84" height="15" rx="5" fill="#10B981" />
          <Rect x="24" y="22" width="70" height="10" rx="3" fill="#0F172A" />
          <Circle cx="34" cy="50" r="6.5" fill="#18181B" />
          <Circle cx="86" cy="50" r="6.5" fill="#18181B" />
        </>
      ) : kind === 'COMBI' ? (
        <>
          <Rect x="24" y="21" width="72" height="27" rx="8" fill="#F8FAFC" />
          <Rect x="24" y="35" width="72" height="5" fill={accent} />
          <Rect x="30" y="24" width="58" height="9" rx="3" fill="#0F172A" />
          <Circle cx="38" cy="50" r="6" fill="#18181B" />
          <Circle cx="82" cy="50" r="6" fill="#18181B" />
        </>
      ) : (
        <>
          {kind === 'TROLEBUS' ? (
            <>
              <Line x1="48" y1="16" x2="32" y2="6" stroke="#94A3B8" strokeWidth="2.4" />
              <Line x1="56" y1="16" x2="40" y2="6" stroke="#94A3B8" strokeWidth="2.4" />
            </>
          ) : null}
          <Rect
            x="14"
            y="16"
            width="92"
            height="32"
            rx="7"
            fill={kind === 'TROLEBUS' ? '#0284C7' : '#F8FAFC'}
          />
          <Rect x="14" y="34" width="92" height="7" fill={accent} />
          <Rect x="20" y="21" width="78" height="11" rx="3" fill="#0F172A" />
          <Circle cx="32" cy="50" r="6.5" fill="#18181B" />
          <Circle cx="88" cy="50" r="6.5" fill="#18181B" />
        </>
      )}
    </Svg>
  );
}
