/**
 * Tokens de Vidrio Óptico Real para Android (dimezisBlurView) e iOS (UIBlurEffect).
 * Mantiene la misma física translúcida que las 3 aplicaciones web sobre el mapa vivo.
 */
export const MOBILE_OPTICAL_GLASS = {
  blurIntensityCard: 68,
  blurIntensityInput: 54,
  blurTint: 'dark' as const,
  androidBlurMethod: 'dimezisBlurView' as const,

  canvasBg: '#050811',
  cardOverlayBg: 'rgba(12, 19, 34, 0.34)',
  nestedOverlayBg: 'rgba(255, 255, 255, 0.06)',
  inputOverlayBg: 'rgba(255, 255, 255, 0.08)',
  inputFocusOverlayBg: 'rgba(20, 184, 154, 0.14)',

  specularBorder: 'rgba(255, 255, 255, 0.24)',
  specularTopHighlight: 'rgba(255, 255, 255, 0.34)',
  activeCyanBorder: 'rgba(45, 212, 191, 0.58)',
  subtleBorder: 'rgba(255, 255, 255, 0.13)',

  inkPrimary: '#F8FAFC',
  inkSecondary: '#DBE5F0',
  inkTertiary: '#A5B4C7',

  accentEmerald: '#14B89A',
  accentCyan: '#5EEAD4',
  statusOk: '#2DD4BF',
  statusWarn: '#FBBF24',
  statusCritical: '#F87171',
  statusCriticalBg: 'rgba(239, 68, 68, 0.24)',

  radiusCard: 24,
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
