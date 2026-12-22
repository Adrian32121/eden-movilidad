/**
 * Tokens de Vidrio Óptico Real para Android (dimezisBlurView) e iOS (UIBlurEffect).
 * Alineados 1:1 con docs/design-reference/mobile-citizen-ui-exact-target.jpg.
 */
export const MOBILE_OPTICAL_GLASS = {
  blurIntensityCard: 68,
  blurIntensityInput: 54,
  blurTint: 'dark' as const,
  androidBlurMethod: 'dimezisBlurView' as const,

  canvasBg: '#08101C',
  mapSurfaceBg: '#101B2B',
  mapParkBg: '#0E242D',
  cardOverlayBg: 'rgba(14, 24, 39, 0.36)',
  nestedOverlayBg: 'rgba(255, 255, 255, 0.055)',
  inputOverlayBg: 'rgba(255, 255, 255, 0.075)',
  inputFocusOverlayBg: 'rgba(20, 184, 154, 0.16)',

  specularBorder: 'rgba(255, 255, 255, 0.19)',
  specularTopHighlight: 'rgba(255, 255, 255, 0.28)',
  activeCyanBorder: 'rgba(45, 212, 191, 0.65)',
  subtleBorder: 'rgba(255, 255, 255, 0.12)',

  inkPrimary: '#F8FAFC',
  inkSecondary: '#C9D6E5',
  inkTertiary: '#93A4BA',

  accentEmerald: '#14B89A',
  accentCyan: '#2DD4BF',
  originDot: '#22C55E',
  destDot: '#EF4444',
  statusOk: '#2DD4BF',
  statusWarn: '#FBBF24',
  statusCritical: '#F05252',
  statusCriticalBg: 'rgba(239, 68, 68, 0.24)',

  radiusTopCapsule: 26,
  radiusCard: 24,
  radiusBottomSheet: 30,
  radiusNested: 18,
  radiusInput: 15,
  radiusPill: 999,

  minTouchTargetDp: 54,
  drivingTouchTargetDp: 62,

  fonts: {
    display: 'Outfit_800ExtraBold',
    sansBold: 'PlusJakartaSans_700Bold',
    sansMedium: 'PlusJakartaSans_500Medium',
    mono: 'JetBrainsMono_600SemiBold',
  },
} as const;

export interface MobileRouteAccentPalette {
  hex: string;
  rgb: string;
  lighterHex: string;
  tintBg: string;
  tintStrong: string;
  border: string;
  glow: string;
  contrastInk: '#041016' | '#FFFFFF';
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHexByte(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0').toUpperCase();
}

function toLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * Calcula dinámicamente toda la familia cromática del acento luminoso a partir
 * del color oficial de la ruta activa (fallback institucional #14B89A).
 */
export function resolveMobileRouteAccent(colorHex?: string | null): MobileRouteAccentPalette {
  let r = 20;
  let g = 184;
  let b = 154;
  if (colorHex) {
    const clean = colorHex.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      r = Number.parseInt(clean.slice(0, 2), 16);
      g = Number.parseInt(clean.slice(2, 4), 16);
      b = Number.parseInt(clean.slice(4, 6), 16);
    }
  }
  const hex = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
  const rgb = `${r}, ${g}, ${b}`;
  const lighterHex = `#${toHexByte(r + (255 - r) * 0.24)}${toHexByte(g + (255 - g) * 0.24)}${toHexByte(b + (255 - b) * 0.24)}`;
  const relLum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastInk: '#041016' | '#FFFFFF' = relLum > 0.34 ? '#041016' : '#FFFFFF';

  return {
    hex,
    rgb,
    lighterHex,
    tintBg: `rgba(${rgb}, 0.20)`,
    tintStrong: `rgba(${rgb}, 0.34)`,
    border: `rgba(${rgb}, 0.70)`,
    glow: `rgba(${rgb}, 0.45)`,
    contrastInk,
  };
}
