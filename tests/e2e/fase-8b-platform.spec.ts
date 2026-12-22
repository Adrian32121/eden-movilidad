import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const API_BASE = 'http://localhost:4000';
const CONSOLE_URL = 'http://localhost:5173';
const CITIZEN_URL = 'http://localhost:5175';
const EVIDENCE_DIR = resolve(process.cwd(), 'docs/evidence/fase-8b');

mkdirSync(EVIDENCE_DIR, { recursive: true });

test.describe('Fase 8B — E2E Visual, Color Dinámico, Liquidaciones ERP, QR Ed25519 y SOS', () => {
  test('1. Réplica exacta 1:1 en citizen-app con color dinámico por ruta, Web Push y 0 códigos crudos', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(CITIZEN_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3800);

    // Verificar estructura exacta 1:1 de mobile-citizen-ui-exact-target.jpg
    await expect(page.getByText('EDEN MOVILIDAD')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pasajero' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cabina' })).toBeVisible();
    await expect(page.getByText(/RUTA ACTIVA/)).toBeVisible();
    await expect(page.getByText('ORIGEN')).toBeVisible();
    await expect(page.getByText('DESTINO')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Viajar' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /22 Líneas/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Pase QR' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Seguridad' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Abrir Pase QR/i })).toBeVisible();

    // Captura 1: Ruta inicial MXB-L1 (acento rojo carmesí #EF233C)
    const root = page.locator('[data-route-accent]');
    const firstAccent = await root.getAttribute('data-route-accent');
    expect(firstAccent).toBeTruthy();

    // Verificar cero códigos SNAKE_CASE crudos visibles en pantalla
    const bodyText = await page.locator('body').innerText();
    const rawEnums = bodyText.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){2,}\b/g) ?? [];
    expect(rawEnums).toEqual([]);

    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '01-citizen-mxb-l1-dynamic.png'),
      fullPage: false,
    });

    // Cambiar a TOL-01 en pestaña '22 Líneas' y validar cambio dinámico de --route-accent
    await page.getByRole('tab', { name: /22 Líneas/i }).click();
    await page.waitForTimeout(500);
    await page.locator('[data-route-code="TOL-01"]').first().click();
    await page.waitForTimeout(900);
    const tolAccent = await root.getAttribute('data-route-accent');
    expect(tolAccent).not.toBe(firstAccent);

    await page.getByRole('tab', { name: 'Viajar' }).click();
    await page.waitForTimeout(2200);
    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '02-citizen-tol-01-dynamic.png'),
      fullPage: false,
    });

    // Cambiar a TRL-11 (Trolebús celeste/azul) y capturar
    await page.getByRole('tab', { name: /22 Líneas/i }).click();
    await page.waitForTimeout(500);
    const trlBtn = page.locator('[data-route-code="TRL-11"]').first();
    if ((await trlBtn.count()) > 0) {
      await trlBtn.click();
      await page.waitForTimeout(900);
      const trlAccent = await root.getAttribute('data-route-accent');
      expect(trlAccent).not.toBe(tolAccent);
      await page.getByRole('tab', { name: 'Viajar' }).click();
      await page.waitForTimeout(2200);
      await page.screenshot({
        path: resolve(EVIDENCE_DIR, '03-citizen-trl-11-dynamic.png'),
        fullPage: false,
      });
    }

    // Probar botón Web Push VAPID 'Avisar arribo <= 3 min'
    await page.getByRole('button', { name: /Avisar arribo/i }).click();
    await page.waitForTimeout(800);
    await expect(page.getByText(/Aviso activo/i)).toBeVisible();

    // Probar pestaña Seguridad (Confirmar mi celular + WhatsApp/SMS TRK-*)
    await page.getByRole('tab', { name: 'Seguridad' }).click();
    await page.waitForTimeout(400);
    await expect(page.getByText('Confirmar mi celular')).toBeVisible();
    await expect(page.getByText('Viaje compartido')).toBeVisible();

    // Probar nuevo Centro de Ajustes (Modo Claro / Oscuro, Tamaño de letra, Lugares rápidos)
    await page.getByRole('button', { name: 'Abrir ajustes' }).click();
    await expect(page.getByRole('dialog', { name: /Ajustes y personalización/i })).toBeVisible();
    await page.getByRole('button', { name: /Claro/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'solar');
    await page.getByRole('button', { name: /Oscuro/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    await page.getByRole('button', { name: 'Cerrar ajustes' }).click();
  });

  test('2. Aislamiento Municipal vs ERP Liquidaciones + corte SETL-* y CFDI 4.0', async ({
    page,
    request,
  }) => {
    // 1. Verificar por API que MunicipalAuthority recibe 403 estricto en /api/v1/erp/settlements/preview
    const munLogin = await request.post(`${API_BASE}/api/v1/auth/login`, {
      data: { username: 'mun.ecatepec', password: 'EdenEdomex2026!', deviceId: 'pw-e2e-mun' },
    });
    if (munLogin.ok()) {
      const munToken = (await munLogin.json()).accessToken as string;
      const forbiddenRes = await request.get(`${API_BASE}/api/v1/erp/settlements/preview`, {
        headers: { Authorization: `Bearer ${munToken}` },
      });
      expect(forbiddenRes.status()).toBe(403);
    }

    // 2. Recargar billetera, emitir QR y validar pasaje para asegurar saldo elegible en Liquidaciones ERP
    await request.post(`${API_BASE}/api/v1/payments/wallet/topup`, {
      data: {
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 10000,
        pspToken: `tok_pw_e2e_${Date.now()}`,
        idempotencyKey: `pw-topup-${Date.now()}`,
      },
    });
    const qrRes = await request.post(`${API_BASE}/api/v1/payments/qr/issue`, {
      data: { walletId: 'wallet-citizen-demo', maxFareMinorMxn: 2000, offlineAllowed: true },
    });
    expect(qrRes.ok()).toBeTruthy();
    const qrPayload = (await qrRes.json()).pass.qrPayload as string;
    expect(qrPayload.startsWith('EDENQR1.')).toBe(true);

    const valRes = await request.post(`${API_BASE}/api/v1/payments/validate`, {
      data: {
        idempotencyKey: `pw-fare-${Date.now()}`,
        mediaType: 'QR_DYNAMIC',
        qrPayloadOrCardUid: qrPayload,
        routeId: 'route-tol-01',
        vehicleId: 'veh-tol-247',
        fareMinorMxn: 1200,
        validatedOffline: false,
      },
    });
    expect(valRes.ok()).toBeTruthy();

    // 3. Abrir consola web en escritorio y verificar ERP -> Liquidaciones + CFDI 4.0
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(CONSOLE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3500);

    // Abrir módulo ERP (botón de icono en riel izquierdo)
    const erpBtn = page.getByRole('button', { name: /Concesionaria|ERP|Flota y Taller/i }).first();
    await erpBtn.click();
    await page.waitForTimeout(800);

    const liqTab = page.getByRole('tab', { name: 'Liquidaciones' });
    await expect(liqTab).toBeVisible();
    await liqTab.click();
    await page.waitForTimeout(1000);

    await expect(page.getByText('Neto SPEI')).toBeVisible();
    await expect(page.getByText(/Partida doble cuadrada/i)).toBeVisible();

    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '04-console-erp-settlements.png'),
      fullPage: false,
    });
  });

  test('3. Ocultamiento inmediato de unidad en SOS público mientras sigue visible en C5', async ({
    request,
  }) => {
    const liveBeforeRes = await request.get(`${API_BASE}/api/v1/vehicles/live`);
    expect(liveBeforeRes.ok()).toBeTruthy();
    const liveBefore = (await liveBeforeRes.json()).vehicles as Array<{
      vehicleId: string;
      routeId: string;
    }>;
    expect(liveBefore.length).toBeGreaterThan(0);

    const target = liveBefore[0]!;
    const sosRes = await request.post(`${API_BASE}/api/v1/sos/alerts`, {
      data: {
        originRole: 'PASSENGER',
        category: 'SOS_IMMEDIATE_DANGER',
        silentDiscrete: true,
        routeId: target.routeId,
        vehicleId: target.vehicleId,
        message: 'Prueba E2E de ocultamiento inmediato SOS.',
      },
    });
    expect(sosRes.status()).toBe(201);
    const sosId = (await sosRes.json()).sos.id as string;

    // La unidad NO debe aparecer en el feed público tras el SOS
    const liveAfterRes = await request.get(`${API_BASE}/api/v1/vehicles/live`);
    const liveAfter = (await liveAfterRes.json()).vehicles as Array<{ vehicleId: string }>;
    expect(liveAfter.some((v) => v.vehicleId === target.vehicleId)).toBe(false);

    // La alerta SÍ debe seguir visible para el Centro de Monitoreo C5 / SEMOV
    const adminLogin = await request.post(`${API_BASE}/api/v1/auth/login`, {
      data: { username: 'semov.admin', password: 'EdenEdomex2026!', deviceId: 'pw-e2e-c5' },
    });
    expect(adminLogin.ok()).toBeTruthy();
    const adminToken = (await adminLogin.json()).accessToken as string;

    const c5Res = await request.get(`${API_BASE}/api/v1/sos/alerts`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(c5Res.ok()).toBeTruthy();
    const alerts = (await c5Res.json()).alerts as Array<{ id: string }>;
    expect(alerts.some((a) => a.id === sosId)).toBe(true);

    // Resolver la alerta para dejar el feed público limpio
    await request.patch(`${API_BASE}/api/v1/sos/alerts/${sosId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        status: 'RESOLVED',
        resolutionNotes: 'Prueba E2E completada.',
      },
    });
  });
});
