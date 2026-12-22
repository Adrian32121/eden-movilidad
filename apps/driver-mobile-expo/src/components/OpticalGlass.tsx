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
import { MOBILE_OPTICAL_GLASS } from '../theme/glassTokens.ts';

export interface OpticalGlassCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
  activeBorder?: boolean;
  criticalBorder?: boolean;
  accentBorderColor?: string;
}

/**
 * Superficie flotante de Vidrio Óptico Real para iOS (UIBlurEffect) y Android (dimezisBlurView).
 */
export function OpticalGlassCard({
  children,
  style,
  contentStyle,
  activeBorder = false,
  criticalBorder = false,
  accentBorderColor,
}: OpticalGlassCardProps) {
  return (
    <View
      style={[
        styles.cardOuter,
        activeBorder ? { borderColor: accentBorderColor ?? MOBILE_OPTICAL_GLASS.activeCyanBorder } : null,
        criticalBorder ? styles.criticalBorder : null,
        style,
      ]}
    >
      <BlurView
        intensity={MOBILE_OPTICAL_GLASS.blurIntensityCard}
        tint={MOBILE_OPTICAL_GLASS.blurTint}
        experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.cardTintOverlay} />
      <View style={styles.specularTopHighlight} />
      <View style={[styles.cardContent, contentStyle]}>{children}</View>
    </View>
  );
}

export interface OpticalGlassInputProps extends TextInputProps {
  rightSlot?: React.ReactNode;
  accentBorderColor?: string;
}

/**
 * Cuadro de texto de cristal esmerilado translúcido sobre el mapa borroso.
 */
export function OpticalGlassInput({
  rightSlot,
  style,
  accentBorderColor,
  ...rest
}: OpticalGlassInputProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.inputOuter,
        focused
          ? { borderColor: accentBorderColor ?? MOBILE_OPTICAL_GLASS.activeCyanBorder }
          : null,
      ]}
    >
      <BlurView
        intensity={MOBILE_OPTICAL_GLASS.blurIntensityInput}
        tint={MOBILE_OPTICAL_GLASS.blurTint}
        experimentalBlurMethod={MOBILE_OPTICAL_GLASS.androidBlurMethod}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.inputTint, focused ? styles.inputTintFocused : null]} />
      <TextInput
        placeholderTextColor={MOBILE_OPTICAL_GLASS.inkTertiary}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[styles.textInput, style]}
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
}: OpticalGlassButtonProps) {
  const primaryColor = accentHex ?? MOBILE_OPTICAL_GLASS.accentEmerald;
  const primaryInk = accentContrastInk ?? '#041016';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.btnBase,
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
          tint="dark"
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
              variant === 'primary' ? { color: primaryInk } : null,
              variant === 'critical' ? { color: MOBILE_OPTICAL_GLASS.statusCritical } : null,
            ]}
          >
            {label}
          </Text>
          {sublabel ? <Text style={styles.btnSublabel}>{sublabel}</Text> : null}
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
  },
  criticalBorder: {
    borderColor: MOBILE_OPTICAL_GLASS.statusCritical,
  },
  cardTintOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MOBILE_OPTICAL_GLASS.cardOverlayBg,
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
    padding: 13,
    gap: 8,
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
    fontSize: 13,
    paddingVertical: 9,
  },
  rightSlot: {
    marginLeft: 8,
  },
  btnBase: {
    minHeight: MOBILE_OPTICAL_GLASS.minTouchTargetDp,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.specularBorder,
    backgroundColor: MOBILE_OPTICAL_GLASS.nestedOverlayBg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  btnDriving: {
    minHeight: MOBILE_OPTICAL_GLASS.drivingTouchTargetDp,
  },
  btnCritical: {
    backgroundColor: MOBILE_OPTICAL_GLASS.statusCriticalBg,
    borderColor: MOBILE_OPTICAL_GLASS.statusCritical,
  },
  btnPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  btnInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  btnTextCol: {
    alignItems: 'flex-start',
  },
  btnText: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 13,
  },
  btnSublabel: {
    color: MOBILE_OPTICAL_GLASS.inkTertiary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 10,
  },
});
