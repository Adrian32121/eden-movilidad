import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { samplePointAlongPolyline } from '@eden/geo-engine';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MOBILE_SETTINGS,
  resolveEffectiveThemeMode,
  resolveFontMultiplier,
  resolveMobileGlassSurface,
} from '../apps/driver-mobile-expo/src/theme/glassTokens.ts';
import { buildServer } from '../services/mobility-api/src/app.ts';

describe('Fase 9A — Readiness Cloud, Push Móvil Nativo, Drenado QR Batch Offline -> ERP y Ergonomía Cero Jerga', () => {
  let app: FastifyInstance;

  const loginAs = async (username: string, password: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password, deviceId: 'vitest-fase9a' },
    });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      accessToken: string;
      user: { id: string; role: string; organizationId: string | null };
    };
  };

  beforeAll(async () => {
    const built = await buildServer({
      dbPath: ':memory:',
      enableCorridorTicker: false,
      enableSosWatchdogTimer: true,
      sosEscalationThresholdMs: 60_000,
      logger: false,
    });
    app = built.app;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. verifica readiness integral en GET /api/v1/health/ready (SQLite/PostGIS, Redis/Mem, Ed25519/VAPID y Watchdog SOS 60s)', async () => {
    const readyRes = await app.inject({
      method: 'GET',
      url: '/api/v1/health/ready',
    });
    expect(readyRes.statusCode).toBe(200);
    const body = readyRes.json();
    expect(body.status).toBe('ready');
    expect(body.checks.database.healthy).toBe(true);
    expect(body.checks.database.routesCount).toBeGreaterThanOrEqual(22);
    expect(body.checks.redisPubSub.healthy).toBe(true);
    expect(body.checks.cryptoEd25519AndVapid.healthy).toBe(true);
    expect(body.checks.cryptoEd25519AndVapid.ed25519QrVerificationOk).toBe(true);
    expect(body.checks.cryptoEd25519AndVapid.vapidPublicKeyBytes).toBe(65);
    expect(body.checks.sosWatchdog60s.healthy).toBe(true);
    expect(body.checks.sosWatchdog60s.active).toBe(true);
    expect(body.checks.sosWatchdog60s.escalationThresholdMs).toBe(60_000);

    const bootRes = await app.inject({
      method: 'GET',
      url: '/api/v1/mobile/bootstrap-config',
      headers: { Origin: 'exp://192.168.1.50:8081' },
    });
    expect(bootRes.statusCode).toBe(200);
    expect(bootRes.json().mobilePushRegisterEndpoint).toBe('/api/v1/notifications/mobile/register');
    expect(bootRes.json().offlineFareBatchEndpoint).toBe('/api/v1/payments/validate/batch');
    expect(bootRes.json().readinessEndpoint).toBe('/api/v1/health/ready');
  });

  it('2. registra token Push móvil nativo (Expo/FCM/APNs), emite alerta <= 3 min y suprime Push durante SOS activo', async () => {
    const driver = await loginAs('operador.toluca', 'Operador2026!');
    const c5 = await loginAs('monitoreo.c5', 'Monitoreo2026!');

    const routesRes = await app.inject({ method: 'GET', url: '/api/v1/routes' });
    const tolRoute = (
      routesRes.json().routes as Array<{
        id: string;
        variants: Array<{
          id: string;
          totalLengthM: number;
          coordinates: [number, number][];
          stops: Array<{
            stopId: string;
            distanceAlongRouteM: number;
          }>;
        }>;
      }>
    ).find((r) => r.id === 'route-tol-01')!;
    const variant = tolRoute.variants[0]!;
    const stopA = variant.stops[1]!;
    const stopB = variant.stops[2]!;

    // Registrar celular Expo para stopA
    const regA = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/mobile/register',
      payload: {
        deviceId: 'apk-android-toluca-01',
        platform: 'EXPO',
        pushToken: 'ExponentPushToken[edenApkToluca2026A]',
        routeId: tolRoute.id,
        stopId: stopA.stopId,
        thresholdMinutes: 3,
        voiceAlertsEnabled: true,
      },
    });
    expect(regA.statusCode).toBe(201);
    const regIdA = regA.json().registration.id as string;

    // Registrar segundo celular FCM para stopB (probar supresión durante SOS)
    const regB = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/mobile/register',
      payload: {
        deviceId: 'apk-android-toluca-02',
        platform: 'FCM',
        pushToken: 'fcm_token_edomex_2026_device_b_verified',
        routeId: tolRoute.id,
        stopId: stopB.stopId,
        thresholdMinutes: 3,
      },
    });
    expect(regB.statusCode).toBe(201);

    const startShift = await app.inject({
      method: 'POST',
      url: '/api/v1/shifts/start',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        vehicleId: 'veh-tol-247',
        routeId: tolRoute.id,
        routeVariantId: variant.id,
        deviceId: 'cabin-mobile-push-test',
      },
    });
    expect(startShift.statusCode).toBe(201);
    const shiftId = startShift.json().shift.id as string;

    // Colocar unidad ~500m antes de stopA (ETA <= 3 min) -> SÍ debe disparar MOBILE_PUSH_NATIVE
    const sampleA = samplePointAlongPolyline(
      variant.coordinates,
      Math.max(40, stopA.distanceAlongRouteM - 500) / Math.max(1, variant.totalLengthM),
    );
    await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/batch',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        idempotencyKey: 'mob-push-batch-normal-01',
        shiftId,
        vehicleId: 'veh-tol-247',
        device: { deviceId: 'cabin-mobile-push-test', platform: 'ANDROID' },
        points: [
          {
            clientSeq: 1,
            pointId: 'pt-mob-push-1',
            deviceTimestamp: new Date().toISOString(),
            latitude: sampleA.latitude,
            longitude: sampleA.longitude,
            speedKmh: 36,
            headingDeg: 90,
          },
        ],
      },
    });
    await new Promise((r) => setTimeout(r, 40));

    const outboxBeforeSos = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/notifications/outbox',
        headers: { Authorization: `Bearer ${c5.accessToken}` },
      })
    ).json().outbox as Array<{
      channel: string;
      recipientRef: string;
      metadata: { registrationId?: string; stopId?: string; voiceAlertsEnabled?: boolean };
    }>;

    const hitA = outboxBeforeSos.find(
      (m) => m.channel === 'MOBILE_PUSH_NATIVE' && m.metadata.registrationId === regIdA,
    );
    expect(hitA).toBeDefined();
    expect(hitA!.metadata.voiceAlertsEnabled).toBe(true);

    // Activar SOS en veh-tol-247 y avanzar hacia stopB -> JAMÁS debe emitir Push durante SOS (Invariante 2)
    const sosRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sos/alerts',
      payload: {
        originRole: 'DRIVER',
        category: 'DISCRETE_CABIN_PANIC',
        silentDiscrete: true,
        routeId: tolRoute.id,
        vehicleId: 'veh-tol-247',
        shiftId,
      },
    });
    expect(sosRes.statusCode).toBe(201);
    const sosId = sosRes.json().sos.id as string;

    const sampleB = samplePointAlongPolyline(
      variant.coordinates,
      Math.max(40, stopB.distanceAlongRouteM - 450) / Math.max(1, variant.totalLengthM),
    );
    await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/batch',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        idempotencyKey: 'mob-push-batch-during-sos-02',
        shiftId,
        vehicleId: 'veh-tol-247',
        device: { deviceId: 'cabin-mobile-push-test', platform: 'ANDROID' },
        points: [
          {
            clientSeq: 2,
            pointId: 'pt-mob-push-2',
            deviceTimestamp: new Date().toISOString(),
            latitude: sampleB.latitude,
            longitude: sampleB.longitude,
            speedKmh: 36,
            headingDeg: 90,
          },
        ],
      },
    });
    await new Promise((r) => setTimeout(r, 40));

    const outboxDuringSos = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/notifications/outbox',
        headers: { Authorization: `Bearer ${c5.accessToken}` },
      })
    ).json().outbox as Array<{ channel: string; metadata: { stopId?: string } }>;
    expect(
      outboxDuringSos.some(
        (m) => m.channel === 'MOBILE_PUSH_NATIVE' && m.metadata.stopId === stopB.stopId,
      ),
    ).toBe(false);

    // Cerrar SOS y desactivar registro
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/sos/alerts/${sosId}`,
      headers: { Authorization: `Bearer ${c5.accessToken}` },
      payload: { status: 'RESOLVED', resolutionNotes: 'Prueba concluida.' },
    });

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/notifications/mobile/register/${regIdA}`,
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json().removed).toBe(true);
  });

  it('3. drena cobros QR offline en lote (Ed25519 + anti-replay + idempotencia), alimenta Liquidaciones ERP y bloquea 403 a MunicipalAuthority', async () => {
    const mun = await loginAs('toluca.movilidad', 'Toluca2026!');
    const erp = await loginAs('xinantecatl.despacho', 'Xinantecatl2026!');
    const driver = await loginAs('operador.toluca', 'Operador2026!');

    // Recargar billetera y emitir 2 pases QR firmados con Ed25519
    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/wallet/topup',
      payload: {
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 20_000,
        pspToken: 'tok_fase9a_batch_wallet',
        idempotencyKey: 'fase9a-topup-batch-01',
      },
    });

    const pass1 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/payments/qr/issue',
        payload: { walletId: 'wallet-citizen-demo', maxFareMinorMxn: 2000, offlineAllowed: true },
      })
    ).json().pass.qrPayload as string;

    const pass2 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/payments/qr/issue',
        payload: { walletId: 'wallet-citizen-demo', maxFareMinorMxn: 2000, offlineAllowed: true },
      })
    ).json().pass.qrPayload as string;

    // INVARIANTE 1: MunicipalAuthority recibe 403 estricto al intentar enviar lotes de recaudación
    const forbiddenMun = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/validate/batch',
      headers: { Authorization: `Bearer ${mun.accessToken}` },
      payload: {
        batchIdempotencyKey: 'mun-illegal-batch',
        deviceId: 'mun-dev',
        vehicleId: 'veh-tol-247',
        items: [
          {
            idempotencyKey: 'mun-item-1',
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: pass1,
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
          },
        ],
      },
    });
    expect(forbiddenMun.statusCode).toBe(403);

    // Capturar preview financiero ERP antes del drenado offline
    const previewBefore = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/erp/settlements/preview',
        headers: { Authorization: `Bearer ${erp.accessToken}` },
      })
    ).json().preview as { grossFaresMinorMxn: number; qrTripsCount: number };

    // Drenar lote mixto desde cabina:
    // - item 1: pass1 válido ($12.00) -> SETTLED
    // - item 2: pass2 válido ($12.00) -> SETTLED
    // - item 3: pass1 repetido con otra idempotencyKey -> REJECTED_REPLAY_NONCE
    // - item 4: QR alterado (firma Ed25519 inválida) -> REJECTED_INVALID_SIGNATURE
    const batchRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/validate/batch',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        batchIdempotencyKey: 'apk-wal-drain-batch-01',
        deviceId: 'apk-cabin-xin-247',
        vehicleId: 'veh-tol-247',
        items: [
          {
            idempotencyKey: 'wal-fare-tol-001',
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: pass1,
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
            capturedAtIso: new Date().toISOString(),
            validatedOffline: true,
          },
          {
            idempotencyKey: 'wal-fare-tol-002',
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: pass2,
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
            capturedAtIso: new Date().toISOString(),
            validatedOffline: true,
          },
          {
            idempotencyKey: 'wal-fare-tol-replay-003',
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: pass1,
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
            capturedAtIso: new Date().toISOString(),
            validatedOffline: true,
          },
          {
            idempotencyKey: 'wal-fare-tol-forged-004',
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: 'EDENQR1.eyJ2IjoxfQ.forgedSignature000',
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
            capturedAtIso: new Date().toISOString(),
            validatedOffline: true,
          },
        ],
      },
    });
    expect(batchRes.statusCode).toBe(200);
    const batchBody = batchRes.json();
    expect(batchBody.summary.settledCount).toBe(2);
    expect(batchBody.summary.rejectedReplayCount).toBe(1);
    expect(batchBody.summary.rejectedSignatureCount).toBe(1);
    expect(batchBody.summary.settledGrossMinorMxn).toBe(2400);

    // Reintento de red con la misma idempotencyKey -> DUPLICATE_IDEMPOTENT sin doble cobro
    const retryRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/validate/batch',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        batchIdempotencyKey: 'apk-wal-drain-batch-01-retry',
        deviceId: 'apk-cabin-xin-247',
        vehicleId: 'veh-tol-247',
        items: [
          {
            idempotencyKey: 'wal-fare-tol-001',
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: pass1,
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
          },
        ],
      },
    });
    expect(retryRes.statusCode).toBe(200);
    expect(retryRes.json().summary.duplicateIdempotentCount).toBe(1);
    expect(retryRes.json().summary.settledCount).toBe(0);

    // Verificar que los +$24.00 MXN alimentaron automáticamente las Liquidaciones ERP con partida doble exacta
    const previewAfter = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/erp/settlements/preview',
        headers: { Authorization: `Bearer ${erp.accessToken}` },
      })
    ).json().preview as {
      grossFaresMinorMxn: number;
      qrTripsCount: number;
      doubleEntryBalanced: boolean;
    };
    expect(previewAfter.grossFaresMinorMxn - previewBefore.grossFaresMinorMxn).toBe(2400);
    expect(previewAfter.qrTripsCount - previewBefore.qrTripsCount).toBe(2);
    expect(previewAfter.doubleEntryBalanced).toBe(true);
  });

  it('4. garantiza Modo Claro/Oscuro cristalino, escalas de letra accesibles, gestos de mapa sin recrear PanResponder y cero jerga técnica en el APK', () => {
    const darkSurface = resolveMobileGlassSurface('DARK');
    const lightSurface = resolveMobileGlassSurface('LIGHT');
    expect(darkSurface.isLight).toBe(false);
    expect(darkSurface.blurTint).toBe('dark');
    expect(lightSurface.isLight).toBe(true);
    expect(lightSurface.blurTint).toBe('light');
    expect(resolveEffectiveThemeMode('LIGHT')).toBe('LIGHT');
    expect(resolveEffectiveThemeMode('DARK')).toBe('DARK');
    expect(resolveFontMultiplier('NORMAL')).toBe(1);
    expect(resolveFontMultiplier('LARGE')).toBeGreaterThan(1.1);
    expect(resolveFontMultiplier('XL')).toBeGreaterThan(1.2);
    expect(DEFAULT_MOBILE_SETTINGS.alertMinutesBefore).toBe(3);

    // Verificar que EdomexLuminousMapCanvas mantiene PanResponder estable en useRef y soporta pinch 2 dedos
    const mapSrc = readFileSync(
      resolve(process.cwd(), 'apps/driver-mobile-expo/src/components/EdomexLuminousMapCanvas.tsx'),
      'utf8',
    );
    expect(mapSrc).toContain('useRef(\n    PanResponder.create(');
    expect(mapSrc).toContain('getTouchDistance');

    // Verificar que la UI móvil eliminó jerga técnica cruda frente al pasajero/operador
    const mobileAppSrc = readFileSync(
      resolve(process.cwd(), 'apps/driver-mobile-expo/src/App.tsx'),
      'utf8',
    );
    expect(mobileAppSrc).not.toContain('SQLite WAL');
    expect(mobileAppSrc).not.toContain('Nodo de transbordo');
    expect(mobileAppSrc).not.toContain('tokenizada PSP');
    expect(mobileAppSrc).not.toContain('Pase dinámico Ed25519');
    expect(mobileAppSrc).not.toContain('Enviar OTP');
  });
});
