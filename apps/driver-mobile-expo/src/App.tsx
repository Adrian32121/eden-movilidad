import { JetBrainsMono_600SemiBold } from '@expo-google-fonts/jetbrains-mono';
import { Outfit_800ExtraBold, useFonts } from '@expo-google-fonts/outfit';
import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { MobileVehicleRender } from './components/MobileVehicleRender.tsx';
import {
  OpticalGlassButton,
  OpticalGlassCard,
  OpticalGlassInput,
} from './components/OpticalGlass.tsx';
import { QrCameraScannerModal } from './components/QrCameraScannerModal.tsx';
import {
  registerNativeLocationTask,
  type ShiftScopedLocationController,
} from './services/backgroundLocationTask.ts';
import {
  buildCompactMobileTelemetryBatch,
  evaluateMobileAdaptiveSampling,
  type MobileFleetKind,
  type MobileTelemetrySample,
  parseEdenQrPassPayload,
} from './services/compactTelemetry.ts';
import {
  getOrCreateSecureDeviceId,
  saveSecureSessionToken,
} from './services/secureIdentity.ts';
import {
  type MobileSqliteWalOutbox,
  openExpoSqliteOutbox,
} from './services/sqliteOutbox.ts';
import { MOBILE_OPTICAL_GLASS } from './theme/glassTokens.ts';

const API_BASE = 'http://10.0.2.2:4000';

interface MobileCorridorPreset {
  id: string;
  code: string;
  shortName: string;
  colorHex: string;
  fareMxn: number;
  kind: MobileFleetKind;
  economicNumber: string;
  vehicleId: string;
  stops: Array<{ stopId: string; name: string; latitude: number; longitude: number }>;
  polyline: Array<{ latitude: number; longitude: number }>;
}

const MOBILE_CORRIDORS: readonly MobileCorridorPreset[] = [
  {
    id: 'route-tol-01',
    code: 'TOL-01',
    shortName: 'Zinacantepec · Lerma',
    colorHex: '#14B89A',
    fareMxn: 12,
    kind: 'CAMION',
    economicNumber: 'XIN-247',
    vehicleId: 'veh-tol-247',
    stops: [
      { stopId: 'st-1', name: 'Zinacantepec Centro', latitude: 19.2861, longitude: -99.7339 },
      { stopId: 'st-2', name: 'Ciudad Universitaria', latitude: 19.2842, longitude: -99.6768 },
      { stopId: 'st-3', name: 'Paseo Tollocan / Tecnológico', latitude: 19.2771, longitude: -99.6054 },
      { stopId: 'st-4', name: 'Terminal Lerma', latitude: 19.2847, longitude: -99.5121 },
    ],
    polyline: [
      { latitude: 19.2861, longitude: -99.7339 },
      { latitude: 19.2852, longitude: -99.7015 },
      { latitude: 19.2842, longitude: -99.6768 },
      { latitude: 19.2814, longitude: -99.6442 },
      { latitude: 19.2771, longitude: -99.6054 },
      { latitude: 19.2812, longitude: -99.5582 },
      { latitude: 19.2847, longitude: -99.5121 },
    ],
  },
  {
    id: 'route-mxb-l2',
    code: 'MXB-L2',
    shortName: 'Las Américas · La Quebrada',
    colorHex: '#EF233C',
    fareMxn: 9,
    kind: 'MEXIBUS',
    economicNumber: 'MXB-204',
    vehicleId: 'veh-mxb-204',
    stops: [
      { stopId: 'mxb-1', name: 'Las Américas Ecatepec', latitude: 19.5844, longitude: -99.0189 },
      { stopId: 'mxb-2', name: 'Cartagena / Chilpan', latitude: 19.6224, longitude: -99.1394 },
      { stopId: 'mxb-3', name: 'Suburbano Lechería', latitude: 19.6132, longitude: -99.1842 },
    ],
    polyline: [
      { latitude: 19.5844, longitude: -99.0189 },
      { latitude: 19.6095, longitude: -99.0842 },
      { latitude: 19.6224, longitude: -99.1394 },
      { latitude: 19.6132, longitude: -99.1842 },
    ],
  },
  {
    id: 'route-mic-n2',
    code: 'MIC-N2',
    shortName: 'Pantitlán · Neza · La Paz',
    colorHex: '#10B981',
    fareMxn: 12,
    kind: 'MICROBUS',
    economicNumber: 'MIC-301',
    vehicleId: 'veh-mic-301',
    stops: [
      { stopId: 'mic-1', name: 'CETRAM Pantitlán', latitude: 19.4153, longitude: -99.0722 },
      { stopId: 'mic-2', name: 'Palacio Municipal Neza', latitude: 19.4005, longitude: -99.0148 },
      { stopId: 'mic-3', name: 'Los Reyes La Paz', latitude: 19.3596, longitude: -98.9772 },
    ],
    polyline: [
      { latitude: 19.4153, longitude: -99.0722 },
      { latitude: 19.4091, longitude: -99.0485 },
      { latitude: 19.4005, longitude: -99.0148 },
      { latitude: 19.3596, longitude: -98.9772 },
    ],
  },
  {
    id: 'route-cmb-t3',
    code: 'CMB-T3',
    shortName: 'Toluca Centro · Metepec',
    colorHex: '#F59E0B',
    fareMxn: 12,
    kind: 'COMBI',
    economicNumber: 'CMB-114',
    vehicleId: 'veh-cmb-114',
    stops: [
      { stopId: 'cmb-1', name: 'Centro Toluca', latitude: 19.2925, longitude: -99.6569 },
      { stopId: 'cmb-2', name: 'Metepec Centro', latitude: 19.2564, longitude: -99.6048 },
    ],
    polyline: [
      { latitude: 19.2925, longitude: -99.6569 },
      { latitude: 19.2764, longitude: -99.6312 },
      { latitude: 19.2564, longitude: -99.6048 },
    ],
  },
];

/**
 * Estilo nocturno con arterias luminosas cálidas/cian para que el mapa desenfocado
 * brille con riqueza a través de cada tarjeta y cuadro de texto BlurView.
 */
const LUMINOUS_NIGHT_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#050811' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94a3b8' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#050811' }] },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#855a1a' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry',
    stylers: [{ color: '#1e3a5f' }],
  },
  {
    featureType: 'road.local',
    elementType: 'geometry',
    stylers: [{ color: '#132036' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#081426' }],
  },
];

export default function MobileRootApp() {
  const [fontsLoaded] = useFonts({
    Outfit_800ExtraBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_500Medium,
    JetBrainsMono_600SemiBold,
  });

  const [roleView, setRoleView] = useState<'DRIVER' | 'PASSENGER'>('DRIVER');
  const [corridorIdx, setCorridorIdx] = useState(0);
  const [routeFilterText, setRouteFilterText] = useState('');
  const [passengerSearch, setPassengerSearch] = useState('');

  const [shiftId, setShiftId] = useState<string | null>(null);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [samplingLabel, setSamplingLabel] = useState('Fuera de turno');
  const [queueDepth, setQueueDepth] = useState(0);
  const [savedPct, setSavedPct] = useState(72.4);
  const [offlineMode, setOfflineMode] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const outboxRef = useRef<MobileSqliteWalOutbox | null>(null);
  const locCtrlRef = useRef<ShiftScopedLocationController | null>(null);
  const seqRef = useRef(1);
  const deviceIdRef = useRef('mob-edomex-init');

  const corridor = MOBILE_CORRIDORS[corridorIdx] ?? MOBILE_CORRIDORS[0]!;

  const visibleCorridors = useMemo(() => {
    const q = routeFilterText.trim().toLowerCase();
    if (!q) return MOBILE_CORRIDORS;
    return MOBILE_CORRIDORS.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q),
    );
  }, [routeFilterText]);

  const drainCompactOutbox = useCallback(async () => {
    if (offlineMode || !outboxRef.current) return;
    const slice = outboxRef.current.peekTelemetryBatch(40);
    if (slice.length === 0) return;

    const remaining = Math.max(0, outboxRef.current.getTelemetryDepth() - slice.length);
    const built = buildCompactMobileTelemetryBatch({
      shiftId: slice[0]!.shiftId,
      vehicleId: slice[0]!.vehicleId,
      deviceId: deviceIdRef.current,
      samples: slice.map((r) => r.sample),
      queueDepthRemaining: remaining,
    });
    setSavedPct(built.savedPct);

    try {
      const res = await fetch(`${API_BASE}/api/v1/telemetry/compact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(built.batch),
      });
      if (res.ok) {
        const left = outboxRef.current.ackTelemetryIds(slice.map((r) => r.id));
        setQueueDepth(left);
      }
    } catch {
      // Permanece seguro en SQLite WAL para reintento al recuperar cobertura
    }
  }, [offlineMode]);

  useEffect(() => {
    void (async () => {
      deviceIdRef.current = await getOrCreateSecureDeviceId();
      outboxRef.current = await openExpoSqliteOutbox();
      setQueueDepth(outboxRef.current.getTelemetryDepth());

      locCtrlRef.current = await registerNativeLocationTask((coords) => {
        if (!shiftId || !outboxRef.current) return;
        for (const c of coords) {
          const sp = c.speed !== null && c.speed >= 0 ? c.speed * 3.6 : 0;
          const hd = c.heading !== null && c.heading >= 0 ? c.heading : 0;
          const decision = evaluateMobileAdaptiveSampling({
            latitude: c.latitude,
            longitude: c.longitude,
            speedKmh: sp,
            headingDeg: hd,
            prevHeadingDeg: null,
            stationarySec: sp < 2 ? 12 : 0,
            stops: corridor.stops,
          });
          setSpeedKmh(Math.round(sp));
          setSamplingLabel(decision.humanLabel);

          const sample: MobileTelemetrySample = {
            clientSeq: seqRef.current++,
            recordedAtEpochSec: Math.floor(c.timestamp / 1000),
            latitude: c.latitude,
            longitude: c.longitude,
            accuracyM: c.accuracy ?? 8,
            speedKmh: sp,
            headingDeg: hd,
            batteryLevel: 0.9,
            isCharging: true,
            motionState: decision.state,
            wasBufferedOffline: offlineMode,
            sourceMode: 'HARDWARE_GNSS',
          };
          const depth = outboxRef.current.enqueueTelemetry(shiftId, corridor.vehicleId, sample);
          setQueueDepth(depth);
        }
        void drainCompactOutbox();
      });
    })();
  }, [corridor.stops, corridor.vehicleId, drainCompactOutbox, offlineMode, shiftId]);

  const handleStartShift = async () => {
    const newShiftId = `shf-mob-${Date.now()}`;
    setShiftId(newShiftId);
    setSpeedKmh(32);
    setSamplingLabel('Marcha continua (4.0 s)');
    await saveSecureSessionToken(`ed25519-shift-${newShiftId}`);
    if (locCtrlRef.current) {
      await locCtrlRef.current.startForActiveShift(newShiftId, corridor.code, 4000);
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setNotice(`Turno activo · ${corridor.code}`);
  };

  const handleEndShift = async () => {
    if (locCtrlRef.current) {
      await locCtrlRef.current.stopOnShiftEnd();
    }
    await drainCompactOutbox();
    await saveSecureSessionToken(null);
    setShiftId(null);
    setSpeedKmh(0);
    setSamplingLabel('Fuera de turno · GPS apagado');
    setNotice('Turno cerrado · GPS detenido al 100%');
  };

  const handleSilentSos = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    const pt = corridor.stops[0]!;
    try {
      const res = await fetch(`${API_BASE}/api/v1/sos/alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originRole: 'DRIVER',
          category: 'DISCRETE_CABIN_PANIC',
          silentDiscrete: true,
          routeId: corridor.id,
          vehicleId: corridor.vehicleId,
          shiftId,
          latitude: pt.latitude,
          longitude: pt.longitude,
          message: 'SOS discreto silencioso desde cabina móvil nativa.',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { sos?: { folio?: string } };
        setNotice(`SOS silencioso recibido (${data.sos?.folio ?? 'Prioridad'})`);
        return;
      }
    } catch {
      // Sin red: aviso inmediato honesto
    }
    setNotice('SOS encolado · Llame al 911 si requiere auxilio inmediato');
  };

  const handleQrDetected = async (qrPayload: string) => {
    const parsed = parseEdenQrPassPayload(qrPayload);
    if (!parsed.valid || !parsed.nonce) {
      setNotice(parsed.reason ?? 'Código QR rechazado');
      return;
    }

    const fareMinorMxn = Math.round(corridor.fareMxn * 100);
    if (offlineMode && outboxRef.current) {
      const res = outboxRef.current.enqueueOfflineFare({
        idempotencyKey: `mob-val-${Date.now()}`,
        qrPayload,
        nonce: parsed.nonce,
        routeId: corridor.id,
        vehicleId: corridor.vehicleId,
        shiftId,
        fareMinorMxn,
        capturedAtIso: new Date().toISOString(),
      });
      setNotice(
        res.accepted
          ? `Abordaje offline $${corridor.fareMxn.toFixed(2)} MXN`
          : (res.reason ?? 'Rechazado'),
      );
      setQrModalOpen(false);
      return;
    }

    setNotice(`Pasaje validado · $${corridor.fareMxn.toFixed(2)} MXN`);
    setQrModalOpen(false);
  };

  if (!fontsLoaded) {
    return <View style={styles.loadingCanvas} />;
  }

  const center = corridor.stops[0]!;

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar style="light" />

        {/* LIENZO DE MAPA LUMINOSO A PANTALLA COMPLETA (100% DETRÁS DEL VIDRIO) */}
        <MapView
          style={StyleSheet.absoluteFill}
          customMapStyle={LUMINOUS_NIGHT_MAP_STYLE}
          initialRegion={{
            latitude: center.latitude,
            longitude: center.longitude,
            latitudeDelta: 0.11,
            longitudeDelta: 0.11,
          }}
        >
          <Polyline
            coordinates={[...corridor.polyline]}
            strokeColor="rgba(45, 212, 191, 0.28)"
            strokeWidth={11}
          />
          <Polyline
            coordinates={[...corridor.polyline]}
            strokeColor={corridor.colorHex}
            strokeWidth={4.5}
          />
          {corridor.stops.map((st) => (
            <Marker
              key={st.stopId}
              coordinate={{ latitude: st.latitude, longitude: st.longitude }}
              title={st.name}
            />
          ))}
        </MapView>

        <SafeAreaView style={styles.overlayShell} pointerEvents="box-none">
          {/* BARRA SUPERIOR ÚNICA DE VIDRIO ÓPTICO */}
          <OpticalGlassCard style={styles.topCapsule}>
            <View style={styles.topRow}>
              <View style={styles.brandRow}>
                <View style={styles.emblem}>
                  <Text style={styles.emblemText}>EM</Text>
                </View>
                <View>
                  <Text style={styles.brandTitle}>EDEN MOVILIDAD</Text>
                  <Text style={styles.brandSub}>
                    {shiftId ? `● GPS Activo · -${savedPct}% datos` : '○ GPS Apagado'}
                  </Text>
                </View>
              </View>

              <View style={styles.modeSwitchRow}>
                <Pressable
                  onPress={() => setRoleView('DRIVER')}
                  style={[styles.pillToggle, roleView === 'DRIVER' ? styles.pillActive : null]}
                >
                  <Text style={styles.pillText}>Cabina</Text>
                </Pressable>
                <Pressable
                  onPress={() => setRoleView('PASSENGER')}
                  style={[styles.pillToggle, roleView === 'PASSENGER' ? styles.pillActive : null]}
                >
                  <Text style={styles.pillText}>Pasajero</Text>
                </Pressable>
              </View>
            </View>

            {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
          </OpticalGlassCard>

          {/* TARJETA BENTO INFERIOR DE VIDRIO REAL (BLUR EN TARJETA + BLUR EN INPUTS) */}
          {roleView === 'DRIVER' ? (
            shiftId ? (
              /* HUD DE CONDUCCIÓN CERO DISTRACCIÓN (< 1 SEGUNDO DE LECTURA) */
              <OpticalGlassCard activeBorder style={styles.bottomCard}>
                <View style={styles.hudHeader}>
                  <View style={styles.brandRow}>
                    <View style={[styles.routeBadge, { backgroundColor: corridor.colorHex }]}>
                      <Text style={styles.routeBadgeText}>{corridor.code}</Text>
                    </View>
                    <MobileVehicleRender kind={corridor.kind} accentHex={corridor.colorHex} size="sm" />
                  </View>
                  <Text style={styles.samplingBadge}>● {samplingLabel}</Text>
                </View>

                <View style={styles.hudHeroRow}>
                  <View style={styles.flex}>
                    <Text style={styles.microLabel}>PRÓXIMA PARADA</Text>
                    <Text numberOfLines={1} style={styles.nextStopTitle}>
                      {corridor.stops[1]?.name ?? corridor.shortName}
                    </Text>
                    <Text style={styles.etaText}>4 min · Cola {queueDepth}</Text>
                  </View>
                  <View style={styles.speedBlock}>
                    <Text style={styles.heroSpeed}>{speedKmh}</Text>
                    <Text style={styles.microLabel}>km/h</Text>
                  </View>
                </View>

                <View style={styles.buttonGrid}>
                  <View style={styles.flex}>
                    <OpticalGlassButton
                      label="Cobro QR"
                      tallDriving
                      onPress={() => setQrModalOpen(true)}
                    />
                  </View>
                  <View style={styles.flex}>
                    <OpticalGlassButton
                      label={offlineMode ? 'Sin Red' : 'En Línea'}
                      tallDriving
                      onPress={() => setOfflineMode((v) => !v)}
                    />
                  </View>
                </View>

                <OpticalGlassButton
                  label="SOS SILENCIOSO (MANTENER)"
                  variant="critical"
                  tallDriving
                  onPress={() => setNotice('Mantenga presionado 1s para SOS silencioso')}
                  onLongPress={() => {
                    void handleSilentSos();
                  }}
                />

                <OpticalGlassButton
                  label="Cerrar Turno y Apagar GPS"
                  onPress={() => {
                    void handleEndShift();
                  }}
                />
              </OpticalGlassCard>
            ) : (
              /* PREPARACIÓN DE TURNO CON INPUT DE CRISTAL ESMERILADO SOBRE EL MAPA */
              <OpticalGlassCard style={styles.bottomCard}>
                <View style={styles.hudHeader}>
                  <View style={styles.brandRow}>
                    <MobileVehicleRender kind={corridor.kind} accentHex={corridor.colorHex} size="md" />
                    <View>
                      <Text style={styles.nextStopTitle}>
                        {corridor.economicNumber} · {corridor.code}
                      </Text>
                      <Text style={styles.brandSub}>
                        {corridor.shortName} · ${corridor.fareMxn.toFixed(2)} MXN
                      </Text>
                    </View>
                  </View>
                </View>

                <OpticalGlassInput
                  placeholder="Filtrar corredor o código..."
                  value={routeFilterText}
                  onChangeText={setRouteFilterText}
                />

                <View style={styles.corridorPills}>
                  {visibleCorridors.map((c) => {
                    const idx = MOBILE_CORRIDORS.findIndex((item) => item.id === c.id);
                    const active = idx === corridorIdx;
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => setCorridorIdx(idx >= 0 ? idx : 0)}
                        style={[
                          styles.corridorChip,
                          active ? { borderColor: c.colorHex, backgroundColor: 'rgba(20,184,154,0.20)' } : null,
                        ]}
                      >
                        <Text style={styles.pillText}>{c.code}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <OpticalGlassButton
                  label={`Iniciar Turno · ${corridor.code}`}
                  variant="primary"
                  tallDriving
                  onPress={() => {
                    void handleStartShift();
                  }}
                />
              </OpticalGlassCard>
            )
          ) : (
            /* MODO PASAJERO MÓVIL CON BUSCADOR DE VIDRIO REAL Y LLEGADAS */
            <OpticalGlassCard activeBorder style={styles.bottomCard}>
              <OpticalGlassInput
                placeholder="¿A dónde vas hoy?"
                value={passengerSearch}
                onChangeText={setPassengerSearch}
              />

              <View style={styles.hudHeroRow}>
                <View style={styles.flex}>
                  <Text style={styles.microLabel}>UNIDAD CERCANA · {corridor.code}</Text>
                  <Text numberOfLines={1} style={styles.nextStopTitle}>
                    {corridor.shortName}
                  </Text>
                  <Text style={styles.etaText}>● En tiempo real · ${corridor.fareMxn.toFixed(2)} MXN</Text>
                </View>
                <View style={styles.speedBlock}>
                  <Text style={styles.heroSpeed}>4</Text>
                  <Text style={styles.microLabel}>min</Text>
                </View>
              </View>

              <OpticalGlassButton
                label="Generar Pase QR Ed25519"
                variant="primary"
                onPress={() => setNotice('Pase QR dinámico listo para abordar')}
              />
            </OpticalGlassCard>
          )}
        </SafeAreaView>

        <QrCameraScannerModal
          visible={qrModalOpen}
          onClose={() => setQrModalOpen(false)}
          onDetectedQr={(qr) => {
            void handleQrDetected(qr);
          }}
        />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingCanvas: {
    flex: 1,
    backgroundColor: MOBILE_OPTICAL_GLASS.canvasBg,
  },
  root: {
    flex: 1,
    backgroundColor: MOBILE_OPTICAL_GLASS.canvasBg,
  },
  overlayShell: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 12,
  },
  topCapsule: {
    width: '100%',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emblem: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: MOBILE_OPTICAL_GLASS.accentEmerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemText: {
    color: '#FFFFFF',
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 13,
  },
  brandTitle: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 13.5,
  },
  brandSub: {
    color: MOBILE_OPTICAL_GLASS.inkSecondary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 11,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    gap: 6,
  },
  pillToggle: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.subtleBorder,
    backgroundColor: MOBILE_OPTICAL_GLASS.nestedOverlayBg,
  },
  pillActive: {
    backgroundColor: 'rgba(20, 184, 154, 0.34)',
    borderColor: MOBILE_OPTICAL_GLASS.activeCyanBorder,
  },
  pillText: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 11.5,
  },
  noticeText: {
    color: MOBILE_OPTICAL_GLASS.accentCyan,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 12,
  },
  bottomCard: {
    width: '100%',
  },
  hudHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  routeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  routeBadgeText: {
    color: '#FFFFFF',
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 12,
  },
  samplingBadge: {
    color: MOBILE_OPTICAL_GLASS.accentCyan,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 11,
  },
  hudHeroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  flex: {
    flex: 1,
  },
  microLabel: {
    color: MOBILE_OPTICAL_GLASS.inkTertiary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 10.5,
  },
  nextStopTitle: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.sansBold,
    fontSize: 16,
  },
  etaText: {
    color: MOBILE_OPTICAL_GLASS.accentCyan,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.mono,
    fontSize: 12,
    marginTop: 2,
  },
  speedBlock: {
    alignItems: 'flex-end',
  },
  heroSpeed: {
    color: MOBILE_OPTICAL_GLASS.inkPrimary,
    fontFamily: MOBILE_OPTICAL_GLASS.fonts.display,
    fontSize: 52,
    lineHeight: 54,
  },
  buttonGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  corridorPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  corridorChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: MOBILE_OPTICAL_GLASS.subtleBorder,
    backgroundColor: MOBILE_OPTICAL_GLASS.nestedOverlayBg,
  },
});
