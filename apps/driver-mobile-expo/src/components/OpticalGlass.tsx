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
  activeBorder?: boolean;
  criticalBorder?: boolean;
}

/**
 * Superficie flotante de Vidrio Óptico Real para iOS (UIBlurEffect) y Android (dimezisBlurView).
 * Refracta y desenfoca en tiempo real el mapa luminoso que corre a pantalla completa debajo.
 */
export function OpticalGlassCard({
  children,
  style,
  activeBorder = false,
  criticalBorder = false,
}: OpticalGlassCardProps) {
  return (
    <View
      style={[
        styles.cardOuter,
        activeBorder ? styles.activeBorder : null,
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
      <View style={styles.cardContent}>{children}</View>
    </View>
  );
}

export interface OpticalGlassInputProps extends TextInputProps {
  rightSlot?: React.ReactNode;
}

/**
 * Cuadro de texto de cristal esmerilado translúcido: el mapa borroso también se percibe detrás del campo.
 */
export function OpticalGlassInput({ rightSlot, style, ...rest }: OpticalGlassInputProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={[styles.inputOuter, focused ? styles.inputFocused : null]}>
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
  onPress: () => void;
  onLongPress?: () => void;
  variant?: 'primary' | 'glass' | 'critical';
  tallDriving?: boolean;
}

export function OpticalGlassButton({
  label,
  onPress,
  onLongPress,
  variant = 'glass',
  tallDriving = false,
}: OpticalGlassButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.btnBase,
        tallDriving ? styles.btnDriving : null,
        variant === 'primary' ? styles.btnPrimary : null,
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
      <Text
        style={[
          styles.btnText,
          variant === 'critical' ? { color: MOBILE_OPTICAL_GLASS.statusCritical } : null,
        ]}
      >
        {label}
      </Text>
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
  activeBorder: {
    borderColor: MOBILE_OPTICAL_GLASS.activeCyanBorder,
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
    left: 14,
    right: 14,
    height: 1,
    backgroundColor: MOBILE_OPTICAL_GLASS.specularTopHighlight,
  },
  cardContent: {
    padding: 15,
    gap: 10,
  },
  inputOuter: {
    minHeight: 48,
    borderRadius: MOBILE_OPTICAL_GLASS.radiusInput,
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.specularBorder,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  inputFocused: {
    borderColor: MOBILE_OPTICAL_GLASS.activeCyanBorder,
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
    fontSize: 13.5,
    paddingVertical: 10,
  },
  rightSlot: {
    marginLeft: 8,
  },
  btnBase: {
    minHeight: MOBILE_OPTICAL_GLASS.minTouchTargetDp,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.specularBorder,
    backgroundColor: MOBILE_OPTICAL_GLASS.nestedOverlayBg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  btnDriving: {
    minHeight: MOBILE_OPTICAL_GLASS.drivingTouchTargetDp,
  },
  btnPrimary: {
    backgroundColor: 'rgba(20, 184, 154, 0.86)',
    borderColor: 'rgba(94, 234, 212, 0.55)',
  },
  btnCritical: {
    backgroundColor: MOBILE_OPTICAL_GLASS.statusCriticalBg,
    borderColor: MOBILE_OPTICAL_GLASS.statusCritical,
  },
  btnPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  btnText: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 13.5,
  },
});
