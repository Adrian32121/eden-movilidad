import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const API_BASE = 'http://localhost:4000';
const CONSOLE_URL = 'http://localhost:5173';
const DRIVER_URL = 'http://localhost:5174';
const CITIZEN_URL = 'http://localhost:5175';
const EVIDENCE_DIR = resolve(process.cwd(), 'docs/evidence/fase-9b');

mkdirSync(EVIDENCE_DIR, { recursive: true });

const JARGON_BLACKLIST_RE =
  /\b(multimodal|nodos?|SQLite|WAL|OTP|Ed25519|VAPID|PSP|tokenizada|endpoint|payload|telemetr[ií]a|latencia|HUD|PAX-ANON|EDENQR1|NONCE)\b|<=\s*3\s*min/gi;

test.describe('Fase 9B — Ajustes, Modo Claro/Oscuro, Cero Jerga, Readiness y Batch QR -> ERP', () => {
  test('1. citizen-app: Ajustes completos, Modo Claro/Oscuro, letra Grande, Mi Casa y 0 jerga técnica', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(CITIZEN_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3200);

    // 0 jerga técnica en vista principal ciudadana
    const homeText = await page.locator('body').innerText();
    expect(homeText.match(JARGON_BLACKLIST_RE) ?? []).toEqual([]);

    // Abrir Centro de Ajustes
    await page.getByRole('button', { name: 'Abrir ajustes' }).click();
    await expect(page.getByRole('dialog', { name: /Ajustes y personalización/i })).toBeVisible();

    // Cambiar a Modo Claro + Tamaño de letra Grande + guardar Mi Casa
    await page.getByRole('button', { name: /Claro/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'solar');
    await page.getByRole('button', { name: 'Grande', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-font-scale', 'large');
    await page.getByRole('button', { name: 'Guardar aquí' }).first().click();

    // Verificar 0 jerga técnica dentro del modal de Ajustes
    const modalText = await page.getByRole('dialog', { name: /Ajustes y personalización/i }).innerText();
    expect(modalText.match(JARGON_BLACKLIST_RE) ?? []).toEqual([]);

    await page.waitForTimeout(450);
    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '01-citizen-settings-light.png'),
      fullPage: false,
    });

    // Cerrar y capturar Modo Claro con acceso rápido 'Ir a Mi Casa'
    await page.getByRole('button', { name: 'Cerrar ajustes' }).click();
    await page.waitForTimeout(1400);
    await expect(page.getByRole('button', { name: 'Ir a Mi Casa' })).toBeVisible();
    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '02-citizen-light-mode.png'),
      fullPage: false,
    });

    // Volver a Modo Oscuro y confirmar persistencia de 'Ir a Mi Casa'
    await page.getByRole('button', { name: 'Abrir ajustes' }).click();
    await page.getByRole('button', { name: /Oscuro/i }).click();
    await page.getByRole('button', { name: 'Cerrar ajustes' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    await page.waitForTimeout(1400);
    await expect(page.getByRole('button', { name: 'Ir a Mi Casa' })).toBeVisible();
    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '03-citizen-dark-home.png'),
      fullPage: false,
    });
  });

  test('2. driver-app: Cero jerga técnica, Ajustes Rápidos y Modo Claro/Oscuro cristalino', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(DRIVER_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2800);

    // Verificar 0 palabras de jerga técnica en Cabina
    const driverText = await page.locator('body').innerText();
    expect(driverText.match(JARGON_BLACKLIST_RE) ?? []).toEqual([]);

    // Abrir Ajustes Rápidos, cambiar a Modo Claro y letra Grande
    await page.getByRole('button', { name: 'Ajustes rápidos' }).click();
    await expect(page.getByRole('dialog', { name: /Ajustes rápidos de cabina/i })).toBeVisible();
    await page.getByRole('button', { name: /Claro/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'Grande', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-font-scale', 'large');
    await page.waitForTimeout(500);
    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '04-driver-light-settings.png'),
      fullPage: false,
    });
  });

  test('3. Batch QR offline -> Liquidaciones ERP + Indicador Sistema listo (/health/ready) en Modo Claro', async ({
    page,
    request,
  }) => {
    // 1. Verificar /api/v1/health/ready
    const readyRes = await request.get(`${API_BASE}/api/v1/health/ready`);
    expect(readyRes.ok()).toBeTruthy();
    expect((await readyRes.json()).status).toBe('ready');

    // 2. Recargar billetera, emitir 2 pases QR Ed25519 y drenarlos con POST /api/v1/payments/validate/batch
    await request.post(`${API_BASE}/api/v1/payments/wallet/topup`, {
      data: {
        walletId: 'wallet-citizen-demo',
        amountMinorMxn: 10000,
        pspToken: `tok_pw9b_${Date.now()}`,
        idempotencyKey: `pw9b-topup-${Date.now()}`,
      },
    });
    const qr1 = (
      await (
        await request.post(`${API_BASE}/api/v1/payments/qr/issue`, {
          data: { walletId: 'wallet-citizen-demo', maxFareMinorMxn: 2000, offlineAllowed: true },
        })
      ).json()
    ).pass.qrPayload as string;
    const qr2 = (
      await (
        await request.post(`${API_BASE}/api/v1/payments/qr/issue`, {
          data: { walletId: 'wallet-citizen-demo', maxFareMinorMxn: 2000, offlineAllowed: true },
        })
      ).json()
    ).pass.qrPayload as string;

    const drvLogin = await request.post(`${API_BASE}/api/v1/auth/login`, {
      data: { username: 'operador.toluca', password: 'Operador2026!', deviceId: 'pw9b-drv' },
    });
    expect(drvLogin.ok()).toBeTruthy();
    const drvToken = (await drvLogin.json()).accessToken as string;

    const batchRes = await request.post(`${API_BASE}/api/v1/payments/validate/batch`, {
      headers: { Authorization: `Bearer ${drvToken}` },
      data: {
        batchIdempotencyKey: `pw9b-batch-${Date.now()}`,
        deviceId: 'pw9b-web-cabin',
        vehicleId: 'veh-tol-247',
        items: [
          {
            idempotencyKey: `pw9b-item-a-${Date.now()}`,
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: qr1,
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
            validatedOffline: true,
          },
          {
            idempotencyKey: `pw9b-item-b-${Date.now()}`,
            mediaType: 'QR_DYNAMIC',
            qrPayloadOrCardUid: qr2,
            routeId: 'route-tol-01',
            vehicleId: 'veh-tol-247',
            fareMinorMxn: 1200,
            validatedOffline: true,
          },
        ],
      },
    });
    expect(batchRes.ok()).toBeTruthy();
    expect((await batchRes.json()).summary.settledCount).toBe(2);

    // 3. Abrir consola web, verificar 'Sistema listo', Liquidaciones ERP y Modo Claro
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(CONSOLE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3200);

    await expect(page.getByRole('button', { name: /Estado de servicios/i })).toContainText(
      'Sistema listo',
    );
    await page.getByRole('button', { name: /Estado de servicios/i }).click();
    await expect(page.getByText('Base de datos y rutas')).toBeVisible();
    await expect(page.getByText('Protección de emergencias (60 s)')).toBeVisible();

    const erpBtn = page.getByRole('button', { name: /Concesionaria|ERP|Flota y Taller/i }).first();
    await erpBtn.click();
    await page.waitForTimeout(700);
    await page.getByRole('tab', { name: 'Liquidaciones' }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText('Neto SPEI')).toBeVisible();

    await page.getByRole('button', { name: 'Alternar tema' }).click();
    await page.waitForTimeout(1400);
    await page.screenshot({
      path: resolve(EVIDENCE_DIR, '05-console-ready-light.png'),
      fullPage: false,
    });
  });
});
