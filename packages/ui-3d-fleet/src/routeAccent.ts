/**
 * Utilidad canónica de acento cromático dinámico por corredor/ruta (WCAG 1.4.3).
 * Permite que todos los acentos luminosos de la interfaz cambien suavemente
 * según el color oficial `#${route.colorHex}` (default institucional `#14B89A`).
 */
export interface RouteAccentPalette {
  hex: string;
  rgb: string;
  gradientEnd: string;
  tintBg: string;
  tintStrong: string;
  border: string;
  glow: string;
  contrastInk: '#041016' | '#FFFFFF';
}

export const DEFAULT_ROUTE_ACCENT_HEX = '#14B89A';

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHexColor(input?: string | null): [number, number, number] {
  const fallback: [number, number, number] = [20, 184, 154]; // #14B89A
  if (!input) return fallback;
  const cleaned = input.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  return [r, g, b];
}

function toLinearChannel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function toHexByte(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0').toUpperCase();
}

export function resolveRouteAccentPalette(colorHex?: string | null): RouteAccentPalette {
  const [r, g, b] = parseHexColor(colorHex);
  const hex = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
  const rgb = `${r}, ${g}, ${b}`;

  // Tono final de gradiente ligeramente más luminoso para efecto cristal neón
  const endR = clampByte(r + (255 - r) * 0.24);
  const endG = clampByte(g + (255 - g) * 0.24);
  const endB = clampByte(b + (255 - b) * 0.24);
  const gradientEnd = `#${toHexByte(endR)}${toHexByte(endG)}${toHexByte(endB)}`;

  // Luminancia relativa sRGB WCAG 1.4.3 para garantizar texto legible sobre cualquier color de ruta
  const relLum =
    0.2126 * toLinearChannel(r) +
    0.7152 * toLinearChannel(g) +
    0.0722 * toLinearChannel(b);
  const contrastInk: '#041016' | '#FFFFFF' = relLum > 0.34 ? '#041016' : '#FFFFFF';

  return {
    hex,
    rgb,
    gradientEnd,
    tintBg: `rgba(${rgb}, 0.20)`,
    tintStrong: `rgba(${rgb}, 0.32)`,
    border: `rgba(${rgb}, 0.62)`,
    glow: `rgba(${rgb}, 0.46)`,
    contrastInk,
  };
}
