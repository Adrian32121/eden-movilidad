#!/usr/bin/env node
/**
 * Smoke Test de Producción / Staging HTTPS + WSS para conectar el APK Android/iOS
 * (`apps/driver-mobile-expo`) contra un servidor real o local de Eden Movilidad.
 *
 * Uso:
 *   EXPO_PUBLIC_API_URL=https://api.edenmovilidad.mx npm run smoke:apk
 */

const apiBase = (
  process.env.EXPO_PUBLIC_API_URL ||
  process.env.PUBLIC_API_BASE_URL ||
  'http://localhost:4000'
).replace(/\/+$/, '');

const wsUrl =
  process.env.EXPO_PUBLIC_WS_URL ||
  `${apiBase.replace(/^http/, 'ws')}/ws/mobility`;

async function assertJson(url, init, label) {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`[FAIL] ${label} (${res.status}): ${text}`);
  }
  return res.json();
}

async function verifyWebSocketHandshake(targetWsUrl) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`[FAIL] Timeout de 8s esperando handshake WSS en ${targetWsUrl}`));
    }, 8000);

    const ws = new WebSocket(targetWsUrl);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ type: 'SUBSCRIBE', channels: ['all'] }));
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'SUBSCRIBED' || msg.type === 'FLEET_SNAPSHOT') {
          clearTimeout(timer);
          ws.close();
          resolve(msg.type);
        }
      } catch {
        // Ignorar tramas intermedias no relevantes
      }
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error(`[FAIL] Error de socket al conectar con ${targetWsUrl}`));
    });
  });
}

async function main() {
  console.log(`[1/5] Verificando Readiness Cloud en ${apiBase}/api/v1/health/ready ...`);
  const ready = await assertJson(`${apiBase}/api/v1/health/ready`, undefined, 'Readiness');
  if (ready.status !== 'ready') {
    throw new Error(`Servidor en estado degradado: ${JSON.stringify(ready)}`);
  }
  console.log(
    `      OK -> DB=${ready.checks.database.driver} (${ready.checks.database.routesCount} rutas), VAPID=${ready.checks.cryptoEd25519AndVapid.vapidPublicKeyBytes}B, Watchdog=${ready.checks.sosWatchdog60s.escalationThresholdMs}ms`,
  );

  console.log(`[2/5] Verificando Bootstrap APK y CORS móvil ...`);
  const boot = await assertJson(
    `${apiBase}/api/v1/mobile/bootstrap-config`,
    { headers: { Origin: 'exp://127.0.0.1:8081' } },
    'Bootstrap APK',
  );
  console.log(
    `      OK -> Modalidades=${boot.supportedModalities.length}, BatchEndpoint=${boot.offlineFareBatchEndpoint}`,
  );

  console.log(`[3/5] Verificando canal en tiempo real WebSocket/WSS (${wsUrl}) ...`);
  const wsAck = await verifyWebSocketHandshake(wsUrl);
  console.log(`      OK -> Handshake ${wsAck} recibido`);

  console.log(`[4/5] Verificando registro Push móvil nativo (/api/v1/notifications/mobile/register) ...`);
  const routesData = await assertJson(`${apiBase}/api/v1/routes`, undefined, 'Catálogo de rutas');
  const firstRoute = routesData.routes[0];
  const firstStop = firstRoute.variants[0].stops[0];
  const pushReg = await assertJson(
    `${apiBase}/api/v1/notifications/mobile/register`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'smoke-apk-device-01',
        platform: 'EXPO',
        pushToken: 'ExponentPushToken[edenEdomexSmokeTest2026]',
        routeId: firstRoute.id,
        stopId: firstStop.stopId,
        thresholdMinutes: 3,
      }),
    },
    'Registro Push Móvil',
  );
  console.log(`      OK -> Registro activo ${pushReg.registration.id}`);

  console.log(`[5/5] Verificando cobro QR offline en lote (/api/v1/payments/validate/batch) ...`);
  const stamp = Date.now();
  await assertJson(
    `${apiBase}/api/v1/payments/wallet/topup`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 5000,
        pspToken: `tok_smoke_${stamp}`,
        idempotencyKey: `smoke-topup-${stamp}`,
      }),
    },
    'Recarga billetera smoke',
  );
  const issued = await assertJson(
    `${apiBase}/api/v1/payments/qr/issue`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        walletId: 'wallet-citizen-demo',
        maxFareMinorMxn: 1500,
        offlineAllowed: true,
      }),
    },
    'Emisión QR Ed25519',
  );
  const batchRes = await assertJson(
    `${apiBase}/api/v1/payments/validate/batch`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        batchIdempotencyKey: `smoke-batch-${stamp}`,
        deviceId: 'smoke-apk-device-01',
        vehicleId: 'veh-mxb-101',
        items: [
          {
            idempotencyKey: `smoke-item-${stamp}`,
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: issued.pass.qrPayload,
            routeId: 'route-mxb-l1',
            vehicleId: 'veh-mxb-101',
            fareMinorMxn: 900,
            capturedAtIso: new Date().toISOString(),
            validatedOffline: true,
          },
        ],
      }),
    },
    'Validación QR Batch Offline',
  );
  if (batchRes.summary.settledCount !== 1) {
    throw new Error(`Se esperaba 1 pasaje liquidado en lote: ${JSON.stringify(batchRes)}`);
  }
  console.log(`      OK -> Lote liquidado (+$9.00 MXN abonados a corte ERP)`);
  console.log(`\nSMOKE TEST CLOUD + APK COMPLETADO AL 100% SIN ERRORES.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
