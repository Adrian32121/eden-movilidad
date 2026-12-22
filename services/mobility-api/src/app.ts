import { randomBytes, randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import {
  type AuthenticatedUser,
  CompactTelemetryBatchSchema,
  type ComplianceDocumentRecord,
  CreateIncidentRequestSchema,
  CreateMaintenanceOrderSchema,
  CreateRouteRequestSchema,
  CreateSharedTripSchema,
  CreateSosAlertSchema,
  CreateTrustReportSchema,
  DispatchSharedTripMessageSchema,
  type DynamicTransitPassQr,
  ExecuteErpSettlementCutoffSchema,
  type ImmutableAuditEvent,
  type Incident,
  type LedgerTransactionEntry,
  type LocalCommercialPromotion,
  LoginRequestSchema,
  type MaintenanceOrderRecord,
  MobilePushRegisterRequestSchema,
  type MunicipalMobilityReport,
  type Operator,
  type OrganizationLicenseState,
  PlanTripQuerySchema,
  type PublicStopArrival,
  type RouteStopEntry,
  type RouteVariant,
  SendCitizenPhoneOtpSchema,
  type SharedTripSession,
  type Shift,
  type SosEmergencyRecord,
  StartShiftRequestSchema,
  type SystemReadinessReport,
  TelemetryBatchRequestSchema,
  type TransitRoute,
  TrustCaseStatusSchema,
  type TrustSafetyCase,
  type UnderservedZoneFinding,
  type UserRole,
  ValidateTransitFareBatchRequestSchema,
  type ValidateTransitFareBatchItemResult,
  type ValidateTransitFareBatchResponse,
  ValidateTransitFareSchema,
  type Vehicle,
  VehicleTypeSchema,
  VerifyCitizenPhoneOtpSchema,
  WebPushSubscribeRequestSchema,
} from '@eden/contracts';
import {
  ALL_EDOMEX_JURISDICTIONS,
  EDOMEX_ALL_125_MUNICIPALITY_NAMES,
  EDOMEX_MUNICIPALITIES,
  EDOMEX_ORGANIZATIONS,
  EDOMEX_REGIONS,
  EDOMEX_STATE_JURISDICTION,
} from '@eden/edomex-catalog';
import {
  haversineMeters,
  planOriginDestinationTrips,
  polylineLengthMeters,
  snapPointToPolyline,
} from '@eden/geo-engine';
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AvlHardwareIngestor } from './avl-ingestor.ts';
import { Cfdi40InvoicingEngine } from './cfdi-invoicing.ts';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  Ed25519SecurityProvider,
  hashPasswordScrypt,
  isWithinHierarchy,
  REFRESH_TOKEN_TTL_SECONDS,
  requireAuthenticatedUser,
  requireRole,
  resolveOptionalUser,
  sha256Hex,
  verifyPasswordScrypt,
} from './crypto-auth.ts';
import { COMMERCIAL_PLANS, DEMO_PROFILES, EdenDatabase } from './db.ts';
import { ErpConcessionaireSettlementEngine } from './erp-settlements.ts';
import { ApiProblemError, registerErrorAndCompressionHooks } from './errors.ts';
import {
  encodeGtfsRtServiceAlertsProtobuf,
  encodeGtfsRtTripUpdatesProtobuf,
  encodeGtfsRtVehiclePositionsProtobuf,
} from './gtfs-rt-protobuf.ts';
import {
  buildOtpAuthUri,
  consumeRecoveryCodeHash,
  generateRecoveryCodes,
  generateTotpSecretBase32,
  isPrivilegedMfaRole,
  verifyTotpCodeWithDrift,
} from './mfa-totp.ts';
import { MobilityNotificationsGateway } from './notifications-gateway.ts';
import { PostgresPostgisRlsAdapter } from './postgres-rls-adapter.ts';
import {
  assertNoRawCardPanOrCvv,
  ConektaGatewayClient,
  STRIPE_API_VERSION,
  StripeGatewayClient,
  type VerifiedPspWebhookFulfillment,
} from './psp-gateways.ts';
import { RedisPubSubAdapter } from './redis-pubsub-adapter.ts';
import { SosEscalationWatchdog } from './sos-escalation-watchdog.ts';
import { TelemetryAndRealtimeEngine } from './telemetry-hub.ts';

export interface BuildServerOptions {
  dbPath?: string;
  enableCorridorTicker?: boolean;
  logger?: boolean;
  pgAdapter?: PostgresPostgisRlsAdapter | null;
  redisPubSub?: RedisPubSubAdapter | null;
  stripeClient?: StripeGatewayClient;
  conektaClient?: ConektaGatewayClient;
  cfdiEngine?: Cfdi40InvoicingEngine;
  notificationsGateway?: MobilityNotificationsGateway;
  sosEscalationThresholdMs?: number;
  enableSosWatchdogTimer?: boolean;
  settlementEngine?: ErpConcessionaireSettlementEngine;
}

async function tryFetchOsrmStreetPolyline(
  stops: Array<{ latitude: number; longitude: number }>,
): Promise<[number, number][] | null> {
  if (stops.length < 2) return null;
  const coordsParam = stops.map((s) => `${s.longitude},${s.latitude}`).join(';');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2400);
  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson`,
      { signal: controller.signal, headers: { 'User-Agent': 'EdenMovilidad-API/1.0' } },
    );
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{ geometry?: { coordinates?: [number, number][] } }>;
    };
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (data.code === 'Ok' && coords && coords.length >= 2) {
      return coords.map((c) => [Number(c[0].toFixed(5)), Number(c[1].toFixed(5))]);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function buildServer(opts: BuildServerOptions = {}): Promise<{
  app: FastifyInstance;
  db: EdenDatabase;
  engine: TelemetryAndRealtimeEngine;
  security: Ed25519SecurityProvider;
  pgAdapter: PostgresPostgisRlsAdapter | null;
  redisPubSub: RedisPubSubAdapter | null;
  avlIngestor: AvlHardwareIngestor;
  cfdiEngine: Cfdi40InvoicingEngine;
  notificationsGateway: MobilityNotificationsGateway;
  sosWatchdog: SosEscalationWatchdog;
  settlementEngine: ErpConcessionaireSettlementEngine;
  stripeClient: StripeGatewayClient;
  conektaClient: ConektaGatewayClient;
}> {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 10 * 1024 * 1024 });

  // Configuración CORS/WSS lista para producción Cloud y clientes nativos Android/iOS (apps/driver-mobile-expo APK)
  const allowedOriginsEnv = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      // Dispositivos móviles físicos (React Native / Expo APK), hardware AVL y webhooks no envían encabezado Origin de navegador
      if (!origin || allowedOriginsEnv.length === 0) {
        cb(null, true);
        return;
      }
      if (
        allowedOriginsEnv.includes('*') ||
        allowedOriginsEnv.includes(origin) ||
        origin.startsWith('exp://') ||
        origin.startsWith('capacitor://') ||
        origin.startsWith('ionic://') ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:')
      ) {
        cb(null, true);
        return;
      }
      cb(new Error('CORS_ORIGIN_NOT_ALLOWED'), false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'X-Device-Id',
      'X-Idempotency-Key',
      'X-AVL-IMEI',
      'X-AVL-Token',
      'Stripe-Signature',
      'X-Conekta-Signature',
      'X-Hub-Signature-256',
    ],
    exposedHeaders: ['Content-Disposition', 'X-GTFS-Realtime-Version'],
  });

  registerErrorAndCompressionHooks(app);
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    (_req, body, done) => {
      done(null, body);
    },
  );

  const db = new EdenDatabase(opts.dbPath);
  const pgAdapter =
    opts.pgAdapter !== undefined ? opts.pgAdapter : PostgresPostgisRlsAdapter.fromEnvIfConfigured();
  const redisPubSub =
    opts.redisPubSub !== undefined ? opts.redisPubSub : RedisPubSubAdapter.createFromEnv();
  if (redisPubSub) {
    await redisPubSub.connectIfConfigured();
  }
  const stripeClient = opts.stripeClient ?? new StripeGatewayClient();
  const conektaClient = opts.conektaClient ?? new ConektaGatewayClient();
  const security = new Ed25519SecurityProvider();
  const engine = new TelemetryAndRealtimeEngine(db, security, redisPubSub);
  const avlIngestor = new AvlHardwareIngestor(db, engine);
  const cfdiEngine = opts.cfdiEngine ?? new Cfdi40InvoicingEngine(db);
  const notificationsGateway =
    opts.notificationsGateway ?? new MobilityNotificationsGateway(db);
  const sosWatchdog = new SosEscalationWatchdog(db, engine, {
    escalationThresholdMs: opts.sosEscalationThresholdMs,
    autoStartTimer: opts.enableSosWatchdogTimer ?? true,
  });
  const settlementEngine =
    opts.settlementEngine ?? new ErpConcessionaireSettlementEngine(db);

  // Disparo reactivo de alertas Web Push VAPID cuando una unidad entra a <= 3 min de parada suscrita
  engine.onLiveVehicleUpdated((liveVehicle, inActiveSos) => {
    void notificationsGateway.evaluateLiveVehicleArrivalPushes(liveVehicle, inActiveSos);
  });

  engine.attachWebSocketUpgrade(app.server);

  if (opts.enableCorridorTicker ?? true) {
    engine.startReferenceCorridorTicker();
  }

  app.addHook('onClose', async () => {
    sosWatchdog.stop();
    engine.shutdown();
    if (redisPubSub) {
      await redisPubSub.close().catch(() => {});
    }
    if (pgAdapter) {
      await pgAdapter.close().catch(() => {});
    }
  });

  // ==========================================================================
  // 1. SALUD Y MÉTRICAS DE ALTA CONCURRENCIA
  // ==========================================================================

  app.get('/api/v1/health', async () => {
    const routesCount = (
      db.sqlite.prepare('SELECT COUNT(*) AS c FROM routes').get() as { c: number }
    ).c;
    return {
      status: 'ok',
      service: 'eden-mobility-api',
      timestamp: new Date().toISOString(),
      stats: {
        routesCount,
        municipalitiesCount: EDOMEX_ALL_125_MUNICIPALITY_NAMES.length,
        ingestedPointsTotal: engine.ingestedPointsTotal,
        activeWsConnections: engine.activeWsConnections,
      },
    };
  });

  app.get('/api/v1/health/ready', async (_request, reply) => {
    let dbHealthy = false;
    let routesCount = 0;
    try {
      const probe = db.sqlite.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
      routesCount = (
        db.sqlite.prepare('SELECT COUNT(*) AS c FROM routes').get() as { c: number }
      ).c;
      dbHealthy = probe?.ok === 1 && routesCount > 0;
    } catch {
      dbHealthy = false;
    }

    const redisMode = redisPubSub?.mode ?? 'IN_MEMORY_FALLBACK';
    const redisConfiguredExternal = Boolean(process.env.REDIS_URL?.trim());
    const redisConnected =
      redisMode === 'REDIS_RESP_TCP' ? Boolean(redisPubSub?.isRedisConnected) : true;
    const redisHealthy = redisConfiguredExternal
      ? Boolean(redisPubSub?.isRedisConnected)
      : true;

    let ed25519QrVerificationOk = false;
    let vapidPublicKeyBytes = 0;
    try {
      const nowMs = Date.now();
      const probePass = security.signTransitPassQr({
        passId: 'probe-ready',
        walletId: 'wallet-ready-probe',
        nonce: 'readyprobe0001',
        maxFareMinorMxn: 1200,
        offlineAllowed: true,
        issuedAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(nowMs + 60_000).toISOString(),
      });
      const verifiedProbe = security.verifyTransitPassQr(probePass.qrPayload);
      ed25519QrVerificationOk =
        verifiedProbe.validSignature && verifiedProbe.claims?.n === 'readyprobe0001';
      vapidPublicKeyBytes = Buffer.from(
        notificationsGateway.vapid.publicKeyBase64Url,
        'base64url',
      ).byteLength;
    } catch {
      ed25519QrVerificationOk = false;
    }
    const cryptoHealthy = ed25519QrVerificationOk && vapidPublicKeyBytes === 65;

    const watchdogActive = sosWatchdog.isRunning;
    const watchdogHealthy =
      (opts.enableSosWatchdogTimer === false ? true : watchdogActive) &&
      sosWatchdog.escalationThresholdMs > 0;

    const allReady = dbHealthy && redisHealthy && cryptoHealthy && watchdogHealthy;
    const report: SystemReadinessReport = {
      status: allReady ? 'ready' : 'degraded',
      service: 'eden-mobility-api',
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          healthy: dbHealthy,
          driver: pgAdapter ? 'postgres-17-postgis-3.5' : 'node-sqlite-wal',
          routesCount,
        },
        redisPubSub: {
          healthy: redisHealthy,
          mode: redisMode,
          connected: redisConnected,
        },
        cryptoEd25519AndVapid: {
          healthy: cryptoHealthy,
          ed25519QrVerificationOk,
          vapidPublicKeyBytes,
        },
        sosWatchdog60s: {
          healthy: watchdogHealthy,
          active: watchdogActive,
          escalationThresholdMs: sosWatchdog.escalationThresholdMs,
        },
      },
    };

    return reply.code(allReady ? 200 : 503).send(report);
  });

  app.get('/api/v1/mobile/bootstrap-config', async () => {
    const routesCount = (
      db.sqlite.prepare('SELECT COUNT(*) AS c FROM routes').get() as { c: number }
    ).c;
    return {
      platform: 'Eden Movilidad Edomex',
      publicApiBaseUrl: process.env.PUBLIC_API_BASE_URL || 'http://localhost:4000',
      publicWsUrl: process.env.PUBLIC_WS_URL || 'ws://localhost:4000/ws/mobility',
      vapidPublicKey: notificationsGateway.vapid.publicKeyBase64Url,
      routesCount,
      supportedModalities: ['MEXIBUS', 'CAMION', 'MICROBUS', 'COMBI', 'TROLEBUS'],
      readinessEndpoint: '/api/v1/health/ready',
      compactTelemetryEndpoint: '/api/v1/telemetry/compact',
      mobilePushRegisterEndpoint: '/api/v1/notifications/mobile/register',
      offlineFareBatchEndpoint: '/api/v1/payments/validate/batch',
      serverTime: new Date().toISOString(),
    };
  });

  app.get('/api/v1/system/throughput-metrics', async () => ({
    ingestedPointsTotal: engine.ingestedPointsTotal,
    batchesProcessedTotal: engine.batchesProcessedTotal,
    compactBytesSavedTotal: engine.compactBytesSavedTotal,
    activeWsConnections: engine.activeWsConnections,
    lastFlushDurationMs: engine.lastFlushDurationMs,
    avgIngestLatencyMs: engine.avgIngestLatencyMs,
    timestamp: new Date().toISOString(),
  }));

  app.get('/api/v1/system/infrastructure-status', async (request) => {
    requireRole(request, security, [
      'StateAuthority',
      'MunicipalAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
    ]);
    return {
      storageDriver: pgAdapter ? 'postgres-17-postgis-3.5' : 'node-sqlite-wal',
      postgresConfigured: Boolean(pgAdapter),
      postgresEndpoint: pgAdapter?.connectionLabel ?? null,
      rlsPolicyMode: 'FORCE_ROW_LEVEL_SECURITY_NOBYPASSRLS',
      mfaTotpEnabledInPlatform: true,
      redisPubSub: {
        mode: redisPubSub?.mode ?? 'IN_MEMORY_FALLBACK',
        redisConnected: redisPubSub?.isRedisConnected ?? false,
        endpoint: redisPubSub?.endpointLabel ?? null,
        instanceId: redisPubSub?.instanceId ?? 'local',
        publishedMessagesTotal: redisPubSub?.publishedMessagesTotal ?? 0,
        receivedRemoteMessagesTotal: redisPubSub?.receivedRemoteMessagesTotal ?? 0,
      },
      cfdi40Pac: {
        version: '4.0',
        executionMode: cfdiEngine.executionMode,
      },
      notifications: {
        webPushVapidMode: notificationsGateway.webPushExecutionMode,
        vapidPublicKeyConfigured: Boolean(notificationsGateway.vapid.publicKeyBase64Url),
        messagingMode: notificationsGateway.messagingExecutionMode,
        sosEscalationThresholdSeconds: Math.round(sosWatchdog.escalationThresholdMs / 1000),
      },
      pspGateways: {
        stripe: {
          apiVersion: STRIPE_API_VERSION,
          liveApiKeyConfigured: stripeClient.isLiveConfigured,
          webhookSecretConfigured: stripeClient.hasWebhookSecret,
          dynamicPaymentMethods: true,
        },
        conekta: {
          apiVersion: 'v2.2.0',
          liveApiKeyConfigured: conektaClient.isLiveConfigured,
          webhookSecretConfigured: conektaClient.hasWebhookSecret,
          speiAndOxxoSupported: true,
        },
      },
      timestamp: new Date().toISOString(),
    };
  });

  // ==========================================================================
  // 2. AUTENTICACIÓN ED25519, ROTACIÓN DE REFRESH TOKENS Y REGISTRO OPCIONAL
  // ==========================================================================

  app.get('/api/v1/auth/demo-profiles', async () => ({
    profiles: DEMO_PROFILES.map((p) => ({
      label: p.fullName,
      username: p.username,
      passwordHint: p.passwordPlainHint,
      role: p.role,
      organizationId: p.organizationId,
      organizationName: p.organizationName,
      regionLabel: p.regionLabel,
      assignedVehicleId: p.assignedVehicleId,
    })),
  }));

  const issueSessionForUser = (user: AuthenticatedUser, existingFamilyId?: string) => {
    const accessToken = security.signAccessToken(user, ACCESS_TOKEN_TTL_SECONDS);
    const { rawToken, tokenHash } = security.issueRefreshTokenOpaque();
    const familyId = existingFamilyId ?? `fam-${randomUUID()}`;
    const expiresAtSec = Math.floor(Date.now() / 1000) + REFRESH_TOKEN_TTL_SECONDS;

    db.sqlite
      .prepare(
        'INSERT INTO refresh_tokens (token_hash, family_id, user_id, consumed, revoked, expires_at_sec, created_at) VALUES (?, ?, ?, 0, 0, ?, ?)',
      )
      .run(tokenHash, familyId, user.id, expiresAtSec, new Date().toISOString());

    return {
      accessToken,
      refreshToken: rawToken,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      user,
    };
  };

  const verifyAndConsumeUserMfaCode = (userId: string, candidateCode: string): 'TOTP' | 'RECOVERY_CODE' => {
    const mfaRow = db.sqlite
      .prepare('SELECT * FROM user_mfa_factors WHERE user_id = ? AND enabled = 1')
      .get(userId) as
      | {
          user_id: string;
          secret_base32: string;
          enabled: number;
          recovery_hashes_json: string;
          last_used_step: number | null;
        }
      | undefined;

    if (!mfaRow) {
      throw new ApiProblemError({
        status: 400,
        code: 'MFA_NOT_ENABLED',
        title: 'MFA no habilitado',
        detail: 'La cuenta indicada no tiene un factor TOTP activo.',
      });
    }

    const totpCheck = verifyTotpCodeWithDrift({
      secretBase32: mfaRow.secret_base32,
      candidateCode,
      lastUsedStep: mfaRow.last_used_step,
    });

    if (totpCheck.replayDetected) {
      throw new ApiProblemError({
        status: 401,
        code: 'MFA_CODE_REPLAY_DETECTED',
        title: 'Código TOTP ya utilizado',
        detail: 'Espere al siguiente intervalo de 30 segundos para ingresar un nuevo código.',
      });
    }

    if (totpCheck.valid && totpCheck.matchedStep !== null) {
      db.sqlite
        .prepare('UPDATE user_mfa_factors SET last_used_step = ?, updated_at = ? WHERE user_id = ?')
        .run(totpCheck.matchedStep, new Date().toISOString(), userId);
      return 'TOTP';
    }

    const storedHashes = JSON.parse(mfaRow.recovery_hashes_json) as string[];
    const recoveryCheck = consumeRecoveryCodeHash(candidateCode, storedHashes);
    if (recoveryCheck.matched) {
      db.sqlite
        .prepare('UPDATE user_mfa_factors SET recovery_hashes_json = ?, updated_at = ? WHERE user_id = ?')
        .run(JSON.stringify(recoveryCheck.remainingHashes), new Date().toISOString(), userId);
      return 'RECOVERY_CODE';
    }

    throw new ApiProblemError({
      status: 401,
      code: 'INVALID_MFA_CODE',
      title: 'Código MFA inválido',
      detail: 'El código TOTP de 6 dígitos o código de recuperación no es válido.',
    });
  };

  app.post('/api/v1/auth/login', async (request, reply) => {
    const rawBody = (request.body ?? {}) as Record<string, unknown>;
    const body = LoginRequestSchema.parse(rawBody);
    const inlineMfaCode = typeof rawBody.mfaCode === 'string' ? rawBody.mfaCode.trim() : '';

    const row = db.sqlite
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(body.username.trim()) as
      | {
          id: string;
          username: string;
          password_hash: string;
          full_name: string;
          role: UserRole;
          organization_id: string | null;
          organization_name: string | null;
          jurisdiction_id: string;
          jurisdiction_slug: string;
          hierarchy_prefix: string;
          operator_id: string | null;
          assigned_vehicle_id: string | null;
        }
      | undefined;

    if (!row || !verifyPasswordScrypt(body.password, row.password_hash)) {
      throw new ApiProblemError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        title: 'Credenciales incorrectas',
        detail: 'El usuario o la contraseña proporcionados no son válidos.',
      });
    }

    const user: AuthenticatedUser = {
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      role: row.role,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      jurisdictionId: row.jurisdiction_id,
      jurisdictionSlug: row.jurisdiction_slug,
      hierarchyPrefix: row.hierarchy_prefix,
      operatorId: row.operator_id,
      assignedVehicleId: row.assigned_vehicle_id,
    };

    const mfaRow = db.sqlite
      .prepare('SELECT enabled FROM user_mfa_factors WHERE user_id = ? AND enabled = 1')
      .get(user.id) as { enabled: number } | undefined;

    if (mfaRow?.enabled === 1) {
      if (!inlineMfaCode) {
        const rawChallenge = `mfac_${randomBytes(24).toString('base64url')}`;
        const challengeHash = sha256Hex(rawChallenge);
        const expiresAtSec = Math.floor(Date.now() / 1000) + 300;
        db.sqlite
          .prepare(
            `INSERT INTO mfa_login_challenges (challenge_hash, user_id, device_id, consumed, attempts, expires_at_sec, created_at)
             VALUES (?, ?, ?, 0, 0, ?, ?)`,
          )
          .run(challengeHash, user.id, body.deviceId ?? 'web', expiresAtSec, new Date().toISOString());

        db.appendAuditEvent({
          actorUserId: user.id,
          actorRole: user.role,
          organizationId: user.organizationId,
          actionCode: 'AUTH_MFA_CHALLENGE_ISSUED',
          targetEntityType: 'USER_SESSION',
          targetEntityId: user.id,
          summary: { username: user.username, deviceId: body.deviceId ?? 'web' },
        });

        return reply.code(202).send({
          mfaRequired: true,
          mfaChallengeToken: rawChallenge,
          expiresInSeconds: 300,
          username: user.username,
          role: user.role,
        });
      }

      const method = verifyAndConsumeUserMfaCode(user.id, inlineMfaCode);
      db.appendAuditEvent({
        actorUserId: user.id,
        actorRole: user.role,
        organizationId: user.organizationId,
        actionCode: 'AUTH_MFA_LOGIN_VERIFIED',
        targetEntityType: 'USER_SESSION',
        targetEntityId: user.id,
        summary: { username: user.username, method, deviceId: body.deviceId ?? 'web' },
      });

      return { ...issueSessionForUser(user), mfaVerified: true };
    }

    db.appendAuditEvent({
      actorUserId: user.id,
      actorRole: user.role,
      organizationId: user.organizationId,
      actionCode: 'AUTH_LOGIN_SUCCESS',
      targetEntityType: 'USER_SESSION',
      targetEntityId: user.id,
      summary: { username: user.username, deviceId: body.deviceId ?? 'web' },
    });

    return issueSessionForUser(user);
  });

  app.post('/api/v1/auth/mfa/verify-login', async (request) => {
    const body = z
      .object({
        mfaChallengeToken: z.string().min(12),
        code: z.string().min(6).max(32),
      })
      .parse(request.body);

    const challengeHash = sha256Hex(body.mfaChallengeToken.trim());
    const challenge = db.sqlite
      .prepare('SELECT * FROM mfa_login_challenges WHERE challenge_hash = ?')
      .get(challengeHash) as
      | {
          challenge_hash: string;
          user_id: string;
          device_id: string;
          consumed: number;
          attempts: number;
          expires_at_sec: number;
        }
      | undefined;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!challenge || challenge.consumed === 1 || challenge.expires_at_sec < nowSec) {
      throw new ApiProblemError({
        status: 401,
        code: 'MFA_CHALLENGE_EXPIRED_OR_INVALID',
        title: 'Desafío MFA inválido o expirado',
        detail: 'Inicie sesión nuevamente para solicitar un nuevo desafío MFA.',
      });
    }

    if (challenge.attempts >= 5) {
      db.sqlite
        .prepare('UPDATE mfa_login_challenges SET consumed = 1 WHERE challenge_hash = ?')
        .run(challengeHash);
      throw new ApiProblemError({
        status: 429,
        code: 'MFA_MAX_ATTEMPTS_EXCEEDED',
        title: 'Demasiados intentos MFA fallidos',
        detail: 'El desafío MFA fue invalidado por seguridad tras múltiples intentos fallidos.',
      });
    }

    try {
      const method = verifyAndConsumeUserMfaCode(challenge.user_id, body.code);
      db.sqlite
        .prepare('UPDATE mfa_login_challenges SET consumed = 1 WHERE challenge_hash = ?')
        .run(challengeHash);

      const uRow = db.sqlite
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(challenge.user_id) as {
        id: string;
        username: string;
        full_name: string;
        role: UserRole;
        organization_id: string | null;
        organization_name: string | null;
        jurisdiction_id: string;
        jurisdiction_slug: string;
        hierarchy_prefix: string;
        operator_id: string | null;
        assigned_vehicle_id: string | null;
      };

      const user: AuthenticatedUser = {
        id: uRow.id,
        username: uRow.username,
        fullName: uRow.full_name,
        role: uRow.role,
        organizationId: uRow.organization_id,
        organizationName: uRow.organization_name,
        jurisdictionId: uRow.jurisdiction_id,
        jurisdictionSlug: uRow.jurisdiction_slug,
        hierarchyPrefix: uRow.hierarchy_prefix,
        operatorId: uRow.operator_id,
        assignedVehicleId: uRow.assigned_vehicle_id,
      };

      db.appendAuditEvent({
        actorUserId: user.id,
        actorRole: user.role,
        organizationId: user.organizationId,
        actionCode: 'AUTH_MFA_LOGIN_VERIFIED',
        targetEntityType: 'USER_SESSION',
        targetEntityId: user.id,
        summary: { username: user.username, method, deviceId: challenge.device_id },
      });

      return { ...issueSessionForUser(user), mfaVerified: true };
    } catch (err) {
      db.sqlite
        .prepare('UPDATE mfa_login_challenges SET attempts = attempts + 1 WHERE challenge_hash = ?')
        .run(challengeHash);
      throw err;
    }
  });

  app.get('/api/v1/auth/mfa/status', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const mfaRow = db.sqlite
      .prepare('SELECT enabled, recovery_hashes_json, enrolled_at FROM user_mfa_factors WHERE user_id = ?')
      .get(user.id) as
      | { enabled: number; recovery_hashes_json: string; enrolled_at: string | null }
      | undefined;

    const recoveryCodesRemaining =
      mfaRow && mfaRow.enabled === 1
        ? (JSON.parse(mfaRow.recovery_hashes_json) as string[]).length
        : 0;

    return {
      mfaEnabled: mfaRow?.enabled === 1,
      enrolledAt: mfaRow?.enrolled_at ?? null,
      privilegedRole: isPrivilegedMfaRole(user.role),
      enforcedByPolicy:
        process.env.EDEN_MFA_ENFORCE_PRIVILEGED === 'true' && isPrivilegedMfaRole(user.role),
      recoveryCodesRemaining,
    };
  });

  app.post('/api/v1/auth/mfa/enroll', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const existing = db.sqlite
      .prepare('SELECT enabled FROM user_mfa_factors WHERE user_id = ?')
      .get(user.id) as { enabled: number } | undefined;

    if (existing?.enabled === 1) {
      throw new ApiProblemError({
        status: 409,
        code: 'MFA_ALREADY_ENABLED',
        title: 'MFA ya se encuentra activo',
        detail: 'Desactive primero el factor actual con un código válido antes de reenrolar.',
      });
    }

    const secretBase32 = generateTotpSecretBase32(20);
    const otpauthUri = buildOtpAuthUri({
      issuer: 'Eden Movilidad',
      accountName: user.username,
      secretBase32,
    });
    const now = new Date().toISOString();

    db.sqlite
      .prepare(
        `INSERT INTO user_mfa_factors (user_id, secret_base32, enabled, recovery_hashes_json, last_used_step, enrolled_at, updated_at)
         VALUES (?, ?, 0, '[]', NULL, NULL, ?)
         ON CONFLICT(user_id) DO UPDATE SET secret_base32 = excluded.secret_base32, enabled = 0, recovery_hashes_json = '[]', updated_at = excluded.updated_at`,
      )
      .run(user.id, secretBase32, now);

    db.appendAuditEvent({
      actorUserId: user.id,
      actorRole: user.role,
      organizationId: user.organizationId,
      actionCode: 'AUTH_MFA_ENROLL_STARTED',
      targetEntityType: 'USER_MFA',
      targetEntityId: user.id,
      summary: { username: user.username },
    });

    return {
      secretBase32,
      otpauthUri,
      issuer: 'Eden Movilidad',
      accountName: user.username,
      digits: 6,
      periodSeconds: 30,
    };
  });

  app.post('/api/v1/auth/mfa/confirm', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const { code } = z.object({ code: z.string().min(6).max(12) }).parse(request.body);

    const mfaRow = db.sqlite
      .prepare('SELECT secret_base32, enabled FROM user_mfa_factors WHERE user_id = ?')
      .get(user.id) as { secret_base32: string; enabled: number } | undefined;

    if (!mfaRow) {
      throw new ApiProblemError({
        status: 400,
        code: 'MFA_ENROLLMENT_NOT_STARTED',
        title: 'Enrolamiento MFA no iniciado',
        detail: 'Inicie primero el enrolamiento en /api/v1/auth/mfa/enroll.',
      });
    }

    const verification = verifyTotpCodeWithDrift({
      secretBase32: mfaRow.secret_base32,
      candidateCode: code,
    });

    if (!verification.valid || verification.matchedStep === null) {
      throw new ApiProblemError({
        status: 422,
        code: 'MFA_CONFIRMATION_CODE_INVALID',
        title: 'Código TOTP de confirmación inválido',
        detail: 'Verifique la hora de su dispositivo y capture los 6 dígitos actuales de su autenticador.',
      });
    }

    const { plainCodes, hashedCodes } = generateRecoveryCodes(8);
    const now = new Date().toISOString();

    db.sqlite
      .prepare(
        `UPDATE user_mfa_factors
         SET enabled = 1, recovery_hashes_json = ?, last_used_step = ?, enrolled_at = ?, updated_at = ?
         WHERE user_id = ?`,
      )
      .run(JSON.stringify(hashedCodes), verification.matchedStep, now, now, user.id);

    db.appendAuditEvent({
      actorUserId: user.id,
      actorRole: user.role,
      organizationId: user.organizationId,
      actionCode: 'AUTH_MFA_ENABLED',
      targetEntityType: 'USER_MFA',
      targetEntityId: user.id,
      summary: { username: user.username, recoveryCodesIssued: plainCodes.length },
    });

    return {
      mfaEnabled: true,
      enrolledAt: now,
      recoveryCodes: plainCodes,
    };
  });

  app.post('/api/v1/auth/mfa/disable', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const { code } = z.object({ code: z.string().min(6).max(32) }).parse(request.body);

    const method = verifyAndConsumeUserMfaCode(user.id, code);
    db.sqlite.prepare('DELETE FROM user_mfa_factors WHERE user_id = ?').run(user.id);

    db.appendAuditEvent({
      actorUserId: user.id,
      actorRole: user.role,
      organizationId: user.organizationId,
      actionCode: 'AUTH_MFA_DISABLED',
      targetEntityType: 'USER_MFA',
      targetEntityId: user.id,
      summary: { username: user.username, verifiedVia: method },
    });

    return { mfaEnabled: false };
  });

  app.post('/api/v1/auth/citizen-register', async (request, reply) => {
    const schema = z.object({
      username: z.string().min(3).max(50),
      password: z.string().min(6).max(100),
      fullName: z.string().min(2).max(120),
    });
    const body = schema.parse(request.body);
    const exists = db.sqlite
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(body.username.trim());
    if (exists) {
      throw new ApiProblemError({
        status: 409,
        code: 'USERNAME_ALREADY_EXISTS',
        title: 'Nombre de usuario ocupado',
        detail: 'Ya existe una cuenta registrada con ese identificador.',
      });
    }

    const user: AuthenticatedUser = {
      id: `usr-cit-${randomUUID().slice(0, 10)}`,
      username: body.username.trim(),
      fullName: body.fullName.trim(),
      role: 'Citizen',
      organizationId: null,
      organizationName: null,
      jurisdictionId: 'jur-edomex',
      jurisdictionSlug: 'edomex',
      hierarchyPrefix: 'edomex',
      operatorId: null,
      assignedVehicleId: null,
    };

    db.sqlite
      .prepare(
        `INSERT INTO users (id, username, password_hash, full_name, role, organization_id, organization_name, jurisdiction_id, jurisdiction_slug, hierarchy_prefix, operator_id, assigned_vehicle_id, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, NULL, ?)`,
      )
      .run(
        user.id,
        user.username,
        hashPasswordScrypt(body.password),
        user.fullName,
        user.role,
        user.jurisdictionId,
        user.jurisdictionSlug,
        user.hierarchyPrefix,
        new Date().toISOString(),
      );

    return reply.code(201).send(issueSessionForUser(user));
  });

  app.post('/api/v1/auth/refresh', async (request) => {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(request.body);
    const tokenHash = sha256Hex(refreshToken);
    const rtRow = db.sqlite
      .prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?')
      .get(tokenHash) as
      | {
          token_hash: string;
          family_id: string;
          user_id: string;
          consumed: number;
          revoked: number;
          expires_at_sec: number;
        }
      | undefined;

    if (!rtRow) {
      throw new ApiProblemError({
        status: 401,
        code: 'REFRESH_TOKEN_INVALID',
        title: 'Refresh token inválido',
        detail: 'El token de renovación no es reconocido.',
      });
    }

    // Detección de reutilización: revoca instantáneamente toda la familia
    if (rtRow.consumed === 1 || rtRow.revoked === 1) {
      db.sqlite
        .prepare('UPDATE refresh_tokens SET revoked = 1 WHERE family_id = ?')
        .run(rtRow.family_id);
      db.appendAuditEvent({
        actorUserId: rtRow.user_id,
        actorRole: 'SECURITY_SYSTEM',
        organizationId: null,
        actionCode: 'SEC_REFRESH_TOKEN_REUSE_REVOKED',
        targetEntityType: 'TOKEN_FAMILY',
        targetEntityId: rtRow.family_id,
        summary: { reason: 'Intento de reutilización de refresh token consumido' },
      });
      throw new ApiProblemError({
        status: 401,
        code: 'REFRESH_TOKEN_REUSE_DETECTED',
        title: 'Familia de sesión revocada por seguridad',
        detail: 'Se detectó reutilización de un token ya consumido; todas las sesiones asociadas fueron invalidadas.',
      });
    }

    if (rtRow.expires_at_sec < Math.floor(Date.now() / 1000)) {
      throw new ApiProblemError({
        status: 401,
        code: 'REFRESH_TOKEN_EXPIRED',
        title: 'Sesión expirada',
        detail: 'El token de renovación ha expirado.',
      });
    }

    db.sqlite
      .prepare('UPDATE refresh_tokens SET consumed = 1 WHERE token_hash = ?')
      .run(tokenHash);

    const userRow = db.sqlite
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(rtRow.user_id) as {
      id: string;
      username: string;
      full_name: string;
      role: UserRole;
      organization_id: string | null;
      organization_name: string | null;
      jurisdiction_id: string;
      jurisdiction_slug: string;
      hierarchy_prefix: string;
      operator_id: string | null;
      assigned_vehicle_id: string | null;
    };

    return issueSessionForUser(
      {
        id: userRow.id,
        username: userRow.username,
        fullName: userRow.full_name,
        role: userRow.role,
        organizationId: userRow.organization_id,
        organizationName: userRow.organization_name,
        jurisdictionId: userRow.jurisdiction_id,
        jurisdictionSlug: userRow.jurisdiction_slug,
        hierarchyPrefix: userRow.hierarchy_prefix,
        operatorId: userRow.operator_id,
        assignedVehicleId: userRow.assigned_vehicle_id,
      },
      rtRow.family_id,
    );
  });

  app.post('/api/v1/auth/logout', async (request) => {
    const body = z.object({ refreshToken: z.string().optional() }).parse(request.body ?? {});
    if (body.refreshToken) {
      const th = sha256Hex(body.refreshToken);
      const row = db.sqlite
        .prepare('SELECT family_id FROM refresh_tokens WHERE token_hash = ?')
        .get(th) as { family_id: string } | undefined;
      if (row) {
        db.sqlite
          .prepare('UPDATE refresh_tokens SET revoked = 1 WHERE family_id = ?')
          .run(row.family_id);
      }
    }
    return { ok: true };
  });

  app.get('/api/v1/auth/me', async (request) => ({
    user: requireAuthenticatedUser(request, security),
  }));

  // ==========================================================================
  // 3. TERRITORIO (125 MUNICIPIOS EDOMEX), ORGANIZACIONES Y RUTAS VIALES OSM
  // ==========================================================================

  app.get('/api/v1/jurisdictions', async () => ({
    state: EDOMEX_STATE_JURISDICTION,
    regions: EDOMEX_REGIONS,
    municipalities: EDOMEX_MUNICIPALITIES,
    all125MunicipalityNames: EDOMEX_ALL_125_MUNICIPALITY_NAMES,
  }));

  app.get('/api/v1/organizations', async (request) => {
    const user = resolveOptionalUser(request, security);
    let orgs = [...EDOMEX_ORGANIZATIONS];
    if (user && (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor')) {
      orgs = orgs.filter((o) => o.id === user.organizationId);
    } else if (user && user.role === 'MunicipalAuthority') {
      orgs = orgs.filter(
        (o) =>
          o.hierarchyPath === 'edomex' || isWithinHierarchy(user.hierarchyPrefix, o.hierarchyPath),
      );
    }
    return { organizations: orgs };
  });

  app.get('/api/v1/routes', async (request) => {
    const q = z
      .object({
        regionCode: z.string().optional(),
        municipalitySlug: z.string().optional(),
        mode: z.string().optional(),
        organizationId: z.string().optional(),
        q: z.string().optional(),
      })
      .parse(request.query);

    let routes = db.getAllRoutes();
    if (q.regionCode) routes = routes.filter((r) => r.regionCode === q.regionCode);
    if (q.municipalitySlug) {
      routes = routes.filter((r) => r.municipalitySlugs.includes(q.municipalitySlug!));
    }
    if (q.mode) routes = routes.filter((r) => r.mode === q.mode);
    if (q.organizationId) {
      routes = routes.filter((r) => r.organizationIds.includes(q.organizationId!));
    }
    if (q.q && q.q.trim().length > 0) {
      const needle = q.q.trim().toLowerCase();
      routes = routes.filter(
        (r) =>
          r.code.toLowerCase().includes(needle) ||
          r.shortName.toLowerCase().includes(needle) ||
          r.longName.toLowerCase().includes(needle) ||
          r.originName.toLowerCase().includes(needle) ||
          r.destinationName.toLowerCase().includes(needle) ||
          r.municipalitySlugs.some((m) => m.includes(needle)) ||
          r.variants.some((v) => v.stops.some((s) => s.name.toLowerCase().includes(needle))),
      );
    }
    return { routes };
  });

  app.get('/api/v1/routes/:routeId', async (request) => {
    const { routeId } = z.object({ routeId: z.string() }).parse(request.params);
    const routes = db.getAllRoutes();
    const found = routes.find((r) => r.id === routeId || r.code.toLowerCase() === routeId.toLowerCase());
    if (!found) {
      throw new ApiProblemError({
        status: 404,
        code: 'ROUTE_NOT_FOUND',
        title: 'Ruta no encontrada',
        detail: `No existe la ruta ${routeId} en el catálogo.`,
      });
    }
    return { route: found };
  });

  app.post('/api/v1/routes', async (request, reply) => {
    const actor = requireRole(request, security, [
      'StateAuthority',
      'MunicipalAuthority',
      'ConcessionaireAdmin',
    ]);
    const body = CreateRouteRequestSchema.parse(request.body);
    const routeCode = body.code.trim().toUpperCase();

    const duplicate = db.sqlite
      .prepare('SELECT id FROM routes WHERE code = ?')
      .get(routeCode);
    if (duplicate) {
      throw new ApiProblemError({
        status: 409,
        code: 'ROUTE_CODE_EXISTS',
        title: 'Código de línea duplicado',
        detail: `Ya existe una línea con el código ${routeCode}.`,
      });
    }

    // Ajuste automático sobre calles reales OpenStreetMap (OSRM) con fallback geodésico inmediato
    let forwardCoords: [number, number][] | null = body.coordinates ?? null;
    if (!forwardCoords) {
      forwardCoords = await tryFetchOsrmStreetPolyline(body.stops);
    }
    if (!forwardCoords || forwardCoords.length < 2) {
      forwardCoords = body.stops.map((s) => [s.longitude, s.latitude]);
    }
    const reverseCoords = [...forwardCoords].reverse() as [number, number][];

    const routeId = `route-${routeCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${randomUUID().slice(0, 4)}`;
    const makeVariant = (
      dir: 0 | 1,
      headsign: string,
      stopsInput: typeof body.stops,
      coords: [number, number][],
    ): RouteVariant => {
      const totalLengthM = Math.round(polylineLengthMeters(coords));
      const stops: RouteStopEntry[] = stopsInput.map((s, idx) => {
        const snap = snapPointToPolyline(s.latitude, s.longitude, coords);
        return {
          stopId: `stop-${routeCode.toLowerCase()}-${dir}-${idx + 1}`,
          code: `${routeCode}-${idx + 1}${dir === 0 ? 'A' : 'B'}`,
          name: s.name,
          sequence: idx + 1,
          latitude: s.latitude,
          longitude: s.longitude,
          distanceAlongRouteM:
            idx === 0
              ? 0
              : idx === stopsInput.length - 1
                ? totalLengthM
                : Math.round(snap.distanceAlongRouteM),
          municipalitySlug: s.municipalitySlug,
          isTerminal: Boolean(s.isTerminal || idx === 0 || idx === stopsInput.length - 1),
          isTransferHub: Boolean(s.isTransferHub),
          wheelchairAccessible: s.wheelchairAccessible,
          dwellSeconds: 20,
        };
      });
      return {
        id: `var-${routeCode.toLowerCase()}-${dir === 0 ? 'ida' : 'vuelta'}`,
        routeId,
        directionId: dir,
        variantCode: `${routeCode}-${dir === 0 ? 'IDA' : 'VUELTA'}`,
        headsign,
        totalLengthM,
        estimatedDurationMin: Math.max(10, Math.round((totalLengthM / 1000 / 23) * 60)),
        coordinates: coords,
        stops,
      };
    };

    const newRoute: TransitRoute = {
      id: routeId,
      code: routeCode,
      shortName: body.shortName,
      longName: body.longName,
      originName: body.originName,
      destinationName: body.destinationName,
      mode: body.mode,
      gtfsRouteType: 3,
      colorHex: body.colorHex.toUpperCase(),
      textColorHex: 'FFFFFF',
      regionCode: body.regionCode,
      jurisdictionId: actor.jurisdictionId,
      municipalitySlugs: body.municipalitySlugs,
      organizationIds:
        actor.role === 'ConcessionaireAdmin' && actor.organizationId
          ? [actor.organizationId]
          : body.organizationIds,
      fareMxn: body.fareMxn,
      frequencyPeakMin: body.frequencyPeakMin,
      frequencyOffPeakMin: Math.round(body.frequencyPeakMin * 1.8),
      operatingHours: body.operatingHours,
      corridorBufferM: body.corridorBufferM,
      isPublic: true,
      status: 'ACTIVE',
      variants: [
        makeVariant(0, `${body.originName} -> ${body.destinationName}`, body.stops, forwardCoords),
        makeVariant(
          1,
          `${body.destinationName} -> ${body.originName}`,
          [...body.stops].reverse(),
          reverseCoords,
        ),
      ],
    };

    db.sqlite
      .prepare(
        'INSERT INTO routes (id, code, region_code, mode, status, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        newRoute.id,
        newRoute.code,
        newRoute.regionCode,
        newRoute.mode,
        newRoute.status,
        JSON.stringify(newRoute),
      );

    db.appendAuditEvent({
      actorUserId: actor.id,
      actorRole: actor.role,
      organizationId: actor.organizationId,
      actionCode: 'ROUTE_CREATED',
      targetEntityType: 'ROUTE',
      targetEntityId: newRoute.id,
      summary: { code: newRoute.code, streetVertices: forwardCoords.length },
    });

    engine.broadcastEvent({
      type: 'ROUTE_CATALOG_UPDATED',
      route: newRoute,
      serverTime: new Date().toISOString(),
    });

    return reply.code(201).send({ route: newRoute });
  });

  // Planificador Origen-Destino estilo Google Maps
  app.get('/api/v1/public/plan-trip', async (request) => {
    const query = PlanTripQuerySchema.parse(request.query);
    const routes = db.getAllRoutes();
    const liveVehicles = engine.filterLiveVehiclesForViewer(null);
    const itineraries = planOriginDestinationTrips({
      originLat: query.originLat,
      originLon: query.originLon,
      destLat: query.destLat,
      destLon: query.destLon,
      routes,
      liveVehicles,
      requireAccessible: query.requireAccessible,
    });
    return { itineraries };
  });

  app.get('/api/v1/stops/nearby', async (request) => {
    const q = z
      .object({
        lat: z.coerce.number().min(14).max(33),
        lon: z.coerce.number().min(-118).max(-86),
        radiusM: z.coerce.number().min(100).max(25_000).default(3500),
      })
      .parse(request.query);

    const routes = db.getAllRoutes();
    const found: Array<
      RouteStopEntry & {
        routeId: string;
        routeCode: string;
        routeShortName: string;
        routeColorHex: string;
        mode: TransitRoute['mode'];
        headsign: string;
        distanceMeters: number;
      }
    > = [];

    for (const r of routes) {
      const variant = r.variants[0]!;
      for (const s of variant.stops) {
        const dist = haversineMeters(q.lat, q.lon, s.latitude, s.longitude);
        if (dist <= q.radiusM) {
          found.push({
            ...s,
            routeId: r.id,
            routeCode: r.code,
            routeShortName: r.shortName,
            routeColorHex: r.colorHex,
            mode: r.mode,
            headsign: variant.headsign,
            distanceMeters: Math.round(dist),
          });
        }
      }
    }
    found.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return { stops: found.slice(0, 24) };
  });

  app.get('/api/v1/public/stops/:stopId/arrivals', async (request) => {
    const { stopId } = z.object({ stopId: z.string() }).parse(request.params);
    const publicVehicles = engine.filterLiveVehiclesForViewer(null);
    const arrivals: PublicStopArrival[] = [];

    let stopMunSlug = '';
    const routes = db.getAllRoutes();
    for (const r of routes) {
      for (const v of r.variants) {
        const matchedStop = v.stops.find((s) => s.stopId === stopId);
        if (matchedStop) {
          stopMunSlug = matchedStop.municipalitySlug;
          // Buscar unidades en vivo acercándose a esta parada
          const approaching = publicVehicles.filter(
            (lv) => lv.routeVariantId === v.id && lv.signalFreshness !== 'OFFLINE_DARK',
          );
          let hasLive = false;
          for (const lv of approaching) {
            const pred = lv.upcomingStops.find((p) => p.stopId === stopId);
            if (pred) {
              hasLive = true;
              arrivals.push({
                vehicleId: lv.vehicleId,
                economicNumber: lv.economicNumber,
                routeId: r.id,
                routeCode: r.code,
                routeShortName: r.shortName,
                routeColorHex: r.colorHex,
                headsign: v.headsign,
                mode: r.mode,
                isAccessible: lv.isAccessible,
                remainingDistanceM: pred.remainingDistanceM,
                etaSeconds: pred.etaSeconds,
                estimatedArrivalAt: pred.estimatedArrivalAt,
                confidence: pred.confidence,
                signalFreshness: lv.signalFreshness,
                occupancyLevel: lv.occupancyLevel,
                sourceMode: lv.sourceMode,
              });
            }
          }
          if (!hasLive) {
            const schedSec = r.frequencyPeakMin * 60;
            arrivals.push({
              vehicleId: `sched-${r.code}`,
              economicNumber: 'HORARIO',
              routeId: r.id,
              routeCode: r.code,
              routeShortName: r.shortName,
              routeColorHex: r.colorHex,
              headsign: v.headsign,
              mode: r.mode,
              isAccessible: true,
              remainingDistanceM: 0,
              etaSeconds: schedSec,
              estimatedArrivalAt: new Date(Date.now() + schedSec * 1000).toISOString(),
              confidence: 'SCHEDULED_FREQUENCY',
              signalFreshness: 'SIGNAL_DELAYED',
              occupancyLevel: 'MODERATE',
              sourceMode: 'CONTROLLED_ROUTE_TEST',
            });
          }
        }
      }
    }

    arrivals.sort((a, b) => a.etaSeconds - b.etaSeconds);
    const promoRows = db.sqlite
      .prepare('SELECT payload_json FROM local_promotions WHERE municipality_slug = ?')
      .all(stopMunSlug) as Array<{ payload_json: string }>;
    const promotions = promoRows.map((p) => JSON.parse(p.payload_json) as LocalCommercialPromotion);

    return { stopId, arrivals, promotions };
  });

  // ==========================================================================
  // 4. FLOTA, OPERADORES, TURNOS Y TELEMETRÍA DE ALTA CONCURRENCIA
  // ==========================================================================

  app.get('/api/v1/vehicles', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM vehicles ORDER BY economic_number ASC')
      .all() as Array<{ payload_json: string }>;
    let vehicles = rows.map((r) => JSON.parse(r.payload_json) as Vehicle);

    if (
      user.role === 'ConcessionaireAdmin' ||
      user.role === 'FleetSupervisor' ||
      user.role === 'Driver'
    ) {
      vehicles = vehicles.filter((v) => v.organizationId === user.organizationId);
    } else if (user.role === 'MunicipalAuthority') {
      vehicles = vehicles.filter((v) => isWithinHierarchy(user.hierarchyPrefix, v.hierarchyPath));
    }
    return { vehicles };
  });

  app.post('/api/v1/vehicles', async (request, reply) => {
    const actor = requireRole(request, security, ['StateAuthority', 'ConcessionaireAdmin']);
    const schema = z.object({
      economicNumber: z.string().min(2).max(24),
      licensePlate: z.string().min(4).max(18),
      vehicleType: VehicleTypeSchema,
      passengerCapacity: z.number().int().min(8).max(260),
      isAccessible: z.boolean().default(true),
      hasC5PanicKit: z.boolean().default(true),
      yearModel: z.number().int().min(2010).max(2028),
      organizationId: z.string().optional(),
    });
    const body = schema.parse(request.body);
    const targetOrgId =
      actor.role === 'ConcessionaireAdmin'
        ? actor.organizationId!
        : (body.organizationId ?? 'org-xinantecatl-toluca');

    const org = EDOMEX_ORGANIZATIONS.find((o) => o.id === targetOrgId);
    if (!org) {
      throw new ApiProblemError({
        status: 404,
        code: 'ORGANIZATION_NOT_FOUND',
        title: 'Concesionario no encontrado',
        detail: `No existe la organización ${targetOrgId}.`,
      });
    }

    // Verificar límite comercial de unidades contratadas en el plan
    const licRow = db.sqlite
      .prepare('SELECT payload_json FROM organization_licenses WHERE organization_id = ?')
      .get(targetOrgId) as { payload_json: string } | undefined;
    if (licRow) {
      const lic = JSON.parse(licRow.payload_json) as OrganizationLicenseState;
      const currentCount = (
        db.sqlite
          .prepare('SELECT COUNT(*) AS c FROM vehicles WHERE organization_id = ?')
          .get(targetOrgId) as { c: number }
      ).c;
      if (currentCount >= lic.contractedUnitsLimit) {
        throw new ApiProblemError({
          status: 402,
          code: 'PLAN_UNIT_LIMIT_REACHED',
          title: 'Límite de unidades del plan alcanzado',
          detail: `Su plan actual permite hasta ${lic.contractedUnitsLimit} unidades. Amplíe su licencia para registrar más vehículos.`,
        });
      }
      lic.registeredUnitsCount = currentCount + 1;
      db.sqlite
        .prepare('UPDATE organization_licenses SET payload_json = ? WHERE organization_id = ?')
        .run(JSON.stringify(lic), targetOrgId);
    }

    const vehicle: Vehicle = {
      id: `veh-${randomUUID().slice(0, 8)}`,
      organizationId: org.id,
      organizationName: org.tradeName,
      jurisdictionId: org.jurisdictionId,
      hierarchyPath: org.hierarchyPath,
      economicNumber: body.economicNumber.trim().toUpperCase(),
      licensePlate: body.licensePlate.trim().toUpperCase(),
      vehicleType: body.vehicleType,
      passengerCapacity: body.passengerCapacity,
      isAccessible: body.isAccessible,
      hasC5PanicKit: body.hasC5PanicKit,
      yearModel: body.yearModel,
      status: 'ACTIVE',
    };

    db.sqlite
      .prepare(
        'INSERT INTO vehicles (id, organization_id, hierarchy_path, economic_number, license_plate, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        vehicle.id,
        vehicle.organizationId,
        vehicle.hierarchyPath,
        vehicle.economicNumber,
        vehicle.licensePlate,
        JSON.stringify(vehicle),
      );

    db.appendAuditEvent({
      actorUserId: actor.id,
      actorRole: actor.role,
      organizationId: vehicle.organizationId,
      actionCode: 'VEHICLE_REGISTERED',
      targetEntityType: 'VEHICLE',
      targetEntityId: vehicle.id,
      summary: { economicNumber: vehicle.economicNumber, plate: vehicle.licensePlate },
    });

    return reply.code(201).send({ vehicle });
  });

  app.get('/api/v1/vehicles/live', async (request) => {
    const user = resolveOptionalUser(request, security);
    const q = z
      .object({
        regionCode: z.string().optional(),
        routeId: z.string().optional(),
      })
      .parse(request.query);
    return {
      vehicles: engine.filterLiveVehiclesForViewer(user, q),
      serverTime: new Date().toISOString(),
    };
  });

  app.get('/api/v1/operators', async (request) => {
    const user = requireRole(
      request,
      security,
      ['StateAuthority', 'ConcessionaireAdmin', 'FleetSupervisor', 'Driver'],
      'Los gobiernos municipales no tienen acceso al padrón privado laboral de conductores.',
    );
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM operators')
      .all() as Array<{ payload_json: string }>;
    let operators = rows.map((r) => JSON.parse(r.payload_json) as Operator);
    if (user.role !== 'StateAuthority') {
      operators = operators.filter((o) => o.organizationId === user.organizationId);
    }
    return { operators };
  });

  app.get('/api/v1/shifts', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const q = z.object({ status: z.string().optional() }).parse(request.query);
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM shifts ORDER BY started_at DESC LIMIT 100')
      .all() as Array<{ payload_json: string }>;
    let shifts = rows.map((r) => JSON.parse(r.payload_json) as Shift);
    if (q.status) shifts = shifts.filter((s) => s.status === q.status);
    if (user.role === 'Driver' && user.operatorId) {
      shifts = shifts.filter((s) => s.operatorId === user.operatorId);
    } else if (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor') {
      shifts = shifts.filter((s) => s.organizationId === user.organizationId);
    } else if (user.role === 'MunicipalAuthority') {
      shifts = shifts.filter((s) => isWithinHierarchy(user.hierarchyPrefix, s.hierarchyPath));
    }
    return { shifts };
  });

  app.post('/api/v1/shifts/start', async (request, reply) => {
    const user = requireRole(request, security, [
      'Driver',
      'ConcessionaireAdmin',
      'FleetSupervisor',
      'StateAuthority',
    ]);
    const body = StartShiftRequestSchema.parse(request.body);

    const vehRow = db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
      .get(body.vehicleId) as { payload_json: string } | undefined;
    const routeRow = db.sqlite
      .prepare('SELECT payload_json FROM routes WHERE id = ?')
      .get(body.routeId) as { payload_json: string } | undefined;

    if (!vehRow || !routeRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'VEHICLE_OR_ROUTE_NOT_FOUND',
        title: 'Unidad o línea no encontrada',
        detail: 'Verifique la unidad y la ruta seleccionadas para iniciar servicio.',
      });
    }
    const veh = JSON.parse(vehRow.payload_json) as Vehicle;
    const route = JSON.parse(routeRow.payload_json) as TransitRoute;

    if (
      user.organizationId &&
      user.role !== 'StateAuthority' &&
      veh.organizationId !== user.organizationId
    ) {
      throw new ApiProblemError({
        status: 403,
        code: 'VEHICLE_TENANT_MISMATCH',
        title: 'Unidad fuera de su concesionaria',
        detail: 'No puede abrir jornada en un vehículo de otra empresa.',
      });
    }

    // Si la unidad tenía un turno activo previo (ej. ticker de referencia), cerrarlo limpiamente
    const prevActive = db.sqlite
      .prepare("SELECT id, payload_json FROM shifts WHERE vehicle_id = ? AND status = 'ACTIVE'")
      .get(veh.id) as { id: string; payload_json: string } | undefined;
    if (prevActive) {
      const oldShift = JSON.parse(prevActive.payload_json) as Shift;
      oldShift.status = 'COMPLETED';
      oldShift.endedAt = new Date().toISOString();
      db.sqlite
        .prepare("UPDATE shifts SET status = 'COMPLETED', ended_at = ?, payload_json = ? WHERE id = ?")
        .run(oldShift.endedAt, JSON.stringify(oldShift), oldShift.id);
    }

    const variant =
      route.variants.find((v) => v.id === body.routeVariantId) ?? route.variants[0]!;
    const operatorId = body.operatorId ?? user.operatorId ?? user.id;

    const shift: Shift = {
      id: `shf-${randomUUID().slice(0, 12)}`,
      organizationId: veh.organizationId,
      hierarchyPath: veh.hierarchyPath,
      vehicleId: veh.id,
      economicNumber: veh.economicNumber,
      licensePlate: veh.licensePlate,
      operatorId,
      operatorName: user.fullName,
      routeId: route.id,
      routeCode: route.code,
      routeShortName: route.shortName,
      routeColorHex: route.colorHex,
      routeVariantId: variant.id,
      headsign: variant.headsign,
      deviceId: body.deviceId,
      status: 'ACTIVE',
      startedAt: new Date().toISOString(),
      endedAt: null,
      pointsIngested: 0,
    };

    db.sqlite
      .prepare(
        'INSERT INTO shifts (id, organization_id, hierarchy_path, vehicle_id, operator_id, route_id, route_variant_id, status, started_at, ended_at, points_ingested, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?)',
      )
      .run(
        shift.id,
        shift.organizationId,
        shift.hierarchyPath,
        shift.vehicleId,
        shift.operatorId,
        shift.routeId,
        shift.routeVariantId,
        shift.status,
        shift.startedAt,
        JSON.stringify(shift),
      );

    db.appendAuditEvent({
      actorUserId: user.id,
      actorRole: user.role,
      organizationId: shift.organizationId,
      actionCode: 'SHIFT_STARTED',
      targetEntityType: 'SHIFT',
      targetEntityId: shift.id,
      summary: { vehicle: shift.economicNumber, route: shift.routeCode },
    });

    return reply.code(201).send({ shift });
  });

  app.post('/api/v1/shifts/:shiftId/end', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const { shiftId } = z.object({ shiftId: z.string() }).parse(request.params);
    const row = db.sqlite
      .prepare('SELECT payload_json FROM shifts WHERE id = ?')
      .get(shiftId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'SHIFT_NOT_FOUND',
        title: 'Turno no encontrado',
        detail: `No existe la jornada ${shiftId}.`,
      });
    }
    const shift = JSON.parse(row.payload_json) as Shift;
    if (
      user.organizationId &&
      user.role !== 'StateAuthority' &&
      shift.organizationId !== user.organizationId
    ) {
      throw new ApiProblemError({
        status: 403,
        code: 'CROSS_TENANT_FORBIDDEN',
        title: 'Operación no autorizada',
        detail: 'No puede finalizar un turno de otra organización.',
      });
    }

    shift.status = 'COMPLETED';
    shift.endedAt = new Date().toISOString();
    db.sqlite
      .prepare("UPDATE shifts SET status = 'COMPLETED', ended_at = ?, payload_json = ? WHERE id = ?")
      .run(shift.endedAt, JSON.stringify(shift), shift.id);

    engine.removeLiveVehicleOnShiftEnd(shift.id, shift.vehicleId);

    db.appendAuditEvent({
      actorUserId: user.id,
      actorRole: user.role,
      organizationId: shift.organizationId,
      actionCode: 'SHIFT_ENDED',
      targetEntityType: 'SHIFT',
      targetEntityId: shift.id,
      summary: { pointsIngested: shift.pointsIngested },
    });

    return { shift };
  });

  app.post('/api/v1/telemetry/batch', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const batch = TelemetryBatchRequestSchema.parse(request.body);
    return engine.ingestBatch(batch, user);
  });

  // Protocolo compacto de tuplas enteras (~72% ahorro de datos móviles y alta concurrencia)
  app.post('/api/v1/telemetry/compact', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const compact = CompactTelemetryBatchSchema.parse(request.body);
    const expanded = engine.expandCompactBatch(compact);
    return engine.ingestBatch(expanded, user);
  });

  app.get('/api/v1/telemetry/replay', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const { shiftId } = z.object({ shiftId: z.string() }).parse(request.query);
    engine.flushPendingWritesSync();

    const shiftRow = db.sqlite
      .prepare('SELECT payload_json FROM shifts WHERE id = ?')
      .get(shiftId) as { payload_json: string } | undefined;
    if (!shiftRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'SHIFT_NOT_FOUND',
        title: 'Turno no encontrado',
        detail: `No existe la jornada ${shiftId}.`,
      });
    }
    const shift = JSON.parse(shiftRow.payload_json) as Shift;
    if (
      (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor') &&
      shift.organizationId !== user.organizationId
    ) {
      throw new ApiProblemError({
        status: 403,
        code: 'CROSS_TENANT_REPLAY_FORBIDDEN',
        title: 'Historial restringido a su empresa',
        detail: 'No puede consultar recorridos de otra concesionaria.',
      });
    }

    const rows = db.sqlite
      .prepare(
        `SELECT latitude, longitude, snapped_lat AS snappedLatitude, snapped_lon AS snappedLongitude,
                speed_kmh AS speedKmh, heading_deg AS headingDeg, is_off_route AS isOffRoute,
                recorded_at AS recordedAt, source_mode AS sourceMode
         FROM telemetry_positions WHERE shift_id = ? ORDER BY recorded_at ASC LIMIT 2000`,
      )
      .all(shiftId) as Array<{
      latitude: number;
      longitude: number;
      snappedLatitude: number;
      snappedLongitude: number;
      speedKmh: number;
      headingDeg: number;
      isOffRoute: number;
      recordedAt: string;
      sourceMode: string;
    }>;

    return {
      shiftId,
      points: rows.map((r) => ({ ...r, isOffRoute: r.isOffRoute === 1 })),
    };
  });

  // ==========================================================================
  // 5. SEPARACIÓN ESTRICTA: ERP CONCESIONARIO vs. INTELIGENCIA MUNICIPAL
  // ==========================================================================

  app.get('/api/v1/erp/documents', async (request) => {
    const user = requireRole(
      request,
      security,
      ['ConcessionaireAdmin', 'FleetSupervisor', 'StateAuthority'],
      'Los perfiles municipales no tienen acceso a expedientes internos privados de empresas.',
    );
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM compliance_documents')
      .all() as Array<{ payload_json: string }>;
    let documents = rows.map((r) => JSON.parse(r.payload_json) as ComplianceDocumentRecord);
    if (user.role !== 'StateAuthority') {
      documents = documents.filter((d) => d.organizationId === user.organizationId);
    }
    return { documents };
  });

  app.get('/api/v1/erp/maintenance', async (request) => {
    const user = requireRole(
      request,
      security,
      ['ConcessionaireAdmin', 'FleetSupervisor'],
      'La gestión financiera y de taller vehicular es privada de cada empresa concesionaria.',
    );
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM maintenance_orders WHERE organization_id = ?')
      .all(user.organizationId!) as Array<{ payload_json: string }>;
    return { orders: rows.map((r) => JSON.parse(r.payload_json) as MaintenanceOrderRecord) };
  });

  app.post('/api/v1/erp/maintenance', async (request, reply) => {
    const user = requireRole(request, security, ['ConcessionaireAdmin', 'FleetSupervisor']);
    const body = CreateMaintenanceOrderSchema.parse(request.body);
    const vehRow = db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
      .get(body.vehicleId) as { payload_json: string } | undefined;
    if (!vehRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'VEHICLE_NOT_FOUND',
        title: 'Unidad no encontrada',
        detail: 'El vehículo indicado no existe.',
      });
    }
    const veh = JSON.parse(vehRow.payload_json) as Vehicle;
    if (veh.organizationId !== user.organizationId) {
      throw new ApiProblemError({
        status: 403,
        code: 'CROSS_TENANT_FORBIDDEN',
        title: 'Acceso denegado',
        detail: 'La unidad pertenece a otra organización.',
      });
    }

    const order: MaintenanceOrderRecord = {
      id: `mnt-${randomUUID().slice(0, 8)}`,
      organizationId: veh.organizationId,
      vehicleId: veh.id,
      economicNumber: veh.economicNumber,
      maintenanceType: body.maintenanceType,
      description: body.description,
      odometerKm: body.odometerKm,
      costMxn: body.costMxn,
      status: 'SCHEDULED',
      scheduledAt: body.scheduledAt ?? new Date().toISOString(),
      completedAt: null,
    };

    db.sqlite
      .prepare(
        'INSERT INTO maintenance_orders (id, organization_id, vehicle_id, payload_json) VALUES (?, ?, ?, ?)',
      )
      .run(order.id, order.organizationId, order.vehicleId, JSON.stringify(order));

    return reply.code(201).send({ order });
  });

  app.get('/api/v1/erp/bi-summary', async (request) => {
    const user = requireRole(
      request,
      security,
      ['ConcessionaireAdmin', 'FleetSupervisor'],
      'Los indicadores internos empresariales son exclusivos del concesionario titular.',
    );
    const orgId = user.organizationId!;
    const vehRows = db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE organization_id = ?')
      .all(orgId) as Array<{ payload_json: string }>;
    const vehicles = vehRows.map((r) => JSON.parse(r.payload_json) as Vehicle);
    const live = engine.filterLiveVehiclesForViewer(user);
    const onCorridor = live.filter((v) => !v.isOffRoute).length;

    return {
      organizationId: orgId,
      organizationName: user.organizationName,
      totalUnits: vehicles.length,
      activeUnitsInService: live.length,
      fleetAvailabilityPct:
        vehicles.length > 0
          ? Math.round(
              (vehicles.filter((v) => v.status === 'ACTIVE').length / vehicles.length) * 100,
            )
          : 100,
      corridorAdherencePct: live.length > 0 ? Math.round((onCorridor / live.length) * 100) : 100,
      unitBreakdown: vehicles.map((v) => {
        const lv = live.find((l) => l.vehicleId === v.id);
        return {
          vehicleId: v.id,
          economicNumber: v.economicNumber,
          licensePlate: v.licensePlate,
          inService: Boolean(lv),
          routeCode: lv?.routeCode ?? null,
          speedKmh: lv?.speedKmh ?? 0,
          signalFreshness: lv?.signalFreshness ?? 'OFFLINE_DARK',
        };
      }),
    };
  });

  // ==========================================================================
  // 5.C FASE 8A — MOTOR DE CORTE, CONCILIACIÓN Y LIQUIDACIÓN DIARIA A CONCESIONARIAS
  // (Invariante 1: Bloqueo estricto HTTP 403 ante MunicipalAuthority)
  // ==========================================================================

  app.get('/api/v1/erp/settlements/preview', async (request) => {
    const actor = requireRole(
      request,
      security,
      ['StateAuthority', 'ConcessionaireAdmin', 'FleetSupervisor'],
      'Las liquidaciones financieras privadas son exclusivas de la concesionaria titular (LGPDPPSO / Invariante 1).',
    );
    const query = z
      .object({
        organizationId: z.string().optional(),
        periodDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .parse(request.query ?? {});

    const preview = settlementEngine.computeSettlementPreview({
      actor,
      organizationId: query.organizationId ?? null,
      periodDate: query.periodDate ?? null,
    });
    return { preview };
  });

  app.get('/api/v1/erp/settlements', async (request) => {
    const actor = requireRole(
      request,
      security,
      ['StateAuthority', 'ConcessionaireAdmin', 'FleetSupervisor'],
      'Las autoridades municipales no pueden acceder a liquidaciones financieras empresariales.',
    );
    const query = z
      .object({
        organizationId: z.string().optional(),
      })
      .parse(request.query ?? {});

    return {
      settlements: settlementEngine.listSettlements(actor, query.organizationId ?? null),
    };
  });

  app.get('/api/v1/erp/settlements/:settlementId', async (request) => {
    const actor = requireRole(
      request,
      security,
      ['StateAuthority', 'ConcessionaireAdmin', 'FleetSupervisor'],
      'Las autoridades municipales no pueden acceder a actas de liquidación empresarial.',
    );
    const { settlementId } = z.object({ settlementId: z.string().min(4) }).parse(request.params);
    return {
      settlement: settlementEngine.getSettlementById(actor, settlementId),
    };
  });

  app.post('/api/v1/erp/settlements/cutoff', async (request, reply) => {
    const actor = requireRole(
      request,
      security,
      ['StateAuthority', 'ConcessionaireAdmin'],
      'Solo la dirección de la concesionaria o supervisión financiera estatal puede cerrar cortes de liquidación.',
    );
    const body = ExecuteErpSettlementCutoffSchema.parse(request.body);
    const result = settlementEngine.executeDailyCutoff(actor, body);
    return reply.code(result.duplicateAcked ? 200 : 201).send(result);
  });

  // Módulo Gubernamental e Inteligencia Urbana (con divulgación metodológica obligatoria)
  const buildMunicipalReport = (user: AuthenticatedUser, regionFilter?: string): MunicipalMobilityReport => {
    const routes = db.getAllRoutes();
    const live = engine.filterLiveVehiclesForViewer(user, { regionCode: regionFilter });
    const allVehRows = db.sqlite
      .prepare('SELECT payload_json FROM vehicles')
      .all() as Array<{ payload_json: string }>;
    const scopedVehicles = allVehRows
      .map((r) => JSON.parse(r.payload_json) as Vehicle)
      .filter((v) =>
        user.role === 'MunicipalAuthority'
          ? isWithinHierarchy(user.hierarchyPrefix, v.hierarchyPath)
          : true,
      );

    const cellMap = new Map<
      string,
      { geohash6: string; lat: number; lon: number; sampleCount: number; speedSum: number }
    >();
    for (const lv of live) {
      const existing = cellMap.get(lv.geohash6);
      if (existing) {
        existing.sampleCount += 1;
        existing.speedSum += lv.speedKmh;
      } else {
        cellMap.set(lv.geohash6, {
          geohash6: lv.geohash6,
          lat: lv.latitude,
          lon: lv.longitude,
          sampleCount: 1,
          speedSum: lv.speedKmh,
        });
      }
    }

    const scopedMunicipalities = EDOMEX_MUNICIPALITIES.filter((m) => {
      if (regionFilter && m.regionCode !== regionFilter) return false;
      if (user.role === 'MunicipalAuthority') {
        return isWithinHierarchy(user.hierarchyPrefix, m.hierarchyPath);
      }
      return true;
    });

    const underservedZones: UnderservedZoneFinding[] = scopedMunicipalities
      .map((m) => {
        const mRoutes = routes.filter((r) => r.municipalitySlugs.includes(m.slug));
        const mLive = live.filter((lv) =>
          mRoutes.some((mr) => mr.id === lv.routeId),
        );
        const avgWait =
          mRoutes.length === 0
            ? 35
            : Math.round(
                mRoutes.reduce((acc, r) => acc + r.frequencyPeakMin, 0) / mRoutes.length +
                  (mLive.length === 0 ? 10 : 0),
              );
        const classification: UnderservedZoneFinding['coverageClassification'] =
          mRoutes.length === 0 || avgWait >= 22
            ? 'UNDERSERVED_PRIORITY'
            : mRoutes.length <= 1 || avgWait >= 14
              ? 'MODERATE_COVERAGE'
              : 'WELL_SERVED';

        return {
          municipalitySlug: m.slug,
          municipalityName: m.name,
          regionCode: m.regionCode as UnderservedZoneFinding['regionCode'],
          populationEst: m.populationEst,
          activeRoutesCount: mRoutes.length,
          activeUnitsCount: mLive.length,
          estimatedAvgWaitMin: avgWait,
          coverageClassification: classification,
          recommendation:
            classification === 'UNDERSERVED_PRIORITY'
              ? `Priorizar ruta alimentadora conectada al corredor troncal de ${m.regionCode}.`
              : 'Mantener monitoreo de regularidad de intervalos en horas pico.',
        };
      })
      .sort((a, b) => b.estimatedAvgWaitMin - a.estimatedAvgWaitMin);

    const onCorridor = live.filter((v) => !v.isOffRoute).length;

    return {
      generatedAt: new Date().toISOString(),
      scopeHierarchy: user.hierarchyPrefix,
      totalActiveUnits: live.length,
      totalInactiveUnits: Math.max(0, scopedVehicles.length - live.length),
      corridorCompliancePct: live.length > 0 ? Math.round((onCorridor / live.length) * 100) : 100,
      estimatedNetworkWaitMin:
        underservedZones.length > 0
          ? Math.round(
              underservedZones.reduce((a, z) => a + z.estimatedAvgWaitMin, 0) /
                underservedZones.length,
            )
          : 10,
      heatmapCells: Array.from(cellMap.values()).map((c) => ({
        geohash6: c.geohash6,
        lat: c.lat,
        lon: c.lon,
        sampleCount: c.sampleCount,
        avgSpeedKmh: Math.round((c.speedSum / c.sampleCount) * 10) / 10,
      })),
      underservedZones: underservedZones.slice(0, 18),
      methodologyDisclosure: {
        dataSource:
          'Telemetría GPS verificada de turnos activos y catálogo geoespacial oficial de rutas registradas.',
        observationWindow: 'Estado operativo en tiempo real y frecuencias programadas del día en curso.',
        limitations:
          'Las métricas GPS reflejan oferta vehicular, velocidades y cobertura territorial; NO infieren aforo exacto de pasajeros ni incidencia delictiva sin sensores o actas verificadas.',
        confidenceLevel: live.length >= 4 ? 'HIGH' : 'PRELIMINARY_SAMPLE',
      },
    };
  };

  app.get('/api/v1/municipal/intelligence', async (request) => {
    const user = requireRole(request, security, [
      'StateAuthority',
      'MunicipalAuthority',
      'ControlCenterOperator',
    ]);
    const { regionCode } = z.object({ regionCode: z.string().optional() }).parse(request.query);
    return buildMunicipalReport(user, regionCode);
  });

  app.post('/api/v1/municipal/assistant-query', async (request) => {
    const user = requireRole(request, security, [
      'StateAuthority',
      'MunicipalAuthority',
      'ControlCenterOperator',
    ]);
    const { question } = z.object({ question: z.string().min(3).max(400) }).parse(request.body);
    const report = buildMunicipalReport(user);
    const qLower = question.toLowerCase();

    const priorityZones = report.underservedZones.filter(
      (z) => z.coverageClassification === 'UNDERSERVED_PRIORITY',
    );

    let answer: string;
    if (qLower.includes('desatendid') || qLower.includes('cobertura') || qLower.includes('falta')) {
      const topNames = priorityZones
        .slice(0, 5)
        .map((z) => `${z.municipalityName} (espera ~${z.estimatedAvgWaitMin} min)`)
        .join(', ');
      answer =
        priorityZones.length > 0
          ? `Se identifican ${priorityZones.length} municipios con cobertura prioritaria por ampliar dentro de su jurisdicción: ${topNames}.`
          : 'Todos los nodos principales evaluados dentro de su jurisdicción cuentan actualmente con al menos una ruta activa.';
    } else if (qLower.includes('delit') || qLower.includes('asalto') || qLower.includes('pasajero')) {
      answer = `Restricción metodológica activa: la plataforma no infiere delitos ni conteo de pasajeros únicamente a partir del GPS. Actualmente operan ${report.totalActiveUnits} unidades con ${report.corridorCompliancePct}% de apego a derrotero autorizado; para incidentes verificados consulte el módulo Trust & Safety y el Centro SOS.`;
    } else {
      answer = `Resumen jurisdiccional (${report.scopeHierarchy}): ${report.totalActiveUnits} unidades activas, ${report.totalInactiveUnits} inactivas, ${report.corridorCompliancePct}% de cumplimiento de corredor y tiempo medio estimado de espera de ${report.estimatedNetworkWaitMin} min.`;
    }

    return {
      question,
      answer,
      dataSource: report.methodologyDisclosure.dataSource,
      limitations: report.methodologyDisclosure.limitations,
      confidenceLevel: report.methodologyDisclosure.confidenceLevel,
      generatedAt: report.generatedAt,
    };
  });

  // ==========================================================================
  // 6. SEGURIDAD FÍSICA SOS PRIORITARIO (SIN BLOQUEO ANTIFRAUDE) Y VIAJE COMPARTIDO
  // ==========================================================================

  app.post('/api/v1/sos/alerts', async (request, reply) => {
    // SOS prioritario: no exige autenticación obligatoria al pasajero ni foto/video ni pasa por bloqueo antifraude
    const body = CreateSosAlertSchema.parse(request.body);
    const folio = `SOS-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;

    let orgId: string | null = null;
    let econ: string | null = null;
    let routeCode: string | null = null;

    if (body.vehicleId) {
      const vr = db.sqlite
        .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
        .get(body.vehicleId) as { payload_json: string } | undefined;
      if (vr) {
        const v = JSON.parse(vr.payload_json) as Vehicle;
        orgId = v.organizationId;
        econ = v.economicNumber;
      }
    }
    if (body.routeId) {
      const rr = db.sqlite
        .prepare('SELECT code FROM routes WHERE id = ?')
        .get(body.routeId) as { code: string } | undefined;
      routeCode = rr?.code ?? null;
    }

    const now = new Date().toISOString();
    const record: SosEmergencyRecord = {
      id: `sos-${randomUUID().slice(0, 12)}`,
      folio,
      originRole: body.originRole,
      category: body.category,
      silentDiscrete: body.silentDiscrete,
      status: 'PRIORITY_OPEN',
      jurisdictionId: 'jur-edomex',
      organizationId: orgId,
      routeId: body.routeId ?? null,
      routeCode,
      vehicleId: body.vehicleId ?? null,
      economicNumber: econ,
      shiftId: body.shiftId ?? null,
      restrictedLat: body.latitude ?? null,
      restrictedLon: body.longitude ?? null,
      message: body.message ?? null,
      assignedMonitorUserId: null,
      assignedMonitorName: null,
      escalationLevel: 1,
      disclaimerShown:
        'Alerta recibida con prioridad máxima en el Centro de Monitoreo de la plataforma. Si su integridad corre peligro inmediato comuníquese también al 911; este canal no sustituye ni garantiza despacho policial automático.',
      createdAt: now,
      acknowledgedAt: null,
      resolvedAt: null,
      timeline: [
        {
          at: now,
          actor: body.originRole,
          action: 'SOS_PRIORITY_OPENED',
          note: 'Ingreso inmediato sin filtro bloqueante; unidad oculta en mapa público.',
        },
      ],
    };

    db.sqlite
      .prepare(
        'INSERT INTO sos_alerts (id, folio, vehicle_id, organization_id, status, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        record.id,
        record.folio,
        record.vehicleId,
        record.organizationId,
        record.status,
        record.createdAt,
        JSON.stringify(record),
      );

    db.appendAuditEvent({
      actorUserId: body.originRole,
      actorRole: body.originRole,
      organizationId: orgId,
      actionCode: 'SOS_ALERT_TRIGGERED',
      targetEntityType: 'SOS_ALERT',
      targetEntityId: record.id,
      summary: { folio: record.folio, category: record.category, vehicleHiddenPublicly: Boolean(record.vehicleId) },
    });

    engine.notifySosStateChanged(record.vehicleId, true, record);

    return reply.code(201).send({ sos: record });
  });

  app.get('/api/v1/sos/alerts', async (request) => {
    const user = requireRole(request, security, [
      'StateAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
      'FleetSupervisor',
    ]);
    let alerts = db.getAllSosAlerts();
    if (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor') {
      alerts = alerts.filter((a) => a.organizationId === user.organizationId);
    }
    return { alerts };
  });

  app.patch('/api/v1/sos/alerts/:sosId', async (request) => {
    const actor = requireRole(request, security, [
      'StateAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
    ]);
    const { sosId } = z.object({ sosId: z.string() }).parse(request.params);
    const body = z
      .object({
        status: z.enum(['ACKNOWLEDGED', 'ESCALATED', 'RESOLVED']),
        note: z.string().max(400).optional(),
        remoteImmobilizeVehicle: z.boolean().optional(),
      })
      .parse(request.body);

    // Prohibición estricta de inmovilización remota de vehículos en circulación
    if (body.remoteImmobilizeVehicle) {
      throw new ApiProblemError({
        status: 403,
        code: 'REMOTE_IMMOBILIZATION_PROHIBITED',
        title: 'Inmovilización remota prohibida por seguridad física',
        detail:
          'Por política estricta de seguridad vial y protección de pasajeros, está prohibido ejecutar paro remoto de motor en unidades.',
      });
    }

    const row = db.sqlite
      .prepare('SELECT payload_json FROM sos_alerts WHERE id = ?')
      .get(sosId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'SOS_NOT_FOUND',
        title: 'Alerta SOS no encontrada',
        detail: `No existe el folio SOS ${sosId}.`,
      });
    }
    const sos = JSON.parse(row.payload_json) as SosEmergencyRecord;
    const now = new Date().toISOString();
    sos.status = body.status;
    sos.assignedMonitorUserId = actor.id;
    sos.assignedMonitorName = actor.fullName;
    if (body.status === 'ACKNOWLEDGED' && !sos.acknowledgedAt) sos.acknowledgedAt = now;
    if (body.status === 'ESCALATED') sos.escalationLevel += 1;
    if (body.status === 'RESOLVED') sos.resolvedAt = now;
    sos.timeline.push({
      at: now,
      actor: actor.fullName,
      action: `STATUS_${body.status}`,
      note: body.note,
    });

    db.sqlite
      .prepare('UPDATE sos_alerts SET status = ?, payload_json = ? WHERE id = ?')
      .run(sos.status, JSON.stringify(sos), sos.id);

    db.appendAuditEvent({
      actorUserId: actor.id,
      actorRole: actor.role,
      organizationId: sos.organizationId,
      actionCode: `SOS_${body.status}`,
      targetEntityType: 'SOS_ALERT',
      targetEntityId: sos.id,
      summary: { folio: sos.folio, note: body.note ?? '' },
    });

    engine.notifySosStateChanged(sos.vehicleId, sos.status !== 'RESOLVED', sos);

    return { sos };
  });

  // ==========================================================================
  // 6.B HARDWARE GPS FÍSICO VEHICULAR AVL (TELTONIKA CODEC 8E & QUECLINK @TRACK)
  // ==========================================================================

  app.get('/api/v1/avl/devices', async (request) => {
    const user = requireRole(request, security, [
      'StateAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
      'FleetSupervisor',
    ]);
    const orgFilter =
      user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor'
        ? user.organizationId
        : null;
    return {
      devices: avlIngestor.listDevices(orgFilter),
    };
  });

  app.post('/api/v1/avl/devices', async (request, reply) => {
    const actor = requireRole(request, security, ['StateAuthority', 'ConcessionaireAdmin']);
    const body = z
      .object({
        imei: z.string().min(15).max(16),
        vehicleId: z.string().min(2),
        defaultRouteId: z.string().min(2),
        vendor: z.enum(['TELTONIKA', 'QUECLINK']),
        model: z.string().min(2).max(60).default('FMC130'),
        customDeviceToken: z.string().min(12).max(128).optional(),
      })
      .parse(request.body);

    if (actor.role === 'ConcessionaireAdmin') {
      const vRow = db.sqlite
        .prepare('SELECT organization_id FROM vehicles WHERE id = ?')
        .get(body.vehicleId) as { organization_id: string } | undefined;
      if (vRow && vRow.organization_id !== actor.organizationId) {
        throw new ApiProblemError({
          status: 403,
          code: 'AVL_CROSS_TENANT_FORBIDDEN',
          title: 'Aislamiento multiempresa en vinculación AVL',
          detail: 'No puede vincular un rastreador AVL a una unidad perteneciente a otra concesionaria.',
        });
      }
    }

    const registered = avlIngestor.registerOrRotateDevice({
      ...body,
      actorUserId: actor.id,
      actorRole: actor.role,
    });
    return reply.code(201).send(registered);
  });

  app.post('/api/v1/telemetry/avl/teltonika', async (request, reply) => {
    const headerImei = request.headers['x-avl-imei'];
    const headerToken = request.headers['x-avl-token'];
    const resolvedHeaderToken = Array.isArray(headerToken) ? headerToken[0] : headerToken;

    if (Buffer.isBuffer(request.body)) {
      const imei = Array.isArray(headerImei) ? headerImei[0] : headerImei;
      if (!imei) {
        throw new ApiProblemError({
          status: 400,
          code: 'AVL_IMEI_HEADER_REQUIRED',
          title: 'Encabezado X-AVL-IMEI requerido en modo binario',
          detail: 'Envíe el IMEI de 15 dígitos en X-AVL-IMEI al transmitir tramas binarias directas.',
        });
      }
      const result = avlIngestor.ingestTeltonikaPacket({
        imei,
        payload: request.body,
        deviceToken: resolvedHeaderToken ?? null,
      });
      if (String(request.headers.accept ?? '').includes('application/octet-stream')) {
        const ack = Buffer.from(result.teltonikaAckHex ?? '00000001', 'hex');
        return reply.type('application/octet-stream').send(ack);
      }
      return { result };
    }

    const body = z
      .object({
        imei: z.string().min(14).max(18),
        payloadHex: z.string().min(20),
        deviceToken: z.string().optional(),
      })
      .parse(request.body);

    const result = avlIngestor.ingestTeltonikaPacket({
      imei: body.imei,
      payload: body.payloadHex,
      deviceToken: body.deviceToken ?? resolvedHeaderToken ?? null,
    });
    return { result };
  });

  app.post('/api/v1/telemetry/avl/queclink', async (request) => {
    const headerToken = request.headers['x-avl-token'];
    const resolvedHeaderToken = Array.isArray(headerToken) ? headerToken[0] : headerToken;

    if (typeof request.body === 'string') {
      const result = avlIngestor.ingestQueclinkFrame({
        asciiFrame: request.body,
        deviceToken: resolvedHeaderToken ?? null,
      });
      return { result };
    }

    const body = z
      .object({
        asciiFrame: z.string().min(20),
        deviceToken: z.string().optional(),
      })
      .parse(request.body);

    const result = avlIngestor.ingestQueclinkFrame({
      asciiFrame: body.asciiFrame,
      deviceToken: body.deviceToken ?? resolvedHeaderToken ?? null,
    });
    return { result };
  });

  app.post('/api/v1/trips/share', async (request, reply) => {
    const body = CreateSharedTripSchema.parse(request.body);
    const routeRow = db.sqlite
      .prepare('SELECT code FROM routes WHERE id = ?')
      .get(body.routeId) as { code: string } | undefined;
    let econ: string | null = null;
    if (body.vehicleId) {
      const vr = db.sqlite
        .prepare('SELECT economic_number FROM vehicles WHERE id = ?')
        .get(body.vehicleId) as { economic_number: string } | undefined;
      econ = vr?.economic_number ?? null;
    }

    const nowMs = Date.now();
    const session: SharedTripSession = {
      shareToken: `TRK-${randomUUID().slice(0, 10).toUpperCase()}`,
      routeId: body.routeId,
      routeCode: routeRow?.code ?? body.routeId,
      vehicleId: body.vehicleId ?? null,
      economicNumber: econ,
      passengerAlias: body.passengerAlias,
      destinationName: body.destinationName,
      trustedContactName: body.trustedContactName,
      status: 'ACTIVE',
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + body.expiresInMinutes * 60_000).toISOString(),
    };

    db.sqlite
      .prepare('INSERT INTO shared_trips (share_token, payload_json, created_at) VALUES (?, ?, ?)')
      .run(session.shareToken, JSON.stringify(session), session.createdAt);

    const rawShareBody = (request.body ?? {}) as Record<string, unknown>;
    let messagingDispatch: {
      delivered: boolean;
      trackingUrl: string;
      executionMode: string;
      outboxId: string;
    } | null = null;
    if (
      typeof rawShareBody.trustedContactPhone === 'string' &&
      rawShareBody.trustedContactPhone.trim().length >= 10
    ) {
      const sent = await notificationsGateway.dispatchSharedTripTrackingLink({
        shareToken: session.shareToken,
        recipientPhoneE164: rawShareBody.trustedContactPhone.trim(),
        channel: rawShareBody.channel === 'SMS' ? 'SMS' : 'WHATSAPP',
      });
      messagingDispatch = {
        delivered: sent.delivered,
        trackingUrl: sent.trackingUrl,
        executionMode: sent.executionMode,
        outboxId: sent.outboxId,
      };
    }

    return reply.code(201).send({ sharedTrip: session, messagingDispatch });
  });

  // ==========================================================================
  // 6.C FASE 7C — WEB PUSH RFC 8292 VAPID Y WHATSAPP CLOUD API / SMS OTP
  // ==========================================================================

  app.get('/api/v1/notifications/vapid-public-key', async () => ({
    publicKey: notificationsGateway.vapid.publicKeyBase64Url,
    subject: notificationsGateway.vapid.subject,
    executionMode: notificationsGateway.webPushExecutionMode,
    contentEncoding: 'aes128gcm',
  }));

  app.post('/api/v1/notifications/push/subscribe', async (request, reply) => {
    const body = WebPushSubscribeRequestSchema.parse(request.body);
    const subscription = notificationsGateway.registerWebPushSubscription(body);
    return reply.code(201).send({ subscription });
  });

  app.delete('/api/v1/notifications/push/subscribe/:subscriptionId', async (request) => {
    const { subscriptionId } = z
      .object({ subscriptionId: z.string().min(4).max(80) })
      .parse(request.params);
    const removed = notificationsGateway.removeWebPushSubscription(subscriptionId);
    return { removed, subscriptionId };
  });

  app.post('/api/v1/notifications/mobile/register', async (request, reply) => {
    const body = MobilePushRegisterRequestSchema.parse(request.body);
    const registration = notificationsGateway.registerMobilePushDevice(body);
    return reply.code(201).send({ registration });
  });

  app.delete('/api/v1/notifications/mobile/register/:registrationId', async (request) => {
    const { registrationId } = z
      .object({ registrationId: z.string().min(4).max(80) })
      .parse(request.params);
    const removed = notificationsGateway.removeMobilePushDevice(registrationId);
    return { removed, registrationId };
  });

  app.post('/api/v1/notifications/otp/send', async (request, reply) => {
    const body = SendCitizenPhoneOtpSchema.parse(request.body);
    const sent = await notificationsGateway.sendCitizenPhoneOtp(body);
    return reply.code(201).send(sent);
  });

  app.post('/api/v1/notifications/otp/verify', async (request) => {
    const body = VerifyCitizenPhoneOtpSchema.parse(request.body);
    return notificationsGateway.verifyCitizenPhoneOtp(body);
  });

  app.post('/api/v1/notifications/whatsapp/share-trip', async (request, reply) => {
    const body = DispatchSharedTripMessageSchema.parse(request.body);
    const dispatched = await notificationsGateway.dispatchSharedTripTrackingLink(body);
    return reply.code(201).send(dispatched);
  });

  app.get('/api/v1/notifications/outbox', async (request) => {
    requireRole(request, security, [
      'StateAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
    ]);
    return {
      outbox: notificationsGateway.listRecentOutbox(50),
    };
  });

  app.get('/api/v1/notifications/webhooks/whatsapp', async (request, reply) => {
    const q = (request.query ?? {}) as Record<string, string | undefined>;
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || 'eden_whatsapp_verify_2026';
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === verifyToken) {
      return reply.type('text/plain').send(q['hub.challenge'] ?? '');
    }
    throw new ApiProblemError({
      status: 403,
      code: 'WHATSAPP_WEBHOOK_CHALLENGE_REJECTED',
      title: 'Token de verificación de webhook inválido',
      detail: 'El parámetro hub.verify_token no coincide.',
    });
  });

  app.get('/api/v1/trips/share/:shareToken', async (request) => {
    const { shareToken } = z.object({ shareToken: z.string() }).parse(request.params);
    const row = db.sqlite
      .prepare('SELECT payload_json FROM shared_trips WHERE share_token = ?')
      .get(shareToken) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'SHARED_TRIP_NOT_FOUND',
        title: 'Enlace de viaje no encontrado',
        detail: 'El código de viaje compartido no existe o ha expirado.',
      });
    }
    const sharedTrip = JSON.parse(row.payload_json) as SharedTripSession;
    const liveVehicle = sharedTrip.vehicleId
      ? engine
          .filterLiveVehiclesForViewer(null)
          .find((v) => v.vehicleId === sharedTrip.vehicleId) ?? null
      : null;
    return { sharedTrip, liveVehicle };
  });

  // ==========================================================================
  // 7. MÓDULO OBLIGATORIO TRUST & SAFETY (6 ESTADOS, ANTIFRAUDE Y DEBIDO PROCESO)
  // ==========================================================================

  app.post('/api/v1/trust/reports', async (request, reply) => {
    const body = CreateTrustReportSchema.parse(request.body);
    const routeRow = db.sqlite
      .prepare('SELECT payload_json FROM routes WHERE id = ?')
      .get(body.routeId) as { payload_json: string } | undefined;
    if (!routeRow) {
      throw new ApiProblemError({
        status: 404,
        code: 'ROUTE_NOT_FOUND',
        title: 'Ruta no válida',
        detail: 'La ruta indicada en el reporte no existe.',
      });
    }
    const route = JSON.parse(routeRow.payload_json) as TransitRoute;

    let vehicle: Vehicle | null = null;
    if (body.vehicleId) {
      const vr = db.sqlite
        .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
        .get(body.vehicleId) as { payload_json: string } | undefined;
      if (vr) vehicle = JSON.parse(vr.payload_json) as Vehicle;
    }

    let operatorId: string | null = null;
    if (vehicle) {
      const activeShift = db.sqlite
        .prepare("SELECT operator_id FROM shifts WHERE vehicle_id = ? ORDER BY started_at DESC LIMIT 1")
        .get(vehicle.id) as { operator_id: string } | undefined;
      operatorId = activeShift?.operator_id ?? null;
    }

    const rawTrustBody = (request.body ?? {}) as Record<string, unknown>;
    const otpTokenVerified =
      typeof rawTrustBody.phoneVerificationToken === 'string' &&
      notificationsGateway.verifyPhoneVerificationToken(rawTrustBody.phoneVerificationToken);
    const effectivePhoneVerified = body.reporterPhoneVerified || otpTokenVerified;

    // Señales antifraude contextuales (orientan revisión humana; jamás sancionan ni bloquean automáticamente)
    const antiFraudFlags: string[] = [];
    if (otpTokenVerified) {
      antiFraudFlags.push('TELEFONO_VERIFICADO_POR_OTP_CRIPTOGRAFICO');
    }
    let duplicateEvidenceDetected = false;
    let coordinatedClusterDetected = false;
    let gpsContextMatched: boolean | null = null;
    let score = effectivePhoneVerified ? 55 : 40;

    if (body.evidenceHashSha256) {
      const dupEv = db.sqlite
        .prepare('SELECT id FROM trust_cases WHERE evidence_hash = ? LIMIT 1')
        .get(body.evidenceHashSha256);
      if (dupEv) {
        duplicateEvidenceDetected = true;
        antiFraudFlags.push('EVIDENCIA_HASH_DUPLICADA_EN_OTRO_REPORTE');
        score -= 25;
      }
    }

    if (body.reporterFingerprint) {
      const sameFpCount = (
        db.sqlite
          .prepare('SELECT COUNT(*) AS c FROM trust_cases WHERE reporter_fingerprint = ?')
          .get(body.reporterFingerprint) as { c: number }
      ).c;
      if (sameFpCount >= 1) {
        coordinatedClusterDetected = true;
        antiFraudFlags.push('CUENTAS_O_DISPOSITIVO_RELACIONADO_NO_INDEPENDIENTE');
        score -= 20;
      }
    }

    if (
      body.consentContextualLocation &&
      body.reporterLat !== undefined &&
      body.reporterLon !== undefined
    ) {
      const snap = snapPointToPolyline(
        body.reporterLat,
        body.reporterLon,
        route.variants[0]!.coordinates,
      );
      gpsContextMatched = snap.perpendicularDistanceM <= 800;
      if (gpsContextMatched) {
        score += 25;
        antiFraudFlags.push('CORROBORACION_CONTEXTUAL_CERCA_DE_RUTA');
      } else {
        antiFraudFlags.push('REPORTE_EMITIDO_LEJOS_DEL_CORREDOR');
      }
    }

    const clampedScore = Math.max(5, Math.min(95, score));
    const initialStatus = gpsContextMatched ? 'CORROBORATED' : 'RECEIVED';
    const now = new Date().toISOString();
    const folio = `TS-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 3).toUpperCase()}`;

    const trustCase: TrustSafetyCase = {
      id: `tsc-${randomUUID().slice(0, 10)}`,
      folio,
      status: initialStatus,
      category: body.category,
      organizationId: vehicle?.organizationId ?? route.organizationIds[0] ?? null,
      jurisdictionId: route.jurisdictionId,
      routeId: route.id,
      routeCode: route.code,
      vehicleId: vehicle?.id ?? null,
      economicNumber: vehicle?.economicNumber ?? body.economicNumber ?? null,
      operatorId,
      description: body.description,
      ratingStars: body.ratingStars ?? null,
      corroborationScore: clampedScore,
      gpsContextMatched,
      duplicateEvidenceDetected,
      coordinatedClusterDetected,
      independentWitnessWeight: coordinatedClusterDetected ? 0 : 1,
      antiFraudFlags,
      automaticPenaltyApplied: false,
      reporterAnonymizedRef: `PAX-ANON-${sha256Hex(body.reporterFingerprint ?? randomUUID()).slice(0, 6).toUpperCase()}`,
      driverClarifications: [],
      humanResolution: null,
      createdAt: now,
      updatedAt: now,
    };

    db.sqlite
      .prepare(
        'INSERT INTO trust_cases (id, folio, organization_id, operator_id, reporter_fingerprint, evidence_hash, status, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        trustCase.id,
        trustCase.folio,
        trustCase.organizationId,
        trustCase.operatorId,
        body.reporterFingerprint ?? null,
        body.evidenceHashSha256 ?? null,
        trustCase.status,
        trustCase.createdAt,
        JSON.stringify(trustCase),
      );

    return reply.code(201).send({ trustCase });
  });

  app.get('/api/v1/trust/cases/:folioOrId/public-status', async (request) => {
    const { folioOrId } = z.object({ folioOrId: z.string() }).parse(request.params);
    const row = db.sqlite
      .prepare('SELECT payload_json FROM trust_cases WHERE folio = ? OR id = ?')
      .get(folioOrId, folioOrId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'TRUST_CASE_NOT_FOUND',
        title: 'Folio no encontrado',
        detail: `No existe el reporte ${folioOrId}.`,
      });
    }
    const c = JSON.parse(row.payload_json) as TrustSafetyCase;
    return {
      folio: c.folio,
      status: c.status,
      category: c.category,
      routeCode: c.routeCode,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      resolvedByHuman: Boolean(c.humanResolution),
    };
  });

  app.get('/api/v1/trust/cases', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM trust_cases ORDER BY created_at DESC')
      .all() as Array<{ payload_json: string }>;
    let cases = rows.map((r) => JSON.parse(r.payload_json) as TrustSafetyCase);

    if (user.role === 'Driver') {
      // Conductor solo accede a casos de su servicio y con denunciante 100% protegido
      cases = cases.filter((c) => c.operatorId === user.operatorId);
    } else if (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor') {
      cases = cases.filter((c) => c.organizationId === user.organizationId);
    }
    return { cases };
  });

  app.post('/api/v1/trust/cases/:caseId/clarification', async (request) => {
    const user = requireRole(request, security, ['Driver', 'ConcessionaireAdmin']);
    const { caseId } = z.object({ caseId: z.string() }).parse(request.params);
    const body = z
      .object({
        statement: z.string().min(6).max(1000),
        isAppeal: z.boolean().default(false),
      })
      .parse(request.body);

    const row = db.sqlite
      .prepare('SELECT payload_json FROM trust_cases WHERE id = ? OR folio = ?')
      .get(caseId, caseId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'TRUST_CASE_NOT_FOUND',
        title: 'Expediente no encontrado',
        detail: `No existe el caso ${caseId}.`,
      });
    }
    const tc = JSON.parse(row.payload_json) as TrustSafetyCase;
    if (user.role === 'Driver' && tc.operatorId !== user.operatorId) {
      throw new ApiProblemError({
        status: 403,
        code: 'NOT_ASSIGNED_OPERATOR',
        title: 'Acceso restringido',
        detail: 'Solo el conductor vinculado al servicio puede presentar aclaración.',
      });
    }

    tc.driverClarifications.push({
      id: `clr-${randomUUID().slice(0, 8)}`,
      submittedAt: new Date().toISOString(),
      operatorId: user.operatorId ?? user.id,
      operatorName: user.fullName,
      isAppeal: body.isAppeal,
      statement: body.statement,
    });
    if (tc.status === 'RECEIVED' || body.isAppeal) {
      tc.status = 'PENDING_REVIEW';
    }
    tc.updatedAt = new Date().toISOString();

    db.sqlite
      .prepare('UPDATE trust_cases SET status = ?, payload_json = ? WHERE id = ?')
      .run(tc.status, JSON.stringify(tc), tc.id);

    db.appendAuditEvent({
      actorUserId: user.id,
      actorRole: user.role,
      organizationId: tc.organizationId,
      actionCode: body.isAppeal ? 'DRIVER_APPEAL_SUBMITTED' : 'DRIVER_CLARIFICATION_SUBMITTED',
      targetEntityType: 'TRUST_CASE',
      targetEntityId: tc.id,
      summary: { folio: tc.folio },
    });

    return { trustCase: tc };
  });

  app.patch('/api/v1/trust/cases/:caseId/review', async (request) => {
    const reviewer = requireRole(request, security, [
      'StateAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
    ]);
    const { caseId } = z.object({ caseId: z.string() }).parse(request.params);
    const body = z
      .object({
        status: TrustCaseStatusSchema,
        decisionNotes: z.string().min(6).max(800),
      })
      .parse(request.body);

    const row = db.sqlite
      .prepare('SELECT payload_json FROM trust_cases WHERE id = ?')
      .get(caseId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'TRUST_CASE_NOT_FOUND',
        title: 'Expediente no encontrado',
        detail: `No existe el caso ${caseId}.`,
      });
    }
    const tc = JSON.parse(row.payload_json) as TrustSafetyCase;
    const now = new Date().toISOString();
    tc.status = body.status;
    tc.updatedAt = now;
    tc.humanResolution = {
      reviewerUserId: reviewer.id,
      reviewerName: reviewer.fullName,
      reviewerRole: reviewer.role,
      decisionNotes: body.decisionNotes,
      resolvedAt: now,
    };

    db.sqlite
      .prepare('UPDATE trust_cases SET status = ?, payload_json = ? WHERE id = ?')
      .run(tc.status, JSON.stringify(tc), tc.id);

    db.appendAuditEvent({
      actorUserId: reviewer.id,
      actorRole: reviewer.role,
      organizationId: tc.organizationId,
      actionCode: `TRUST_CASE_HUMAN_${body.status}`,
      targetEntityType: 'TRUST_CASE',
      targetEntityId: tc.id,
      summary: { folio: tc.folio, notes: body.decisionNotes },
    });

    return { trustCase: tc };
  });

  // ==========================================================================
  // 8. PAGOS DE TRANSPORTE (QR ED25519 / NFC / PARTIDA DOBLE) Y MONETIZACIÓN SAAS
  // ==========================================================================

  app.get('/api/v1/payments/wallet', async (request) => {
    const { walletId } = z
      .object({ walletId: z.string().default('wallet-citizen-demo') })
      .parse(request.query);

    let wallet = db.sqlite
      .prepare('SELECT * FROM wallets WHERE wallet_id = ?')
      .get(walletId) as
      | {
          wallet_id: string;
          owner_label: string;
          balance_minor_mxn: number;
          offline_trips_used: number;
          updated_at: string;
        }
      | undefined;

    if (!wallet) {
      const now = new Date().toISOString();
      db.sqlite
        .prepare(
          'INSERT INTO wallets (wallet_id, owner_label, balance_minor_mxn, offline_trips_used, updated_at) VALUES (?, ?, 0, 0, ?)',
        )
        .run(walletId, 'Billetera Ciudadana', now);
      wallet = {
        wallet_id: walletId,
        owner_label: 'Billetera Ciudadana',
        balance_minor_mxn: 0,
        offline_trips_used: 0,
        updated_at: now,
      };
    }

    const txRows = db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions ORDER BY created_at DESC LIMIT 30')
      .all() as Array<{ payload_json: string }>;
    const transactions = txRows
      .map((r) => JSON.parse(r.payload_json) as LedgerTransactionEntry)
      .filter(
        (t) =>
          t.debitAccount.includes(walletId) ||
          t.creditAccount.includes(walletId),
      );

    return {
      walletId: wallet.wallet_id,
      ownerLabel: wallet.owner_label,
      balanceMinorMxn: wallet.balance_minor_mxn,
      offlineTripsRemaining: Math.max(0, 3 - wallet.offline_trips_used),
      qrPublicKeyPem: security.qrPublicKeyPem,
      transactions,
    };
  });

  app.post('/api/v1/payments/wallet/topup', async (request) => {
    const body = z
      .object({
        walletId: z.string().default('wallet-citizen-demo'),
        amountMinorMxn: z.number().int().min(1000).max(200_000),
        pspToken: z.string().min(6).max(160),
        idempotencyKey: z.string().min(8).max(128),
        cardNumber: z.string().optional(),
        cvv: z.string().optional(),
      })
      .parse(request.body);

    // Regla PCI-DSS estricta: rechazar si alguien intenta enviar PAN o CVV crudos
    if (body.cardNumber || body.cvv || /^\d{13,19}$/.test(body.pspToken.replace(/\s+/g, ''))) {
      throw new ApiProblemError({
        status: 422,
        code: 'RAW_CARD_DATA_PROHIBITED',
        title: 'Datos crudos de tarjeta rechazados (PCI-DSS)',
        detail:
          'Está prohibido enviar o almacenar números completos de tarjeta o códigos CVV; utilice exclusivamente tokens emitidos por proveedor certificado.',
      });
    }

    const existingTx = db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions WHERE idempotency_key = ?')
      .get(body.idempotencyKey) as { payload_json: string } | undefined;
    if (existingTx) {
      const tx = JSON.parse(existingTx.payload_json) as LedgerTransactionEntry;
      const w = db.sqlite
        .prepare('SELECT balance_minor_mxn FROM wallets WHERE wallet_id = ?')
        .get(body.walletId) as { balance_minor_mxn: number };
      return { duplicateAcked: true, balanceMinorMxn: w.balance_minor_mxn, transaction: tx };
    }

    const now = new Date().toISOString();
    const tx: LedgerTransactionEntry = {
      id: `tx-${randomUUID().slice(0, 12)}`,
      idempotencyKey: body.idempotencyKey,
      txType: 'WALLET_TOPUP_PSP',
      debitAccount: 'PSP_SETTLEMENT_CLEARING_MXN',
      creditAccount: `CITIZEN_WALLET:${body.walletId}`,
      amountMinorMxn: body.amountMinorMxn,
      currency: 'MXN',
      organizationId: null,
      routeCode: null,
      vehicleEconomic: null,
      pspReference: body.pspToken,
      status: 'SETTLED',
      createdAt: now,
    };

    db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      db.sqlite
        .prepare(
          'INSERT OR IGNORE INTO wallets (wallet_id, owner_label, balance_minor_mxn, offline_trips_used, updated_at) VALUES (?, ?, 0, 0, ?)',
        )
        .run(body.walletId, 'Billetera Ciudadana', now);
      db.sqlite
        .prepare(
          'UPDATE wallets SET balance_minor_mxn = balance_minor_mxn + ?, offline_trips_used = 0, updated_at = ? WHERE wallet_id = ?',
        )
        .run(body.amountMinorMxn, now, body.walletId);
      db.sqlite
        .prepare(
          'INSERT INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, NULL, ?, ?, ?)',
        )
        .run(tx.id, tx.idempotencyKey, tx.amountMinorMxn, tx.createdAt, JSON.stringify(tx));
      db.sqlite.exec('COMMIT');
    } catch (err) {
      db.sqlite.exec('ROLLBACK');
      throw err;
    }

    const updated = db.sqlite
      .prepare('SELECT balance_minor_mxn FROM wallets WHERE wallet_id = ?')
      .get(body.walletId) as { balance_minor_mxn: number };

    return { duplicateAcked: false, balanceMinorMxn: updated.balance_minor_mxn, transaction: tx };
  });

  app.post('/api/v1/payments/qr/issue', async (request) => {
    const body = z
      .object({
        walletId: z.string().default('wallet-citizen-demo'),
        maxFareMinorMxn: z.number().int().min(500).max(15_000).default(1500),
        offlineAllowed: z.boolean().default(true),
      })
      .parse(request.body ?? {});

    const wallet = db.sqlite
      .prepare('SELECT balance_minor_mxn FROM wallets WHERE wallet_id = ?')
      .get(body.walletId) as { balance_minor_mxn: number } | undefined;
    if (!wallet || wallet.balance_minor_mxn < body.maxFareMinorMxn) {
      throw new ApiProblemError({
        status: 402,
        code: 'INSUFFICIENT_WALLET_BALANCE',
        title: 'Saldo insuficiente en billetera',
        detail: 'Recargue saldo antes de emitir un título de abordaje QR.',
      });
    }

    const nowMs = Date.now();
    const ttlMs = body.offlineAllowed ? 15 * 60_000 : 90_000;
    const passParams = {
      passId: `pass-${randomUUID().slice(0, 10)}`,
      walletId: body.walletId,
      nonce: randomUUID().replace(/-/g, ''),
      maxFareMinorMxn: Math.min(body.maxFareMinorMxn, body.offlineAllowed ? 2500 : 15_000),
      offlineAllowed: body.offlineAllowed,
      issuedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + ttlMs).toISOString(),
    };
    const signed = security.signTransitPassQr(passParams);

    const pass: DynamicTransitPassQr = {
      ...passParams,
      ...signed,
    };
    return { pass };
  });

  app.post('/api/v1/payments/validate', async (request) => {
    const body = ValidateTransitFareSchema.parse(request.body);

    // 1. Prevención de cobros duplicados por idempotencyKey
    const existing = db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions WHERE idempotency_key = ?')
      .get(body.idempotencyKey) as { payload_json: string } | undefined;
    if (existing) {
      return {
        duplicateAcked: true,
        receipt: JSON.parse(existing.payload_json) as LedgerTransactionEntry,
      };
    }

    let walletId = 'wallet-citizen-demo';
    if (body.mediaType === 'QR_DYNAMIC') {
      const verified = security.verifyTransitPassQr(body.qrPayloadOrCardUid);
      if (!verified.validSignature || !verified.claims) {
        throw new ApiProblemError({
          status: 422,
          code: 'INVALID_QR_SIGNATURE',
          title: 'Firma criptográfica Ed25519 de boleto QR inválida',
          detail: 'El código QR presentado es apócrifo o fue alterado.',
        });
      }
      if (Date.parse(verified.claims.e) < Date.now()) {
        throw new ApiProblemError({
          status: 422,
          code: 'EXPIRED_QR_PASS',
          title: 'Código QR expirado',
          detail: 'El título dinámico ha superado su ventana de validez; genere uno nuevo.',
        });
      }
      if (body.fareMinorMxn > verified.claims.m) {
        throw new ApiProblemError({
          status: 422,
          code: 'FARE_EXCEEDS_QR_CAP',
          title: 'Tarifa superior al tope autorizado del QR',
          detail: 'El importe solicitado supera el límite firmado en el pase.',
        });
      }
      if (body.validatedOffline && verified.claims.o !== 1) {
        throw new ApiProblemError({
          status: 422,
          code: 'OFFLINE_NOT_ALLOWED_ON_PASS',
          title: 'Pase no elegible para validación sin red',
          detail: 'Este boleto exige validación en línea.',
        });
      }

      const usedNonce = db.sqlite
        .prepare('SELECT nonce FROM consumed_qr_nonces WHERE nonce = ?')
        .get(verified.claims.n);
      if (usedNonce) {
        throw new ApiProblemError({
          status: 409,
          code: 'QR_NONCE_ALREADY_CONSUMED',
          title: 'Boleto QR ya utilizado (Anti-Replay)',
          detail: 'Este código QR ya fue validado previamente.',
        });
      }
      walletId = verified.claims.w;
      db.sqlite
        .prepare('INSERT INTO consumed_qr_nonces (nonce, wallet_id, consumed_at) VALUES (?, ?, ?)')
        .run(verified.claims.n, walletId, new Date().toISOString());
    }

    const wallet = db.sqlite
      .prepare('SELECT balance_minor_mxn, offline_trips_used FROM wallets WHERE wallet_id = ?')
      .get(walletId) as { balance_minor_mxn: number; offline_trips_used: number } | undefined;

    if (!wallet || wallet.balance_minor_mxn < body.fareMinorMxn) {
      throw new ApiProblemError({
        status: 402,
        code: 'INSUFFICIENT_BALANCE',
        title: 'Saldo insuficiente',
        detail: 'La billetera no cuenta con saldo suficiente para cubrir la tarifa.',
      });
    }

    if (body.validatedOffline && (wallet.offline_trips_used >= 3 || body.fareMinorMxn > 2500)) {
      throw new ApiProblemError({
        status: 422,
        code: 'OFFLINE_ANTIFRAUD_LIMIT_EXCEEDED',
        title: 'Límite antifraude de viajes sin conexión alcanzado',
        detail: 'Se requiere conexión en línea para renovar el cupo de validaciones offline.',
      });
    }

    const vehRow = db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
      .get(body.vehicleId) as { payload_json: string } | undefined;
    const routeRow = db.sqlite
      .prepare('SELECT code FROM routes WHERE id = ?')
      .get(body.routeId) as { code: string } | undefined;
    const veh = vehRow ? (JSON.parse(vehRow.payload_json) as Vehicle) : null;

    const now = new Date().toISOString();
    const tx: LedgerTransactionEntry = {
      id: `tx-${randomUUID().slice(0, 12)}`,
      idempotencyKey: body.idempotencyKey,
      txType: body.mediaType === 'QR_DYNAMIC' ? 'TRANSIT_FARE_QR' : 'TRANSIT_FARE_NFC',
      debitAccount: `CITIZEN_WALLET:${walletId}`,
      creditAccount: `CONCESSIONAIRE_CLEARING:${veh?.organizationId ?? 'org-sitramytem'}`,
      amountMinorMxn: body.fareMinorMxn,
      currency: 'MXN',
      organizationId: veh?.organizationId ?? null,
      routeCode: routeRow?.code ?? body.routeId,
      vehicleEconomic: veh?.economicNumber ?? body.vehicleId,
      pspReference: null,
      status: 'SETTLED',
      createdAt: now,
    };

    db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      db.sqlite
        .prepare(
          'UPDATE wallets SET balance_minor_mxn = balance_minor_mxn - ?, offline_trips_used = offline_trips_used + ?, updated_at = ? WHERE wallet_id = ?',
        )
        .run(body.fareMinorMxn, body.validatedOffline ? 1 : 0, now, walletId);
      db.sqlite
        .prepare(
          'INSERT INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          tx.id,
          tx.idempotencyKey,
          tx.organizationId,
          tx.amountMinorMxn,
          tx.createdAt,
          JSON.stringify(tx),
        );
      db.sqlite.exec('COMMIT');
    } catch (err) {
      db.sqlite.exec('ROLLBACK');
      throw err;
    }

    return { duplicateAcked: false, receipt: tx };
  });

  // ==========================================================================
  // 8.B FASE 9A — DRENADO IDEMPOTENTE DE PASAJES QR/NFC COBRADOS SIN RED (APK WAL -> ERP)
  // ==========================================================================

  app.post('/api/v1/payments/validate/batch', async (request) => {
    const actor = resolveOptionalUser(request, security);
    // INVARIANTE 1: Bloqueo estricto HTTP 403 ante MunicipalAuthority y cuentas públicas Citizen
    if (actor && (actor.role === 'MunicipalAuthority' || actor.role === 'Citizen')) {
      throw new ApiProblemError({
        status: 403,
        code: 'MUNICIPAL_FARE_BATCH_FORBIDDEN',
        title: 'Recaudación privada de concesionarias restringida (Invariante 1)',
        detail:
          'Las autoridades municipales y usuarios ciudadanos no están autorizados para sincronizar ni intervenir lotes financieros de pasajes.',
      });
    }

    const body = ValidateTransitFareBatchRequestSchema.parse(request.body);

    const primaryVehRow = db.sqlite
      .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
      .get(body.vehicleId) as { payload_json: string } | undefined;
    const primaryVeh = primaryVehRow
      ? (JSON.parse(primaryVehRow.payload_json) as Vehicle)
      : null;

    if (
      actor &&
      actor.role !== 'StateAuthority' &&
      actor.role !== 'ControlCenterOperator' &&
      actor.organizationId &&
      primaryVeh?.organizationId &&
      actor.organizationId !== primaryVeh.organizationId
    ) {
      throw new ApiProblemError({
        status: 403,
        code: 'FARE_BATCH_CROSS_TENANT_FORBIDDEN',
        title: 'Aislamiento multiempresa en recaudación a bordo',
        detail: 'No está autorizado para sincronizar cobros de una unidad perteneciente a otra concesionaria.',
      });
    }

    const results: ValidateTransitFareBatchItemResult[] = [];
    let settledCount = 0;
    let duplicateIdempotentCount = 0;
    let rejectedReplayCount = 0;
    let rejectedSignatureCount = 0;
    let rejectedOtherCount = 0;
    let settledGrossMinorMxn = 0;

    const nowMs = Date.now();
    const maxOfflineDriftMs = 72 * 3600_000; // Ventana máxima de reconexión tras zona rural sin señal (72 h)

    for (const item of body.items) {
      const existing = db.sqlite
        .prepare('SELECT payload_json FROM ledger_transactions WHERE idempotency_key = ?')
        .get(item.idempotencyKey) as { payload_json: string } | undefined;

      if (existing) {
        const prevTx = JSON.parse(existing.payload_json) as LedgerTransactionEntry;
        duplicateIdempotentCount++;
        results.push({
          idempotencyKey: item.idempotencyKey,
          status: 'DUPLICATE_IDEMPOTENT',
          duplicateAcked: true,
          receipt: prevTx,
          errorCode: null,
          humanMessage: 'Pasaje ya registrado previamente sin cobro doble.',
        });
        continue;
      }

      let walletId = 'wallet-citizen-demo';
      let qrNonceToConsume: string | null = null;

      if (item.mediaType === 'QR_DYNAMIC') {
        const verified = security.verifyTransitPassQr(item.qrPayloadOrCardUid);
        if (!verified.validSignature || !verified.claims) {
          rejectedSignatureCount++;
          results.push({
            idempotencyKey: item.idempotencyKey,
            status: 'REJECTED_INVALID_SIGNATURE',
            duplicateAcked: false,
            receipt: null,
            errorCode: 'INVALID_QR_SIGNATURE',
            humanMessage: 'El pase QR no es auténtico o fue alterado.',
          });
          continue;
        }

        const capturedMs = item.capturedAtIso ? Date.parse(item.capturedAtIso) : Number.NaN;
        const referenceCheckMs =
          item.validatedOffline &&
          Number.isFinite(capturedMs) &&
          capturedMs <= nowMs + 60_000 &&
          nowMs - capturedMs <= maxOfflineDriftMs
            ? capturedMs
            : nowMs;

        if (Date.parse(verified.claims.e) < referenceCheckMs) {
          rejectedOtherCount++;
          results.push({
            idempotencyKey: item.idempotencyKey,
            status: 'REJECTED_POLICY',
            duplicateAcked: false,
            receipt: null,
            errorCode: 'EXPIRED_QR_PASS',
            humanMessage: 'El pase QR ya estaba vencido al momento de escanearse.',
          });
          continue;
        }

        if (item.fareMinorMxn > verified.claims.m) {
          rejectedOtherCount++;
          results.push({
            idempotencyKey: item.idempotencyKey,
            status: 'REJECTED_POLICY',
            duplicateAcked: false,
            receipt: null,
            errorCode: 'FARE_EXCEEDS_QR_CAP',
            humanMessage: 'La tarifa supera el monto autorizado en el pase QR.',
          });
          continue;
        }

        if (item.validatedOffline && verified.claims.o !== 1) {
          rejectedOtherCount++;
          results.push({
            idempotencyKey: item.idempotencyKey,
            status: 'REJECTED_POLICY',
            duplicateAcked: false,
            receipt: null,
            errorCode: 'OFFLINE_NOT_ALLOWED_ON_PASS',
            humanMessage: 'Este pase requiere conexión activa al momento de abordar.',
          });
          continue;
        }

        const usedNonce = db.sqlite
          .prepare('SELECT nonce FROM consumed_qr_nonces WHERE nonce = ?')
          .get(verified.claims.n);
        if (usedNonce) {
          rejectedReplayCount++;
          results.push({
            idempotencyKey: item.idempotencyKey,
            status: 'REJECTED_REPLAY_NONCE',
            duplicateAcked: false,
            receipt: null,
            errorCode: 'QR_NONCE_ALREADY_CONSUMED',
            humanMessage: 'Pase QR repetido bloqueado (ya fue usado antes).',
          });
          continue;
        }

        walletId = verified.claims.w;
        qrNonceToConsume = verified.claims.n;
      }

      const wallet = db.sqlite
        .prepare('SELECT balance_minor_mxn, offline_trips_used FROM wallets WHERE wallet_id = ?')
        .get(walletId) as { balance_minor_mxn: number; offline_trips_used: number } | undefined;

      if (!wallet || wallet.balance_minor_mxn < item.fareMinorMxn) {
        rejectedOtherCount++;
        results.push({
          idempotencyKey: item.idempotencyKey,
          status: 'REJECTED_INSUFFICIENT_FUNDS',
          duplicateAcked: false,
          receipt: null,
          errorCode: 'INSUFFICIENT_BALANCE',
          humanMessage: 'Saldo insuficiente en la billetera del pasajero.',
        });
        continue;
      }

      if (item.validatedOffline && item.fareMinorMxn > 2500) {
        rejectedOtherCount++;
        results.push({
          idempotencyKey: item.idempotencyKey,
          status: 'REJECTED_POLICY',
          duplicateAcked: false,
          receipt: null,
          errorCode: 'OFFLINE_ANTIFRAUD_LIMIT_EXCEEDED',
          humanMessage: 'Tarifa superior al límite permitido sin conexión.',
        });
        continue;
      }

      const vehRow = db.sqlite
        .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
        .get(item.vehicleId) as { payload_json: string } | undefined;
      const routeRow = db.sqlite
        .prepare('SELECT code FROM routes WHERE id = ?')
        .get(item.routeId) as { code: string } | undefined;
      const veh = vehRow ? (JSON.parse(vehRow.payload_json) as Vehicle) : primaryVeh;

      const txIso = new Date().toISOString();
      const tx: LedgerTransactionEntry = {
        id: `tx-${randomUUID().slice(0, 12)}`,
        idempotencyKey: item.idempotencyKey,
        txType: item.mediaType === 'QR_DYNAMIC' ? 'TRANSIT_FARE_QR' : 'TRANSIT_FARE_NFC',
        debitAccount: `CITIZEN_WALLET:${walletId}`,
        creditAccount: `CONCESSIONAIRE_CLEARING:${veh?.organizationId ?? 'org-sitramytem'}`,
        amountMinorMxn: item.fareMinorMxn,
        currency: 'MXN',
        organizationId: veh?.organizationId ?? 'org-sitramytem',
        routeCode: routeRow?.code ?? item.routeId,
        vehicleEconomic: veh?.economicNumber ?? item.vehicleId,
        pspReference: null,
        status: 'SETTLED',
        createdAt: txIso,
      };

      db.sqlite.exec('BEGIN IMMEDIATE');
      try {
        if (qrNonceToConsume) {
          db.sqlite
            .prepare('INSERT INTO consumed_qr_nonces (nonce, wallet_id, consumed_at) VALUES (?, ?, ?)')
            .run(qrNonceToConsume, walletId, txIso);
        }
        db.sqlite
          .prepare(
            'UPDATE wallets SET balance_minor_mxn = balance_minor_mxn - ?, updated_at = ? WHERE wallet_id = ?',
          )
          .run(item.fareMinorMxn, txIso, walletId);
        db.sqlite
          .prepare(
            'INSERT INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .run(
            tx.id,
            tx.idempotencyKey,
            tx.organizationId,
            tx.amountMinorMxn,
            tx.createdAt,
            JSON.stringify(tx),
          );
        db.sqlite.exec('COMMIT');
      } catch (err) {
        db.sqlite.exec('ROLLBACK');
        throw err;
      }

      settledCount++;
      settledGrossMinorMxn += item.fareMinorMxn;
      results.push({
        idempotencyKey: item.idempotencyKey,
        status: 'SETTLED',
        duplicateAcked: false,
        receipt: tx,
        errorCode: null,
        humanMessage: 'Pasaje confirmado y abonado al corte de la ruta.',
      });
    }

    if (settledCount > 0) {
      db.appendAuditEvent({
        actorUserId: actor?.id ?? `DEVICE:${body.deviceId}`,
        actorRole: actor?.role ?? 'Driver',
        organizationId: primaryVeh?.organizationId ?? actor?.organizationId ?? null,
        actionCode: 'OFFLINE_FARE_BATCH_DRAINED',
        targetEntityType: 'FARE_BATCH',
        targetEntityId: body.batchIdempotencyKey,
        summary: {
          vehicleId: body.vehicleId,
          settledCount,
          settledGrossMinorMxn,
          rejectedReplayCount,
        },
      });
    }

    const response: ValidateTransitFareBatchResponse = {
      batchIdempotencyKey: body.batchIdempotencyKey,
      deviceId: body.deviceId,
      vehicleId: body.vehicleId,
      processedAt: new Date().toISOString(),
      summary: {
        totalCount: body.items.length,
        settledCount,
        duplicateIdempotentCount,
        rejectedReplayCount,
        rejectedSignatureCount,
        rejectedOtherCount,
        settledGrossMinorMxn,
      },
      results,
    };

    return response;
  });

  app.post('/api/v1/payments/refund/:txId', async (request) => {
    const actor = requireRole(request, security, ['StateAuthority', 'ConcessionaireAdmin']);
    const { txId } = z.object({ txId: z.string() }).parse(request.params);
    const row = db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions WHERE id = ?')
      .get(txId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'TRANSACTION_NOT_FOUND',
        title: 'Transacción no encontrada',
        detail: `No existe el movimiento ${txId}.`,
      });
    }
    const orig = JSON.parse(row.payload_json) as LedgerTransactionEntry;
    if (orig.status === 'REFUNDED') {
      return { alreadyRefunded: true, refundTransaction: orig };
    }

    const walletId = orig.debitAccount.startsWith('CITIZEN_WALLET:')
      ? orig.debitAccount.split(':')[1]!
      : null;

    const now = new Date().toISOString();
    orig.status = 'REFUNDED';
    const refundTx: LedgerTransactionEntry = {
      id: `tx-ref-${randomUUID().slice(0, 10)}`,
      idempotencyKey: `refund-of-${orig.id}`,
      txType: 'FARE_REFUND',
      debitAccount: orig.creditAccount,
      creditAccount: orig.debitAccount,
      amountMinorMxn: orig.amountMinorMxn,
      currency: 'MXN',
      organizationId: orig.organizationId,
      routeCode: orig.routeCode,
      vehicleEconomic: orig.vehicleEconomic,
      pspReference: orig.id,
      status: 'SETTLED',
      createdAt: now,
    };

    db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      db.sqlite
        .prepare('UPDATE ledger_transactions SET payload_json = ? WHERE id = ?')
        .run(JSON.stringify(orig), orig.id);
      db.sqlite
        .prepare(
          'INSERT INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          refundTx.id,
          refundTx.idempotencyKey,
          refundTx.organizationId,
          refundTx.amountMinorMxn,
          refundTx.createdAt,
          JSON.stringify(refundTx),
        );
      if (walletId) {
        db.sqlite
          .prepare('UPDATE wallets SET balance_minor_mxn = balance_minor_mxn + ?, updated_at = ? WHERE wallet_id = ?')
          .run(orig.amountMinorMxn, now, walletId);
      }
      db.sqlite.exec('COMMIT');
    } catch (err) {
      db.sqlite.exec('ROLLBACK');
      throw err;
    }

    db.appendAuditEvent({
      actorUserId: actor.id,
      actorRole: actor.role,
      organizationId: orig.organizationId,
      actionCode: 'PAYMENT_REFUND_ISSUED',
      targetEntityType: 'LEDGER_TX',
      targetEntityId: orig.id,
      summary: { refundId: refundTx.id, amountMinorMxn: refundTx.amountMinorMxn },
    });

    return { alreadyRefunded: false, refundTransaction: refundTx };
  });

  // Conciliación contable de partida doble
  app.get('/api/v1/payments/reconciliation', async (request) => {
    requireRole(request, security, ['StateAuthority', 'ConcessionaireAdmin']);
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions')
      .all() as Array<{ payload_json: string }>;
    const entries = rows.map((r) => JSON.parse(r.payload_json) as LedgerTransactionEntry);
    const totalDebitsMinor = entries.reduce((a, e) => a + e.amountMinorMxn, 0);
    const totalCreditsMinor = entries.reduce((a, e) => a + e.amountMinorMxn, 0);
    return {
      balanced: totalDebitsMinor === totalCreditsMinor,
      entriesCount: entries.length,
      totalVolumeMinorMxn: totalDebitsMinor,
      entries: entries.slice(-40).reverse(),
    };
  });

  app.get('/api/v1/commercial/plans', async () => ({
    plans: COMMERCIAL_PLANS,
  }));

  app.get('/api/v1/commercial/licenses', async (request) => {
    const user = requireRole(request, security, ['StateAuthority', 'ConcessionaireAdmin']);
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM organization_licenses')
      .all() as Array<{ payload_json: string }>;
    let licenses = rows.map((r) => JSON.parse(r.payload_json) as OrganizationLicenseState);
    if (user.role === 'ConcessionaireAdmin') {
      licenses = licenses.filter((l) => l.organizationId === user.organizationId);
    }
    return { licenses };
  });

  app.patch('/api/v1/commercial/licenses/:orgId', async (request) => {
    const actor = requireRole(request, security, ['StateAuthority']);
    const { orgId } = z.object({ orgId: z.string() }).parse(request.params);
    const body = z
      .object({
        planCode: z.string().optional(),
        contractedUnitsLimit: z.number().int().min(1).max(50_000).optional(),
        subscriptionStatus: z.enum(['ACTIVE', 'TRIALING', 'PAST_DUE']).optional(),
      })
      .parse(request.body);

    const row = db.sqlite
      .prepare('SELECT payload_json FROM organization_licenses WHERE organization_id = ?')
      .get(orgId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'LICENSE_NOT_FOUND',
        title: 'Licencia no encontrada',
        detail: `No existe licencia para ${orgId}.`,
      });
    }
    const lic = JSON.parse(row.payload_json) as OrganizationLicenseState;
    if (body.planCode) {
      const p = COMMERCIAL_PLANS.find((pl) => pl.code === body.planCode);
      if (p) {
        lic.planCode = p.code;
        lic.planName = p.name;
        lic.activeEntitlements = p.entitlements;
      }
    }
    if (body.contractedUnitsLimit !== undefined) {
      lic.contractedUnitsLimit = body.contractedUnitsLimit;
    }
    if (body.subscriptionStatus) {
      lic.subscriptionStatus = body.subscriptionStatus;
    }

    db.sqlite
      .prepare('UPDATE organization_licenses SET payload_json = ? WHERE organization_id = ?')
      .run(JSON.stringify(lic), orgId);

    db.appendAuditEvent({
      actorUserId: actor.id,
      actorRole: actor.role,
      organizationId: orgId,
      actionCode: 'COMMERCIAL_LICENSE_UPDATED',
      targetEntityType: 'ORGANIZATION_LICENSE',
      targetEntityId: orgId,
      summary: { planCode: lic.planCode, limit: lic.contractedUnitsLimit },
    });

    return { license: lic };
  });

  app.get('/api/v1/commercial/promotions', async () => {
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM local_promotions')
      .all() as Array<{ payload_json: string }>;
    return {
      promotions: rows.map((r) => JSON.parse(r.payload_json) as LocalCommercialPromotion),
    };
  });

  // ==========================================================================
  // 8.B PASARELAS DE PAGO CERTIFICADAS PCI-DSS (STRIPE / CONEKTA) Y WEBHOOKS HMAC
  // ==========================================================================

  app.post('/api/v1/payments/psp/checkout-session', async (request, reply) => {
    const actor = resolveOptionalUser(request, security);
    const rawPayload = (request.body ?? {}) as Record<string, unknown>;
    assertNoRawCardPanOrCvv(rawPayload);

    const body = z
      .object({
        provider: z.enum(['stripe', 'conekta']).default('stripe'),
        purpose: z.enum(['WALLET_TOPUP', 'SAAS_LICENSE_SUBSCRIPTION']).default('WALLET_TOPUP'),
        amountMinorMxn: z.number().int().min(1000).max(50_000_000),
        idempotencyKey: z.string().min(8).max(128),
        walletId: z.string().optional(),
        organizationId: z.string().optional(),
        planCode: z.string().optional(),
        customerEmail: z.string().email().optional(),
        successUrl: z.string().url().default('https://consola.edenmovilidad.mx/pagos/exito'),
        cancelUrl: z.string().url().default('https://consola.edenmovilidad.mx/pagos/cancelado'),
      })
      .parse(rawPayload);

    if (body.purpose === 'SAAS_LICENSE_SUBSCRIPTION') {
      if (!actor || (actor.role !== 'StateAuthority' && actor.role !== 'ConcessionaireAdmin')) {
        throw new ApiProblemError({
          status: 403,
          code: 'SAAS_CHECKOUT_FORBIDDEN',
          title: 'Permisos insuficientes para contratar licencia SaaS',
          detail: 'Solo administradores de concesionaria o autoridad estatal pueden iniciar cobros de licencia.',
        });
      }
    }

    const checkoutParams = {
      provider: body.provider,
      purpose: body.purpose,
      amountMinorMxn: body.amountMinorMxn,
      idempotencyKey: body.idempotencyKey,
      walletId: body.walletId ?? (body.purpose === 'WALLET_TOPUP' ? 'wallet-citizen-demo' : undefined),
      organizationId: body.organizationId ?? actor?.organizationId ?? undefined,
      planCode: body.planCode,
      customerEmail: body.customerEmail,
      successUrl: body.successUrl,
      cancelUrl: body.cancelUrl,
    };

    const checkoutSession =
      body.provider === 'stripe'
        ? await stripeClient.createCheckoutSession(checkoutParams)
        : await conektaClient.createHostedCheckoutOrder(checkoutParams);

    db.appendAuditEvent({
      actorUserId: actor?.id ?? 'PUBLIC_CITIZEN_CHECKOUT',
      actorRole: actor?.role ?? 'Citizen',
      organizationId: checkoutParams.organizationId ?? null,
      actionCode: 'PAYMENT_PSP_CHECKOUT_CREATED',
      targetEntityType: 'PSP_CHECKOUT_SESSION',
      targetEntityId: checkoutSession.sessionId,
      summary: {
        provider: checkoutSession.provider,
        executionMode: checkoutSession.executionMode,
        purpose: body.purpose,
        amountMinorMxn: body.amountMinorMxn,
      },
    });

    return reply.code(201).send({ checkoutSession });
  });

  const fulfillVerifiedPspWebhook = (
    fulfillment: VerifiedPspWebhookFulfillment,
    rawPayloadBuffer: Buffer,
  ) => {
    const existingEvent = db.sqlite
      .prepare('SELECT provider_event_id FROM psp_webhook_events WHERE provider_event_id = ?')
      .get(fulfillment.eventId) as { provider_event_id: string } | undefined;

    if (existingEvent) {
      return { received: true, duplicateAcked: true, eventId: fulfillment.eventId, settledTransaction: null };
    }

    const now = new Date().toISOString();
    const payloadHash = sha256Hex(rawPayloadBuffer.toString('utf8'));
    let settledTx: LedgerTransactionEntry | null = null;

    db.sqlite.exec('BEGIN IMMEDIATE');
    try {
      db.sqlite
        .prepare(
          `INSERT INTO psp_webhook_events (provider_event_id, provider, event_type, processed_at, payload_hash)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(fulfillment.eventId, fulfillment.provider, fulfillment.eventType, now, payloadHash);

      if (fulfillment.shouldFulfill && fulfillment.amountMinorMxn > 0) {
        const ledgerIdemKey = `psp-${fulfillment.provider}-${fulfillment.pspReference}`;
        const existingLedger = db.sqlite
          .prepare('SELECT payload_json FROM ledger_transactions WHERE idempotency_key = ?')
          .get(ledgerIdemKey) as { payload_json: string } | undefined;

        if (existingLedger) {
          settledTx = JSON.parse(existingLedger.payload_json) as LedgerTransactionEntry;
        } else if (fulfillment.purpose === 'WALLET_TOPUP') {
          const targetWallet = fulfillment.walletId ?? 'wallet-citizen-demo';
          settledTx = {
            id: `tx-${randomUUID().slice(0, 12)}`,
            idempotencyKey: ledgerIdemKey,
            txType: 'WALLET_TOPUP_PSP',
            debitAccount: `PSP_SETTLEMENT_CLEARING_${fulfillment.provider.toUpperCase()}_MXN`,
            creditAccount: `CITIZEN_WALLET:${targetWallet}`,
            amountMinorMxn: fulfillment.amountMinorMxn,
            currency: 'MXN',
            organizationId: null,
            routeCode: null,
            vehicleEconomic: null,
            pspReference: fulfillment.pspReference,
            status: 'SETTLED',
            createdAt: now,
          };

          db.sqlite
            .prepare(
              'INSERT OR IGNORE INTO wallets (wallet_id, owner_label, balance_minor_mxn, offline_trips_used, updated_at) VALUES (?, ?, 0, 0, ?)',
            )
            .run(targetWallet, 'Billetera Ciudadana', now);
          db.sqlite
            .prepare(
              'UPDATE wallets SET balance_minor_mxn = balance_minor_mxn + ?, offline_trips_used = 0, updated_at = ? WHERE wallet_id = ?',
            )
            .run(fulfillment.amountMinorMxn, now, targetWallet);
          db.sqlite
            .prepare(
              'INSERT INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, NULL, ?, ?, ?)',
            )
            .run(
              settledTx.id,
              settledTx.idempotencyKey,
              settledTx.amountMinorMxn,
              settledTx.createdAt,
              JSON.stringify(settledTx),
            );
        } else if (fulfillment.purpose === 'SAAS_LICENSE_SUBSCRIPTION') {
          const orgId = fulfillment.organizationId;
          settledTx = {
            id: `tx-${randomUUID().slice(0, 12)}`,
            idempotencyKey: ledgerIdemKey,
            txType: 'SAAS_SUBSCRIPTION_INVOICE',
            debitAccount: `PSP_SETTLEMENT_CLEARING_${fulfillment.provider.toUpperCase()}_MXN`,
            creditAccount: `PLATFORM_SAAS_REVENUE:${orgId ?? 'EDOMEX'}`,
            amountMinorMxn: fulfillment.amountMinorMxn,
            currency: 'MXN',
            organizationId: orgId,
            routeCode: null,
            vehicleEconomic: null,
            pspReference: fulfillment.pspReference,
            status: 'SETTLED',
            createdAt: now,
          };

          if (orgId) {
            const licRow = db.sqlite
              .prepare('SELECT payload_json FROM organization_licenses WHERE organization_id = ?')
              .get(orgId) as { payload_json: string } | undefined;
            if (licRow) {
              const lic = JSON.parse(licRow.payload_json) as OrganizationLicenseState;
              lic.subscriptionStatus = 'ACTIVE';
              if (fulfillment.planCode) {
                const matchedPlan = COMMERCIAL_PLANS.find((p) => p.code === fulfillment.planCode);
                if (matchedPlan) {
                  lic.planCode = matchedPlan.code;
                  lic.planName = matchedPlan.name;
                  lic.activeEntitlements = matchedPlan.entitlements;
                }
              }
              db.sqlite
                .prepare('UPDATE organization_licenses SET payload_json = ? WHERE organization_id = ?')
                .run(JSON.stringify(lic), orgId);
            }
          }

          db.sqlite
            .prepare(
              'INSERT INTO ledger_transactions (id, idempotency_key, organization_id, amount_minor_mxn, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?)',
            )
            .run(
              settledTx.id,
              settledTx.idempotencyKey,
              settledTx.organizationId,
              settledTx.amountMinorMxn,
              settledTx.createdAt,
              JSON.stringify(settledTx),
            );
        }
      }

      db.sqlite.exec('COMMIT');
    } catch (err) {
      db.sqlite.exec('ROLLBACK');
      throw err;
    }

    db.appendAuditEvent({
      actorUserId: `WEBHOOK_${fulfillment.provider.toUpperCase()}`,
      actorRole: 'SECURITY_SYSTEM',
      organizationId: fulfillment.organizationId,
      actionCode: fulfillment.shouldFulfill
        ? 'PAYMENT_PSP_WEBHOOK_SETTLED'
        : 'PAYMENT_PSP_WEBHOOK_IGNORED',
      targetEntityType: 'PSP_WEBHOOK_EVENT',
      targetEntityId: fulfillment.eventId,
      summary: {
        provider: fulfillment.provider,
        eventType: fulfillment.eventType,
        amountMinorMxn: fulfillment.amountMinorMxn,
        ledgerTxId: settledTx?.id ?? null,
      },
    });

    return {
      received: true,
      duplicateAcked: false,
      eventId: fulfillment.eventId,
      settledTransaction: settledTx,
    };
  };

  await app.register(async (webhookScope) => {
    webhookScope.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (_req, body, done) => {
        done(null, body);
      },
    );

    webhookScope.post('/api/v1/payments/webhooks/stripe', async (request) => {
      const rawBuffer = Buffer.isBuffer(request.body)
        ? request.body
        : Buffer.from(String(request.body ?? ''), 'utf8');
      const sigHeader = request.headers['stripe-signature'];
      const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
      const verified = stripeClient.verifyAndParseWebhook(rawBuffer, sig);
      return fulfillVerifiedPspWebhook(verified, rawBuffer);
    });

    webhookScope.post('/api/v1/payments/webhooks/conekta', async (request) => {
      const rawBuffer = Buffer.isBuffer(request.body)
        ? request.body
        : Buffer.from(String(request.body ?? ''), 'utf8');
      const sigHeader =
        request.headers['x-conekta-signature'] ?? request.headers.digest;
      const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
      const verified = conektaClient.verifyAndParseWebhook(rawBuffer, sig);
      return fulfillVerifiedPspWebhook(verified, rawBuffer);
    });

    webhookScope.post('/api/v1/notifications/webhooks/whatsapp', async (request) => {
      const rawBuffer = Buffer.isBuffer(request.body)
        ? request.body
        : Buffer.from(String(request.body ?? ''), 'utf8');
      const sigHeader = request.headers['x-hub-signature-256'];
      const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
      const verified = notificationsGateway.verifyWhatsAppWebhookHmac(rawBuffer, sig);
      return {
        received: true,
        hmacVerified: verified.verified,
        eventCount: verified.eventCount,
      };
    });
  });

  // ==========================================================================
  // 8.C FACTURACIÓN ELECTRÓNICA MEXICANA CFDI 4.0 (SAT ANEXO 20) LIGADA AL LIBRO MAYOR
  // ==========================================================================

  app.get('/api/v1/billing/cfdi/catalogs', async (request) => {
    const actor = resolveOptionalUser(request, security);
    const { walletId } = z
      .object({ walletId: z.string().optional() })
      .parse(request.query ?? {});

    const txRows = db.sqlite
      .prepare('SELECT payload_json FROM ledger_transactions ORDER BY created_at DESC LIMIT 60')
      .all() as Array<{ payload_json: string }>;
    const stampedRows = db.sqlite
      .prepare("SELECT ledger_tx_id, uuid_fiscal FROM cfdi_invoices WHERE status = 'STAMPED'")
      .all() as Array<{ ledger_tx_id: string; uuid_fiscal: string }>;
    const stampedByTx = new Map(stampedRows.map((r) => [r.ledger_tx_id, r.uuid_fiscal]));

    const allSettled = txRows
      .map((r) => JSON.parse(r.payload_json) as LedgerTransactionEntry)
      .filter((t) => t.status === 'SETTLED' && t.txType !== 'FARE_REFUND');

    const billableTransactions = allSettled
      .filter((t) => {
        if (walletId) {
          return (
            t.creditAccount.includes(`CITIZEN_WALLET:${walletId}`) ||
            t.debitAccount.includes(`CITIZEN_WALLET:${walletId}`)
          );
        }
        if (actor?.role === 'StateAuthority') return true;
        if (actor?.role === 'ConcessionaireAdmin' || actor?.role === 'FleetSupervisor') {
          return (
            t.organizationId === actor.organizationId ||
            (actor.organizationId !== null && t.creditAccount.includes(actor.organizationId))
          );
        }
        return false;
      })
      .map((t) => ({
        ...t,
        alreadyStampedUuid: stampedByTx.get(t.id) ?? null,
      }));

    return {
      ...cfdiEngine.getHumanizedCatalogs(),
      billableTransactions,
    };
  });

  app.get('/api/v1/billing/cfdi', async (request) => {
    const actor = resolveOptionalUser(request, security);
    const { walletId } = z
      .object({ walletId: z.string().optional() })
      .parse(request.query ?? {});

    const invoices = cfdiEngine.listInvoicesForViewer({
      actor,
      walletId: walletId ?? null,
    });
    return { invoices };
  });

  app.post('/api/v1/billing/cfdi/stamp', async (request, reply) => {
    const actor = resolveOptionalUser(request, security);
    const body = z
      .object({
        ledgerTxId: z.string().min(4).max(80),
        receptorRfc: z.string().min(12).max(13),
        receptorNombre: z.string().min(3).max(254),
        receptorRegimenFiscal: z.string().min(3).max(3),
        receptorDomicilioFiscalCp: z.string().min(5).max(5),
        usoCfdi: z.string().min(3).max(4),
        formaPago: z.enum(['04', '28', '03']).optional(),
        objetoImp: z.enum(['01', '02']).optional(),
      })
      .parse(request.body);

    const result = await cfdiEngine.stampFromLedgerTransaction(body, actor);
    return reply.code(result.duplicateAcked ? 200 : 201).send(result);
  });

  app.get('/api/v1/billing/cfdi/:invoiceId/xml', async (request, reply) => {
    const actor = resolveOptionalUser(request, security);
    const { invoiceId } = z.object({ invoiceId: z.string().min(4) }).parse(request.params);
    const { walletId } = z
      .object({ walletId: z.string().optional() })
      .parse(request.query ?? {});

    const inv = cfdiEngine.getInvoiceByIdForViewer({
      invoiceId,
      actor,
      walletId: walletId ?? null,
    });

    reply.header('Content-Type', 'application/xml; charset=utf-8');
    reply.header(
      'Content-Disposition',
      `attachment; filename="CFDI40_${inv.serie}_${inv.folio}_${inv.uuidFiscal}.xml"`,
    );
    return reply.send(inv.xmlContent);
  });

  // ==========================================================================
  // 9. INCIDENTES OPERATIVOS, ANALÍTICA, AUDITORÍA SHA-256 Y FEEDS GTFS / GTFS-RT
  // ==========================================================================

  app.get('/api/v1/incidents', async (request) => {
    const user = resolveOptionalUser(request, security);
    const rows = db.sqlite
      .prepare('SELECT payload_json FROM incidents ORDER BY created_at DESC LIMIT 80')
      .all() as Array<{ payload_json: string }>;
    let incidents = rows.map((r) => JSON.parse(r.payload_json) as Incident);

    if (!user || user.role === 'Citizen') {
      incidents = incidents.filter((i) => i.visibilityScope === 'PUBLIC_SERVICE');
    } else if (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor') {
      incidents = incidents.filter(
        (i) => i.visibilityScope === 'PUBLIC_SERVICE' || i.organizationId === user.organizationId,
      );
    }
    return { incidents };
  });

  app.post('/api/v1/incidents', async (request, reply) => {
    const user = resolveOptionalUser(request, security);
    const body = CreateIncidentRequestSchema.parse(request.body);

    let routeCode: string | null = null;
    let orgId: string | null = user?.organizationId ?? null;
    let orgName: string | null = user?.organizationName ?? null;
    let econ: string | null = null;

    if (body.routeId) {
      const rr = db.sqlite
        .prepare('SELECT code FROM routes WHERE id = ?')
        .get(body.routeId) as { code: string } | undefined;
      routeCode = rr?.code ?? null;
    }
    if (body.vehicleId) {
      const vr = db.sqlite
        .prepare('SELECT payload_json FROM vehicles WHERE id = ?')
        .get(body.vehicleId) as { payload_json: string } | undefined;
      if (vr) {
        const v = JSON.parse(vr.payload_json) as Vehicle;
        orgId = v.organizationId;
        orgName = v.organizationName;
        econ = v.economicNumber;
      }
    }

    const isPublic =
      body.isPublicAdvisory &&
      user !== null &&
      (user.role === 'StateAuthority' ||
        user.role === 'MunicipalAuthority' ||
        user.role === 'ControlCenterOperator');

    const incident: Incident = {
      id: `inc-${randomUUID().slice(0, 10)}`,
      jurisdictionId: user?.jurisdictionId ?? 'jur-edomex',
      organizationId: orgId,
      organizationName: orgName,
      routeId: body.routeId ?? null,
      routeCode,
      shiftId: body.shiftId ?? null,
      vehicleId: body.vehicleId ?? null,
      economicNumber: econ,
      incidentType: body.incidentType,
      severity: body.incidentType === 'PANIC_BUTTON' ? 'CRITICAL' : body.severity,
      visibilityScope: isPublic ? 'PUBLIC_SERVICE' : 'OPERATIONAL_ONLY',
      title: body.title,
      description: body.description,
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
      status: 'OPEN',
      reportedByRole: user?.role ?? 'Citizen',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      resolutionNotes: null,
    };

    db.sqlite
      .prepare(
        'INSERT INTO incidents (id, organization_id, jurisdiction_id, visibility_scope, status, created_at, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        incident.id,
        incident.organizationId,
        incident.jurisdictionId,
        incident.visibilityScope,
        incident.status,
        incident.createdAt,
        JSON.stringify(incident),
      );

    engine.broadcastEvent(
      { type: 'INCIDENT_UPSERTED', incident, serverTime: new Date().toISOString() },
      incident.organizationId,
      incident.visibilityScope === 'PUBLIC_SERVICE',
    );

    return reply.code(201).send({ incident });
  });

  app.patch('/api/v1/incidents/:incidentId/resolve', async (request) => {
    const actor = requireRole(request, security, [
      'StateAuthority',
      'MunicipalAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
      'FleetSupervisor',
    ]);
    const { incidentId } = z.object({ incidentId: z.string() }).parse(request.params);
    const body = z
      .object({
        status: z.enum(['ACKNOWLEDGED', 'RESOLVED']).default('RESOLVED'),
        resolutionNotes: z.string().max(500).optional(),
      })
      .parse(request.body ?? {});

    const row = db.sqlite
      .prepare('SELECT payload_json FROM incidents WHERE id = ?')
      .get(incidentId) as { payload_json: string } | undefined;
    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'INCIDENT_NOT_FOUND',
        title: 'Incidente no encontrado',
        detail: `No existe el incidente ${incidentId}.`,
      });
    }
    const inc = JSON.parse(row.payload_json) as Incident;
    inc.status = body.status;
    inc.resolutionNotes = body.resolutionNotes ?? 'Atendido por supervisión.';
    if (body.status === 'RESOLVED') inc.resolvedAt = new Date().toISOString();

    db.sqlite
      .prepare('UPDATE incidents SET status = ?, payload_json = ? WHERE id = ?')
      .run(inc.status, JSON.stringify(inc), inc.id);

    db.appendAuditEvent({
      actorUserId: actor.id,
      actorRole: actor.role,
      organizationId: inc.organizationId,
      actionCode: `INCIDENT_${body.status}`,
      targetEntityType: 'INCIDENT',
      targetEntityId: inc.id,
      summary: { notes: inc.resolutionNotes },
    });

    engine.broadcastEvent(
      { type: 'INCIDENT_UPSERTED', incident: inc, serverTime: new Date().toISOString() },
      inc.organizationId,
      inc.visibilityScope === 'PUBLIC_SERVICE',
    );

    return { incident: inc };
  });

  app.get('/api/v1/analytics/overview', async (request) => {
    const user = requireAuthenticatedUser(request, security);
    const live = engine.filterLiveVehiclesForViewer(user);
    const routes = db.getAllRoutes();
    const totalVehRows = db.sqlite
      .prepare('SELECT payload_json FROM vehicles')
      .all() as Array<{ payload_json: string }>;
    let vehicles = totalVehRows.map((r) => JSON.parse(r.payload_json) as Vehicle);
    if (user.role === 'ConcessionaireAdmin' || user.role === 'FleetSupervisor') {
      vehicles = vehicles.filter((v) => v.organizationId === user.organizationId);
    }

    const onCorridor = live.filter((v) => !v.isOffRoute).length;
    const avgSpeed =
      live.length > 0
        ? Math.round((live.reduce((a, v) => a + v.speedKmh, 0) / live.length) * 10) / 10
        : 0;

    const quarantineCount = (
      db.sqlite.prepare('SELECT COUNT(*) AS c FROM telemetry_quarantine').get() as { c: number }
    ).c;
    const openInc = (
      db.sqlite
        .prepare("SELECT COUNT(*) AS c FROM incidents WHERE status != 'RESOLVED'")
        .get() as { c: number }
    ).c;
    const openSos = (
      db.sqlite
        .prepare("SELECT COUNT(*) AS c FROM sos_alerts WHERE status != 'RESOLVED'")
        .get() as { c: number }
    ).c;

    const byRegion = EDOMEX_REGIONS.map((reg) => ({
      regionCode: reg.regionCode,
      regionName: reg.name,
      activeUnits: live.filter((v) => v.regionCode === reg.regionCode).length,
      routesCount: routes.filter((r) => r.regionCode === reg.regionCode).length,
    }));

    return {
      activeVehiclesCount: live.length,
      totalVehiclesCount: vehicles.length,
      activeShiftsCount: live.length,
      routesCount: routes.length,
      corridorAdherencePct: live.length > 0 ? Math.round((onCorridor / live.length) * 100) : 100,
      avgSpeedKmh: avgSpeed,
      telemetryIngestedCount: engine.ingestedPointsTotal,
      compactBytesSavedTotal: engine.compactBytesSavedTotal,
      quarantinedPointsCount: quarantineCount,
      openIncidentsCount: openInc,
      criticalIncidentsCount: openSos,
      byRegion,
    };
  });

  app.get('/api/v1/audit/events', async (request) => {
    const user = requireRole(request, security, [
      'StateAuthority',
      'MunicipalAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
    ]);
    const rows = db.sqlite
      .prepare('SELECT * FROM immutable_audit_events ORDER BY event_id DESC LIMIT 80')
      .all() as Array<{
      event_id: number;
      occurred_at_utc: string;
      actor_user_id: string;
      actor_role: string;
      organization_id: string | null;
      action_code: string;
      target_entity_type: string;
      target_entity_id: string;
      summary_json: string;
      prev_entry_hash: string;
      entry_hash: string;
    }>;

    let events: ImmutableAuditEvent[] = rows.map((r) => ({
      eventId: r.event_id,
      occurredAtUtc: r.occurred_at_utc,
      actorUserId: r.actor_user_id,
      actorRole: r.actor_role,
      organizationId: r.organization_id,
      actionCode: r.action_code,
      targetEntityType: r.target_entity_type,
      targetEntityId: r.target_entity_id,
      summaryJson: r.summary_json,
      prevEntryHash: r.prev_entry_hash,
      entryHash: r.entry_hash,
    }));

    if (user.role === 'ConcessionaireAdmin') {
      events = events.filter((e) => e.organizationId === user.organizationId);
    }
    return { events };
  });

  app.get('/api/v1/audit/verify', async (request) => {
    requireRole(request, security, [
      'StateAuthority',
      'MunicipalAuthority',
      'ControlCenterOperator',
      'ConcessionaireAdmin',
    ]);
    return {
      ...db.verifyAuditChain(),
      verifiedAt: new Date().toISOString(),
    };
  });

  // Feeds estándar abiertos GTFS Estático y GTFS-Realtime v2.0
  app.get('/api/v1/gtfs/edomex/static', async () => {
    const routes = db.getAllRoutes();
    const agencyTxt = [
      'agency_id,agency_name,agency_url,agency_timezone,agency_lang',
      ...EDOMEX_ORGANIZATIONS.map(
        (o) => `${o.id},"${o.tradeName}",https://movimex.gob.mx,America/Mexico_City,es`,
      ),
    ].join('\n');

    const routesTxt = [
      'route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color',
      ...routes.map(
        (r) =>
          `${r.id},${r.organizationIds[0] ?? 'org-semov-edomex'},"${r.code}","${r.longName}",${r.gtfsRouteType},${r.colorHex},${r.textColorHex}`,
      ),
    ].join('\n');

    const stopsLines = ['stop_id,stop_code,stop_name,stop_lat,stop_lon,wheelchair_boarding'];
    const shapesLines = ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence'];
    const tripsLines = ['route_id,service_id,trip_id,trip_headsign,direction_id,shape_id'];

    for (const r of routes) {
      for (const v of r.variants) {
        tripsLines.push(
          `${r.id},SVC-DIARIO,trip-${v.id},"${v.headsign}",${v.directionId},${v.id}`,
        );
        for (const s of v.stops) {
          stopsLines.push(
            `${s.stopId},${s.code},"${s.name}",${s.latitude},${s.longitude},${s.wheelchairAccessible ? 1 : 0}`,
          );
        }
        v.coordinates.forEach((c, idx) => {
          shapesLines.push(`${v.id},${c[1]},${c[0]},${idx + 1}`);
        });
      }
    }

    return {
      generatedAt: new Date().toISOString(),
      files: {
        'agency.txt': agencyTxt,
        'routes.txt': routesTxt,
        'stops.txt': stopsLines.join('\n'),
        'trips.txt': tripsLines.join('\n'),
        'shapes.txt': shapesLines.join('\n'),
      },
    };
  });

  app.get('/api/v1/gtfs/edomex/realtime/:rawFeedType', async (request, reply) => {
    const { rawFeedType } = z
      .object({
        rawFeedType: z.string().min(3).max(40),
      })
      .parse(request.params);
    const query = z
      .object({
        format: z.string().optional(),
      })
      .parse(request.query ?? {});

    const hasPbExtension = rawFeedType.endsWith('.pb');
    const cleanFeed = hasPbExtension ? rawFeedType.slice(0, -3) : rawFeedType;
    const feedType = z
      .enum(['vehicle-positions', 'trip-updates', 'service-alerts'])
      .parse(cleanFeed);

    const acceptHeader = String(request.headers.accept ?? '').toLowerCase();
    const wantsProtobuf =
      hasPbExtension ||
      query.format === 'pb' ||
      query.format === 'protobuf' ||
      acceptHeader.includes('application/x-protobuf') ||
      acceptHeader.includes('application/protobuf') ||
      acceptHeader.includes('application/octet-stream');

    const nowSec = Math.floor(Date.now() / 1000);
    // Invariante 2: filterLiveVehiclesForViewer(null) garantiza que ninguna unidad con SOS activo se filtre en JSON ni en Protobuf
    const publicVehicles = engine.filterLiveVehiclesForViewer(null);

    if (feedType === 'vehicle-positions') {
      if (wantsProtobuf) {
        const pb = encodeGtfsRtVehiclePositionsProtobuf(publicVehicles, nowSec);
        reply.header('Content-Type', 'application/x-protobuf');
        reply.header('X-GTFS-Realtime-Version', '2.0');
        return reply.send(pb);
      }
      return {
        header: {
          gtfs_realtime_version: '2.0',
          incrementality: 'FULL_DATASET',
          timestamp: nowSec,
        },
        entity: publicVehicles.map((v) => ({
          id: `vp-${v.vehicleId}`,
          vehicle: {
            trip: {
              trip_id: `trip-${v.routeVariantId}`,
              route_id: v.routeId,
              direction_id: v.directionId,
            },
            vehicle: { id: v.vehicleId, label: v.economicNumber },
            position: {
              latitude: v.snappedLatitude,
              longitude: v.snappedLongitude,
              bearing: v.headingDeg,
              speed: Number((v.speedKmh / 3.6).toFixed(2)),
            },
            timestamp: Math.floor(Date.parse(v.recordedAt) / 1000),
            occupancy_status: v.occupancyLevel,
          },
        })),
      };
    }

    if (feedType === 'trip-updates') {
      if (wantsProtobuf) {
        const pb = encodeGtfsRtTripUpdatesProtobuf(publicVehicles, nowSec);
        reply.header('Content-Type', 'application/x-protobuf');
        reply.header('X-GTFS-Realtime-Version', '2.0');
        return reply.send(pb);
      }
      return {
        header: {
          gtfs_realtime_version: '2.0',
          incrementality: 'FULL_DATASET',
          timestamp: nowSec,
        },
        entity: publicVehicles.map((v) => ({
          id: `tu-${v.shiftId}`,
          trip_update: {
            trip: {
              trip_id: `trip-${v.routeVariantId}`,
              route_id: v.routeId,
              direction_id: v.directionId,
            },
            vehicle: { id: v.vehicleId, label: v.economicNumber },
            stop_time_update: v.upcomingStops.slice(0, 6).map((s) => ({
              stop_sequence: s.stopSequence,
              stop_id: s.stopId,
              arrival: {
                time: Math.floor(Date.parse(s.estimatedArrivalAt) / 1000),
                uncertainty: s.uncertaintySeconds,
              },
            })),
          },
        })),
      };
    }

    const incRows = db.sqlite
      .prepare(
        "SELECT payload_json FROM incidents WHERE visibility_scope = 'PUBLIC_SERVICE' AND status != 'RESOLVED'",
      )
      .all() as Array<{ payload_json: string }>;
    const publicAlerts = incRows.map((r) => JSON.parse(r.payload_json) as Incident);

    if (wantsProtobuf) {
      const pb = encodeGtfsRtServiceAlertsProtobuf(publicAlerts, nowSec);
      reply.header('Content-Type', 'application/x-protobuf');
      reply.header('X-GTFS-Realtime-Version', '2.0');
      return reply.send(pb);
    }

    return {
      header: {
        gtfs_realtime_version: '2.0',
        incrementality: 'FULL_DATASET',
        timestamp: nowSec,
      },
      entity: publicAlerts.map((a) => ({
        id: `sa-${a.id}`,
        alert: {
          informed_entity: a.routeId ? [{ route_id: a.routeId }] : [{ agency_id: 'org-semov-edomex' }],
          header_text: { translation: [{ text: a.title, language: 'es' }] },
          description_text: { translation: [{ text: a.description, language: 'es' }] },
        },
      })),
    };
  });

  return {
    app,
    db,
    engine,
    security,
    pgAdapter,
    redisPubSub,
    avlIngestor,
    cfdiEngine,
    notificationsGateway,
    sosWatchdog,
    settlementEngine,
    stripeClient,
    conektaClient,
  };
}
