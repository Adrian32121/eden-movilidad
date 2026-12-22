import { BlurView } from 'expo-blur';
import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import {
  MOBILE_OPTICAL_GLASS,
  resolveMobileGlassSurface,
} from '../theme/glassTokens.ts';

export interface OpticalGlassCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
  activeBorder?: boolean;
  criticalBorder?: boolean;
  accentBorderColor?: string;
  themeMode?: 'DARK' | 'LIGHT';
}

/**
 * Superficie flotante de Vidrio Óptico Real para iOS (UIBlurEffect) y Android (dimezisBlurView),
 * compatible con Modo Oscuro (Noche) y Modo Claro (Día bajo el sol).
 */
export function OpticalGlassCard({
  children,
  style,
  contentStyle,
  activeBorder = false,
  criticalBorder = false,
  accentBorderColor,
  themeMode = 'DARK',
}: OpticalGlassCardProps) {
  const surface = resolveMobileGlassSurface(themeMode);

  return (
    <View
      style={[
        styles.cardOuter,
        { borderColor: surface.specularBorder },
        activeBorder
          ? { borderColor: accentBorderColor ?? MOBILE_OPTICAL_GLASS.activeCyanBorder }
          : null,
        criticalBorder ? styles.criticalBorder : null,
        style,
      ]}
    >
      <BlurView
        intensity={MOBILE_OPTICAL_GLASS.blurIntensityCard}
        tint={surface.blurTint}
        experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.cardTintOverlay,
          { backgroundColor: surface.cardOverlayBg },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.topCrystalSheen,
          {
            backgroundColor: surface.isLight
              ? 'rgba(255, 255, 255, 0.26)'
              : 'rgba(226, 240, 255, 0.065)',
          },
        ]}
      />
      <View
        style={[
          styles.specularTopHighlight,
          { backgroundColor: surface.specularTopHighlight },
        ]}
      />
      <View style={[styles.cardContent, contentStyle]}>{children}</View>
    </View>
  );
}

export interface OpticalGlassInputProps extends TextInputProps {
  rightSlot?: React.ReactNode;
  accentBorderColor?: string;
  themeMode?: 'DARK' | 'LIGHT';
  fontScale?: number;
}

/**
 * Cuadro de texto de cristal esmerilado translúcido sobre el mapa borroso.
 */
export function OpticalGlassInput({
  rightSlot,
  style,
  accentBorderColor,
  themeMode = 'DARK',
  fontScale = 1,
  ...rest
}: OpticalGlassInputProps) {
  const [focused, setFocused] = useState(false);
  const surface = resolveMobileGlassSurface(themeMode);

  return (
    <View
      style={[
        styles.inputOuter,
        { borderColor: surface.specularBorder },
        focused
          ? { borderColor: accentBorderColor ?? MOBILE_OPTICAL_GLASS.activeCyanBorder }
          : null,
      ]}
    >
      <BlurView
        intensity={MOBILE_OPTICAL_GLASS.blurIntensityInput}
        tint={surface.blurTint}
        experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.inputTint,
          { backgroundColor: surface.inputOverlayBg },
          focused ? styles.inputTintFocused : null,
        ]}
      />
      <TextInput
        placeholderTextColor={surface.inkTertiary}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[
          styles.textInput,
          { color: surface.inkPrimary, fontSize: Math.round(14 * fontScale) },
          style,
        ]}
        {...rest}
      />
      {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
    </View>
  );
}

export interface OpticalGlassButtonProps {
  label: string;
  sublabel?: string;
  iconSlot?: React.ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  variant?: 'primary' | 'glass' | 'critical';
  tallDriving?: boolean;
  accentHex?: string;
  accentContrastInk?: string;
  themeMode?: 'DARK' | 'LIGHT';
  fontScale?: number;
}

export function OpticalGlassButton({
  label,
  sublabel,
  iconSlot,
  onPress,
  onLongPress,
  variant = 'glass',
  tallDriving = false,
  accentHex,
  accentContrastInk,
  themeMode = 'DARK',
  fontScale = 1,
}: OpticalGlassButtonProps) {
  const primaryColor = accentHex ?? MOBILE_OPTICAL_GLASS.accentEmerald;
  const primaryInk = accentContrastInk ?? '#041016';
  const surface = resolveMobileGlassSurface(themeMode);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.btnBase,
        {
          borderColor: surface.specularBorder,
          backgroundColor: surface.isLight
            ? 'rgba(255, 255, 255, 0.56)'
            : 'rgba(15, 25, 42, 0.40)',
        },
        tallDriving ? styles.btnDriving : null,
        variant === 'primary'
          ? {
              backgroundColor: primaryColor,
              borderColor: 'rgba(255, 255, 255, 0.36)',
            }
          : null,
        variant === 'critical' ? styles.btnCritical : null,
        pressed ? styles.btnPressed : null,
      ]}
    >
      {variant === 'glass' ? (
        <BlurView
          intensity={48}
          tint={surface.blurTint}
          experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={styles.btnInnerRow}>
        {iconSlot}
        <View style={sublabel ? styles.btnTextCol : undefined}>
          <Text
            numberOfLines={1}
            style={[
              styles.btnText,
              {
                color: surface.inkPrimary,
                fontSize: Math.round(13.5 * fontScale),
              },
              variant === 'primary' ? { color: primaryInk } : null,
              variant === 'critical' ? { color: MOBILE_OPTICAL_GLASS.statusCritical } : null,
            ]}
          >
            {label}
          </Text>
          {sublabel ? (
            <Text
              style={[
                styles.btnSublabel,
                {
                  color: surface.inkSecondary,
                  fontSize: Math.round(10.5 * fontScale),
                },
              ]}
            >
              {sublabel}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cardOuter: {
    borderRadius: MOBILE_OPTICAL_GLASS.radiusCard,
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.specularBorder,
    overflow: 'hidden',
    shadowColor: '#020612',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.36,
    shadowRadius: 24,
    elevation: 11,
  },
  criticalBorder: {
    borderColor: MOBILE_OPTICAL_GLASS.statusCritical,
  },
  cardTintOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MOBILE_OPTICAL_GLASS.cardOverlayBg,
  },
  topCrystalSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '44%',
  },
  specularTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: 1,
    backgroundColor: MOBILE_OPTICAL_GLASS.specularTopHighlight,
  },
  cardContent: {
    padding: 14,
    gap: 10,
  },
  inputOuter: {
    minHeight: 46,
    borderRadius: MOBILE_OPTICAL_GLASS.radiusInput,
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.specularBorder,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
  },
  inputTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MOBILE_OPTICAL_GLASS.inputOverlayBg,
  },
  inputTintFocused: {
    backgroundColor: MOBILE_OPTICAL_GLASS.inputFocusOverlayBg,
  },
  textInput: {
    flex: 1,
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansMedium,
    fontSize: 14,
    paddingVertical: 10,
  },
  rightSlot: {
    marginLeft: 8,
  },
  btnBase: {
    minHeight: MOBILE_OPTICAL_GLASS.minTouchTargetDp,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.20)',
    backgroundColor: 'rgba(15, 25, 42, 0.40)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  btnDriving: {
    minHeight: MOBILE_OPTICAL_GLASS.drivingTouchTargetDp,
  },
  btnCritical: {
    backgroundColor: MOBILE_OPTICAL_GLASS.statusCriticalBg,
    borderColor: MOBILE_OPTICAL_GLASS.statusCritical,
  },
  btnPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.985 }],
  },
  btnInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnTextCol: {
    alignItems: 'flex-start',
  },
  btnText: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 13.5,
  },
  btnSublabel: {
    color: MOBILE_OPTICAL_GLASS.inkSecondary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 10.5,
  },
});
