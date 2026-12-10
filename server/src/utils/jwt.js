import crypto from 'node:crypto';
import { AppError } from './app-error.js';

function getSigningSecret(secret) {
  const resolved = secret ?? process.env.JWT_SECRET;
  if (!resolved || resolved.length < 32) {
    throw new AppError(500, 'Server authentication configuration is invalid', { code: 'INTERNAL_ERROR' });
  }
  return resolved;
}

function encodeBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function decodeBase64UrlJson(segment) {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JWT segment must decode to a JSON object');
    }
    return parsed;
  } catch {
    throw AppError.unauthorized('Invalid authentication token');
  }
}

/**
 * Sign an HS256 JWT payload.
 */
export function signJwt(payload, secret, { expiresInSeconds = 86400 } = {}) {
  const key = getSigningSecret(secret);
  const now = Math.floor(Date.now() / 1000);
  const headerSegment = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = {
    iat: now,
    ...(expiresInSeconds !== null ? { exp: now + expiresInSeconds } : {}),
    ...payload
  };
  const payloadSegment = encodeBase64Url(JSON.stringify(claims));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto.createHmac('sha256', key).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

/**
 * Verify an HS256 JWT token and return its decoded claims.
 */
export function verifyJwt(token, secret) {
  if (typeof token !== 'string' || !token.trim()) {
    throw AppError.unauthorized('Invalid authentication token');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw AppError.unauthorized('Invalid authentication token');
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const header = decodeBase64UrlJson(headerSegment);
  if (header.alg !== 'HS256') {
    throw AppError.unauthorized('Unsupported token algorithm');
  }

  const key = getSigningSecret(secret);
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSig = crypto.createHmac('sha256', key).update(signingInput).digest();

  let actualSig;
  try {
    actualSig = Buffer.from(signatureSegment, 'base64url');
  } catch {
    throw AppError.unauthorized('Invalid authentication token');
  }

  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    throw AppError.unauthorized('Invalid authentication token');
  }

  const payload = decodeBase64UrlJson(payloadSegment);
  const now = Math.floor(Date.now() / 1000);

  if (payload.exp !== undefined) {
    if (typeof payload.exp !== 'number' || Number.isNaN(payload.exp) || now >= payload.exp) {
      throw AppError.unauthorized('Authentication token has expired');
    }
  }

  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== 'number' || Number.isNaN(payload.nbf) || now < payload.nbf) {
      throw AppError.unauthorized('Authentication token is not yet active');
    }
  }

  return payload;
}
