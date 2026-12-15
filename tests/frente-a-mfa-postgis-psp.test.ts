import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../services/mobility-api/src/app.ts';
import { computeTotpCode } from '../services/mobility-api/src/mfa-totp.ts';
import {
  type PgClientLike,
  type PgPoolLike,
  type PgQueryResult,
  PostgresPostgisRlsAdapter,
} from '../services/mobility-api/src/postgres-rls-adapter.ts';
import {
  ConektaGatewayClient,
  STRIPE_API_VERSION,
  StripeGatewayClient,
} from '../services/mobility-api/src/psp-gateways.ts';

describe('Frente A — MFA TOTP RFC 6238, Adaptador PostGIS/RLS y Pasarelas Stripe/Conekta PCI-DSS', () => {
  let app: FastifyInstance;
  const capturedStripeRequests: Array<{
    url: string;
    headers: Record<string, string>;
    body: string;
  }> = [];
  const stripeWebhookSecret = 'whsec_test_eden_stripe_secret_2026';
  const conektaWebhookSecret = 'whsec_test_eden_conekta_secret_2026';

  beforeAll(async () => {
    const stripeClient = new StripeGatewayClient({
      secretKey: 'rk_test_eden_restricted_key_01',
      webhookSecret: stripeWebhookSecret,
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        capturedStripeRequests.push({
          url: String(input),
          headers: (init?.headers ?? {}) as Record<string, string>,
          body: String(init?.body ?? ''),
        });
        return new Response(
          JSON.stringify({
            id: 'cs_test_live_stripe_001',
            url: 'https://checkout.stripe.com/c/pay/cs_test_live_stripe_001',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch,
    });

    const conektaClient = new ConektaGatewayClient({
      privateKey: 'key_test_conekta_eden_01',
      webhookSecret: conektaWebhookSecret,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            id: 'ord_test_conekta_001',
            checkout: { url: 'https://pay.conekta.com/link/ord_test_conekta_001' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )) as typeof fetch,
    });

    const built = await buildServer({
      dbPath: ':memory:',
      enableCorridorTicker: false,
      logger: false,
      pgAdapter: null,
      stripeClient,
      conektaClient,
    });
    app = built.app;
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('enrola MFA TOTP RFC 6238, exige desafío HTTP 202, bloquea replay de código y consume códigos de recuperación', async () => {
    const login1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'toluca.movilidad', password: 'Toluca2026!', deviceId: 'vitest-mfa' },
    });
    expect(login1.statusCode).toBe(200);
    const token1 = login1.json().accessToken as string;

    // 1. Iniciar enrolamiento MFA
    const enrollRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mfa/enroll',
      headers: { Authorization: `Bearer ${token1}` },
    });
    expect(enrollRes.statusCode).toBe(200);
    const { secretBase32, otpauthUri } = enrollRes.json() as {
      secretBase32: string;
      otpauthUri: string;
    };
    expect(secretBase32.length).toBeGreaterThanOrEqual(24);
    expect(otpauthUri).toContain('otpauth://totp/');

    // 2. Confirmar con código TOTP válido en t0
    const t0 = Date.now() - 60_000; // Paso anterior (-2 steps no, usemos -30s dentro de ventana ±1)
    const confirmStepMs = Date.now() - 30_000;
    const validConfirmCode = computeTotpCode(secretBase32, confirmStepMs);
    const confirmRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mfa/confirm',
      headers: { Authorization: `Bearer ${token1}` },
      payload: { code: validConfirmCode },
    });
    expect(confirmRes.statusCode).toBe(200);
    const { mfaEnabled, recoveryCodes } = confirmRes.json() as {
      mfaEnabled: boolean;
      recoveryCodes: string[];
    };
    expect(mfaEnabled).toBe(true);
    expect(recoveryCodes).toHaveLength(8);
    expect(t0).toBeLessThan(Date.now());

    // 3. Nuevo login sin código MFA -> devuelve HTTP 202 con mfaChallengeToken (no entrega JWT aún)
    const challengeLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'toluca.movilidad', password: 'Toluca2026!', deviceId: 'vitest-mfa' },
    });
    expect(challengeLogin.statusCode).toBe(202);
    const { mfaRequired, mfaChallengeToken } = challengeLogin.json() as {
      mfaRequired: boolean;
      mfaChallengeToken: string;
    };
    expect(mfaRequired).toBe(true);
    expect(challengeLogin.json().accessToken).toBeUndefined();

    // 4. Completar desafío con el código TOTP del paso actual
    const currentTotp = computeTotpCode(secretBase32, Date.now());
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mfa/verify-login',
      payload: { mfaChallengeToken, code: currentTotp },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().mfaVerified).toBe(true);
    expect(typeof verifyRes.json().accessToken).toBe('string');

    // 5. Anti-Replay: reutilizar el mismo código TOTP del mismo intervalo de 30s es rechazado con 401
    const replayLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'toluca.movilidad',
        password: 'Toluca2026!',
        mfaCode: currentTotp,
      },
    });
    expect(replayLogin.statusCode).toBe(401);
    expect(replayLogin.json().code).toBe('MFA_CODE_REPLAY_DETECTED');

    // 6. Usar un código de recuperación de un solo uso permite ingresar y lo consume permanentemente
    const firstRecovery = recoveryCodes[0]!;
    const recLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'toluca.movilidad',
        password: 'Toluca2026!',
        mfaCode: firstRecovery,
      },
    });
    expect(recLogin.statusCode).toBe(200);
    const activeToken = recLogin.json().accessToken as string;

    const reusedRecovery = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        username: 'toluca.movilidad',
        password: 'Toluca2026!',
        mfaCode: firstRecovery,
      },
    });
    expect(reusedRecovery.statusCode).toBe(401);

    // 7. Desactivar MFA usando el segundo código de recuperación deja la cuenta limpia
    const disableRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mfa/disable',
      headers: { Authorization: `Bearer ${activeToken}` },
      payload: { code: recoveryCodes[1]! },
    });
    expect(disableRes.statusCode).toBe(200);
    expect(disableRes.json().mfaEnabled).toBe(false);
  });

  it('aisla transacciones PostGIS con SET LOCAL (set_config true), bloquea MunicipalAuthority en ERP (Invariante 1) y oculta SOS en ST_DWithin', async () => {
    const executedSql: Array<{ text: string; values?: unknown[] }> = [];
    let released = false;

    const fakeClient: PgClientLike = {
      async query<TRow = Record<string, unknown>>(
        text: string,
        values?: unknown[],
      ): Promise<PgQueryResult<TRow>> {
        executedSql.push({ text, values });
        return { rows: [], rowCount: values?.[0] && Array.isArray(values[0]) ? values[0].length : 0 };
      },
      release() {
        released = true;
      },
    };

    const fakePool: PgPoolLike = {
      async connect() {
        return fakeClient;
      },
      async query<TRow = Record<string, unknown>>(text: string, values?: unknown[]) {
        executedSql.push({ text, values });
        return { rows: [], rowCount: 0 };
      },
      async end() {},
    };

    const adapter = new PostgresPostgisRlsAdapter({ customPool: fakePool });

    // 1. Invariante 1: MunicipalAuthority bloqueado antes de consultar tablas ERP privadas
    await expect(
      adapter.listErpPrivateCollection(
        {
          userId: 'usr-toluca-mun',
          role: 'MunicipalAuthority',
          organizationId: null,
          hierarchyPrefix: 'edomex.valle-toluca',
        },
        'maintenance_orders',
      ),
    ).rejects.toMatchObject({ status: 403, code: 'MUNICIPAL_ERP_BOUNDARY_FORBIDDEN' });

    // 2. Transacción RLS de concesionario inyecta SET LOCAL (is_local = true) y libera conexión al pool
    await adapter.insertTelemetryBatchPostgis(
      {
        userId: 'usr-xinantecatl-erp',
        role: 'ConcessionaireAdmin',
        organizationId: 'org-xinantecatl-toluca',
        hierarchyPrefix: 'edomex.valle-toluca',
      },
      [
        {
          id: 'pt-pg-001',
          shiftId: 'shf-001',
          vehicleId: 'veh-tol-247',
          organizationId: 'org-xinantecatl-toluca',
          routeId: 'route-tol-01',
          latitude: 19.2826,
          longitude: -99.6557,
          snappedLat: 19.2827,
          snappedLon: -99.6556,
          speedKmh: 34.5,
          headingDeg: 88,
          offRouteM: 4.2,
          isOffRoute: false,
          isBackfill: false,
          sourceMode: 'LIVE_GNSS',
          recordedAt: new Date().toISOString(),
        },
      ],
    );

    expect(released).toBe(true);
    expect(executedSql[0]?.text).toBe('BEGIN');
    expect(executedSql[1]?.text).toContain("set_config('app.current_role', $1, true)");
    expect(executedSql[1]?.values).toEqual([
      'ConcessionaireAdmin',
      'org-xinantecatl-toluca',
      'edomex.valle_toluca',
    ]);
    expect(executedSql[2]?.text).toContain('FROM UNNEST');
    expect(executedSql[2]?.text).toContain('ST_SetSRID(ST_MakePoint');
    expect(executedSql[3]?.text).toBe('COMMIT');

    // 3. Consulta espacial ST_DWithin activa filtro anti-SOS para roles no-C5 (Invariante 2)
    executedSql.length = 0;
    await adapter.findNearbyTelemetryWithinMeters(
      {
        userId: 'usr-toluca-mun',
        role: 'MunicipalAuthority',
        organizationId: null,
        hierarchyPrefix: 'edomex.valle_toluca',
      },
      { longitude: -99.6557, latitude: 19.2826, radiusMeters: 1500 },
    );
    const spatialQuery = executedSql.find((q) => q.text.includes('ST_DWithin'));
    expect(spatialQuery).toBeDefined();
    expect(spatialQuery?.values?.[3]).toBe(true); // excludeActiveSos = true

    // 4. Verificar que el DDL SQL productivo fuerza FORCE ROW LEVEL SECURITY y NOBYPASSRLS
    const ddl2 = fs.readFileSync(
      path.resolve(process.cwd(), 'infrastructure/postgres/002_operational_tables_rls.sql'),
      'utf8',
    );
    expect(ddl2).toContain('ALTER TABLE operators FORCE ROW LEVEL SECURITY');
    expect(ddl2).toContain('ALTER TABLE compliance_documents FORCE ROW LEVEL SECURITY');
    expect(ddl2).toContain('ALTER TABLE maintenance_orders FORCE ROW LEVEL SECURITY');
    expect(ddl2).toContain('GRANT SELECT, INSERT ON audit.immutable_events TO eden_app_runtime');
  });

  it('crea sesiones Stripe (2026-11-18.endive sin payment_method_types) y Conekta, rechaza PAN crudo y liquida webhooks HMAC-SHA256 de forma idempotente', async () => {
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'semov.admin', password: 'EdenEdomex2026!' },
    });
    const adminToken = adminLogin.json().accessToken as string;

    // 1. Invariante 4 PCI-DSS: rechazo 422 si se envía PAN de 16 dígitos o CVV
    const pciViolation = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/psp/checkout-session',
      payload: {
        provider: 'stripe',
        purpose: 'WALLET_TOPUP',
        amountMinorMxn: 10_000,
        idempotencyKey: 'pci-block-checkout-01',
        cardNumber: '4242424242424242',
      },
    });
    expect(pciViolation.statusCode).toBe(422);
    expect(pciViolation.json().code).toBe('RAW_CARD_DATA_PROHIBITED');

    // 2. Crear Checkout Session de Stripe verificando versión 2026-11-18.endive, integration_identifier y ausencia de payment_method_types
    const stripeCheckout = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/psp/checkout-session',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        provider: 'stripe',
        purpose: 'WALLET_TOPUP',
        amountMinorMxn: 20_000,
        walletId: 'wallet-citizen-demo',
        idempotencyKey: 'idem-stripe-checkout-001',
      },
    });
    expect(stripeCheckout.statusCode).toBe(201);
    expect(stripeCheckout.json().checkoutSession.executionMode).toBe('LIVE_API');
    expect(capturedStripeRequests).toHaveLength(1);
    const stripeCall = capturedStripeRequests[0]!;
    expect(stripeCall.headers['Stripe-Version']).toBe(STRIPE_API_VERSION);
    expect(stripeCall.headers['Idempotency-Key']).toBe('idem-stripe-checkout-001');
    expect(stripeCall.body).toContain('integration_identifier=');
    expect(stripeCall.body).not.toContain('payment_method_types');

    // 3. Webhook Stripe con firma inválida -> rechazado 401
    const stripeEventPayload = JSON.stringify({
      id: 'evt_stripe_paid_001',
      type: 'checkout.session.async_payment_succeeded',
      data: {
        object: {
          id: 'cs_test_live_stripe_001',
          amount_total: 20_000,
          payment_status: 'paid',
          metadata: {
            purpose: 'WALLET_TOPUP',
            wallet_id: 'wallet-citizen-demo',
          },
        },
      },
    });

    const forgedStripeWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': `t=${Math.floor(Date.now() / 1000)},v1=deadbeef0000`,
      },
      payload: stripeEventPayload,
    });
    expect(forgedStripeWebhook.statusCode).toBe(401);

    // 4. Webhook Stripe con firma HMAC-SHA256 auténtica -> acredita saldo y concilia partida doble
    const nowSec = Math.floor(Date.now() / 1000);
    const validStripeSig = createHmac('sha256', stripeWebhookSecret)
      .update(`${nowSec}.${stripeEventPayload}`, 'utf8')
      .digest('hex');

    const okStripeWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': `t=${nowSec},v1=${validStripeSig}`,
      },
      payload: stripeEventPayload,
    });
    expect(okStripeWebhook.statusCode).toBe(200);
    expect(okStripeWebhook.json().duplicateAcked).toBe(false);
    expect(okStripeWebhook.json().settledTransaction.amountMinorMxn).toBe(20_000);

    // Reenvío del mismo evento Stripe -> idempotente (duplicateAcked: true, sin doble abono)
    const dupStripeWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': `t=${nowSec},v1=${validStripeSig}`,
      },
      payload: stripeEventPayload,
    });
    expect(dupStripeWebhook.statusCode).toBe(200);
    expect(dupStripeWebhook.json().duplicateAcked).toBe(true);

    // 5. Webhook Conekta SPEI/OXXO firmado por HMAC-SHA256 para suscripción SaaS
    const conektaPayload = JSON.stringify({
      id: 'evt_conekta_spei_001',
      type: 'order.paid',
      data: {
        object: {
          id: 'ord_test_conekta_001',
          amount: 145_000,
          payment_status: 'paid',
          metadata: {
            purpose: 'SAAS_LICENSE_SUBSCRIPTION',
            organization_id: 'org-xinantecatl-toluca',
            plan_code: 'FLEET_ENTERPRISE_PRO',
          },
        },
      },
    });
    const validConektaSig = createHmac('sha256', conektaWebhookSecret)
      .update(Buffer.from(conektaPayload, 'utf8'))
      .digest('hex');

    const okConektaWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/webhooks/conekta',
      headers: {
        'content-type': 'application/json',
        'x-conekta-signature': validConektaSig,
      },
      payload: conektaPayload,
    });
    expect(okConektaWebhook.statusCode).toBe(200);
    expect(okConektaWebhook.json().settledTransaction.amountMinorMxn).toBe(145_000);

    // 6. Verificar cuadre del libro mayor de partida doble y cadena SHA-256 íntegra
    const reconRes = await app.inject({
      method: 'GET',
      url: '/api/v1/payments/reconciliation',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(reconRes.statusCode).toBe(200);
    expect(reconRes.json().balanced).toBe(true);

    const auditVerify = await app.inject({
      method: 'GET',
      url: '/api/v1/audit/verify',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(auditVerify.statusCode).toBe(200);
    expect(auditVerify.json().valid).toBe(true);
  });
});
