import { createECDH, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { samplePointAlongPolyline } from '@eden/geo-engine';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { buildServer } from '../services/mobility-api/src/app.ts';
import type { EdenDatabase } from '../services/mobility-api/src/db.ts';
import {
  decryptWebPushPayloadAes128Gcm,
  MobilityNotificationsGateway,
  verifyVapidJwtEs256,
} from '../services/mobility-api/src/notifications-gateway.ts';
import {
  InMemoryPubSubBroker,
  RedisPubSubAdapter,
} from '../services/mobility-api/src/redis-pubsub-adapter.ts';
import type { SosEscalationWatchdog } from '../services/mobility-api/src/sos-escalation-watchdog.ts';

describe('Fase 7C + Fase 8A — Web Push VAPID RFC 8292/8291, WhatsApp/SMS HMAC, Watchdog SOS 60s y Liquidaciones ERP', () => {
  let app: FastifyInstance;
  let db: EdenDatabase;
  let sosWatchdog: SosEscalationWatchdog;
  let baseUrl: string;
  let wsBaseUrl: string;
  const sharedBroker = new InMemoryPubSubBroker();

  const loginAs = async (username: string, password: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password, deviceId: 'vitest-fase7c-8a' },
    });
    expect(res.statusCode).toBe(200);
    return res.json() as {
      accessToken: string;
      user: { id: string; role: string; organizationId: string | null };
    };
  };

  beforeAll(async () => {
    const pubSubPrimary = new RedisPubSubAdapter({
      redisUrl: null,
      instanceId: 'primary-7c',
      inMemoryBroker: sharedBroker,
    });
    const built = await buildServer({
      dbPath: ':memory:',
      enableCorridorTicker: false,
      enableSosWatchdogTimer: false, // Evaluado de forma determinista con marcas de tiempo exactas
      sosEscalationThresholdMs: 60_000,
      redisPubSub: pubSubPrimary,
      logger: false,
    });
    app = built.app;
    db = built.db;
    sosWatchdog = built.sosWatchdog;
    await app.listen({ port: 0, host: '127.0.0.1' });
    const addr = app.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws/mobility`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('firma JWT VAPID ES256 (RFC 8292), cifra payload aes128gcm (RFC 8291) al entrar unidad <= 3 min y suprime Push durante SOS', async () => {
    const driver = await loginAs('operador.toluca', 'Operador2026!');
    const c5 = await loginAs('monitoreo.c5', 'Monitoreo2026!');

    // 1. Obtener llave pública VAPID P-256 de 65 bytes y bootstrap móvil para el APK
    const vapidRes = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/vapid-public-key',
    });
    expect(vapidRes.statusCode).toBe(200);
    const serverVapidPub = vapidRes.json().publicKey as string;
    expect(Buffer.from(serverVapidPub, 'base64url').byteLength).toBe(65);

    const mobileBoot = await app.inject({
      method: 'GET',
      url: '/api/v1/mobile/bootstrap-config',
    });
    expect(mobileBoot.statusCode).toBe(200);
    expect(mobileBoot.json().vapidPublicKey).toBe(serverVapidPub);
    expect(mobileBoot.json().routesCount).toBeGreaterThanOrEqual(22);

    // 2. Generar llaves reales ECDH P-256 de un navegador / Service Worker suscriptor
    const subscriberEcdh = createECDH('prime256v1');
    const subscriberPubBuf = subscriberEcdh.generateKeys();
    const subscriberPrivBuf = subscriberEcdh.getPrivateKey();
    const subscriberAuthBuf = randomBytes(16);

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
            latitude: number;
            longitude: number;
          }>;
        }>;
      }>
    ).find((r) => r.id === 'route-tol-01')!;
    const variant = tolRoute.variants[0]!;
    const watchedStop = variant.stops[1]!;

    const subRes = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/push/subscribe',
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/eden-test-sw-sub-001',
        keys: {
          p256dh: subscriberPubBuf.toString('base64url'),
          auth: subscriberAuthBuf.toString('base64url'),
        },
        routeId: tolRoute.id,
        stopId: watchedStop.stopId,
        thresholdMinutes: 3,
        citizenAlias: 'Pasajero Metepec',
      },
    });
    expect(subRes.statusCode).toBe(201);
    const subscriptionId = subRes.json().subscription.id as string;

    // 3. Abrir jornada en veh-tol-247 y colocar unidad cerca de la primera parada para que ETA a parada #2 sea <= 180s
    const startShift = await app.inject({
      method: 'POST',
      url: '/api/v1/shifts/start',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        vehicleId: 'veh-tol-247',
        routeId: tolRoute.id,
        routeVariantId: variant.id,
        deviceId: 'cabin-vapid-test',
      },
    });
    expect(startShift.statusCode).toBe(201);
    const shiftId = startShift.json().shift.id as string;

    // Coordenada sobre el trazo OSRM real exactamente ~550 m antes de watchedStop (~55s ETA <= 180s)
    const targetDistM = Math.max(50, watchedStop.distanceAlongRouteM - 550);
    const sampledOnOsrm = samplePointAlongPolyline(
      variant.coordinates,
      targetDistM / Math.max(1, variant.totalLengthM),
    );
    const approachLat = sampledOnOsrm.latitude;
    const approachLon = sampledOnOsrm.longitude;

    const ingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/batch',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        idempotencyKey: 'vapid-arrival-push-batch-01',
        shiftId,
        vehicleId: 'veh-tol-247',
        device: { deviceId: 'cabin-vapid-test', platform: 'WEB_CABIN' },
        points: [
          {
            clientSeq: 1,
            pointId: 'pt-vapid-arr-1',
            deviceTimestamp: new Date().toISOString(),
            latitude: approachLat,
            longitude: approachLon,
            speedKmh: 38,
            headingDeg: 95,
          },
        ],
      },
    });
    expect(ingRes.statusCode).toBe(200);

    // Espera microtarea asíncrona del despachador Web Push
    await new Promise((r) => setTimeout(r, 40));

    const outboxRes = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/outbox',
      headers: { Authorization: `Bearer ${c5.accessToken}` },
    });
    expect(outboxRes.statusCode).toBe(200);
    const pushMsg = (
      outboxRes.json().outbox as Array<{
        channel: string;
        recipientRef: string;
        vapidAuthorizationHeader?: string;
        encryptedPayloadBase64?: string;
      }>
    ).find((m) => m.channel === 'WEB_PUSH_VAPID' && m.recipientRef === subscriptionId);
    expect(pushMsg).toBeDefined();

    // 4. Verificación criptográfica real del JWT VAPID ES256 (RFC 8292)
    const authHdr = pushMsg!.vapidAuthorizationHeader!;
    expect(authHdr).toMatch(/^vapid t=/);
    const jwtMatch = authHdr.match(/^vapid t=([^,]+),\s*k=(.+)$/);
    expect(jwtMatch).not.toBeNull();
    const verifiedVapid = verifyVapidJwtEs256(jwtMatch![1]!, serverVapidPub);
    expect(verifiedVapid.valid).toBe(true);
    expect(verifiedVapid.claims?.aud).toBe('https://fcm.googleapis.com');

    // 5. Descifrado real RFC 8291 / RFC 8188 (aes128gcm) desde la perspectiva del Service Worker del pasajero
    const decryptedJson = decryptWebPushPayloadAes128Gcm({
      encryptedBody: Buffer.from(pushMsg!.encryptedPayloadBase64!, 'base64'),
      subscriberPrivateKeyHexOrBuf: subscriberPrivBuf,
      subscriberPublicKey: subscriberPubBuf,
      subscriberAuthSecret: subscriberAuthBuf,
    });
    const parsedPush = JSON.parse(decryptedJson) as {
      routeCode: string;
      vehicleId: string;
      stopId: string;
      etaSeconds: number;
    };
    expect(parsedPush.routeCode).toBe('TOL-01');
    expect(parsedPush.vehicleId).toBe('veh-tol-247');
    expect(parsedPush.stopId).toBe(watchedStop.stopId);
    expect(parsedPush.etaSeconds).toBeLessThanOrEqual(180);

    // 6. Invariante 2: Si la unidad entra en emergencia SOS activa, se suprime todo envío Web Push ciudadano
    const thirdStop = variant.stops[2]!;
    const subSosTest = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/push/subscribe',
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/eden-test-sw-sub-sos-suppressed',
        keys: {
          p256dh: subscriberPubBuf.toString('base64url'),
          auth: subscriberAuthBuf.toString('base64url'),
        },
        routeId: tolRoute.id,
        stopId: thirdStop.stopId,
        thresholdMinutes: 3,
      },
    });
    const sosSubId = subSosTest.json().subscription.id as string;

    const sosActiveRes = await app.inject({
      method: 'POST',
      url: '/api/v1/sos/alerts',
      payload: {
        originRole: 'DRIVER',
        category: 'DISCRETE_CABIN_PANIC',
        silentDiscrete: true,
        routeId: tolRoute.id,
        vehicleId: 'veh-tol-247',
        shiftId,
        latitude: approachLat,
        longitude: approachLon,
      },
    });
    const activeSosId = sosActiveRes.json().sos.id as string;

    const approachThird = samplePointAlongPolyline(
      variant.coordinates,
      Math.max(50, thirdStop.distanceAlongRouteM - 500) / Math.max(1, variant.totalLengthM),
    );
    await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/batch',
      headers: { Authorization: `Bearer ${driver.accessToken}` },
      payload: {
        idempotencyKey: 'vapid-arrival-push-during-sos-suppressed',
        shiftId,
        vehicleId: 'veh-tol-247',
        device: { deviceId: 'cabin-vapid-test', platform: 'WEB_CABIN' },
        points: [
          {
            clientSeq: 2,
            pointId: 'pt-vapid-arr-2',
            deviceTimestamp: new Date(Date.now() + 2000).toISOString(),
            latitude: approachThird.latitude,
            longitude: approachThird.longitude,
            speedKmh: 38,
            headingDeg: approachThird.headingDeg,
          },
        ],
      },
    });
    await new Promise((r) => setTimeout(r, 40));

    const outboxAfterSos = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/outbox',
      headers: { Authorization: `Bearer ${c5.accessToken}` },
    });
    const leakedSosPush = (
      outboxAfterSos.json().outbox as Array<{ recipientRef: string }>
    ).find((m) => m.recipientRef === sosSubId);
    expect(leakedSosPush).toBeUndefined();

    // Limpiar SOS, suscripciones y turno
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/sos/alerts/${activeSosId}`,
      headers: { Authorization: `Bearer ${c5.accessToken}` },
      payload: { status: 'RESOLVED', note: 'Prueba SOS Web Push concluida' },
    });

    // Baja limpia de suscripción y cierre de turno
    const delSub = await app.inject({
      method: 'DELETE',
      url: `/api/v1/notifications/push/subscribe/${subscriptionId}`,
    });
    expect(delSub.json().removed).toBe(true);

    await app.inject({
      method: 'POST',
      url: `/api/v1/shifts/${shiftId}/end`,
      headers: { Authorization: `Bearer ${driver.accessToken}` },
    });
  });

  it('envía y verifica OTP ciudadano por WhatsApp/SMS, despacha enlaces TRK-* y valida webhooks HMAC-SHA256 + modo LIVE_API', async () => {
    // 1. Envío y verificación OTP en modo SANDBOX_LOCAL
    const otpSend = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/otp/send',
      payload: { phoneE164: '7223344556', channel: 'WHATSAPP' },
    });
    expect(otpSend.statusCode).toBe(201);
    const otpData = otpSend.json() as {
      phoneE164: string;
      executionMode: string;
      sandboxPreviewCode: string;
    };
    expect(otpData.phoneE164).toBe('+527223344556');
    expect(otpData.executionMode).toBe('SANDBOX_LOCAL');
    expect(otpData.sandboxPreviewCode).toMatch(/^\d{6}$/);

    // Código erróneo incrementa contador y responde 401
    const badOtp = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/otp/verify',
      payload: { phoneE164: '7223344556', code: '000000' },
    });
    expect(badOtp.statusCode).toBe(401);

    // Código correcto acredita teléfono y entrega phoneVerificationToken firmado HMAC
    const okOtp = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/otp/verify',
      payload: { phoneE164: '+527223344556', code: otpData.sandboxPreviewCode },
    });
    expect(okOtp.statusCode).toBe(200);
    const phoneVerificationToken = okOtp.json().phoneVerificationToken as string;
    expect(phoneVerificationToken).toMatch(/^pv1\./);

    // Reporte Trust & Safety acredita teléfono verificado con el token criptográfico
    const trustRes = await app.inject({
      method: 'POST',
      url: '/api/v1/trust/reports',
      payload: {
        category: 'SERVICE_QUALITY',
        routeId: 'route-tol-01',
        description: 'Excelente atención y conducción segura en corredor Tollocan.',
        ratingStars: 5,
        phoneVerificationToken,
      },
    });
    expect(trustRes.statusCode).toBe(201);
    expect(trustRes.json().trustCase.corroborationScore).toBeGreaterThanOrEqual(55);
    expect(trustRes.json().trustCase.antiFraudFlags).toContain(
      'TELEFONO_VERIFICADO_POR_OTP_CRIPTOGRAFICO',
    );
    expect(trustRes.json().trustCase.automaticPenaltyApplied).toBe(false);

    // 2. Creación y despacho directo de enlace de Viaje Compartido (TRK-*) a contacto de confianza
    const shareRes = await app.inject({
      method: 'POST',
      url: '/api/v1/trips/share',
      payload: {
        routeId: 'route-mxb-l1',
        vehicleId: 'veh-mxb-101',
        passengerAlias: 'Mariana',
        destinationName: 'Terminal AIFA',
        trustedContactName: 'Mamá',
        trustedContactPhone: '5512345678',
      },
    });
    expect(shareRes.statusCode).toBe(201);
    expect(shareRes.json().sharedTrip.shareToken).toMatch(/^TRK-/);
    expect(shareRes.json().messagingDispatch.delivered).toBe(true);
    expect(shareRes.json().messagingDispatch.trackingUrl).toContain(
      shareRes.json().sharedTrip.shareToken,
    );

    // 3. Verificación HMAC-SHA256 de webhook WhatsApp Cloud API
    const gw = new MobilityNotificationsGateway(db, {
      whatsappAppSecret: 'eden_whatsapp_hmac_sandbox_secret_2026',
    });
    const rawWebhookPayload = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ id: 'waba-1', changes: [{ field: 'messages', value: { statuses: [] } }] }],
    });
    const validSig = gw.computeWhatsAppWebhookSignatureForPayload(rawWebhookPayload);

    const whOk = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/webhooks/whatsapp',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': validSig,
      },
      payload: rawWebhookPayload,
    });
    expect(whOk.statusCode).toBe(200);
    expect(whOk.json().hmacVerified).toBe(true);
    expect(whOk.json().eventCount).toBe(1);

    const whTampered = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/webhooks/whatsapp',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
      },
      payload: rawWebhookPayload,
    });
    expect(whTampered.statusCode).toBe(401);

    // 4. Modo LIVE_API verificado contra cliente HTTP simulado (sin exponer sandboxPreviewCode)
    let upstreamCalledUrl = '';
    const liveGw = new MobilityNotificationsGateway(db, {
      whatsappAccessToken: 'EAAG_LIVE_TOKEN_TEST',
      whatsappPhoneNumberId: '1092837465',
      whatsappAppSecret: 'live_secret_xyz',
      fetchImpl: (async (input: RequestInfo | URL) => {
        upstreamCalledUrl = String(input);
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.live.1' }] }), {
          status: 200,
        });
      }) as typeof fetch,
    });
    const liveSend = await liveGw.sendCitizenPhoneOtp({
      phoneE164: '5598765432',
      channel: 'WHATSAPP',
    });
    expect(liveSend.executionMode).toBe('LIVE_API');
    expect(liveSend.sandboxPreviewCode).toBeUndefined();
    expect(upstreamCalledUrl).toContain('graph.facebook.com/v21.0/1092837465/messages');
  });

  it('escala automáticamente a ESCALATED toda alerta SOS sin acuse humano a los 60s, sellando SHA-256 y difundiendo solo a monitoreo por WebSocket y Redis Pub/Sub', async () => {
    const c5 = await loginAs('monitoreo.c5', 'Monitoreo2026!');

    // Suscriptor secundario en el bus Pub/Sub para verificar fan-out multi-instancia
    const replicaPubSub = new RedisPubSubAdapter({
      redisUrl: null,
      instanceId: 'replica-c5-observer',
      inMemoryBroker: sharedBroker,
    });
    const remoteEscalations: string[] = [];
    replicaPubSub.onMessage((msg) => {
      if (msg.kind === 'WS_SERVER_EVENT' && msg.event.type === 'SOS_ALERT_ESCALATED') {
        remoteEscalations.push(msg.event.folio);
      }
    });

    // Conectamos un socket autenticado C5 y un socket ciudadano público para comprobar que NO se filtra al público
    const c5WsMessages: Array<{ type: string; folio?: string }> = [];
    const citizenWsMessages: Array<{ type: string; folio?: string }> = [];

    const openSocket = (url: string, sink: Array<{ type: string; folio?: string }>) =>
      new Promise<WebSocket>((resolve) => {
        const ws = new WebSocket(url);
        ws.on('message', (raw) => {
          sink.push(JSON.parse(raw.toString('utf8')));
        });
        ws.on('open', () => resolve(ws));
      });

    const wsC5 = await openSocket(
      `${wsBaseUrl}?token=${encodeURIComponent(c5.accessToken)}`,
      c5WsMessages,
    );
    const wsPublic = await openSocket(wsBaseUrl, citizenWsMessages);

    try {
      const sosCreate = await app.inject({
        method: 'POST',
        url: '/api/v1/sos/alerts',
        payload: {
          originRole: 'PASSENGER',
          category: 'SOS_IMMEDIATE_DANGER',
          silentDiscrete: true,
          routeId: 'route-mxb-l2',
          vehicleId: 'veh-mxb-204',
          latitude: 19.6012,
          longitude: -99.0512,
        },
      });
      expect(sosCreate.statusCode).toBe(201);
      const createdSos = sosCreate.json().sos as { id: string; folio: string; createdAt: string };
      const t0 = Date.parse(createdSos.createdAt);

      // A los 35 segundos (< 60s) NO debe escalar todavía
      const premature = sosWatchdog.evaluatePendingEscalations(t0 + 35_000);
      expect(premature).toHaveLength(0);

      // A los 61 segundos (>= 60s) sin acuse humano -> escala automáticamente a ESCALATED (nivel 2)
      const escalated = sosWatchdog.evaluatePendingEscalations(t0 + 61_000);
      const targetEsc = escalated.find((e) => e.id === createdSos.id);
      expect(targetEsc).toBeDefined();
      expect(targetEsc?.status).toBe('ESCALATED');
      expect(targetEsc?.escalationLevel).toBe(2);

      await new Promise((r) => setTimeout(r, 60));

      // C5 y la réplica Pub/Sub reciben el escalamiento, pero el socket público JAMÁS lo recibe
      expect(
        c5WsMessages.some(
          (m) => m.type === 'SOS_ALERT_ESCALATED' && m.folio === createdSos.folio,
        ),
      ).toBe(true);
      expect(remoteEscalations).toContain(createdSos.folio);
      expect(
        citizenWsMessages.some((m) => m.type === 'SOS_ALERT_ESCALATED'),
      ).toBe(false);

      // Cierra alerta para limpiar estado y verifica integridad SHA-256
      await app.inject({
        method: 'PATCH',
        url: `/api/v1/sos/alerts/${createdSos.id}`,
        headers: { Authorization: `Bearer ${c5.accessToken}` },
        payload: { status: 'RESOLVED', note: 'Atendida tras escalamiento prioritario' },
      });

      expect(db.verifyAuditChain().valid).toBe(true);
    } finally {
      wsC5.close();
      wsPublic.close();
      await replicaPubSub.close();
    }
  });

  it('ejecuta liquidación financiera diaria ERP (/api/v1/erp/settlements) con cuadre exacto de partida doble, idempotencia y bloqueo 403 ante MunicipalAuthority', async () => {
    const xin = await loginAs('xinantecatl.despacho', 'Xinantecatl2026!');
    const mun = await loginAs('toluca.movilidad', 'Toluca2026!');
    const admin = await loginAs('semov.admin', 'EdenEdomex2026!');

    // 1. Invariante 1: Gobierno Municipal recibe 403 estricto en todos los endpoints financieros ERP
    for (const [method, url] of [
      ['GET', '/api/v1/erp/settlements/preview'],
      ['GET', '/api/v1/erp/settlements'],
      ['POST', '/api/v1/erp/settlements/cutoff'],
    ] as const) {
      const denied = await app.inject({
        method,
        url,
        headers: { Authorization: `Bearer ${mun.accessToken}` },
        ...(method === 'POST'
          ? { payload: { idempotencyKey: 'mun-forbidden-cutoff-01' } }
          : {}),
      });
      expect(denied.statusCode).toBe(403);
    }

    // 2. Aislamiento multiempresa: Xinantécatl no puede consultar cortes de Corredor Norponiente (403)
    const crossTenantPreview = await app.inject({
      method: 'GET',
      url: '/api/v1/erp/settlements/preview?organizationId=org-periferico-norponiente',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(crossTenantPreview.statusCode).toBe(403);

    // 3. Registrar un pasaje NFC adicional ($14.00) y reembolsar uno de los pasajes para verificar conciliación neta
    const nfcFare = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/validate',
      payload: {
        idempotencyKey: 'setl-test-nfc-fare-01',
        mediaType: 'NFC_CARD',
        qrPayloadOrCardUid: 'NFC-UID-EDOMEX-9911',
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        fareMinorMxn: 1400,
      },
    });
    expect(nfcFare.statusCode).toBe(200);
    const nfcTxId = nfcFare.json().receipt.id as string;

    // Reembolsamos tx-fare-xin-nfc-002 ($14.00) para probar descuento exacto de reembolsos en el corte
    const refRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/refund/tx-fare-xin-nfc-002',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(refRes.statusCode).toBe(200);

    // 4. Previsualizar corte financiero pendiente de Grupo Xinantécatl
    const prevRes = await app.inject({
      method: 'GET',
      url: '/api/v1/erp/settlements/preview',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(prevRes.statusCode).toBe(200);
    const preview = prevRes.json().preview as {
      organizationId: string;
      grossFaresMinorMxn: number;
      refundsMinorMxn: number;
      netFaresBeforeFeesMinorMxn: number;
      pspClearingFeeMinorMxn: number;
      platformTechReserveMinorMxn: number;
      netPayableMinorMxn: number;
      doubleEntryBalanced: boolean;
      eligibleLedgerTxIds: string[];
    };
    expect(preview.organizationId).toBe('org-xinantecatl-toluca');
    expect(preview.eligibleLedgerTxIds).toContain(nfcTxId);
    expect(preview.grossFaresMinorMxn).toBe(4200); // 3 pasajes de $14.00 = $42.00
    expect(preview.refundsMinorMxn).toBe(1400); // 1 reembolso de $14.00
    expect(preview.netFaresBeforeFeesMinorMxn).toBe(2800); // $28.00 netos antes de comisiones
    expect(
      preview.pspClearingFeeMinorMxn +
        preview.platformTechReserveMinorMxn +
        preview.netPayableMinorMxn,
    ).toBe(2800);
    expect(preview.doubleEntryBalanced).toBe(true);

    // 5. Ejecutar corte diario de liquidación (201) y comprobar idempotencia (200)
    const cutoffRes = await app.inject({
      method: 'POST',
      url: '/api/v1/erp/settlements/cutoff',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: {
        idempotencyKey: 'cutoff-xinantecatl-2026-12-22-v1',
        destinationClabeMasked: '012180******4419',
        notes: 'Corte ordinario verificado',
      },
    });
    expect(cutoffRes.statusCode).toBe(201);
    const settlement = cutoffRes.json().settlement as {
      id: string;
      folio: string;
      speiTrackingKey: string;
      netPayableMinorMxn: number;
      settlementHashSha256: string;
    };
    expect(settlement.folio).toMatch(/^SETL-/);
    expect(settlement.netPayableMinorMxn).toBe(preview.netPayableMinorMxn);
    expect(settlement.settlementHashSha256).toHaveLength(64);

    // Reintento con misma idempotencyKey -> no duplica dispersión SPEI
    const replayCutoff = await app.inject({
      method: 'POST',
      url: '/api/v1/erp/settlements/cutoff',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: {
        idempotencyKey: 'cutoff-xinantecatl-2026-12-22-v1',
      },
    });
    expect(replayCutoff.statusCode).toBe(200);
    expect(replayCutoff.json().duplicateAcked).toBe(true);
    expect(replayCutoff.json().settlement.id).toBe(settlement.id);

    // Tras el corte, ya no quedan pasajes pendientes por liquidar (evita doble pago)
    const afterPreview = await app.inject({
      method: 'GET',
      url: '/api/v1/erp/settlements/preview',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(afterPreview.json().preview.eligibleTransactionsCount).toBe(0);

    const emptyCutoff = await app.inject({
      method: 'POST',
      url: '/api/v1/erp/settlements/cutoff',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: { idempotencyKey: 'cutoff-xinantecatl-empty-second' },
    });
    expect(emptyCutoff.statusCode).toBe(409);

    // Consulta individual de acta y verificación global de partida doble + cadena SHA-256
    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/erp/settlements/${settlement.id}`,
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().settlement.folio).toBe(settlement.folio);

    const reconRes = await app.inject({
      method: 'GET',
      url: '/api/v1/payments/reconciliation',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    expect(reconRes.statusCode).toBe(200);
    expect(reconRes.json().balanced).toBe(true);
    expect(db.verifyAuditChain().valid).toBe(true);
  });
});
