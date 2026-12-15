import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
  randomUUID,
  scryptSync,
  sign as cryptoSign,
  timingSafeEqual,
  verify as cryptoVerify,
} from 'node:crypto';
import type { AuthenticatedUser, UserRole } from '@eden/contracts';
import type { FastifyRequest } from 'fastify';
import { ApiProblemError } from './errors.ts';

export const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 min Zero Trust JWT
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 3600; // 7 días rotativos

export interface JwtClaims {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
  iss: 'eden-mobility-api';
  user: AuthenticatedUser;
}

export interface SignedQrClaims {
  v: 1;
  p: string; // passId
  w: string; // walletId
  n: string; // nonce
  m: number; // maxFareMinorMxn
  o: 0 | 1;  // offlineAllowed
  i: string; // issuedAt ISO
  e: string; // expiresAt ISO
  s: string; // signatureEd25519 base64url
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function hashPasswordScrypt(password: string, explicitSaltHex?: string): string {
  const salt = explicitSaltHex ?? randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const candidateBuf = scryptSync(password, salt, expectedBuf.byteLength);
  if (candidateBuf.byteLength !== expectedBuf.byteLength) {
    return false;
  }
  return timingSafeEqual(candidateBuf, expectedBuf);
}

export class Ed25519SecurityProvider {
  private readonly jwtPrivateKey: KeyObject;
  private readonly jwtPublicKey: KeyObject;
  private readonly qrPrivateKey: KeyObject;
  private readonly qrPublicKey: KeyObject;
  public readonly qrPublicKeyPem: string;

  constructor() {
    if (process.env.EDEN_JWT_ED25519_PRIVATE_PEM && process.env.EDEN_JWT_ED25519_PUBLIC_PEM) {
      this.jwtPrivateKey = createPrivateKey(process.env.EDEN_JWT_ED25519_PRIVATE_PEM);
      this.jwtPublicKey = createPublicKey(process.env.EDEN_JWT_ED25519_PUBLIC_PEM);
    } else {
      const jwtPair = generateKeyPairSync('ed25519');
      this.jwtPrivateKey = jwtPair.privateKey;
      this.jwtPublicKey = jwtPair.publicKey;
    }

    if (process.env.EDEN_QR_ED25519_PRIVATE_PEM && process.env.EDEN_QR_ED25519_PUBLIC_PEM) {
      this.qrPrivateKey = createPrivateKey(process.env.EDEN_QR_ED25519_PRIVATE_PEM);
      this.qrPublicKey = createPublicKey(process.env.EDEN_QR_ED25519_PUBLIC_PEM);
    } else {
      const qrPair = generateKeyPairSync('ed25519');
      this.qrPrivateKey = qrPair.privateKey;
      this.qrPublicKey = qrPair.publicKey;
    }

    this.qrPublicKeyPem = this.qrPublicKey
      .export({ type: 'spki', format: 'pem' })
      .toString();
  }

  public signAccessToken(user: AuthenticatedUser, ttlSeconds = ACCESS_TOKEN_TTL_SECONDS): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const headerB64 = Buffer.from(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' })).toString('base64url');
    const claims: JwtClaims = {
      sub: user.id,
      jti: randomUUID(),
      iat: nowSec,
      exp: nowSec + ttlSeconds,
      iss: 'eden-mobility-api',
      user,
    };
    const payloadB64 = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const signingInput = `${headerB64}.${payloadB64}`;
    const signature = cryptoSign(null, Buffer.from(signingInput, 'utf8'), this.jwtPrivateKey);
    return `${signingInput}.${signature.toString('base64url')}`;
  }

  public verifyAccessToken(token: string): JwtClaims | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    if (!headerB64 || !payloadB64 || !sigB64) return null;

    try {
      const signingInput = `${headerB64}.${payloadB64}`;
      const sigBuf = Buffer.from(sigB64, 'base64url');
      const ok = cryptoVerify(null, Buffer.from(signingInput, 'utf8'), this.jwtPublicKey, sigBuf);
      if (!ok) return null;

      const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
        alg?: string;
      };
      if (header.alg !== 'EdDSA') return null;

      const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as JwtClaims;
      const nowSec = Math.floor(Date.now() / 1000);
      if (claims.iss !== 'eden-mobility-api' || typeof claims.exp !== 'number' || claims.exp < nowSec) {
        return null;
      }
      return claims;
    } catch {
      return null;
    }
  }

  public issueRefreshTokenOpaque(): { rawToken: string; tokenHash: string } {
    const rawToken = `ert_${randomBytes(32).toString('base64url')}`;
    return {
      rawToken,
      tokenHash: sha256Hex(rawToken),
    };
  }

  private buildCanonicalQrMessage(params: {
    passId: string;
    walletId: string;
    nonce: string;
    maxFareMinorMxn: number;
    offlineAllowed: boolean;
    issuedAt: string;
    expiresAt: string;
  }): string {
    return [
      'EDEN_QR_V1',
      params.passId,
      params.walletId,
      params.nonce,
      String(params.maxFareMinorMxn),
      params.offlineAllowed ? '1' : '0',
      params.issuedAt,
      params.expiresAt,
    ].join('|');
  }

  public signTransitPassQr(params: {
    passId: string;
    walletId: string;
    nonce: string;
    maxFareMinorMxn: number;
    offlineAllowed: boolean;
    issuedAt: string;
    expiresAt: string;
  }): { signatureEd25519: string; qrPayload: string } {
    const canonical = this.buildCanonicalQrMessage(params);
    const sig = cryptoSign(null, Buffer.from(canonical, 'utf8'), this.qrPrivateKey);
    const signatureEd25519 = sig.toString('base64url');

    const payloadObj: SignedQrClaims = {
      v: 1,
      p: params.passId,
      w: params.walletId,
      n: params.nonce,
      m: params.maxFareMinorMxn,
      o: params.offlineAllowed ? 1 : 0,
      i: params.issuedAt,
      e: params.expiresAt,
      s: signatureEd25519,
    };
    const qrPayload = `EDENQR1.${Buffer.from(JSON.stringify(payloadObj)).toString('base64url')}`;
    return { signatureEd25519, qrPayload };
  }

  public verifyTransitPassQr(qrPayload: string): {
    validSignature: boolean;
    claims: SignedQrClaims | null;
  } {
    const trimmed = qrPayload.trim();
    const encoded = trimmed.startsWith('EDENQR1.') ? trimmed.slice('EDENQR1.'.length) : trimmed;
    let parsed: SignedQrClaims;
    try {
      parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedQrClaims;
    } catch {
      return { validSignature: false, claims: null };
    }

    if (
      parsed?.v !== 1 ||
      typeof parsed.p !== 'string' ||
      typeof parsed.w !== 'string' ||
      typeof parsed.n !== 'string' ||
      typeof parsed.m !== 'number' ||
      (parsed.o !== 0 && parsed.o !== 1) ||
      typeof parsed.i !== 'string' ||
      typeof parsed.e !== 'string' ||
      typeof parsed.s !== 'string'
    ) {
      return { validSignature: false, claims: null };
    }

    try {
      const canonical = this.buildCanonicalQrMessage({
        passId: parsed.p,
        walletId: parsed.w,
        nonce: parsed.n,
        maxFareMinorMxn: parsed.m,
        offlineAllowed: parsed.o === 1,
        issuedAt: parsed.i,
        expiresAt: parsed.e,
      });
      const sigBuf = Buffer.from(parsed.s, 'base64url');
      const ok = cryptoVerify(null, Buffer.from(canonical, 'utf8'), this.qrPublicKey, sigBuf);
      return { validSignature: ok, claims: ok ? parsed : null };
    } catch {
      return { validSignature: false, claims: null };
    }
  }
}

export function isWithinHierarchy(actorPrefix: string, targetPath: string): boolean {
  if (!actorPrefix || !targetPath) return false;
  if (actorPrefix === 'edomex') return targetPath === 'edomex' || targetPath.startsWith('edomex.');
  return targetPath === actorPrefix || targetPath.startsWith(`${actorPrefix}.`);
}

export function extractBearerToken(request: FastifyRequest): string | null {
  const authHeader = request.headers.authorization;
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(' ');
  if (!scheme || !token || scheme.toLowerCase() !== 'bearer') return null;
  return token.trim();
}

export function resolveOptionalUser(
  request: FastifyRequest,
  security: Ed25519SecurityProvider,
): AuthenticatedUser | null {
  const token = extractBearerToken(request);
  if (!token) return null;
  const claims = security.verifyAccessToken(token);
  if (!claims) {
    throw new ApiProblemError({
      status: 401,
      code: 'INVALID_OR_EXPIRED_TOKEN',
      title: 'Credencial de acceso inválida o expirada',
      detail: 'El token Bearer Ed25519 presentado no es válido o ha expirado.',
    });
  }
  return claims.user;
}

export function requireAuthenticatedUser(
  request: FastifyRequest,
  security: Ed25519SecurityProvider,
): AuthenticatedUser {
  const token = extractBearerToken(request);
  if (!token) {
    throw new ApiProblemError({
      status: 401,
      code: 'AUTHENTICATION_REQUIRED',
      title: 'Autenticación requerida',
      detail: 'Este recurso requiere un token Bearer Ed25519 activo.',
    });
  }
  const claims = security.verifyAccessToken(token);
  if (!claims) {
    throw new ApiProblemError({
      status: 401,
      code: 'INVALID_OR_EXPIRED_TOKEN',
      title: 'Credencial de acceso inválida o expirada',
      detail: 'El token Bearer Ed25519 presentado no es válido o ha expirado.',
    });
  }
  return claims.user;
}

export function requireRole(
  request: FastifyRequest,
  security: Ed25519SecurityProvider,
  allowedRoles: readonly UserRole[],
  customForbiddenDetail?: string,
): AuthenticatedUser {
  const user = requireAuthenticatedUser(request, security);
  if (!allowedRoles.includes(user.role)) {
    throw new ApiProblemError({
      status: 403,
      code: 'INSUFFICIENT_ROLE_PERMISSIONS',
      title: 'Acceso restringido por política de aislamiento',
      detail:
        customForbiddenDetail ??
        `El rol ${user.role} no cuenta con atribuciones para acceder a este dominio.`,
    });
  }
  return user;
}
