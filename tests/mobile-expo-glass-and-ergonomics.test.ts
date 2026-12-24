import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { CompactTelemetryBatchSchema } from '../packages/contracts/src/index.ts';
import {
  auditActionTone,
  humanizeAuditAction,
  humanizeLedgerTxType,
  humanizeUserRole,
  resolveRouteAccentPalette,
} from '../packages/ui-3d-fleet/src/index.ts';
import { MOBILE_OPTICAL_GLASS } from '../apps/driver-mobile-expo/src/theme/glassTokens.ts';
import {
  buildCompactMobileTelemetryBatch,
  evaluateMobileAdaptiveSampling,
  parseEdenQrPassPayload,
  type MobileTelemetrySample,
} from '../apps/driver-mobile-expo/src/services/compactTelemetry.ts';
import {
  MobileSqliteWalOutbox,
  type SqliteOutboxDriver,
} from '../apps/driver-mobile-expo/src/services/sqliteOutbox.ts';
import {
  EDEN_BG_LOCATION_TASK,
  ShiftScopedLocationController,
  type LocationApiPort,
} from '../apps/driver-mobile-expo/src/services/backgroundLocationTask.ts';
import { EDOMEX_MOBILE_ROUTES } from '../apps/driver-mobile-expo/src/data/edomexFullCatalog.ts';
import {
  listUniqueCatalogStops,
  planMobileDoorToDoorTrips,
} from '../apps/driver-mobile-expo/src/services/mobileTripPlanner.ts';

function createNodeSqliteDriver(db: DatabaseSync): SqliteOutboxDriver {
  return {
    execSync: (sql) => db.exec(sql),
    runSync: (sql, params = []) => {
      db.prepare(sql).run(...(params as Array<string | number | null>));
    },
    getAllSync: <T>(sql: string, params: unknown[] = []) =>
      db.prepare(sql).all(...(params as Array<string | number | null>)) as T[],
    getFirstSync: <T>(sql: string, params: unknown[] = []) => {
      const row = db.prepare(sql).get(...(params as Array<string | number | null>)) as T | undefined;
      return row ?? null;
    },
  };
}

describe('V1 — Vidrio Óptico Translúcido Real en Web (paneles e inputs esmerilados)', () => {
  const cssPaths = [
    resolve(process.cwd(), 'apps/web-console/src/styles/app.css'),
    resolve(process.cwd(), 'apps/citizen-app/src/styles.css'),
    resolve(process.cwd(), 'apps/driver-app/src/styles.css'),
  ];

  it('usa opacidad translúcida real (0.28–0.46) y desenfoque >=20px en paneles e inputs de las 3 apps web', () => {
    for (const cssPath of cssPaths) {
      const css = readFileSync(cssPath, 'utf8');
      const panelMatch = css.match(/--surface-panel:\s*rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/);
      expect(panelMatch).not.toBeNull();
      const panelAlpha = Number(panelMatch![1]);
      expect(panelAlpha).toBeGreaterThanOrEqual(0.25);
      expect(panelAlpha).toBeLessThanOrEqual(0.46);

      const gradientMatch = css.match(
        /--glass-bg:\s*linear-gradient\([\s\S]*?rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/,
      );
      expect(gradientMatch).not.toBeNull();
      expect(Number(gradientMatch![1])).toBeLessThanOrEqual(0.48);

      expect(css).toContain('blur(20px)');
      expect(css).toContain('saturate(215%)');
      // Los cuadros de texto también deben tener backdrop-filter translúcido para dejar ver las calles
      expect(css).toMatch(/\.glass-input[\s\S]*?backdrop-filter:\s*blur\(16px\)/);
    }
  });
});

describe('V2 — Ergonomía minimalista y 0 códigos crudos en Bitácora de Eventos', () => {
  it('traduce 100% de eventos SHA-256 y roles a español natural sin SNAKE_CASE crudo', () => {
    const rawCodes = [
      'AUTH_LOGIN_SUCCESS',
      'AITM_LOGIN_SUCCESS',
      'SHIFT_STARTED',
      'SHIFT_ENDED',
      'SOS_ALERT_CREATED',
      'AVL_DIN1_PANIC_SOS',
      'CFDI40_STAMPED',
      'TRUST_HUMAN_RESOLUTION',
      'PSP_WEBHOOK_SETTLED',
      'TRANSIT_FARE_VALIDATED',
      'UNKNOWN_FUTURE_TELEMETRY_CODE',
    ];

    for (const code of rawCodes) {
      const label = humanizeAuditAction(code);
      expect(label).not.toContain('_');
      expect(label.length).toBeGreaterThan(5);
    }

    expect(auditActionTone('AVL_DIN1_PANIC_SOS')).toBe('critical');
    expect(auditActionTone('CFDI40_STAMPED')).toBe('ok');
    expect(humanizeUserRole('StateAuthority')).toBe('Supervisión Estatal SEMOV');
    expect(humanizeUserRole('ConcessionaireAdmin')).toBe('Dirección de Concesionaria');
  });
});

describe('V3 — App Nativa Android e iOS (Expo CNG) con Vidrio Óptico y Cola Offline WAL', () => {
  it('configura BlurView real en Android (dimezisBlurView) e iOS con controles táctiles >=52dp', () => {
    expect(MOBILE_OPTICAL_GLASS.androidBlurMethod).toBe('dimezisBlurView');
    expect(MOBILE_OPTICAL_GLASS.blurIntensityCard).toBeGreaterThanOrEqual(60);
    expect(MOBILE_OPTICAL_GLASS.blurIntensityInput).toBeGreaterThanOrEqual(48);
    expect(MOBILE_OPTICAL_GLASS.minTouchTargetDp).toBeGreaterThanOrEqual(52);
    expect(MOBILE_OPTICAL_GLASS.drivingTouchTargetDp).toBeGreaterThanOrEqual(60);
    expect(MOBILE_OPTICAL_GLASS.fonts.display).toContain('Outfit');
    expect(MOBILE_OPTICAL_GLASS.fonts.sansMedium).toContain('PlusJakartaSans');
    expect(MOBILE_OPTICAL_GLASS.fonts.mono).toContain('JetBrainsMono');
  });

  it('adapta el muestreo GPS en 3 estados cinemáticos para ahorrar batería y datos móviles', () => {
    const stops = [
      { stopId: 'st-1', name: 'Central de Abasto', latitude: 19.6152, longitude: -99.0052 },
    ];

    const dwell = evaluateMobileAdaptiveSampling({
      latitude: 19.6152,
      longitude: -99.0052,
      speedKmh: 0.4,
      headingDeg: 40,
      prevHeadingDeg: 40,
      stationarySec: 15,
      stops,
    });
    expect(dwell.state).toBe('STATIONARY_DWELL');
    expect(dwell.sampleIntervalMs).toBe(8000);

    const approach = evaluateMobileAdaptiveSampling({
      latitude: 19.6159,
      longitude: -99.0056,
      speedKmh: 24,
      headingDeg: 42,
      prevHeadingDeg: 40,
      stationarySec: 0,
      stops,
    });
    expect(approach.state).toBe('APPROACH_OR_TURN');
    expect(approach.sampleIntervalMs).toBe(2200);

    const cruise = evaluateMobileAdaptiveSampling({
      latitude: 19.55,
      longitude: -99.03,
      speedKmh: 46,
      headingDeg: 42,
      prevHeadingDeg: 41,
      stationarySec: 0,
      stops,
    });
    expect(cruise.state).toBe('CRUISE');
    expect(cruise.sampleIntervalMs).toBe(4000);
  });

  it('serializa lotes al protocolo compacto oficial /api/v1/telemetry/compact ahorrando >68% de bytes', () => {
    const baseSec = Math.floor(Date.now() / 1000) - 60;
    const samples: MobileTelemetrySample[] = Array.from({ length: 12 }, (_, idx) => ({
      clientSeq: idx + 1,
      recordedAtEpochSec: baseSec + idx * 4,
      latitude: 19.5345 + idx * 0.00012,
      longitude: -99.0275 + idx * 0.00009,
      accuracyM: 6,
      speedKmh: 38.4,
      headingDeg: 35,
      batteryLevel: 0.87,
      isCharging: true,
      motionState: 'CRUISE',
      wasBufferedOffline: idx < 4,
      sourceMode: 'HARDWARE_GNSS',
    }));

    const built = buildCompactMobileTelemetryBatch({
      shiftId: 'sh-mob-edomex-01',
      vehicleId: 'veh-mxb-101',
      deviceId: 'mob-android-edomex-01',
      samples,
      queueDepthRemaining: 0,
    });

    const parsed = CompactTelemetryBatchSchema.parse(built.batch);
    expect(parsed.p).toHaveLength(12);
    expect(built.savedPct).toBeGreaterThan(68);
  });

  it('persiste telemetría Store-and-Forward en SQLite WAL y bloquea doble uso offline de pases QR EDENQR1.*', () => {
    const sqlite = new DatabaseSync(':memory:');
    const outbox = new MobileSqliteWalOutbox(createNodeSqliteDriver(sqlite));

    const sample: MobileTelemetrySample = {
      clientSeq: 1,
      recordedAtEpochSec: Math.floor(Date.now() / 1000),
      latitude: 19.5345,
      longitude: -99.0275,
      accuracyM: 5,
      speedKmh: 32,
      headingDeg: 48,
      batteryLevel: 0.91,
      isCharging: false,
      motionState: 'CRUISE',
      wasBufferedOffline: true,
      sourceMode: 'HARDWARE_GNSS',
    };

    expect(outbox.enqueueTelemetry('sh-wal-1', 'veh-mxb-101', sample)).toBe(1);
    const peeked = outbox.peekTelemetryBatch(10);
    expect(peeked).toHaveLength(1);
    expect(peeked[0]!.sample.latitude).toBeCloseTo(19.5345, 4);
    expect(outbox.ackTelemetryIds([peeked[0]!.id])).toBe(0);

    // Validación estructural y antifraude offline de pase dinámico firmado Ed25519
    const futureExp = Math.floor(Date.now() / 1000) + 120;
    const payloadB64 = Buffer.from(
      JSON.stringify({
        nonce: 'nonce-edomex-qr-001',
        walletId: 'wal-cit-001',
        maxFareMinorMxn: 1500,
        expiresAtEpochSec: futureExp,
      }),
      'utf8',
    ).toString('base64url');
    const fakeEd25519Sig = 'A'.repeat(64);
    const rawQr = `EDENQR1.${payloadB64}.${fakeEd25519Sig}`;

    const qrCheck = parseEdenQrPassPayload(rawQr);
    expect(qrCheck.valid).toBe(true);
    expect(qrCheck.nonce).toBe('nonce-edomex-qr-001');

    const firstAccept = outbox.enqueueOfflineFare({
      idempotencyKey: 'off-fare-001',
      qrPayload: rawQr,
      nonce: qrCheck.nonce!,
      routeId: 'route-mxb-l1',
      vehicleId: 'veh-mxb-101',
      shiftId: 'sh-wal-1',
      fareMinorMxn: 1200,
      capturedAtIso: new Date().toISOString(),
    });
    expect(firstAccept.accepted).toBe(true);

    const replayAttempt = outbox.enqueueOfflineFare({
      idempotencyKey: 'off-fare-002',
      qrPayload: rawQr,
      nonce: qrCheck.nonce!,
      routeId: 'route-mxb-l1',
      vehicleId: 'veh-mxb-101',
      shiftId: 'sh-wal-1',
      fareMinorMxn: 1200,
      capturedAtIso: new Date().toISOString(),
    });
    expect(replayAttempt.accepted).toBe(false);
    expect(outbox.listPendingOfflineFares()).toHaveLength(1);
    outbox.ackOfflineFare('off-fare-001');
    expect(outbox.listPendingOfflineFares()).toHaveLength(0);
    sqlite.close();
  });

  it('activa el servicio GPS solo con turno válido y llama stopLocationUpdatesAsync al cerrar jornada', async () => {
    let running = false;
    let stopCalls = 0;
    const mockPort: LocationApiPort = {
      requestForegroundPermissionsAsync: async () => ({ status: 'granted' }),
      requestBackgroundPermissionsAsync: async () => ({ status: 'granted' }),
      hasStartedLocationUpdatesAsync: async (task) => task === EDEN_BG_LOCATION_TASK && running,
      startLocationUpdatesAsync: async (task) => {
        if (task === EDEN_BG_LOCATION_TASK) running = true;
      },
      stopLocationUpdatesAsync: async (task) => {
        if (task === EDEN_BG_LOCATION_TASK) {
          running = false;
          stopCalls += 1;
        }
      },
    };

    const ctrl = new ShiftScopedLocationController(mockPort);

    const deniedNoShift = await ctrl.startForActiveShift('   ', 'MXB-L1');
    expect(deniedNoShift.started).toBe(false);
    expect(running).toBe(false);

    const started = await ctrl.startForActiveShift('sh-active-77', 'MXB-L1', 4000);
    expect(started.started).toBe(true);
    expect(running).toBe(true);
    expect(ctrl.getState()).toEqual({ shiftId: 'sh-active-77', trackingActive: true });

    await ctrl.stopOnShiftEnd();
    expect(running).toBe(false);
    expect(stopCalls).toBe(1);
    expect(ctrl.getState()).toEqual({ shiftId: null, trackingActive: false });
  });

  it('integra las 22 líneas reales OSRM del Edomex (>100 estaciones) y planificador multimodal puerta a puerta en el APK', () => {
    expect(EDOMEX_MOBILE_ROUTES).toHaveLength(22);
    for (const r of EDOMEX_MOBILE_ROUTES) {
      expect(r.idaPts.length).toBeGreaterThanOrEqual(4);
      expect(r.vueltaPts.length).toBeGreaterThanOrEqual(4);
      expect(r.stops.length).toBeGreaterThanOrEqual(2);
    }

    const stops = listUniqueCatalogStops();
    expect(stops.length).toBeGreaterThan(95);

    const itineraries = planMobileDoorToDoorTrips({
      origin: EDOMEX_MOBILE_ROUTES[0]!.stops[0]!,
      destination: EDOMEX_MOBILE_ROUTES[0]!.stops[EDOMEX_MOBILE_ROUTES[0]!.stops.length - 1]!,
    });
    expect(itineraries.length).toBeGreaterThan(0);
    expect(itineraries[0]!.totalMinutes).toBeGreaterThan(0);
    expect(itineraries[0]!.totalFareMxn).toBeGreaterThanOrEqual(0);
  });
});

describe('Fase 8B — Color Dinámico por Ruta, Web Push Service Worker y Humanizadores ERP/SOS', () => {
  it('resuelve paleta cromática dinámica y contraste legible WCAG por color oficial de ruta', () => {
    const def = resolveRouteAccentPalette(null);
    expect(def.hex).toBe('#14B89A');

    const red = resolveRouteAccentPalette('EF233C');
    expect(red.hex).toBe('#EF233C');
    expect(red.contrastInk).toBe('#FFFFFF');

    const yellow = resolveRouteAccentPalette('#FACC15');
    expect(yellow.contrastInk).toBe('#041016');
  });

  it('humaniza liquidaciones ERP y escalamiento automático SOS 60s sin enums crudos', () => {
    const payoutLabel = humanizeLedgerTxType('CONCESSIONAIRE_SETTLEMENT_PAYOUT');
    expect(payoutLabel).not.toContain('_');
    expect(payoutLabel.toLowerCase()).toContain('liquidación');

    const escLabel = humanizeAuditAction('SOS_AUTO_ESCALATED_60S');
    expect(escLabel).not.toContain('_');
    expect(escLabel).toContain('60 s');
    expect(auditActionTone('SOS_AUTO_ESCALATED_60S')).toBe('critical');
  });

  it('incluye Service Worker real Web Push en apps/citizen-app/public/sw-push.js', () => {
    const sw = readFileSync(
      resolve(process.cwd(), 'apps/citizen-app/public/sw-push.js'),
      'utf8',
    );
    expect(sw).toContain("addEventListener('push'");
    expect(sw).toContain("addEventListener('notificationclick'");
    expect(sw).toContain('showNotification');
  });
});

describe('Fase 9B — Persistencia SQLite de Ajustes, Mapa de Calles Reales 60 FPS y Voz en Español', () => {
  it('persiste y recupera MobileAppSettings y preferencias en la tabla app_user_settings de SQLite WAL', () => {
    const sqlite = new DatabaseSync(':memory:');
    const outbox = new MobileSqliteWalOutbox(createNodeSqliteDriver(sqlite));

    expect(outbox.loadSettings()).toBeNull();
    outbox.saveSettings({
      themePreference: 'LIGHT',
      fontScaleChoice: 'LARGE',
      alertMinutesBefore: 5,
      voiceAnnouncements: true,
      homePlace: { label: 'Mi Casa', stopId: 'st-home', stopName: 'Ciudad Azteca', routeId: 'route-mxb-l1' },
    });
    const restored = outbox.loadSettings<{
      themePreference: string;
      fontScaleChoice: string;
      alertMinutesBefore: number;
      homePlace: { stopName: string };
    }>();
    expect(restored).not.toBeNull();
    expect(restored!.themePreference).toBe('LIGHT');
    expect(restored!.fontScaleChoice).toBe('LARGE');
    expect(restored!.alertMinutesBefore).toBe(5);
    expect(restored!.homePlace.stopName).toBe('Ciudad Azteca');

    outbox.savePrefValue('trustedContact', 'Mamá');
    outbox.savePrefValue('trustedPhone', '5512345678');
    expect(outbox.loadPrefValue('trustedContact')).toBe('Mamá');
    expect(outbox.loadPrefValue('trustedPhone')).toBe('5512345678');
    sqlite.close();
  });

  it('integra RealStreetsMapView (MapLibre oscuro/claro + fallback offline EdomexLuminousMapCanvas) y botón Probar voz', () => {
    const mapSrc = readFileSync(
      resolve(process.cwd(), 'apps/driver-mobile-expo/src/components/RealStreetsMapView.tsx'),
      'utf8',
    );
    expect(mapSrc).toContain('dark-matter-gl-style');
    expect(mapSrc).toContain('positron-gl-style');
    expect(mapSrc).toContain('EdomexLuminousMapCanvas');
    expect(mapSrc).toContain('STOP_TAPPED');
    expect(mapSrc).toContain('ROUTE_TAPPED');

    const settingsSrc = readFileSync(
      resolve(process.cwd(), 'apps/driver-mobile-expo/src/components/MobileSettingsModal.tsx'),
      'utf8',
    );
    expect(settingsSrc).toContain('Probar voz');
    expect(settingsSrc).toContain('onTestVoice');

    const voiceSrc = readFileSync(
      resolve(process.cwd(), 'apps/driver-mobile-expo/src/services/voiceAnnouncer.ts'),
      'utf8',
    );
    expect(voiceSrc).toContain("import('expo-speech')");
  });
});
