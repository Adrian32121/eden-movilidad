import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../services/mobility-api/src/app.ts';
import type { EdenDatabase } from '../services/mobility-api/src/db.ts';
import type { TelemetryAndRealtimeEngine } from '../services/mobility-api/src/telemetry-hub.ts';

describe('Eden Movilidad — Integración API, Seguridad, Trust & Safety, Pagos y Alta Concurrencia', () => {
  let app: FastifyInstance;
  let db: EdenDatabase;
  let engine: TelemetryAndRealtimeEngine;

  const loginAs = async (username: string, password: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password, deviceId: 'vitest-suite' },
    });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; role: string; organizationId: string | null };
    };
  };

  beforeAll(async () => {
    const built = await buildServer({
      dbPath: ':memory:',
      enableCorridorTicker: false,
      logger: false,
    });
    app = built.app;
    db = built.db;
    engine = built.engine;
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('autentica con Ed25519, rota refresh tokens y revoca toda la familia al detectar reutilización', async () => {
    const first = await loginAs('semov.admin', 'EdenEdomex2026!');
    expect(first.accessToken.split('.')).toHaveLength(3);

    // Rotación legítima del primer refresh token
    const rotatedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: first.refreshToken },
    });
    expect(rotatedRes.statusCode).toBe(200);
    const second = rotatedRes.json() as { refreshToken: string };
    expect(second.refreshToken).not.toBe(first.refreshToken);

    // Intento de reutilizar el primer refresh token ya consumido -> revoca toda la familia
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: first.refreshToken },
    });
    expect(reuseRes.statusCode).toBe(401);
    expect(reuseRes.json().code).toBe('REFRESH_TOKEN_REUSE_DETECTED');

    // El segundo token de la misma familia ahora también quedó invalidado
    const revokedFamilyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: second.refreshToken },
    });
    expect(revokedFamilyRes.statusCode).toBe(401);
  });

  it('separa estrictamente permisos entre Concesionarios (RLS) y Gobierno Municipal (LGPDPPSO)', async () => {
    const xin = await loginAs('xinantecatl.despacho', 'Xinantecatl2026!');
    const mun = await loginAs('toluca.movilidad', 'Toluca2026!');

    // 1. Concesionario Xinantécatl solo ve unidades propias y no puede abrir turno en unidad Norponiente
    const xinVehiclesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(xinVehiclesRes.statusCode).toBe(200);
    const xinVehicles = xinVehiclesRes.json().vehicles as Array<{ organizationId: string }>;
    expect(xinVehicles.length).toBeGreaterThan(0);
    expect(xinVehicles.every((v) => v.organizationId === 'org-xinantecatl-toluca')).toBe(true);

    const crossTenantShift = await app.inject({
      method: 'POST',
      url: '/api/v1/shifts/start',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: {
        vehicleId: 'veh-per-812', // Pertenece a org-periferico-norponiente
        routeId: 'route-per-n1',
        routeVariantId: 'var-per-n1-ida',
        deviceId: 'test-cross-tenant',
      },
    });
    expect(crossTenantShift.statusCode).toBe(403);

    // 2. Gobierno Municipal de Toluca NO puede acceder a finanzas/taller ni padrón laboral privado
    for (const restrictedUrl of [
      '/api/v1/erp/maintenance',
      '/api/v1/erp/bi-summary',
      '/api/v1/operators',
      '/api/v1/erp/documents',
    ]) {
      const denied = await app.inject({
        method: 'GET',
        url: restrictedUrl,
        headers: { Authorization: `Bearer ${mun.accessToken}` },
      });
      expect(denied.statusCode).toBe(403);
    }

    // Pero SÍ accede a Inteligencia Urbana Municipal con transparencia metodológica obligatoria
    const intelRes = await app.inject({
      method: 'GET',
      url: '/api/v1/municipal/intelligence',
      headers: { Authorization: `Bearer ${mun.accessToken}` },
    });
    expect(intelRes.statusCode).toBe(200);
    const intel = intelRes.json();
    expect(intel.methodologyDisclosure.limitations).toContain('NO infieren aforo');

    const assistantCrimeQuery = await app.inject({
      method: 'POST',
      url: '/api/v1/municipal/assistant-query',
      headers: { Authorization: `Bearer ${mun.accessToken}` },
      payload: { question: '¿Cuántos asaltos y pasajeros hubo hoy según el GPS?' },
    });
    expect(assistantCrimeQuery.statusCode).toBe(200);
    expect(assistantCrimeQuery.json().answer).toContain('no infiere delitos ni conteo de pasajeros');
  });

  it('procesa SOS prioritario, oculta de inmediato la unidad del mapa público y prohíbe paro remoto', async () => {
    const driver = await loginAs('operador.toluca', 'Operador2026!');
    const c5 = await loginAs('monitoreo.c5', 'Monitoreo2026!');

    // Iniciar jornada y enviar punto GPS válido en Toluca
    const shiftRes = await app.inject({
      method: 'POST',
      url: '/api/v1/shifts/start',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        vehicleId: 'veh-tol-247',
        routeId: 'route-tol-01',
        routeVariantId: 'var-tol-01-ida',
        deviceId: 'cabin-xin-247',
      },
    });
    expect(shiftRes.statusCode).toBe(201);
    const shiftId = shiftRes.json().shift.id as string;

    await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/batch',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        idempotencyKey: 'batch-sos-visibility-1',
        shiftId,
        vehicleId: 'veh-tol-247',
        device: { deviceId: 'cabin-xin-247', platform: 'WEB_CABIN' },
        points: [
          {
            clientSeq: 1,
            pointId: 'pt-sos-vis-01',
            deviceTimestamp: new Date().toISOString(),
            latitude: 19.2826,
            longitude: -99.6557,
            speedKmh: 28,
            headingDeg: 90,
          },
        ],
      },
    });

    // Antes de SOS, la unidad aparece en la vista pública
    const pubBefore = await app.inject({ method: 'GET', url: '/api/v1/vehicles/live' });
    expect(
      (pubBefore.json().vehicles as Array<{ vehicleId: string }>).some(
        (v) => v.vehicleId === 'veh-tol-247',
      ),
    ).toBe(true);

    // Disparar SOS silencioso -> ingreso prioritario inmediato
    const sosRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sos/alerts',
      payload: {
        originRole: 'DRIVER',
        category: 'DISCRETE_CABIN_PANIC',
        silentDiscrete: true,
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        shiftId,
        latitude: 19.2826,
        longitude: -99.6557,
      },
    });
    expect(sosRes.statusCode).toBe(201);
    const sosId = sosRes.json().sos.id as string;

    // Ahora la unidad DEBE estar oculta en mapa público y GTFS-RT, pero visible para C5
    const pubAfter = await app.inject({ method: 'GET', url: '/api/v1/vehicles/live' });
    expect(
      (pubAfter.json().vehicles as Array<{ vehicleId: string }>).some(
        (v) => v.vehicleId === 'veh-tol-247',
      ),
    ).toBe(false);

    const gtfsAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/gtfs/edomex/realtime/vehicle-positions',
    });
    expect(
      (gtfsAfter.json().entity as Array<{ vehicle: { vehicle: { id: string } } }>).some(
        (e) => e.vehicle.vehicle.id === 'veh-tol-247',
      ),
    ).toBe(false);

    const c5View = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles/live',
      headers: { Authorization: `Bearer ${c5.accessToken}` },
    });
    expect(
      (c5View.json().vehicles as Array<{ vehicleId: string }>).some(
        (v) => v.vehicleId === 'veh-tol-247',
      ),
    ).toBe(true);

    // Prohibición estricta de inmovilización remota de vehículos
    const immobilizeAttempt = await app.inject({
      method: 'PATCH',
      url: `/api/v1/sos/alerts/${sosId}`,
      headers: { Authorization: `Bearer ${c5.accessToken}` },
      payload: { status: 'ACKNOWLEDGED', remoteImmobilizeVehicle: true },
    });
    expect(immobilizeAttempt.statusCode).toBe(403);
    expect(immobilizeAttempt.json().code).toBe('REMOTE_IMMOBILIZATION_PROHIBITED');

    // Resolver SOS restaura visibilidad normal
    const resolveSos = await app.inject({
      method: 'PATCH',
      url: `/api/v1/sos/alerts/${sosId}`,
      headers: { Authorization: `Bearer ${c5.accessToken}` },
      payload: { status: 'RESOLVED', note: 'Verificado sin novedad' },
    });
    expect(resolveSos.statusCode).toBe(200);
  });

  it('ejecuta flujo Trust & Safety de 6 estados con antifraude, anonimato y derecho de réplica', async () => {
    const driver = await loginAs('operador.toluca', 'Operador2026!');
    const c5 = await loginAs('monitoreo.c5', 'Monitoreo2026!');

    // Reporte 1 con huella y hash de evidencia
    const rep1 = await app.inject({
      method: 'POST',
      url: '/api/v1/trust/reports',
      payload: {
        category: 'STOP_SKIPPED',
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        description: 'La unidad no realizó parada en Terminal Toluca.',
        reporterFingerprint: 'fp-coordinated-device-99',
        evidenceHashSha256: 'sha256-same-photo-abc',
      },
    });
    expect(rep1.statusCode).toBe(201);
    expect(rep1.json().trustCase.independentWitnessWeight).toBe(1);
    expect(rep1.json().trustCase.automaticPenaltyApplied).toBe(false);

    // Reporte 2 coordinado desde el mismo dispositivo y con evidencia duplicada
    const rep2 = await app.inject({
      method: 'POST',
      url: '/api/v1/trust/reports',
      payload: {
        category: 'STOP_SKIPPED',
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        description: 'Reporte repetido masivo para perjudicar al operador.',
        reporterFingerprint: 'fp-coordinated-device-99',
        evidenceHashSha256: 'sha256-same-photo-abc',
      },
    });
    expect(rep2.statusCode).toBe(201);
    const tc2 = rep2.json().trustCase;
    expect(tc2.coordinatedClusterDetected).toBe(true);
    expect(tc2.duplicateEvidenceDetected).toBe(true);
    expect(tc2.independentWitnessWeight).toBe(0);
    expect(tc2.automaticPenaltyApplied).toBe(false);
    expect(tc2.reporterAnonymizedRef).toMatch(/^PAX-ANON-/);

    // El conductor presenta aclaración formal sin ver identidad del pasajero
    const clarRes = await app.inject({
      method: 'POST',
      url: `/api/v1/trust/cases/${tc2.id}/clarification`,
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        statement: 'La bahía estaba cerrada por obras viales municipales señalizadas.',
        isAppeal: true,
      },
    });
    expect(clarRes.statusCode).toBe(200);
    expect(clarRes.json().trustCase.status).toBe('PENDING_REVIEW');

    // Revisor humano dictamina expediente
    const revRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/trust/cases/${tc2.id}/review`,
      headers: { Authorization: `Bearer ${c5.accessToken}` },
      payload: {
        status: 'DISMISSED',
        decisionNotes: 'Corroborado desvío oficial por obras y patrón duplicado no independiente.',
      },
    });
    expect(revRes.statusCode).toBe(200);
    expect(revRes.json().trustCase.status).toBe('DISMISSED');
    expect(revRes.json().trustCase.humanResolution.reviewerRole).toBe('ControlCenterOperator');
  });

  it('cumple PCI-DSS, firma pases QR Ed25519 anti-replay y concilia libro mayor de partida doble', async () => {
    const admin = await loginAs('semov.admin', 'EdenEdomex2026!');

    // Rechazo estricto PCI-DSS de PAN crudo de 16 dígitos
    const rawCardAttempt = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/wallet/topup',
      payload: {
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 5000,
        pspToken: '4152313800001234',
        idempotencyKey: 'pci-reject-01',
      },
    });
    expect(rawCardAttempt.statusCode).toBe(422);
    expect(rawCardAttempt.json().code).toBe('RAW_CARD_DATA_PROHIBITED');

    // Recarga idempotente con token PSP certificado
    const top1 = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/wallet/topup',
      payload: {
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 5000,
        pspToken: 'tok_psp_cert_valid_01',
        idempotencyKey: 'idem-topup-unique-01',
      },
    });
    expect(top1.statusCode).toBe(200);
    const balanceAfterTop1 = top1.json().balanceMinorMxn as number;

    const topDup = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/wallet/topup',
      payload: {
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 5000,
        pspToken: 'tok_psp_cert_valid_01',
        idempotencyKey: 'idem-topup-unique-01',
      },
    });
    expect(topDup.json().duplicateAcked).toBe(true);
    expect(topDup.json().balanceMinorMxn).toBe(balanceAfterTop1);

    // Emitir pase QR dinámico firmado con Ed25519
    const qrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/qr/issue',
      payload: { walletId: 'wallet-citizen-demo', maxFareMinorMxn: 1500, offlineAllowed: true },
    });
    expect(qrRes.statusCode).toBe(200);
    const qrPayload = qrRes.json().pass.qrPayload as string;
    expect(qrPayload.startsWith('EDENQR1.')).toBe(true);

    // Alterar 1 carácter de la firma Ed25519 -> rechazado por falsificación
    const tamperedQr =
      qrPayload.slice(0, -2) + (qrPayload.endsWith('A') ? 'B' : 'A') + qrPayload.slice(-1);
    const tamperedVal = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/validate',
      payload: {
        idempotencyKey: 'val-tampered-01',
        mediaType: 'QR_DYNAMIC',
        qrPayloadOrCardUid: tamperedQr,
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        fareMinorMxn: 1200,
      },
    });
    expect(tamperedVal.statusCode).toBe(422);
    expect(tamperedVal.json().code).toBe('INVALID_QR_SIGNATURE');

    // Validar pase QR auténtico -> liquidado
    const validVal = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/validate',
      payload: {
        idempotencyKey: 'val-legit-01',
        mediaType: 'QR_DYNAMIC',
        qrPayloadOrCardUid: qrPayload,
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        fareMinorMxn: 1200,
      },
    });
    expect(validVal.statusCode).toBe(200);
    const txId = validVal.json().receipt.id as string;

    // Intento de replay del mismo QR con otra llave de petición -> bloqueado 409
    const replayVal = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/validate',
      payload: {
        idempotencyKey: 'val-replay-02',
        mediaType: 'QR_DYNAMIC',
        qrPayloadOrCardUid: qrPayload,
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        fareMinorMxn: 1200,
      },
    });
    expect(replayVal.statusCode).toBe(409);
    expect(replayVal.json().code).toBe('QR_NONCE_ALREADY_CONSUMED');

    // Reembolso y verificación de partida doble balanceada
    const refundRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/refund/${txId}`,
      headers: { Authorization: `Bearer ${admin.accessToken}` },
      payload: {},
    });
    expect(refundRes.statusCode).toBe(200);

    const reconRes = await app.inject({
      method: 'GET',
      url: '/api/v1/payments/reconciliation',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    expect(reconRes.statusCode).toBe(200);
    expect(reconRes.json().balanced).toBe(true);
  });

  it('procesa ráfaga de alta concurrencia (12,000 coordenadas compactas) con >70% ahorro y bitácora SHA-256 íntegra', async () => {
    const driver = await loginAs('operador.mexibus', 'Operador2026!');
    const admin = await loginAs('semov.admin', 'EdenEdomex2026!');

    const startRes = await app.inject({
      method: 'POST',
      url: '/api/v1/shifts/start',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        vehicleId: 'veh-mxb-101',
        routeId: 'route-mxb-l1',
        routeVariantId: 'var-mxb-l1-ida',
        deviceId: 'avl-mxb-101-stress',
      },
    });
    expect(startRes.statusCode).toBe(201);
    const shiftId = startRes.json().shift.id as string;

    // 40 lotes concurrentes x 300 tuplas = 12,000 coordenadas GPS
    const BATCHES = 40;
    const POINTS_PER_BATCH = 300;
    const TOTAL_POINTS = BATCHES * POINTS_PER_BATCH;
    const baseSec = Math.floor(Date.now() / 1000) - TOTAL_POINTS * 4;

    const beforeIngested = engine.ingestedPointsTotal;
    const tStart = performance.now();

    const promises = Array.from({ length: BATCHES }, (_, bIdx) => {
      const tuples = Array.from({ length: POINTS_PER_BATCH }, (__, pIdx) => {
        const seq = bIdx * POINTS_PER_BATCH + pIdx + 1;
        // Avance realista (~11 m cada 4 s -> ~10 km/h) para superar validador cinemático anti-fraude
        const latE6 = Math.round((19.5345 + seq * 0.000012) * 1_000_000);
        const lonE6 = Math.round((-99.0275 + seq * 0.000004) * 1_000_000);
        return [seq, seq * 4, latE6, lonE6, 265, 15, 6, 92, 1];
      });

      return app.inject({
        method: 'POST',
        url: '/api/v1/telemetry/compact',
        headers: { Authorization: `Bearer ${driver.accessToken}` },
        payload: {
          k: `stress-${shiftId}-b${bIdx}`,
          s: shiftId,
          v: 'veh-mxb-101',
          d: 'avl-mxb-101-stress',
          t0: baseSec,
          q: 0,
          p: tuples,
        },
      });
    });

    const responses = await Promise.all(promises);
    engine.flushPendingWritesSync();
    const elapsedMs = Math.max(1, performance.now() - tStart);
    const throughputPerSec = Math.round((TOTAL_POINTS / elapsedMs) * 1000);

    for (const r of responses) {
      expect(r.statusCode).toBe(200);
      expect(r.json().summary.acceptedCount).toBe(POINTS_PER_BATCH);
    }

    expect(engine.ingestedPointsTotal - beforeIngested).toBe(TOTAL_POINTS);
    expect(engine.compactBytesSavedTotal).toBeGreaterThan(1_500_000); // > 1.5 MB ahorrados en 12k puntos
    expect(throughputPerSec).toBeGreaterThan(2000);

    // Verificar cadena inmutable SHA-256 e imposibilidad de borrado por trigger SQL
    const verifyRes = await app.inject({
      method: 'GET',
      url: '/api/v1/audit/verify',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().valid).toBe(true);

    expect(() => {
      db.sqlite.exec('DELETE FROM immutable_audit_events WHERE event_id = 1');
    }).toThrow();
  });
});
