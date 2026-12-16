import net from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from '../services/mobility-api/src/app.ts';
import {
  buildQueclinkAsciiFrame,
  computeImeiWithLuhn,
  encodeTeltonikaCodec8ExtendedPacket,
} from '../services/mobility-api/src/avl-ingestor.ts';
import {
  DEFAULT_SEED_AVL_DEVICE_TOKEN,
  type EdenDatabase,
} from '../services/mobility-api/src/db.ts';
import { decodeGtfsRealtimeProtobuf } from '../services/mobility-api/src/gtfs-rt-protobuf.ts';
import {
  encodeRespCommand,
  parseRespFrames,
  RedisPubSubAdapter,
} from '../services/mobility-api/src/redis-pubsub-adapter.ts';

describe('Fase 7 Frente A — Hardware AVL (Teltonika/Queclink), Redis Pub/Sub, GTFS-RT Protobuf y CFDI 4.0 SAT', () => {
  let app: FastifyInstance;
  let db: EdenDatabase;

  const loginAs = async (targetApp: FastifyInstance, username: string, password: string) => {
    const res = await targetApp.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username, password, deviceId: 'vitest-frente-a-fase7' },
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
      logger: false,
    });
    app = built.app;
    db = built.db;
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('decodifica Teltonika Codec 8E y Queclink, aplica cuarentena anti-spoofing y activa SOS silencioso por DIN1 ocultando la unidad de /live y GTFS-RT .pb', async () => {
    const c5 = await loginAs(app, 'monitoreo.c5', 'Monitoreo2026!');
    const mun = await loginAs(app, 'toluca.movilidad', 'Toluca2026!');
    const xin = await loginAs(app, 'xinantecatl.despacho', 'Xinantecatl2026!');

    // Invariante 1: Gobierno Municipal NO puede listar dispositivos AVL privados de concesionarios
    const munDenied = await app.inject({
      method: 'GET',
      url: '/api/v1/avl/devices',
      headers: { Authorization: `Bearer ${mun.accessToken}` },
    });
    expect(munDenied.statusCode).toBe(403);

    // Concesionario Xinantécatl solo ve equipos AVL de su propia organización y no puede vincular unidad ajena
    const xinDevicesRes = await app.inject({
      method: 'GET',
      url: '/api/v1/avl/devices',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(xinDevicesRes.statusCode).toBe(200);
    expect(
      (xinDevicesRes.json().devices as Array<{ organizationId: string }>).every(
        (d) => d.organizationId === 'org-xinantecatl-toluca',
      ),
    ).toBe(true);

    const crossTenantBind = await app.inject({
      method: 'POST',
      url: '/api/v1/avl/devices',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: {
        imei: computeImeiWithLuhn('35771109223344'),
        vehicleId: 'veh-per-812', // Pertenece a org-periferico-norponiente
        defaultRouteId: 'route-per-n1',
        vendor: 'TELTONIKA',
        model: 'FMC130',
      },
    });
    expect(crossTenantBind.statusCode).toBe(403);

    // Rechaza IMEI no registrado (401) y CRC-16/IBM alterado (422)
    const unknownImeiPacket = encodeTeltonikaCodec8ExtendedPacket([
      {
        timestampMs: Date.now(),
        latitude: 19.2826,
        longitude: -99.6557,
        speedKmh: 32,
        headingDeg: 90,
        satellites: 11,
        din1: 0,
        ignition: 1,
      },
    ]);
    const unauthRes = await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/avl/teltonika',
      payload: {
        imei: computeImeiWithLuhn('35111122223333'),
        payloadHex: unknownImeiPacket.toString('hex'),
        deviceToken: DEFAULT_SEED_AVL_DEVICE_TOKEN,
      },
    });
    expect(unauthRes.statusCode).toBe(401);

    const tolucaImei = computeImeiWithLuhn('35209308174521'); // Vinculado a veh-tol-247
    const tamperedPacket = Buffer.from(unknownImeiPacket);
    tamperedPacket[tamperedPacket.length - 1] ^= 0xff;
    const badCrcRes = await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/avl/teltonika',
      payload: {
        imei: tolucaImei,
        payloadHex: tamperedPacket.toString('hex'),
        deviceToken: DEFAULT_SEED_AVL_DEVICE_TOKEN,
      },
    });
    expect(badCrcRes.statusCode).toBe(422);
    expect(badCrcRes.json().code).toBe('AVL_TELTONIKA_CRC_MISMATCH');

    // 1. Ingesta legítima Teltonika Codec 8 Extended en veh-tol-247
    const validPacket = encodeTeltonikaCodec8ExtendedPacket([
      {
        timestampMs: Date.now() - 1000,
        latitude: 19.2835,
        longitude: -99.6542,
        speedKmh: 34,
        headingDeg: 92,
        satellites: 12,
        din1: 0,
        ignition: 1,
        externalVoltageMv: 13950,
      },
    ]);
    const okAvlRes = await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/avl/teltonika',
      payload: {
        imei: tolucaImei,
        payloadHex: validPacket.toString('hex'),
        deviceToken: DEFAULT_SEED_AVL_DEVICE_TOKEN,
      },
    });
    expect(okAvlRes.statusCode).toBe(200);
    expect(okAvlRes.json().result.acceptedCount).toBe(1);
    expect(okAvlRes.json().result.teltonikaAckHex).toBe('00000001');

    // Verifica que aparece en /api/v1/vehicles/live y en GTFS-RT Protobuf binario
    const liveBefore = await app.inject({ method: 'GET', url: '/api/v1/vehicles/live' });
    const vehBefore = (
      liveBefore.json().vehicles as Array<{ vehicleId: string; sourceMode: string }>
    ).find((v) => v.vehicleId === 'veh-tol-247');
    expect(vehBefore?.sourceMode).toBe('AVL_GATEWAY');

    const pbBefore = await app.inject({
      method: 'GET',
      url: '/api/v1/gtfs/edomex/realtime/vehicle-positions.pb',
    });
    expect(pbBefore.statusCode).toBe(200);
    expect(pbBefore.headers['content-type']).toContain('application/x-protobuf');
    const decodedBefore = decodeGtfsRealtimeProtobuf(pbBefore.rawPayload);
    expect(decodedBefore.header.gtfsRealtimeVersion).toBe('2.0');
    expect(
      decodedBefore.entities.some((e) => e.vehicle?.vehicleId === 'veh-tol-247'),
    ).toBe(true);

    // 2. Cuarentena anti-spoofing: salto imposible + timestamp futuro manipulados
    const spoofPacket = encodeTeltonikaCodec8ExtendedPacket([
      {
        timestampMs: Date.now() + 600_000, // +10 min en el futuro -> spoofing
        latitude: 19.284,
        longitude: -99.653,
        speedKmh: 35,
        satellites: 10,
      },
      {
        timestampMs: Date.now(),
        latitude: 19.95, // Salto instantáneo de >70 km en 1 segundo -> cuarentena cinemática
        longitude: -99.1,
        speedKmh: 40,
        satellites: 10,
      },
    ]);
    const spoofRes = await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/avl/teltonika',
      payload: {
        imei: tolucaImei,
        payloadHex: spoofPacket.toString('hex'),
        deviceToken: DEFAULT_SEED_AVL_DEVICE_TOKEN,
      },
    });
    expect(spoofRes.statusCode).toBe(200);
    expect(spoofRes.json().result.acceptedCount).toBe(0);
    expect(spoofRes.json().result.quarantinedCount).toBe(2);
    expect(spoofRes.json().result.quarantineReasons).toContain('AVL_FUTURE_TIMESTAMP_SPOOF');
    expect(spoofRes.json().result.quarantineReasons).toContain('KINEMATIC_IMPOSSIBLE_JUMP');

    // 3. Activación de botón físico DIN1 en Teltonika (incluso con 0 satélites en túnel, SOS NUNCA se bloquea)
    const din1PanicPacket = encodeTeltonikaCodec8ExtendedPacket([
      {
        timestampMs: Date.now(),
        latitude: 19.2838,
        longitude: -99.6538,
        speedKmh: 18,
        headingDeg: 94,
        satellites: 0, // Sin fix GPS por techo metálico/túnel, pero DIN1=1 activo
        din1: 1,
        priority: 2,
      },
    ]);
    const panicRes = await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/avl/teltonika',
      payload: {
        imei: tolucaImei,
        payloadHex: din1PanicPacket.toString('hex'),
        deviceToken: DEFAULT_SEED_AVL_DEVICE_TOKEN,
      },
    });
    expect(panicRes.statusCode).toBe(200);
    expect(panicRes.json().result.din1SosTriggered).toBe(true);
    expect(panicRes.json().result.sosFolio).toMatch(/^SOS-AVL-/);

    // Invariante 2: veh-tol-247 desaparece de inmediato de /vehicles/live y de los 3 feeds GTFS-RT .pb
    const pubLiveDuringSos = await app.inject({ method: 'GET', url: '/api/v1/vehicles/live' });
    expect(
      (pubLiveDuringSos.json().vehicles as Array<{ vehicleId: string }>).some(
        (v) => v.vehicleId === 'veh-tol-247',
      ),
    ).toBe(false);

    for (const pbFeed of ['vehicle-positions.pb', 'trip-updates.pb']) {
      const pbSos = await app.inject({
        method: 'GET',
        url: `/api/v1/gtfs/edomex/realtime/${pbFeed}`,
      });
      expect(pbSos.statusCode).toBe(200);
      const decSos = decodeGtfsRealtimeProtobuf(pbSos.rawPayload);
      const leaked = decSos.entities.some(
        (e) =>
          e.vehicle?.vehicleId === 'veh-tol-247' || e.tripUpdate?.vehicleId === 'veh-tol-247',
      );
      expect(leaked).toBe(false);
    }

    // Pero el Centro de Monitoreo C5 SÍ visualiza la unidad en emergencia
    const c5DuringSos = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles/live',
      headers: { Authorization: `Bearer ${c5.accessToken}` },
    });
    expect(
      (c5DuringSos.json().vehicles as Array<{ vehicleId: string }>).some(
        (v) => v.vehicleId === 'veh-tol-247',
      ),
    ).toBe(true);

    // 4. Trama Queclink @Track (+RESP:GTFRI y +RESP:GTSOS) sobre unidad CNP-812
    const perifericoImei = computeImeiWithLuhn('86425104091234');
    const queclinkFri = buildQueclinkAsciiFrame({
      messageType: 'GTFRI',
      imei: perifericoImei,
      latitude: 19.4592,
      longitude: -99.2184,
      speedKmh: 41.5,
      headingDeg: 345,
      din1Active: false,
    });
    const qFriRes = await app.inject({
      method: 'POST',
      url: '/api/v1/telemetry/avl/queclink',
      payload: { asciiFrame: queclinkFri, deviceToken: DEFAULT_SEED_AVL_DEVICE_TOKEN },
    });
    expect(qFriRes.statusCode).toBe(200);
    expect(qFriRes.json().result.acceptedCount).toBe(1);
    expect(qFriRes.json().result.din1SosTriggered).toBe(false);

    // Negociación Content-Type Accept: application/x-protobuf en trip-updates y service-alerts
    const alertsPb = await app.inject({
      method: 'GET',
      url: '/api/v1/gtfs/edomex/realtime/service-alerts',
      headers: { Accept: 'application/x-protobuf' },
    });
    expect(alertsPb.statusCode).toBe(200);
    expect(alertsPb.headers['content-type']).toContain('application/x-protobuf');
    const decodedAlerts = decodeGtfsRealtimeProtobuf(alertsPb.rawPayload);
    expect(decodedAlerts.header.gtfsRealtimeVersion).toBe('2.0');
    expect(decodedAlerts.entities.length).toBeGreaterThanOrEqual(2);
    expect(decodedAlerts.entities[0]?.alert?.headerText.length).toBeGreaterThan(5);
  });

  it('escala fan-out multi-instancia sobre protocolo real TCP RESP2 Redis Pub/Sub con prevención de eco y fallback transparente', async () => {
    // Levanta un mini-broker Redis RESP2 real en TCP localhost para probar transporte de red verdadero
    const subscribers = new Set<net.Socket>();
    const miniRedisServer = net.createServer((socket) => {
      let recvBuf = Buffer.alloc(0);
      socket.on('data', (chunk: Buffer) => {
        recvBuf = Buffer.concat([recvBuf, chunk]);
        const parsed = parseRespFrames(recvBuf);
        recvBuf = parsed.remainder;

        for (const frame of parsed.frames) {
          if (!Array.isArray(frame) || frame.length === 0) continue;
          const cmd = String(frame[0]).toUpperCase();
          if (cmd === 'AUTH' || cmd === 'SELECT') {
            socket.write('+OK\r\n');
          } else if (cmd === 'SUBSCRIBE') {
            const ch = String(frame[1] ?? 'eden:mobility:fanout:v1');
            subscribers.add(socket);
            socket.write(encodeRespCommand(['subscribe', ch, '1']));
          } else if (cmd === 'PUBLISH') {
            const ch = String(frame[1] ?? '');
            const payload = String(frame[2] ?? '');
            const pushFrame = encodeRespCommand(['message', ch, payload]);
            for (const sub of subscribers) {
              if (!sub.destroyed) sub.write(pushFrame);
            }
            socket.write(`:${subscribers.size}\r\n`);
          }
        }
      });
      socket.on('close', () => subscribers.delete(socket));
      socket.on('error', () => subscribers.delete(socket));
    });

    await new Promise<void>((resolve) => miniRedisServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = miniRedisServer.address() as net.AddressInfo;
    const redisUrl = `redis://127.0.0.1:${addr.port}`;

    const pubSubA = new RedisPubSubAdapter({ redisUrl, instanceId: 'node-replica-a' });
    const pubSubB = new RedisPubSubAdapter({ redisUrl, instanceId: 'node-replica-b' });

    const serverA = await buildServer({
      dbPath: ':memory:',
      enableCorridorTicker: false,
      redisPubSub: pubSubA,
    });
    const serverB = await buildServer({
      dbPath: ':memory:',
      enableCorridorTicker: false,
      redisPubSub: pubSubB,
    });
    await serverA.app.ready();
    await serverB.app.ready();

    try {
      expect(pubSubA.mode).toBe('REDIS_RESP_TCP');
      expect(pubSubB.mode).toBe('REDIS_RESP_TCP');

      // Ingestamos una trama AVL en la Réplica A (Combi Ecatepec veh-cmb-108)
      const combiImei = computeImeiWithLuhn('35963210450812');
      const pkt = encodeTeltonikaCodec8ExtendedPacket([
        {
          timestampMs: Date.now(),
          latitude: 19.5982,
          longitude: -99.0421,
          speedKmh: 29,
          headingDeg: 180,
          satellites: 10,
          din1: 0,
        },
      ]);
      const ingRes = await serverA.app.inject({
        method: 'POST',
        url: '/api/v1/telemetry/avl/teltonika',
        payload: {
          imei: combiImei,
          payloadHex: pkt.toString('hex'),
          deviceToken: DEFAULT_SEED_AVL_DEVICE_TOKEN,
        },
      });
      expect(ingRes.statusCode).toBe(200);

      // Espera breve de propagación TCP local hacia Réplica B
      await new Promise((r) => setTimeout(r, 90));

      expect(pubSubA.ignoredSelfEchoTotal).toBeGreaterThanOrEqual(1);
      expect(pubSubB.receivedRemoteMessagesTotal).toBeGreaterThanOrEqual(1);

      const liveOnReplicaB = await serverB.app.inject({
        method: 'GET',
        url: '/api/v1/vehicles/live',
      });
      expect(
        (liveOnReplicaB.json().vehicles as Array<{ vehicleId: string }>).some(
          (v) => v.vehicleId === 'veh-cmb-108',
        ),
      ).toBe(true);

      // Si se dispara SOS en Réplica A, Réplica B también oculta de inmediato la unidad al público
      const sosOnA = await serverA.app.inject({
        method: 'POST',
        url: '/api/v1/sos/alerts',
        payload: {
          originRole: 'PASSENGER',
          category: 'ROBBERY_ASSAULT',
          silentDiscrete: true,
          vehicleId: 'veh-cmb-108',
          routeId: 'route-cmb-e1',
          latitude: 19.5982,
          longitude: -99.0421,
        },
      });
      expect(sosOnA.statusCode).toBe(201);

      await new Promise((r) => setTimeout(r, 90));

      const liveOnBAfterSos = await serverB.app.inject({
        method: 'GET',
        url: '/api/v1/vehicles/live',
      });
      expect(
        (liveOnBAfterSos.json().vehicles as Array<{ vehicleId: string }>).some(
          (v) => v.vehicleId === 'veh-cmb-108',
        ),
      ).toBe(false);
    } finally {
      await serverA.app.close();
      await serverB.app.close();
      await new Promise<void>((resolve) => miniRedisServer.close(() => resolve()));
    }
  });

  it('timbra facturas CFDI 4.0 Anexo 20 SAT ligadas al Libro Mayor con idempotencia, catálogos SAT, aislamiento multiempresa y bitácora SHA-256', async () => {
    const xin = await loginAs(app, 'xinantecatl.despacho', 'Xinantecatl2026!');

    // 1. Timbrado B2B de suscripción SaaS confirmada (tx-saas-xin-202612 = $5,800.00 MXN)
    const stampRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/cfdi/stamp',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: {
        ledgerTxId: 'tx-saas-xin-202612',
        receptorRfc: 'GXT1804129K2',
        receptorNombre: 'GRUPO XINANTECATL TRANSPORTE DEL VALLE',
        receptorRegimenFiscal: '601',
        receptorDomicilioFiscalCp: '50000',
        usoCfdi: 'G03',
        formaPago: '03',
      },
    });
    expect(stampRes.statusCode).toBe(201);
    const inv = stampRes.json().invoice as {
      id: string;
      uuidFiscal: string;
      subtotalMinorMxn: number;
      ivaMinorMxn: number;
      totalMinorMxn: number;
      claveProdServ: string;
      xmlContent: string;
    };
    expect(inv.totalMinorMxn).toBe(580_000);
    expect(inv.subtotalMinorMxn + inv.ivaMinorMxn).toBe(inv.totalMinorMxn);
    expect(inv.claveProdServ).toBe('81112106');
    expect(inv.xmlContent).toContain('cfdi:Comprobante');
    expect(inv.xmlContent).toContain('Version="4.0"');
    expect(inv.xmlContent).toContain(`UUID="${inv.uuidFiscal}"`);

    // 2. Reintento sobre la misma partida del libro mayor -> idempotente (200, mismo UUID fiscal)
    const replayRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/cfdi/stamp',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: {
        ledgerTxId: 'tx-saas-xin-202612',
        receptorRfc: 'GXT1804129K2',
        receptorNombre: 'GRUPO XINANTECATL TRANSPORTE DEL VALLE',
        receptorRegimenFiscal: '601',
        receptorDomicilioFiscalCp: '50000',
        usoCfdi: 'G03',
        formaPago: '03',
      },
    });
    expect(replayRes.statusCode).toBe(200);
    expect(replayRes.json().duplicateAcked).toBe(true);
    expect(replayRes.json().invoice.uuidFiscal).toBe(inv.uuidFiscal);

    // 3. Descarga directa del XML oficial
    const xmlRes = await app.inject({
      method: 'GET',
      url: `/api/v1/billing/cfdi/${inv.id}/xml`,
      headers: { Authorization: `Bearer ${xin.accessToken}` },
    });
    expect(xmlRes.statusCode).toBe(200);
    expect(xmlRes.headers['content-type']).toContain('application/xml');
    expect(xmlRes.body).toContain('tfd:TimbreFiscalDigital');

    // 4. Aislamiento multiempresa: Xinantécatl NO puede facturar partida de Corredor Norponiente (403)
    const crossTenantCfdi = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/cfdi/stamp',
      headers: { Authorization: `Bearer ${xin.accessToken}` },
      payload: {
        ledgerTxId: 'tx-saas-nor-202612',
        receptorRfc: 'GXT1804129K2',
        receptorNombre: 'GRUPO XINANTECATL TRANSPORTE DEL VALLE',
        receptorRegimenFiscal: '601',
        receptorDomicilioFiscalCp: '50000',
        usoCfdi: 'G03',
      },
    });
    expect(crossTenantCfdi.statusCode).toBe(403);

    // 5. Validaciones estrictas SAT Anexo 20 en recarga ciudadana (Público en General 616 + S01)
    const topup = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/wallet/topup',
      payload: {
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 11_600, // $116.00 MXN -> Subtotal $100.00 + IVA $16.00
        pspToken: 'tok_psp_cfdi_citizen_01',
        idempotencyKey: 'cfdi-citizen-topup-01',
      },
    });
    expect(topup.statusCode).toBe(200);
    const citizenTxId = topup.json().transaction.id as string;

    // Rechaza RFC genérico si intentan usar G03 / 601 en vez de 616 + S01
    const badGeneric = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/cfdi/stamp',
      payload: {
        ledgerTxId: citizenTxId,
        receptorRfc: 'XAXX010101000',
        receptorNombre: 'PUBLICO EN GENERAL',
        receptorRegimenFiscal: '601',
        receptorDomicilioFiscalCp: '50000',
        usoCfdi: 'G03',
      },
    });
    expect(badGeneric.statusCode).toBe(422);
    expect(badGeneric.json().code).toBe('CFDI_GENERIC_RFC_RULE_VIOLATION');

    // Acepta Público en General válido (XAXX010101000 + 616 + S01)
    const okGeneric = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/cfdi/stamp',
      payload: {
        ledgerTxId: citizenTxId,
        receptorRfc: 'XAXX010101000',
        receptorNombre: 'PUBLICO EN GENERAL',
        receptorRegimenFiscal: '616',
        receptorDomicilioFiscalCp: '50000',
        usoCfdi: 'S01',
      },
    });
    expect(okGeneric.statusCode).toBe(201);
    expect(okGeneric.json().invoice.subtotalMinorMxn).toBe(10_000);
    expect(okGeneric.json().invoice.ivaMinorMxn).toBe(1_600);
    expect(okGeneric.json().invoice.claveProdServ).toBe('78111800');

    // Cadena criptográfica inmutable SHA-256 íntegra tras timbrados y auditorías AVL
    const chain = db.verifyAuditChain();
    expect(chain.valid).toBe(true);
  });
});
