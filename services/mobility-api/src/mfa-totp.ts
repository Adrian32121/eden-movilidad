import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { UserRole } from '@eden/contracts';
import { sha256Hex } from './crypto-auth.ts';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const PRIVILEGED_MFA_ROLES: readonly UserRole[] = [
  'StateAuthority',
  'MunicipalAuthority',
  'ControlCenterOperator',
  'ConcessionaireAdmin',
];

export function isPrivilegedMfaRole(role: UserRole): boolean {
  return PRIVILEGED_MFA_ROLES.includes(role);
}

export function encodeBase32(buffer: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function decodeBase32(encoded: string): Buffer {
  const clean = encoded.toUpperCase().replace(/=+$/g, '').replace(/[\s-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error(`Carácter Base32 inválido en secreto TOTP: ${ch}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function generateTotpSecretBase32(byteLength = 20): string {
  return encodeBase32(randomBytes(byteLength));
}

export function buildOtpAuthUri(params: {
  issuer?: string;
  accountName: string;
  secretBase32: string;
  digits?: number;
  periodSeconds?: number;
}): string {
  const issuer = params.issuer ?? 'Eden Movilidad';
  const digits = params.digits ?? 6;
  const period = params.periodSeconds ?? 30;
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(params.accountName)}`;
  const query = new URLSearchParams({
    secret: params.secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: String(digits),
    period: String(period),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function computeTotpAtStep(secretBase32: string, counterStep: number, digits = 6): string {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  let remaining = Math.floor(counterStep);
  for (let i = 7; i >= 0; i--) {
    counterBuf[i] = remaining & 0xff;
    remaining = Math.floor(remaining / 256);
  }

  const digest = createHmac('sha1', key).update(counterBuf).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);

  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, '0');
}

export function computeTotpCode(
  secretBase32: string,
  timestampMs = Date.now(),
  periodSeconds = 30,
  digits = 6,
): string {
  const step = Math.floor(timestampMs / 1000 / periodSeconds);
  return computeTotpAtStep(secretBase32, step, digits);
}

export function verifyTotpCodeWithDrift(params: {
  secretBase32: string;
  candidateCode: string;
  timestampMs?: number;
  periodSeconds?: number;
  windowSteps?: number;
  lastUsedStep?: number | null;
}): { valid: boolean; matchedStep: number | null; replayDetected: boolean } {
  const normalized = params.candidateCode.trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, matchedStep: null, replayDetected: false };
  }

  const periodSeconds = params.periodSeconds ?? 30;
  const windowSteps = params.windowSteps ?? 1;
  const currentStep = Math.floor((params.timestampMs ?? Date.now()) / 1000 / periodSeconds);
  const candidateBuf = Buffer.from(normalized, 'utf8');

  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const step = currentStep + delta;
    const expected = computeTotpAtStep(params.secretBase32, step, 6);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      candidateBuf.byteLength === expectedBuf.byteLength &&
      timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      if (params.lastUsedStep !== null && params.lastUsedStep !== undefined && step <= params.lastUsedStep) {
        return { valid: false, matchedStep: step, replayDetected: true };
      }
      return { valid: true, matchedStep: step, replayDetected: false };
    }
  }

  return { valid: false, matchedStep: null, replayDetected: false };
}

export function generateRecoveryCodes(count = 8): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(8);
    let partA = '';
    let partB = '';
    for (let j = 0; j < 4; j++) {
      partA += alphabet[(bytes[j] ?? 0) % alphabet.length];
      partB += alphabet[(bytes[j + 4] ?? 0) % alphabet.length];
    }
    const code = `EDEN-${partA}-${partB}`;
    plainCodes.push(code);
    hashedCodes.push(sha256Hex(normalizeRecoveryCode(code)));
  }

  return { plainCodes, hashedCodes };
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

export function consumeRecoveryCodeHash(
  candidateCode: string,
  storedHashes: readonly string[],
): { matched: boolean; remainingHashes: string[] } {
  const candidateHash = sha256Hex(normalizeRecoveryCode(candidateCode));
  const candidateBuf = Buffer.from(candidateHash, 'utf8');

  let matchedIndex = -1;
  storedHashes.forEach((stored, idx) => {
    const storedBuf = Buffer.from(stored, 'utf8');
    if (
      storedBuf.byteLength === candidateBuf.byteLength &&
      timingSafeEqual(storedBuf, candidateBuf)
    ) {
      matchedIndex = idx;
    }
  });

  if (matchedIndex === -1) {
    return { matched: false, remainingHashes: [...storedHashes] };
  }

  const remainingHashes = storedHashes.filter((_, idx) => idx !== matchedIndex);
  return { matched: true, remainingHashes };
}
