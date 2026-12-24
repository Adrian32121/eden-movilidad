import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  DEFAULT_MOBILE_SETTINGS,
  MOBILE_OPTICAL_GLASS,
  type MobileAppSettings,
  type MobileRouteAccentPalette,
  resolveFontMultiplier,
  resolveMobileGlassSurface,
} from '../theme/glassTokens.ts';
import { OpticalGlassButton, OpticalGlassCard, OpticalGlassInput } from './OpticalGlass.tsx';

export interface MobileSettingsModalProps {
  visible: boolean;
  onClose: () => void;
  settings: MobileAppSettings;
  onChangeSettings: (next: MobileAppSettings) => void;
  themeMode: 'DARK' | 'LIGHT';
  accent: MobileRouteAccentPalette;
  currentOriginInfo: { stopId: string; stopName: string; routeId: string };
  currentDestInfo: { stopId: string; stopName: string; routeId: string };
  trustedContact: string;
  onChangeTrustedContact: (v: string) => void;
  trustedPhone: string;
  onChangeTrustedPhone: (v: string) => void;
  apiBaseUrl: string;
  onChangeApiBaseUrl: (v: string) => void;
  connectionStatusHuman: string;
  pendingSyncCount: number;
  offlineMode: boolean;
  onToggleOfflineMode: () => void;
  onSyncNow: () => void;
  onTestVoice: () => void;
  onNotify: (msg: string) => void;
}

export function MobileSettingsModal({
  visible,
  onClose,
  settings,
  onChangeSettings,
  themeMode,
  accent,
  currentOriginInfo,
  currentDestInfo,
  trustedContact,
  onChangeTrustedContact,
  trustedPhone,
  onChangeTrustedPhone,
  apiBaseUrl,
  onChangeApiBaseUrl,
  connectionStatusHuman,
  pendingSyncCount,
  offlineMode,
  onToggleOfflineMode,
  onSyncNow,
  onTestVoice,
  onNotify,
}: MobileSettingsModalProps) {
  const [showAdvancedSupport, setShowAdvancedSupport] = useState(false);
  const surface = resolveMobileGlassSurface(themeMode);
  const fontScale = resolveFontMultiplier(settings.fontScaleChoice);

  const update = <K extends keyof MobileAppSettings>(key: K, val: MobileAppSettings[K]) => {
    onChangeSettings({ ...settings, [key]: val });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          {
            backgroundColor: surface.isLight
              ? 'rgba(15, 23, 42, 0.32)'
              : 'rgba(2, 6, 18, 0.68)',
          },
        ]}
      >
        <OpticalGlassCard
          themeMode={themeMode}
          activeBorder
          accentBorderColor={accent.border}
          style={styles.sheet}
          contentStyle={styles.sheetContent}
        >
          <View style={styles.headerRow}>
            <View style={styles.flex}>
              <Text
                style={[
                  styles.title,
                  { color: surface.inkPrimary, fontSize: Math.round(18 * fontScale) },
                ]}
              >
                Ajustes y Preferencias
              </Text>
              <Text
                style={[
                  styles.subtitle,
                  { color: surface.inkSecondary, fontSize: Math.round(11.5 * fontScale) },
                ]}
              >
                Personaliza la app a tu gusto y facilidad de lectura
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar ajustes"
              onPress={onClose}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: surface.nestedOverlayBg,
                  borderColor: surface.subtleBorder,
                },
              ]}
            >
              <Text style={[styles.closeTxt, { color: surface.inkPrimary }]}>Listo</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* 1. APARIENCIA: MODO CLARO, OSCURO Y TAMAÑO DE LETRA */}
            <View
              style={[
                styles.section,
                { backgroundColor: surface.nestedOverlayBg, borderColor: surface.subtleBorder },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.inkPrimary }]}>
                1. Pantalla y Modo de Color
              </Text>
              <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                Elige modo claro para ver mejor bajo el sol o modo oscuro para descansar la vista
              </Text>
              <View style={styles.pillsRow}>
                {(
                  [
                    ['DARK', 'Oscuro (Noche)'],
                    ['LIGHT', 'Claro (Día)'],
                    ['AUTO', 'Automático'],
                  ] as const
                ).map(([val, lbl]) => {
                  const active = settings.themePreference === val;
                  return (
                    <Pressable
                      key={val}
                      onPress={() => update('themePreference', val)}
                      style={[
                        styles.choicePill,
                        {
                          borderColor: active ? accent.hex : surface.subtleBorder,
                          backgroundColor: active ? accent.tintStrong : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          {
                            color: active
                              ? surface.isLight
                                ? '#0B1320'
                                : '#FFFFFF'
                              : surface.inkSecondary,
                          },
                        ]}
                      >
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.fieldLabel, { color: surface.inkSecondary }]}>
                Tamaño de las letras
              </Text>
              <View style={styles.pillsRow}>
                {(
                  [
                    ['NORMAL', 'Normal'],
                    ['LARGE', 'Grande'],
                    ['XL', 'Muy grande'],
                  ] as const
                ).map(([val, lbl]) => {
                  const active = settings.fontScaleChoice === val;
                  return (
                    <Pressable
                      key={val}
                      onPress={() => update('fontScaleChoice', val)}
                      style={[
                        styles.choicePill,
                        {
                          borderColor: active ? accent.hex : surface.subtleBorder,
                          backgroundColor: active ? accent.tintStrong : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          {
                            color: active
                              ? surface.isLight
                                ? '#0B1320'
                                : '#FFFFFF'
                              : surface.inkSecondary,
                          },
                        ]}
                      >
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Reducir movimientos en pantalla
                  </Text>
                  <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                    Más cómodo para la vista y ahorra batería
                  </Text>
                </View>
                <Switch
                  value={settings.reducedMotion}
                  onValueChange={(v) => update('reducedMotion', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>
            </View>

            {/* 2. MIS DESTINOS RÁPIDOS DE 1 TOQUE (CASA, TRABAJO, ESCUELA) */}
            <View
              style={[
                styles.section,
                { backgroundColor: surface.nestedOverlayBg, borderColor: surface.subtleBorder },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.inkPrimary }]}>
                2. Mis Lugares Frecuentes (1 toque)
              </Text>
              <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                Guarda tu destino actual ({currentDestInfo.stopName}) para ir directo sin escribir
              </Text>

              {(
                [
                  ['homePlace', 'Mi Casa', settings.homePlace],
                  ['workPlace', 'Mi Trabajo', settings.workPlace],
                  ['schoolPlace', 'Escuela / Otro', settings.schoolPlace],
                ] as const
              ).map(([fieldKey, label, saved]) => (
                <View key={fieldKey} style={styles.savedPlaceRow}>
                  <View style={styles.flex}>
                    <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>{label}</Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.helperText, { color: surface.inkSecondary }]}
                    >
                      {saved ? saved.stopName : 'Sin guardar todavía'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      if (saved) {
                        update(fieldKey, null);
                        onNotify(`${label} borrado`);
                      } else {
                        update(fieldKey, {
                          label,
                          stopId: currentDestInfo.stopId,
                          stopName: currentDestInfo.stopName,
                          routeId: currentDestInfo.routeId,
                        });
                        onNotify(`${label} guardado en ${currentDestInfo.stopName}`);
                      }
                    }}
                    style={[
                      styles.smallActionPill,
                      {
                        borderColor: accent.border,
                        backgroundColor: saved ? 'transparent' : accent.tintBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        { color: surface.isLight ? accent.darkerHex : accent.lighterHex },
                      ]}
                    >
                      {saved ? 'Quitar' : `Guardar ${currentOriginInfo.stopName === currentDestInfo.stopName ? 'aquí' : 'destino'}`}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>

            {/* 3. CÓMO PREFIERO VIAJAR */}
            <View
              style={[
                styles.section,
                { backgroundColor: surface.nestedOverlayBg, borderColor: surface.subtleBorder },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.inkPrimary }]}>
                3. Cómo Prefiero Viajar
              </Text>
              <View style={styles.pillsRow}>
                {(
                  [
                    ['FASTEST', 'Más rápido'],
                    ['LESS_WALKING', 'Caminar menos'],
                    ['CHEAPEST', 'Más barato'],
                  ] as const
                ).map(([val, lbl]) => {
                  const active = settings.travelPriority === val;
                  return (
                    <Pressable
                      key={val}
                      onPress={() => update('travelPriority', val)}
                      style={[
                        styles.choicePill,
                        {
                          borderColor: active ? accent.hex : surface.subtleBorder,
                          backgroundColor: active ? accent.tintStrong : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          {
                            color: active
                              ? surface.isLight
                                ? '#0B1320'
                                : '#FFFFFF'
                              : surface.inkSecondary,
                          },
                        ]}
                      >
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Solo unidades con rampa o accesibles
                  </Text>
                  <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                    Para silla de ruedas, bastón, carriola o adulto mayor
                  </Text>
                </View>
                <Switch
                  value={settings.accessibleOnlyDefault}
                  onValueChange={(v) => update('accessibleOnlyDefault', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>
            </View>

            {/* 4. AVISOS DE LLEGADA, VOZ Y VIBRACIÓN */}
            <View
              style={[
                styles.section,
                { backgroundColor: surface.nestedOverlayBg, borderColor: surface.subtleBorder },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.inkPrimary }]}>
                4. Avisos cuando se acerca mi transporte
              </Text>
              <Text style={[styles.fieldLabel, { color: surface.inkSecondary }]}>
                Con cuánto tiempo quieres que te avise
              </Text>
              <View style={styles.pillsRow}>
                {([3, 5, 10] as const).map((mins) => {
                  const active = settings.alertMinutesBefore === mins;
                  return (
                    <Pressable
                      key={mins}
                      onPress={() => update('alertMinutesBefore', mins)}
                      style={[
                        styles.choicePill,
                        {
                          borderColor: active ? accent.hex : surface.subtleBorder,
                          backgroundColor: active ? accent.tintStrong : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          {
                            color: active
                              ? surface.isLight
                                ? '#0B1320'
                                : '#FFFFFF'
                              : surface.inkSecondary,
                          },
                        ]}
                      >
                        {mins} min antes
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Avisos hablados por voz
                  </Text>
                  <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                    Escucha qué parada sigue sin sacar el teléfono en la calle
                  </Text>
                </View>
                <Switch
                  value={settings.voiceAnnouncements}
                  onValueChange={(v) => update('voiceAnnouncements', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Probar voz"
                onPress={onTestVoice}
                style={[
                  styles.smallActionPill,
                  {
                    alignSelf: 'flex-start',
                    borderColor: accent.border,
                    backgroundColor: accent.tintBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.choiceText,
                    { color: surface.isLight ? accent.darkerHex : accent.lighterHex },
                  ]}
                >
                  Probar voz
                </Text>
              </Pressable>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Vibración al pagar o recibir avisos
                  </Text>
                </View>
                <Switch
                  value={settings.hapticsEnabled}
                  onValueChange={(v) => update('hapticsEnabled', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>
            </View>

            {/* 5. MAPA Y AHORRO DE DATOS */}
            <View
              style={[
                styles.section,
                { backgroundColor: surface.nestedOverlayBg, borderColor: surface.subtleBorder },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.inkPrimary }]}>
                5. Mapa y Ahorro de Datos
              </Text>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Nombres grandes de paradas en el mapa
                  </Text>
                </View>
                <Switch
                  value={settings.largeMapLabels}
                  onValueChange={(v) => update('largeMapLabels', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Mostrar transporte moviéndose en vivo
                  </Text>
                </View>
                <Switch
                  value={settings.showLiveUnitsOnMap}
                  onValueChange={(v) => update('showLiveUnitsOnMap', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Ahorrar mis datos móviles
                  </Text>
                  <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                    Ideal cuando traes poco saldo; sigue mostrando horarios y paradas
                  </Text>
                </View>
                <Switch
                  value={settings.lowDataSaver}
                  onValueChange={(v) => update('lowDataSaver', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Guardar rutas para usar sin internet
                  </Text>
                </View>
                <Switch
                  value={settings.keepOfflineRoutes}
                  onValueChange={(v) => update('keepOfflineRoutes', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>
            </View>

            {/* 6. SEGURIDAD PERSONAL Y CONTACTO DE CONFIANZA */}
            <View
              style={[
                styles.section,
                { backgroundColor: surface.nestedOverlayBg, borderColor: surface.subtleBorder },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.inkPrimary }]}>
                6. Mi Contacto de Confianza y Emergencias
              </Text>
              <OpticalGlassInput
                themeMode={themeMode}
                fontScale={fontScale}
                placeholder="Nombre (ej. Mamá, Hermano)..."
                value={trustedContact}
                onChangeText={onChangeTrustedContact}
                accentBorderColor={accent.border}
              />
              <OpticalGlassInput
                themeMode={themeMode}
                fontScale={fontScale}
                placeholder="Celular o WhatsApp (10 dígitos)..."
                value={trustedPhone}
                onChangeText={onChangeTrustedPhone}
                keyboardType="phone-pad"
                accentBorderColor={accent.border}
              />

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Botón de ayuda 100% silencioso
                  </Text>
                  <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                    Pide ayuda sin hacer ruido ni encender alertas llamativas
                  </Text>
                </View>
                <Switch
                  value={settings.silentEmergencyMode}
                  onValueChange={(v) => update('silentEmergencyMode', v)}
                  trackColor={{ false: '#64748B', true: accent.hex }}
                />
              </View>
            </View>

            {/* 7. RESTAURAR Y OPCIONES TÉCNICAS PLEGADAS (OCULTAS A SIMPLE VISTA) */}
            <View style={styles.bottomActions}>
              <OpticalGlassButton
                themeMode={themeMode}
                fontScale={fontScale}
                label="Volver a los ajustes originales"
                onPress={() => {
                  onChangeSettings(DEFAULT_MOBILE_SETTINGS);
                  onNotify('Ajustes restaurados');
                }}
              />

              <Pressable
                onPress={() => setShowAdvancedSupport((s) => !s)}
                style={styles.advancedToggle}
              >
                <Text style={[styles.helperText, { color: surface.inkTertiary }]}>
                  {showAdvancedSupport
                    ? 'Ocultar opciones de soporte y conexión ▲'
                    : 'Opciones de soporte y conexión ▼'}
                </Text>
              </Pressable>

              {showAdvancedSupport ? (
                <View
                  style={[
                    styles.section,
                    { backgroundColor: surface.nestedOverlayBg, borderColor: surface.subtleBorder },
                  ]}
                >
                  <Text style={[styles.rowTitle, { color: surface.inkPrimary }]}>
                    Dirección de conexión ({pendingSyncCount} envíos pendientes)
                  </Text>
                  <OpticalGlassInput
                    themeMode={themeMode}
                    fontScale={fontScale}
                    placeholder="https://mi-conexion.edenmovilidad.mx"
                    value={apiBaseUrl}
                    onChangeText={onChangeApiBaseUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                    accentBorderColor={accent.border}
                  />
                  <Text style={[styles.helperText, { color: surface.inkSecondary }]}>
                    {connectionStatusHuman}
                  </Text>
                  <View style={styles.pillsRow}>
                    <View style={styles.flex}>
                      <OpticalGlassButton
                        themeMode={themeMode}
                        label={offlineMode ? 'Usando sin red' : 'Probar sin red'}
                        onPress={onToggleOfflineMode}
                      />
                    </View>
                    <View style={styles.flex}>
                      <OpticalGlassButton
                        themeMode={themeMode}
                        variant="primary"
                        accentHex={accent.hex}
                        accentContrastInk={accent.contrastInk}
                        label="Conectar ahora"
                        onPress={onSyncNow}
                      />
                    </View>
                  </View>
                </View>
              ) : null}
            </View>
          </ScrollView>
        </OpticalGlassCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 10,
  },
  sheet: {
    maxHeight: '88%',
    borderRadius: 28,
  },
  sheetContent: {
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 18,
  },
  subtitle: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansMedium,
    fontSize: 11.5,
  },
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  closeTxt: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 12.5,
  },
  scroll: {
    maxHeight: 540,
  },
  section: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 9,
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 13.5,
  },
  fieldLabel: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11.5,
    marginTop: 2,
  },
  rowTitle: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 12.5,
  },
  helperText: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansMedium,
    fontSize: 11,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  choicePill: {
    flexGrow: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: {
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11.5,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 4,
  },
  savedPlaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 4,
  },
  smallActionPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  bottomActions: {
    gap: 10,
    paddingBottom: 12,
  },
  advancedToggle: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  flex: {
    flex: 1,
  },
});
