/**
 * Tokens de Vidrio Óptico Real para Android (dimezisBlurView) e iOS (UIBlurEffect).
 * Soporta Modo Oscuro (Noche), Modo Claro (Sol / Día) y Automático, además de
 * escalas tipográficas accesibles y acento cromático dinámico por ruta.
 */
export const MOBILE_OPTICAL_GLASS = {
  blurIntensityCard: 78,
  blurIntensityInput: 60,
  blurTint: 'dark' as const,
  androidBlurMethod: 'dimezisBlurView' as const,

  canvasBg: '#0B1524',
  mapSurfaceBg: '#101D30',
  mapParkBg: '#0E222C',
  cardOverlayBg: 'rgba(26, 42, 64, 0.24)',
  nestedOverlayBg: 'rgba(255, 255, 255, 0.058)',
  inputOverlayBg: 'rgba(255, 255, 255, 0.072)',
  inputFocusOverlayBg: 'rgba(20, 184, 154, 0.15)',

  specularBorder: 'rgba(226, 240, 255, 0.24)',
  specularTopHighlight: 'rgba(255, 255, 255, 0.40)',
  activeCyanBorder: 'rgba(45, 212, 191, 0.62)',
  subtleBorder: 'rgba(255, 255, 255, 0.095)',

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

export type MobileThemePreference = 'DARK' | 'LIGHT' | 'AUTO';
export type MobileFontScaleChoice = 'NORMAL' | 'LARGE' | 'XL';
export type MobileTravelPriority = 'FASTEST' | 'LESS_WALKING' | 'CHEAPEST';

export interface MobileSavedPlace {
  label: string;
  stopId: string;
  stopName: string;
  routeId: string;
}

export interface MobileAppSettings {
  themePreference: MobileThemePreference;
  fontScaleChoice: MobileFontScaleChoice;
  reducedMotion: boolean;
  travelPriority: MobileTravelPriority;
  accessibleOnlyDefault: boolean;
  alertMinutesBefore: 3 | 5 | 10;
  voiceAnnouncements: boolean;
  hapticsEnabled: boolean;
  largeMapLabels: boolean;
  showLiveUnitsOnMap: boolean;
  showSecondaryStreets: boolean;
  lowDataSaver: boolean;
  keepOfflineRoutes: boolean;
  silentEmergencyMode: boolean;
  homePlace: MobileSavedPlace | null;
  workPlace: MobileSavedPlace | null;
  schoolPlace: MobileSavedPlace | null;
}

export const DEFAULT_MOBILE_SETTINGS: MobileAppSettings = {
  themePreference: 'DARK',
  fontScaleChoice: 'NORMAL',
  reducedMotion: false,
  travelPriority: 'FASTEST',
  accessibleOnlyDefault: false,
  alertMinutesBefore: 3,
  voiceAnnouncements: false,
  hapticsEnabled: true,
  largeMapLabels: false,
  showLiveUnitsOnMap: true,
  showSecondaryStreets: true,
  lowDataSaver: false,
  keepOfflineRoutes: true,
  silentEmergencyMode: true,
  homePlace: null,
  workPlace: null,
  schoolPlace: null,
};

export interface ResolvedMobileGlassSurface {
  isLight: boolean;
  blurTint: 'dark' | 'light';
  canvasBg: string;
  mapGradientStart: string;
  mapGradientMid: string;
  mapGradientEnd: string;
  mapParkBg: string;
  mapMajorRoad: string;
  mapMinorRoad: string;
  mapDiagonalRoad: string;
  mapLabelInk: string;
  mapStopCore: string;
  cardOverlayBg: string;
  nestedOverlayBg: string;
  inputOverlayBg: string;
  specularBorder: string;
  specularTopHighlight: string;
  subtleBorder: string;
  inkPrimary: string;
  inkSecondary: string;
  inkTertiary: string;
  noticePillBg: string;
}

export function resolveEffectiveThemeMode(pref: MobileThemePreference): 'DARK' | 'LIGHT' {
  if (pref === 'LIGHT') return 'LIGHT';
  if (pref === 'DARK') return 'DARK';
  const hour = new Date().getHours();
  return hour >= 7 && hour < 19 ? 'LIGHT' : 'DARK';
}

export function resolveFontMultiplier(choice: MobileFontScaleChoice): number {
  if (choice === 'LARGE') return 1.12;
  if (choice === 'XL') return 1.22;
  return 1;
}

export function resolveMobileGlassSurface(
  mode: 'DARK' | 'LIGHT',
): ResolvedMobileGlassSurface {
  if (mode === 'LIGHT') {
    return {
      isLight: true,
      blurTint: 'light',
      canvasBg: '#E6EEF5',
      mapGradientStart: '#EFF5FA',
      mapGradientMid: '#E4EDF5',
      mapGradientEnd: '#DAE6F0',
      mapParkBg: '#C8E3D8',
      mapMajorRoad: '#94A8BF',
      mapMinorRoad: '#C3D1E0',
      mapDiagonalRoad: '#A7B9CE',
      mapLabelInk: '#0F172A',
      mapStopCore: '#FFFFFF',
      cardOverlayBg: 'rgba(255, 255, 255, 0.54)',
      nestedOverlayBg: 'rgba(255, 255, 255, 0.52)',
      inputOverlayBg: 'rgba(255, 255, 255, 0.66)',
      specularBorder: 'rgba(255, 255, 255, 0.85)',
      specularTopHighlight: 'rgba(255, 255, 255, 0.95)',
      subtleBorder: 'rgba(15, 23, 42, 0.14)',
      inkPrimary: '#0B1320',
      inkSecondary: '#28364A',
      inkTertiary: '#52637A',
      noticePillBg: 'rgba(255, 255, 255, 0.88)',
    };
  }

  return {
    isLight: false,
    blurTint: 'dark',
    canvasBg: '#08101C',
    mapGradientStart: '#091322',
    mapGradientMid: '#101B2B',
    mapGradientEnd: '#08101C',
    mapParkBg: '#0F262F',
    mapMajorRoad: '#334663',
    mapMinorRoad: '#1E2D44',
    mapDiagonalRoad: '#2D3F5B',
    mapLabelInk: '#F8FAFC',
    mapStopCore: '#08101C',
    cardOverlayBg: MOBILE_OPTICAL_GLASS.cardOverlayBg,
    nestedOverlayBg: MOBILE_OPTICAL_GLASS.nestedOverlayBg,
    inputOverlayBg: MOBILE_OPTICAL_GLASS.inputOverlayBg,
    specularBorder: MOBILE_OPTICAL_GLASS.specularBorder,
    specularTopHighlight: MOBILE_OPTICAL_GLASS.specularTopHighlight,
    subtleBorder: MOBILE_OPTICAL_GLASS.subtleBorder,
    inkPrimary: MOBILE_OPTICAL_GLASS.inkPrimary,
    inkSecondary: MOBILE_OPTICAL_GLASS.inkSecondary,
    inkTertiary: MOBILE_OPTICAL_GLASS.inkTertiary,
    noticePillBg: 'rgba(8, 16, 28, 0.78)',
  };
}

export interface MobileRouteAccentPalette {
  hex: string;
  rgb: string;
  lighterHex: string;
  darkerHex: string;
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
  const darkerHex = `#${toHexByte(r * 0.72)}${toHexByte(g * 0.72)}${toHexByte(b * 0.72)}`;
  const relLum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastInk: '#041016' | '#FFFFFF' = relLum > 0.34 ? '#041016' : '#FFFFFF';

  return {
    hex,
    rgb,
    lighterHex,
    darkerHex,
    tintBg: `rgba(${rgb}, 0.20)`,
    tintStrong: `rgba(${rgb}, 0.34)`,
    border: `rgba(${rgb}, 0.70)`,
    glow: `rgba(${rgb}, 0.45)`,
    contrastInk,
  };
}
