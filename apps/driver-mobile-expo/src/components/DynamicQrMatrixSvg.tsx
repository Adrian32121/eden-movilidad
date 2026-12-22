import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export interface DynamicQrMatrixSvgProps {
  payload: string;
  size?: number;
  accentHex?: string;
}

const GRID_N = 25;

function isFinderCell(r: number, c: number, topR: number, leftC: number): 'dark' | 'light' | null {
  const dr = r - topR;
  const dc = c - leftC;
  if (dr < -1 || dr > 7 || dc < -1 || dc > 7) return null;
  if (dr === -1 || dr === 7 || dc === -1 || dc === 7) return 'light';
  if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return 'dark';
  if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return 'dark';
  return 'light';
}

function isAlignmentCell(r: number, c: number): 'dark' | 'light' | null {
  const dr = r - 16;
  const dc = c - 16;
  if (dr < 0 || dr > 4 || dc < 0 || dc > 4) return null;
  if (dr === 0 || dr === 4 || dc === 0 || dc === 4) return 'dark';
  if (dr === 2 && dc === 2) return 'dark';
  return 'light';
}

/**
 * Matriz visual QR 25x25 de alto contraste con patrones de posición ISO 18004
 * derivada determinísticamente del token dinámico firmado EDENQR1.<payload>.<sig>.
 */
export function DynamicQrMatrixSvg({
  payload,
  size = 166,
  accentHex = '#14B89A',
}: DynamicQrMatrixSvgProps) {
  const darkCells = useMemo(() => {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < payload.length; i++) {
      const ch = payload.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= ch + (i << 3);
      h2 = Math.imul(h2, 0x85ebca6b);
    }

    const coords: Array<[number, number]> = [];
    for (let r = 0; r < GRID_N; r++) {
      for (let c = 0; c < GRID_N; c++) {
        const tl = isFinderCell(r, c, 0, 0);
        const tr = isFinderCell(r, c, 0, GRID_N - 7);
        const bl = isFinderCell(r, c, GRID_N - 7, 0);
        const al = isAlignmentCell(r, c);
        const fixed = tl ?? tr ?? bl ?? al;

        if (fixed === 'dark') {
          coords.push([r, c]);
          continue;
        }
        if (fixed === 'light') continue;

        if (r === 6 || c === 6) {
          if ((r + c) % 2 === 0) coords.push([r, c]);
          continue;
        }

        const idx = r * GRID_N + c;
        const charByte = payload.charCodeAt(idx % Math.max(1, payload.length)) || 73;
        const mix = Math.imul(h1 ^ (idx * 2654435761), h2 ^ (charByte * 40503));
        if (((mix >>> ((idx % 13) + 3)) & 1) === 1) {
          coords.push([r, c]);
        }
      }
    }
    return coords;
  }, [payload]);

  const cell = 100 / (GRID_N + 4);
  const pad = cell * 2;

  return (
    <View style={[styles.frame, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Rect x="0" y="0" width="100" height="100" rx="9" fill="#F8FAFC" />
        {darkCells.map(([r, c]) => {
          const isCorner =
            (r < 7 && c < 7) || (r < 7 && c >= GRID_N - 7) || (r >= GRID_N - 7 && c < 7);
          return (
            <Rect
              key={`${r}-${c}`}
              x={pad + c * cell}
              y={pad + r * cell}
              width={cell * 0.96}
              height={cell * 0.96}
              rx={isCorner ? 0.5 : 0.35}
              fill={isCorner && r >= 2 && r <= 4 && (c <= 4 || c >= GRID_N - 5) ? '#0B6E5F' : '#070E1B'}
            />
          );
        })}
        <Path
          d="M 4 15 L 4 4 L 15 4 M 85 4 L 96 4 L 96 15 M 4 85 L 4 96 L 15 96 M 85 96 L 96 96 L 96 85"
          fill="none"
          stroke={accentHex}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 16,
    overflow: 'hidden',
    alignSelf: 'center',
  },
});
