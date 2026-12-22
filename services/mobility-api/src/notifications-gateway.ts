import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  type KeyObject,
  randomBytes,
  randomInt,
  randomUUID,
  sign,
  timingSafeEqual,
  verify,
} from 'node:crypto';
import type {
  LiveVehicleState,
  MobilePushDeviceRegistration,
  MobilePushRegisterRequest,
  SharedTripSession,
  WebPushArrivalNotificationPayload,
  WebPushSubscribeRequest,
} from '@eden/contracts';
import { sha256Hex } from './crypto-auth.ts';
import type { EdenDatabase } from './db.ts';
import { ApiProblemError } from './errors.ts';

export interface VapidKeyMaterial {
  publicKeyBase64Url: string; // 65 bytes uncompressed P-256 (0x04 || X || Y)
  privateScalarBase64Url: string; // 32 bytes d
  subject: string;
  privateKeyObj: KeyObject;
  publicKeyObj: KeyObject;
}

export interface StoredWebPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  stopId: string;
  routeId: string;
  thresholdSeconds: number;
  citizenAlias: string | null;
  createdAt: string;
}

export interface OutboxNotificationEntry {
  id: string;
  channel: 'WEB_PUSH_VAPID' | 'MOBILE_PUSH_NATIVE' | 'WHATSAPP_CLOUD' | 'SMS_GATEWAY';
  executionMode: 'SANDBOX_LOCAL' | 'LIVE_API';
  recipientRef: string;
  subjectOrTemplate: string;
  messagePreview: string;
  metadata: Record<string, unknown>;
  vapidAuthorizationHeader?: string;
  encryptedPayloadBase64?: string;
  createdAt: string;
}

/**
 * Genera o reconstruye llaves VAPID ECDSA P-256 (RFC 8292) usando exclusivamente `node:crypto`.
 */
export function loadOrGenerateVapidKeys(params?: {
  publicKeyBase64Url?: string | null;
  privateScalarBase64Url?: string | null;
  subject?: string | null;
}): VapidKeyMaterial {
  const subject =
    params?.subject?.trim() ||
    process.env.VAPID_SUBJECT?.trim() ||
    'mailto:monitoreo@edenmovilidad.mx';

  const envPub = params?.publicKeyBase64Url?.trim() || process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = params?.privateScalarBase64Url?.trim() || process.env.VAPID_PRIVATE_KEY?.trim();

  if (envPub && envPriv) {
    const pubBytes = Buffer.from(envPub, 'base64url');
    const privBytes = Buffer.from(envPriv, 'base64url');
    if (pubBytes.byteLength === 65 && pubBytes[0] === 0x04 && privBytes.byteLength === 32) {
      const x = pubBytes.subarray(1, 33).toString('base64url');
      const y = pubBytes.subarray(33, 65).toString('base64url');
      const d = privBytes.toString('base64url');
      const privateKeyObj = createPrivateKey({
        key: { kty: 'EC', crv: 'P-256', x, y, d },
        format: 'jwk',
      });
      const publicKeyObj = createPublicKey({
        key: { kty: 'EC', crv: 'P-256', x, y },
        format: 'jwk',
      });
      return {
        publicKeyBase64Url: pubBytes.toString('base64url'),
        privateScalarBase64Url: d,
        subject,
        privateKeyObj,
        publicKeyObj,
      };
    }
  }

  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pubJwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const privJwk = privateKey.export({ format: 'jwk' }) as { d: string };
  const uncompressedPub = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(pubJwk.x, 'base64url'),
    Buffer.from(pubJwk.y, 'base64url'),
  ]);

  return {
    publicKeyBase64Url: uncompressedPub.toString('base64url'),
    privateScalarBase64Url: privJwk.d,
    subject,
    privateKeyObj: privateKey,
    publicKeyObj: publicKey,
  };
}

/**
 * Construye el encabezado RFC 8292 `Authorization: vapid t=<jwt_es256>, k=<applicationServerKey>`.
 */
export function buildVapidAuthorizationHeader(params: {
  endpointUrl: string;
  vapid: VapidKeyMaterial;
  nowMs?: number;
  ttlSeconds?: number;
}): { authorization: string; jwt: string; cryptoKeyHeader: string; audience: string } {
  const parsedUrl = new URL(params.endpointUrl);
  const audience = `${parsedUrl.protocol}//${parsedUrl.host}`;
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const expSec = nowSec + Math.min(24 * 3600, Math.max(300, params.ttlSeconds ?? 12 * 3600));

  const headerB64 = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' }), 'utf8').toString(
    'base64url',
  );
  const payloadB64 = Buffer.from(
    JSON.stringify({
      aud: audience,
      exp: expSec,
      sub: params.vapid.subject,
    }),
    'utf8',
  ).toString('base64url');

  const signingInput = `${headerB64}.${payloadB64}`;
  const sigBytes = sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: params.vapid.privateKeyObj,
    dsaEncoding: 'ieee-p1363',
  });
  const jwt = `${signingInput}.${sigBytes.toString('base64url')}`;

  return {
    authorization: `vapid t=${jwt}, k=${params.vapid.publicKeyBase64Url}`,
    cryptoKeyHeader: `p256ecdsa=${params.vapid.publicKeyBase64Url}`,
    jwt,
    audience,
  };
}

/**
 * Verifica criptográficamente un JWT VAPID ES256 contra la llave pública P-256 sin comprimir.
 */
export function verifyVapidJwtEs256(jwt: string, publicKeyBase64Url: string): {
  valid: boolean;
  claims: { aud: string; exp: number; sub: string } | null;
} {
  const parts = jwt.split('.');
  if (parts.length !== 3) return { valid: false, claims: null };
  const pubBytes = Buffer.from(publicKeyBase64Url, 'base64url');
  if (pubBytes.byteLength !== 65 || pubBytes[0] !== 0x04) return { valid: false, claims: null };

  const x = pubBytes.subarray(1, 33).toString('base64url');
  const y = pubBytes.subarray(33, 65).toString('base64url');
  const pubKeyObj = createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x, y },
    format: 'jwk',
  });

  const signingInput = `${parts[0]}.${parts[1]}`;
  const sigBuf = Buffer.from(parts[2]!, 'base64url');
  const ok = verify(
    'sha256',
    Buffer.from(signingInput, 'utf8'),
    { key: pubKeyObj, dsaEncoding: 'ieee-p1363' },
    sigBuf,
  );
  if (!ok) return { valid: false, claims: null };

  const claims = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as {
    aud: string;
    exp: number;
    sub: string;
  };
  return { valid: true, claims };
}

/**
 * Cifra un payload JSON de Web Push conforme a RFC 8291 y RFC 8188 (`Content-Encoding: aes128gcm`)
 * usando ECDH `prime256v1`, HKDF-SHA256 y AES-128-GCM nativos de `node:crypto`.
 */
export function encryptWebPushPayloadAes128Gcm(params: {
  plaintext: string | Buffer;
  subscriberP256dhBase64Url: string;
  subscriberAuthBase64Url: string;
}): {
  encryptedBody: Buffer;
  salt: Buffer;
  serverPublicKey: Buffer;
} {
  const uaPublic = Buffer.from(params.subscriberP256dhBase64Url, 'base64url');
  const authSecret = Buffer.from(params.subscriberAuthBase64Url, 'base64url');

  if (uaPublic.byteLength !== 65 || uaPublic[0] !== 0x04) {
    throw new ApiProblemError({
      status: 422,
      code: 'WEBPUSH_INVALID_P256DH_KEY',
      title: 'Llave p256dh de suscripción Web Push inválida',
      detail: 'Se requiere una llave pública P-256 sin comprimir de 65 bytes en Base64URL.',
    });
  }
  if (authSecret.byteLength < 12) {
    throw new ApiProblemError({
      status: 422,
      code: 'WEBPUSH_INVALID_AUTH_SECRET',
      title: 'Secreto auth de suscripción Web Push inválido',
      detail: 'El secreto de autenticación Web Push debe tener al menos 12 bytes (estándar 16 bytes).',
    });
  }

  const serverEcdh = createECDH('prime256v1');
  const asPublic = serverEcdh.generateKeys(); // 65 bytes uncompressed
  const ecdhSecret = serverEcdh.computeSecret(uaPublic);
  const salt = randomBytes(16);

  // RFC 8291 Sección 3.3: IKM = HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, L=32)
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));

  // RFC 8188: CEK (16 bytes) y Nonce (12 bytes)
  const cekInfo = Buffer.from('Content-Encoding: aes128gcm\0', 'utf8');
  const nonceInfo = Buffer.from('Content-Encoding: nonce\0', 'utf8');
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, cekInfo, 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, nonceInfo, 12));

  const rawBuf = Buffer.isBuffer(params.plaintext)
    ? params.plaintext
    : Buffer.from(params.plaintext, 'utf8');
  // Delimitador de registro final RFC 8188 (0x02)
  const paddedRecord = Buffer.concat([rawBuf, Buffer.from([0x02])]);

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(paddedRecord), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 16 bytes

  // Encabezado binario aes128gcm (86 bytes): salt(16) || rs(4, UInt32BE=4096) || idlen(1, 65) || as_public(65)
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.byteLength, 20);

  const encryptedBody = Buffer.concat([header, asPublic, ciphertext, authTag]);
  return {
    encryptedBody,
    salt,
    serverPublicKey: asPublic,
  };
}

/**
 * Descifra un cuerpo binario RFC 8291 / RFC 8188 (`aes128gcm`) del lado del suscriptor (para pruebas E2E/Vitest).
 */
export function decryptWebPushPayloadAes128Gcm(params: {
  encryptedBody: Buffer;
  subscriberPrivateKeyHexOrBuf: Buffer;
  subscriberPublicKey: Buffer;
  subscriberAuthSecret: Buffer;
}): string {
  const body = params.encryptedBody;
  if (body.byteLength < 86 + 17) {
    throw new Error('WEBPUSH_CIPHERTEXT_TOO_SHORT');
  }
  const salt = body.subarray(0, 16);
  const idLen = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idLen);
  const encryptedAndTag = body.subarray(21 + idLen);
  const ciphertext = encryptedAndTag.subarray(0, encryptedAndTag.byteLength - 16);
  const authTag = encryptedAndTag.subarray(encryptedAndTag.byteLength - 16);

  const clientEcdh = createECDH('prime256v1');
  clientEcdh.setPrivateKey(params.subscriberPrivateKeyHexOrBuf);
  const ecdhSecret = clientEcdh.computeSecret(asPublic);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    params.subscriberPublicKey,
    asPublic,
  ]);
  const ikm = Buffer.from(
    hkdfSync('sha256', ecdhSecret, params.subscriberAuthSecret, keyInfo, 32),
  );
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12),
  );

  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(authTag);
  const decryptedPadded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  // Remueve padding ceros al final y el delimitador 0x02
  let endIdx = decryptedPadded.byteLength - 1;
  while (endIdx >= 0 && decryptedPadded[endIdx] === 0x00) {
    endIdx--;
  }
  if (endIdx < 0 || decryptedPadded[endIdx] !== 0x02) {
    throw new Error('WEBPUSH_INVALID_RECORD_DELIMITER');
  }
  return decryptedPadded.subarray(0, endIdx).toString('utf8');
}

/**
 * Normaliza números telefónicos mexicanos e internacionales a formato E.164 estricto (+52...).
 */
export function normalizePhoneE164(rawPhone: string): string {
  const digits = rawPhone.replace(/[^\d+]/g, '');
  const cleanDigits = digits.replace(/\D/g, '');
  if (cleanDigits.length === 10) {
    return `+52${cleanDigits}`;
  }
  if (cleanDigits.length === 12 && cleanDigits.startsWith('52')) {
    return `+${cleanDigits}`;
  }
  if (cleanDigits.length === 13 && cleanDigits.startsWith('521')) {
    return `+52${cleanDigits.slice(3)}`;
  }
  if (cleanDigits.length >= 11 && cleanDigits.length <= 15) {
    return `+${cleanDigits}`;
  }
  throw new ApiProblemError({
    status: 422,
    code: 'INVALID_PHONE_NUMBER_E164',
    title: 'Número telefónico inválido',
    detail: 'Capture un número móvil válido de 10 dígitos o en formato internacional E.164 (+52...).',
  });
}

export interface NotificationsGatewayOptions {
  vapidKeys?: VapidKeyMaterial;
  whatsappAccessToken?: string | null;
  whatsappPhoneNumberId?: string | null;
  whatsappAppSecret?: string | null;
  enableLiveWebPushHttp?: boolean;
  enableLiveMobilePushHttp?: boolean;
  fetchImpl?: typeof fetch;
}

/**
 * Pasarela unificada de Notificaciones Ciudadanas y Operativas (Fase 7C + Fase 9A):
 * - Web Push RFC 8292 VAPID + RFC 8291 (`aes128gcm`) para alertas de arribo <= 3 min
 * - Push Móvil Nativo (Expo / FCM / APNs) para el APK Android/iOS (`apps/driver-mobile-expo`)
 * - WhatsApp Cloud API / SMS para OTP ciudadano y enlaces de Viaje Compartido (`TRK-*`) con verificación HMAC-SHA256
 */
export class MobilityNotificationsGateway {
  private readonly db: EdenDatabase;
  public readonly vapid: VapidKeyMaterial;
  private readonly whatsappAccessToken: string | null;
  private readonly whatsappPhoneNumberId: string | null;
  private readonly whatsappAppSecret: string;
  private readonly enableLiveWebPushHttp: boolean;
  private readonly enableLiveMobilePushHttp: boolean;
  private readonly fetchImpl: typeof fetch;

  // Cooldown anti-spam por (subscriptionId + vehicleId + stopId) durante 8 minutos
  private readonly arrivalPushCooldown = new Map<string, number>();

  constructor(db: EdenDatabase, opts: NotificationsGatewayOptions = {}) {
    this.db = db;
    this.vapid = opts.vapidKeys ?? loadOrGenerateVapidKeys();
    this.whatsappAccessToken =
      opts.whatsappAccessToken !== undefined
        ? opts.whatsappAccessToken
        : process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim() || null;
    this.whatsappPhoneNumberId =
      opts.whatsappPhoneNumberId !== undefined
        ? opts.whatsappPhoneNumberId
        : process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null;
    this.whatsappAppSecret =
      opts.whatsappAppSecret?.trim() ||
      process.env.WHATSAPP_APP_SECRET?.trim() ||
      'eden_whatsapp_hmac_sandbox_secret_2026';
    this.enableLiveWebPushHttp =
      opts.enableLiveWebPushHttp ?? process.env.WEBPUSH_LIVE_DELIVERY === 'true';
    this.enableLiveMobilePushHttp =
      opts.enableLiveMobilePushHttp ?? process.env.MOBILE_PUSH_LIVE_DELIVERY === 'true';
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  }

  public get messagingExecutionMode(): 'LIVE_API' | 'SANDBOX_LOCAL' {
    return this.whatsappAccessToken && this.whatsappPhoneNumberId
      ? 'LIVE_API'
      : 'SANDBOX_LOCAL';
  }

  public get webPushExecutionMode(): 'LIVE_API' | 'SANDBOX_LOCAL' {
    return this.enableLiveWebPushHttp ? 'LIVE_API' : 'SANDBOX_LOCAL';
  }

  public get mobilePushExecutionMode(): 'LIVE_API' | 'SANDBOX_LOCAL' {
    return this.enableLiveMobilePushHttp ? 'LIVE_API' : 'SANDBOX_LOCAL';
  }

  public registerWebPushSubscription(input: WebPushSubscribeRequest): StoredWebPushSubscription {
    // Valida de inmediato que las llaves p256dh y auth sean criptográficamente válidas (RFC 8291)
    const p256Buf = Buffer.from(input.keys.p256dh, 'base64url');
    const authBuf = Buffer.from(input.keys.auth, 'base64url');
    if (p256Buf.byteLength !== 65 || p256Buf[0] !== 0x04) {
      throw new ApiProblemError({
        status: 422,
        code: 'WEBPUSH_INVALID_P256DH_KEY',
        title: 'Llave pública p256dh inválida',
        detail: 'La suscripción del navegador debe aportar una llave P-256 sin comprimir de 65 bytes.',
      });
    }
    if (authBuf.byteLength < 12) {
      throw new ApiProblemError({
        status: 422,
        code: 'WEBPUSH_INVALID_AUTH_SECRET',
        title: 'Secreto auth inválido',
        detail: 'El secreto auth de la suscripción Push debe tener al menos 12 bytes.',
      });
    }

    const id = `wps-${sha256Hex(`${input.endpoint}|${input.stopId}|${input.routeId}`).slice(0, 16)}`;
    const thresholdSeconds = Math.max(60, Math.min(900, input.thresholdMinutes * 60));
    const now = new Date().toISOString();

    const record: StoredWebPushSubscription = {
      id,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      stopId: input.stopId,
      routeId: input.routeId,
      thresholdSeconds,
      citizenAlias: input.citizenAlias?.trim() || null,
      createdAt: now,
    };

    this.db.sqlite
      .prepare(
        `INSERT INTO web_push_subscriptions
         (id, endpoint, p256dh, auth_secret, stop_id, route_id, threshold_seconds, citizen_alias, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(id) DO UPDATE SET
           p256dh = excluded.p256dh,
           auth_secret = excluded.auth_secret,
           threshold_seconds = excluded.threshold_seconds,
           citizen_alias = excluded.citizen_alias,
           active = 1`,
      )
      .run(
        record.id,
        record.endpoint,
        record.p256dh,
        record.auth,
        record.stopId,
        record.routeId,
        record.thresholdSeconds,
        record.citizenAlias,
        record.createdAt,
      );

    return record;
  }

  public removeWebPushSubscription(subscriptionId: string): boolean {
    const res = this.db.sqlite
      .prepare('UPDATE web_push_subscriptions SET active = 0 WHERE id = ?')
      .run(subscriptionId);
    return Number(res.changes) > 0;
  }

  /**
   * Registra o actualiza un token Push móvil nativo (Expo / FCM / APNs) desde `apps/driver-mobile-expo`.
   */
  public registerMobilePushDevice(
    input: MobilePushRegisterRequest,
  ): MobilePushDeviceRegistration {
    const token = input.pushToken.trim();
    if (token.length < 8 || /\s/.test(token)) {
      throw new ApiProblemError({
        status: 422,
        code: 'MOBILE_PUSH_INVALID_TOKEN',
        title: 'Identificador de notificaciones móviles inválido',
        detail: 'El token Push móvil no puede contener espacios y debe tener al menos 8 caracteres.',
      });
    }

    const id = `mpr-${sha256Hex(`${input.deviceId.trim()}|${input.platform}|${input.stopId}|${input.routeId}`).slice(0, 16)}`;
    const thresholdSeconds = Math.max(60, Math.min(900, input.thresholdMinutes * 60));
    const now = new Date().toISOString();
    const alias = input.citizenAlias?.trim() || null;

    this.db.sqlite
      .prepare(
        `INSERT INTO mobile_push_registrations
         (id, device_id, platform, push_token, stop_id, route_id, threshold_seconds, citizen_alias, voice_alerts_enabled, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           push_token = excluded.push_token,
           threshold_seconds = excluded.threshold_seconds,
           citizen_alias = excluded.citizen_alias,
           voice_alerts_enabled = excluded.voice_alerts_enabled,
           active = 1,
           updated_at = excluded.updated_at`,
      )
      .run(
        id,
        input.deviceId.trim(),
        input.platform,
        token,
        input.stopId,
        input.routeId,
        thresholdSeconds,
        alias,
        input.voiceAlertsEnabled ? 1 : 0,
        now,
        now,
      );

    this.db.appendAuditEvent({
      actorUserId: `MOBILE:${input.deviceId.trim().slice(0, 24)}`,
      actorRole: 'Citizen',
      organizationId: null,
      actionCode: 'MOBILE_PUSH_DEVICE_REGISTERED',
      targetEntityType: 'MOBILE_PUSH_REGISTRATION',
      targetEntityId: id,
      summary: {
        platform: input.platform,
        routeId: input.routeId,
        stopId: input.stopId,
        thresholdSeconds,
      },
    });

    return {
      id,
      deviceId: input.deviceId.trim(),
      platform: input.platform,
      pushToken: token,
      stopId: input.stopId,
      routeId: input.routeId,
      thresholdSeconds,
      citizenAlias: alias,
      voiceAlertsEnabled: Boolean(input.voiceAlertsEnabled),
      active: true,
      createdAt: now,
      updatedAt: now,
    };
  }

  public removeMobilePushDevice(registrationId: string): boolean {
    const res = this.db.sqlite
      .prepare('UPDATE mobile_push_registrations SET active = 0, updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), registrationId);
    return Number(res.changes) > 0;
  }

  /**
   * Evalúa si una unidad viva entrante activa alertas Web Push VAPID o Push Móvil Nativo (<= 3 min / thresholdSeconds)
   * hacia pasajeros suscritos a esa línea y parada.
   * Invariante 2: Jamás dispara notificaciones si la unidad tiene una alerta SOS activa.
   */
  public async evaluateLiveVehicleArrivalPushes(
    vehicle: LiveVehicleState,
    inActiveSos: boolean,
  ): Promise<OutboxNotificationEntry[]> {
    if (inActiveSos || vehicle.upcomingStops.length === 0) {
      return [];
    }

    const subs = this.db.sqlite
      .prepare(
        'SELECT * FROM web_push_subscriptions WHERE active = 1 AND route_id = ?',
      )
      .all(vehicle.routeId) as Array<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth_secret: string;
      stop_id: string;
      route_id: string;
      threshold_seconds: number;
      citizen_alias: string | null;
    }>;

    const mobileRegs = this.db.sqlite
      .prepare(
        'SELECT * FROM mobile_push_registrations WHERE active = 1 AND route_id = ?',
      )
      .all(vehicle.routeId) as Array<{
      id: string;
      device_id: string;
      platform: 'EXPO' | 'FCM' | 'APNS';
      push_token: string;
      stop_id: string;
      route_id: string;
      threshold_seconds: number;
      citizen_alias: string | null;
      voice_alerts_enabled: number;
    }>;

    if (subs.length === 0 && mobileRegs.length === 0) return [];

    const nowMs = Date.now();
    const emitted: OutboxNotificationEntry[] = [];

    for (const sub of subs) {
      const matchStop = vehicle.upcomingStops.find((s) => s.stopId === sub.stop_id);
      if (!matchStop || matchStop.etaSeconds > sub.threshold_seconds) continue;

      const cooldownKey = `${sub.id}:${vehicle.vehicleId}:${sub.stop_id}`;
      const prevSentAt = this.arrivalPushCooldown.get(cooldownKey) ?? 0;
      if (nowMs - prevSentAt < 8 * 60_000) continue;
      this.arrivalPushCooldown.set(cooldownKey, nowMs);

      const etaMin = Math.max(1, Math.round(matchStop.etaSeconds / 60));
      const payloadObj: WebPushArrivalNotificationPayload = {
        title: `${vehicle.routeCode} llega en ~${etaMin} min`,
        body: `Unidad ${vehicle.economicNumber} próxima a ${matchStop.stopName} (${Math.round(matchStop.remainingDistanceM)} m).`,
        routeId: vehicle.routeId,
        routeCode: vehicle.routeCode,
        stopId: matchStop.stopId,
        stopName: matchStop.stopName,
        vehicleId: vehicle.vehicleId,
        economicNumber: vehicle.economicNumber,
        etaSeconds: matchStop.etaSeconds,
        emittedAt: new Date(nowMs).toISOString(),
      };

      const vapidAuth = buildVapidAuthorizationHeader({
        endpointUrl: sub.endpoint,
        vapid: this.vapid,
        nowMs,
      });

      const encrypted = encryptWebPushPayloadAes128Gcm({
        plaintext: JSON.stringify(payloadObj),
        subscriberP256dhBase64Url: sub.p256dh,
        subscriberAuthBase64Url: sub.auth_secret,
      });

      if (this.enableLiveWebPushHttp) {
        try {
          const resp = await this.fetchImpl(sub.endpoint, {
            method: 'POST',
            headers: {
              Authorization: vapidAuth.authorization,
              'Content-Encoding': 'aes128gcm',
              'Content-Type': 'application/octet-stream',
              TTL: '180',
              Urgency: 'high',
            },
            body: new Uint8Array(encrypted.encryptedBody),
          });
          if (resp.status === 404 || resp.status === 410) {
            this.removeWebPushSubscription(sub.id);
          }
        } catch {
          // Resiliencia: conserva registro en bitácora local si el Push Service externo falla
        }
      }

      const outboxEntry = this.recordOutbox({
        channel: 'WEB_PUSH_VAPID',
        executionMode: this.webPushExecutionMode,
        recipientRef: sub.id,
        subjectOrTemplate: 'TRANSIT_ARRIVAL_3MIN',
        messagePreview: `${payloadObj.title} — ${payloadObj.body}`,
        metadata: {
          subscriptionId: sub.id,
          endpointOrigin: vapidAuth.audience,
          routeCode: vehicle.routeCode,
          stopId: matchStop.stopId,
          vehicleId: vehicle.vehicleId,
          etaSeconds: matchStop.etaSeconds,
        },
        vapidAuthorizationHeader: vapidAuth.authorization,
        encryptedPayloadBase64: encrypted.encryptedBody.toString('base64'),
      });
      emitted.push(outboxEntry);
    }

    for (const mob of mobileRegs) {
      const matchStop = vehicle.upcomingStops.find((s) => s.stopId === mob.stop_id);
      if (!matchStop || matchStop.etaSeconds > mob.threshold_seconds) continue;

      const cooldownKey = `${mob.id}:${vehicle.vehicleId}:${mob.stop_id}`;
      const prevSentAt = this.arrivalPushCooldown.get(cooldownKey) ?? 0;
      if (nowMs - prevSentAt < 8 * 60_000) continue;
      this.arrivalPushCooldown.set(cooldownKey, nowMs);

      const etaMin = Math.max(1, Math.round(matchStop.etaSeconds / 60));
      const title = `Tu transporte ${vehicle.routeCode} llega en ${etaMin} min`;
      const body = `La unidad ${vehicle.economicNumber} ya viene cerca de ${matchStop.stopName} (a ${Math.round(matchStop.remainingDistanceM)} metros).`;

      if (this.enableLiveMobilePushHttp) {
        try {
          const resp = await this.fetchImpl('https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              to: mob.push_token,
              title,
              body,
              sound: 'default',
              priority: 'high',
              data: {
                routeId: vehicle.routeId,
                routeCode: vehicle.routeCode,
                stopId: matchStop.stopId,
                stopName: matchStop.stopName,
                vehicleId: vehicle.vehicleId,
                economicNumber: vehicle.economicNumber,
                etaSeconds: matchStop.etaSeconds,
                voiceAlertsEnabled: mob.voice_alerts_enabled === 1,
              },
            }),
          });
          if (resp.status === 404 || resp.status === 410) {
            this.removeMobilePushDevice(mob.id);
          }
        } catch {
          // Resiliencia: conserva evidencia en notification_outbox local
        }
      }

      const maskedToken =
        mob.push_token.length > 14
          ? `${mob.push_token.slice(0, 10)}...${mob.push_token.slice(-4)}`
          : mob.push_token;

      const outboxEntry = this.recordOutbox({
        channel: 'MOBILE_PUSH_NATIVE',
        executionMode: this.mobilePushExecutionMode,
        recipientRef: `${mob.platform}:${mob.device_id}`,
        subjectOrTemplate: 'MOBILE_ARRIVAL_3MIN',
        messagePreview: `${title} — ${body}`,
        metadata: {
          registrationId: mob.id,
          deviceId: mob.device_id,
          platform: mob.platform,
          pushTokenMasked: maskedToken,
          routeId: vehicle.routeId,
          routeCode: vehicle.routeCode,
          stopId: matchStop.stopId,
          stopName: matchStop.stopName,
          vehicleId: vehicle.vehicleId,
          economicNumber: vehicle.economicNumber,
          etaSeconds: matchStop.etaSeconds,
          voiceAlertsEnabled: mob.voice_alerts_enabled === 1,
        },
      });
      emitted.push(outboxEntry);
    }

    return emitted;
  }

  /**
   * Envía un código OTP de 6 dígitos por WhatsApp Cloud API o SMS para verificar teléfono ciudadano.
   */
  public async sendCitizenPhoneOtp(params: {
    phoneE164: string;
    channel: 'WHATSAPP' | 'SMS';
  }): Promise<{
    phoneE164: string;
    channel: 'WHATSAPP' | 'SMS';
    executionMode: 'LIVE_API' | 'SANDBOX_LOCAL';
    expiresInSeconds: number;
    outboxId: string;
    sandboxPreviewCode?: string;
  }> {
    const phone = normalizePhoneE164(params.phoneE164);
    const code = String(randomInt(100_000, 1_000_000));
    const codeHash = sha256Hex(`EDEN_OTP|${phone}|${code}`);
    const expiresAtSec = Math.floor(Date.now() / 1000) + 300;
    const nowIso = new Date().toISOString();

    this.db.sqlite
      .prepare(
        `INSERT INTO citizen_phone_otps (phone_e164, code_hash, channel, attempts, verified, expires_at_sec, created_at)
         VALUES (?, ?, ?, 0, 0, ?, ?)
         ON CONFLICT(phone_e164) DO UPDATE SET
           code_hash = excluded.code_hash,
           channel = excluded.channel,
           attempts = 0,
           verified = 0,
           expires_at_sec = excluded.expires_at_sec,
           created_at = excluded.created_at`,
      )
      .run(phone, codeHash, params.channel, expiresAtSec, nowIso);

    const textBody = `Eden Movilidad Edomex: Tu código de verificación de seguridad es ${code}. Vigencia 5 minutos.`;
    await this.deliverMessagingText({
      phoneE164: phone,
      channel: params.channel,
      templateName: 'eden_citizen_otp_v1',
      textBody,
    });

    const maskedPhone = `${phone.slice(0, 6)}****${phone.slice(-2)}`;
    const outbox = this.recordOutbox({
      channel: params.channel === 'WHATSAPP' ? 'WHATSAPP_CLOUD' : 'SMS_GATEWAY',
      executionMode: this.messagingExecutionMode,
      recipientRef: maskedPhone,
      subjectOrTemplate: 'CITIZEN_OTP_VERIFICATION',
      messagePreview: `Código OTP enviado a ${maskedPhone} (vigencia 300s).`,
      metadata: { phoneHash: sha256Hex(phone).slice(0, 16), channel: params.channel },
    });

    return {
      phoneE164: phone,
      channel: params.channel,
      executionMode: this.messagingExecutionMode,
      expiresInSeconds: 300,
      outboxId: outbox.id,
      ...(this.messagingExecutionMode === 'SANDBOX_LOCAL' ? { sandboxPreviewCode: code } : {}),
    };
  }

  /**
   * Verifica un código OTP ciudadano, acredita `reporterPhoneVerified: true` y emite constancia firmada HMAC.
   */
  public verifyCitizenPhoneOtp(params: {
    phoneE164: string;
    code: string;
  }): {
    verified: boolean;
    phoneE164: string;
    phoneVerificationToken: string;
    verifiedAt: string;
  } {
    const phone = normalizePhoneE164(params.phoneE164);
    const row = this.db.sqlite
      .prepare('SELECT * FROM citizen_phone_otps WHERE phone_e164 = ?')
      .get(phone) as
      | {
          phone_e164: string;
          code_hash: string;
          attempts: number;
          verified: number;
          expires_at_sec: number;
        }
      | undefined;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!row || row.expires_at_sec < nowSec) {
      throw new ApiProblemError({
        status: 401,
        code: 'OTP_EXPIRED_OR_NOT_FOUND',
        title: 'Código OTP expirado o inexistente',
        detail: 'Solicite un nuevo código de verificación telefónica.',
      });
    }

    if (row.attempts >= 5) {
      throw new ApiProblemError({
        status: 429,
        code: 'OTP_MAX_ATTEMPTS_EXCEEDED',
        title: 'Límite de intentos OTP alcanzado',
        detail: 'Por seguridad antifraude, solicite un nuevo código de verificación.',
      });
    }

    const expectedBuf = Buffer.from(row.code_hash, 'utf8');
    const candidateBuf = Buffer.from(sha256Hex(`EDEN_OTP|${phone}|${params.code.trim()}`), 'utf8');
    const matched =
      expectedBuf.byteLength === candidateBuf.byteLength &&
      timingSafeEqual(expectedBuf, candidateBuf);

    if (!matched) {
      this.db.sqlite
        .prepare('UPDATE citizen_phone_otps SET attempts = attempts + 1 WHERE phone_e164 = ?')
        .run(phone);
      throw new ApiProblemError({
        status: 401,
        code: 'OTP_INVALID_CODE',
        title: 'Código OTP incorrecto',
        detail: 'Los 6 dígitos capturados no coinciden con el código enviado.',
      });
    }

    const verifiedAt = new Date().toISOString();
    const validUntilSec = nowSec + 30 * 24 * 3600;
    this.db.sqlite
      .prepare('UPDATE citizen_phone_otps SET verified = 1 WHERE phone_e164 = ?')
      .run(phone);
    this.db.sqlite
      .prepare(
        `INSERT INTO verified_citizen_phones (phone_hash, verified_at, expires_at_sec)
         VALUES (?, ?, ?)
         ON CONFLICT(phone_hash) DO UPDATE SET verified_at = excluded.verified_at, expires_at_sec = excluded.expires_at_sec`,
      )
      .run(sha256Hex(phone), verifiedAt, validUntilSec);

    const tokenPayload = Buffer.from(
      JSON.stringify({ ph: sha256Hex(phone), exp: validUntilSec }),
      'utf8',
    ).toString('base64url');
    const tokenSig = createHmac('sha256', this.whatsappAppSecret)
      .update(tokenPayload, 'utf8')
      .digest('base64url');
    const phoneVerificationToken = `pv1.${tokenPayload}.${tokenSig}`;

    this.db.appendAuditEvent({
      actorUserId: `PHONE:${sha256Hex(phone).slice(0, 12)}`,
      actorRole: 'Citizen',
      organizationId: null,
      actionCode: 'CITIZEN_PHONE_OTP_VERIFIED',
      targetEntityType: 'CITIZEN_PHONE',
      targetEntityId: sha256Hex(phone).slice(0, 16),
      summary: { verifiedAt },
    });

    return {
      verified: true,
      phoneE164: phone,
      phoneVerificationToken,
      verifiedAt,
    };
  }

  public verifyPhoneVerificationToken(token?: string | null): boolean {
    if (!token || !token.startsWith('pv1.')) return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const expectedSig = createHmac('sha256', this.whatsappAppSecret)
      .update(parts[1]!, 'utf8')
      .digest('base64url');
    const a = Buffer.from(parts[2]!, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.byteLength !== b.byteLength || !timingSafeEqual(a, b)) return false;

    try {
      const claims = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as {
        ph: string;
        exp: number;
      };
      return claims.exp >= Math.floor(Date.now() / 1000);
    } catch {
      return false;
    }
  }

  /**
   * Envía al contacto de confianza el enlace en vivo de Viaje Compartido (`TRK-*`) por WhatsApp o SMS.
   */
  public async dispatchSharedTripTrackingLink(params: {
    shareToken: string;
    recipientPhoneE164: string;
    channel: 'WHATSAPP' | 'SMS';
    publicTrackingBaseUrl?: string;
  }): Promise<{
    delivered: boolean;
    shareToken: string;
    recipientPhoneE164: string;
    trackingUrl: string;
    executionMode: 'LIVE_API' | 'SANDBOX_LOCAL';
    outboxId: string;
  }> {
    const phone = normalizePhoneE164(params.recipientPhoneE164);
    const row = this.db.sqlite
      .prepare('SELECT payload_json FROM shared_trips WHERE share_token = ?')
      .get(params.shareToken.trim()) as { payload_json: string } | undefined;

    if (!row) {
      throw new ApiProblemError({
        status: 404,
        code: 'SHARED_TRIP_NOT_FOUND',
        title: 'Viaje compartido no encontrado',
        detail: `No existe una sesión activa con folio ${params.shareToken}.`,
      });
    }

    const trip = JSON.parse(row.payload_json) as SharedTripSession;
    const baseUrl = (params.publicTrackingBaseUrl ?? 'https://app.edenmovilidad.mx/viaje').replace(
      /\/+$/,
      '',
    );
    const trackingUrl = `${baseUrl}/${trip.shareToken}`;
    const unitTag = trip.economicNumber ? ` · Unidad ${trip.economicNumber}` : '';
    const textBody = `Eden Movilidad: ${trip.passengerAlias} compartió su trayecto en línea ${trip.routeCode}${unitTag} rumbo a ${trip.destinationName}. Seguimiento en vivo: ${trackingUrl}`;

    await this.deliverMessagingText({
      phoneE164: phone,
      channel: params.channel,
      templateName: 'eden_shared_trip_live_v1',
      textBody,
    });

    const maskedPhone = `${phone.slice(0, 6)}****${phone.slice(-2)}`;
    const outbox = this.recordOutbox({
      channel: params.channel === 'WHATSAPP' ? 'WHATSAPP_CLOUD' : 'SMS_GATEWAY',
      executionMode: this.messagingExecutionMode,
      recipientRef: maskedPhone,
      subjectOrTemplate: 'SHARED_TRIP_LINK_DISPATCH',
      messagePreview: textBody,
      metadata: {
        shareToken: trip.shareToken,
        routeCode: trip.routeCode,
        trackingUrl,
      },
    });

    this.db.appendAuditEvent({
      actorUserId: trip.passengerAlias,
      actorRole: 'Citizen',
      organizationId: null,
      actionCode: 'SHARED_TRIP_WHATSAPP_DISPATCHED',
      targetEntityType: 'SHARED_TRIP',
      targetEntityId: trip.shareToken,
      summary: { channel: params.channel, executionMode: this.messagingExecutionMode },
    });

    return {
      delivered: true,
      shareToken: trip.shareToken,
      recipientPhoneE164: phone,
      trackingUrl,
      executionMode: this.messagingExecutionMode,
      outboxId: outbox.id,
    };
  }

  /**
   * Verifica la firma `X-Hub-Signature-256: sha256=<hex>` de webhooks entrantes de Meta WhatsApp Cloud API.
   */
  public verifyWhatsAppWebhookHmac(rawBody: Buffer, signatureHeader?: string | null): {
    verified: true;
    eventCount: number;
  } {
    const sig = (signatureHeader ?? '').trim();
    if (!sig.startsWith('sha256=')) {
      throw new ApiProblemError({
        status: 401,
        code: 'WHATSAPP_SIGNATURE_MISSING',
        title: 'Firma HMAC de WhatsApp ausente',
        detail: 'Se requiere el encabezado X-Hub-Signature-256 con prefijo sha256=.',
      });
    }

    const receivedHex = sig.slice('sha256='.length).toLowerCase();
    const expectedHex = createHmac('sha256', this.whatsappAppSecret)
      .update(rawBody)
      .digest('hex')
      .toLowerCase();

    const a = Buffer.from(receivedHex, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    if (a.byteLength !== b.byteLength || !timingSafeEqual(a, b)) {
      throw new ApiProblemError({
        status: 401,
        code: 'WHATSAPP_INVALID_HMAC_SIGNATURE',
        title: 'Firma HMAC-SHA256 de WhatsApp inválida',
        detail: 'La carga útil del webhook no coincide con la firma del secreto configurado.',
      });
    }

    const parsed = JSON.parse(rawBody.toString('utf8')) as {
      entry?: Array<{ changes?: unknown[] }>;
    };
    const eventCount =
      parsed.entry?.reduce((acc, e) => acc + (e.changes?.length ?? 0), 0) ?? 0;

    return { verified: true, eventCount };
  }

  public computeWhatsAppWebhookSignatureForPayload(rawBody: Buffer | string): string {
    const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
    const hex = createHmac('sha256', this.whatsappAppSecret).update(buf).digest('hex');
    return `sha256=${hex}`;
  }

  public listRecentOutbox(limit = 40): OutboxNotificationEntry[] {
    const rows = this.db.sqlite
      .prepare('SELECT payload_json FROM notification_outbox ORDER BY created_at DESC LIMIT ?')
      .all(Math.max(1, Math.min(200, limit))) as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as OutboxNotificationEntry);
  }

  private async deliverMessagingText(params: {
    phoneE164: string;
    channel: 'WHATSAPP' | 'SMS';
    templateName: string;
    textBody: string;
  }): Promise<void> {
    if (this.messagingExecutionMode !== 'LIVE_API') {
      return;
    }

    const resp = await this.fetchImpl(
      `https://graph.facebook.com/v21.0/${this.whatsappPhoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.whatsappAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: params.phoneE164.replace(/^\+/, ''),
          type: 'text',
          text: { preview_url: true, body: params.textBody },
        }),
      },
    );

    if (!resp.ok) {
      throw new ApiProblemError({
        status: 502,
        code: 'WHATSAPP_UPSTREAM_ERROR',
        title: 'Error en proveedor externo de mensajería',
        detail: `WhatsApp Cloud API respondió con código HTTP ${resp.status}.`,
      });
    }
  }

  private recordOutbox(
    item: Omit<OutboxNotificationEntry, 'id' | 'createdAt'>,
  ): OutboxNotificationEntry {
    const entry: OutboxNotificationEntry = {
      ...item,
      id: `ntf-${randomUUID().slice(0, 12)}`,
      createdAt: new Date().toISOString(),
    };

    this.db.sqlite
      .prepare(
        `INSERT INTO notification_outbox (id, channel, recipient_ref, created_at, payload_json)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(entry.id, entry.channel, entry.recipientRef, entry.createdAt, JSON.stringify(entry));

    return entry;
  }
}
