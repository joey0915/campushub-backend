import { createHmac, timingSafeEqual } from 'node:crypto';

import type { AccessTokenClaims } from '../types/auth.types';
import { isRole, USER_ID_PATTERN } from '../types/reservation';
import { UnauthorizedError } from './app-error';
import { isRecord } from './validation';

/**
 * HS256 JSON Web Tokens on Node's own crypto, so no JWT package joins the
 * allow-list (AGENTS.md §2). Only what CampusHub issues is accepted: the
 * algorithm is pinned (no `alg: none`, no algorithm confusion), the signature
 * is compared in constant time before any claim is trusted, and `exp` is required.
 */

const ENCODED_HEADER = encodeJson({ alg: 'HS256', typ: 'JWT' });
const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+$/;
// A real token is a few hundred bytes; the cap keeps hostile headers from costing HMAC time.
const MAX_TOKEN_LENGTH = 2048;
const MAX_TENANT_ID_LENGTH = 64;

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function hmac(input: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(input).digest();
}

function invalidToken(): UnauthorizedError {
  return new UnauthorizedError('A valid bearer token is required.');
}

function decodeJson(segment: string): unknown {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    return parsed;
  } catch (error: unknown) {
    // The token is attacker input: its parse error is a 401, never a 500 with a stack trace.
    if (error instanceof SyntaxError) {
      throw invalidToken();
    }
    throw error;
  }
}

function isClaims(value: unknown): value is AccessTokenClaims {
  return (
    isRecord(value) &&
    typeof value['sub'] === 'string' &&
    USER_ID_PATTERN.test(value['sub']) &&
    typeof value['tid'] === 'string' &&
    value['tid'] !== '' &&
    value['tid'].length <= MAX_TENANT_ID_LENGTH &&
    isRole(value['role']) &&
    Number.isSafeInteger(value['iat']) &&
    Number.isSafeInteger(value['exp'])
  );
}

/** Signs `claims` for `ttlSeconds` from `nowMs`. */
export function signAccessToken(
  claims: Pick<AccessTokenClaims, 'sub' | 'tid' | 'role'>,
  secret: string,
  ttlSeconds: number,
  nowMs: number = Date.now(),
): string {
  const iat = Math.floor(nowMs / 1000);
  const payload: AccessTokenClaims = {
    sub: claims.sub,
    tid: claims.tid,
    role: claims.role,
    iat,
    exp: iat + ttlSeconds,
  };
  const unsigned = `${ENCODED_HEADER}.${encodeJson(payload)}`;
  return `${unsigned}.${hmac(unsigned, secret).toString('base64url')}`;
}

/** Returns the claims of a token CampusHub signed and that has not expired; throws a 401 otherwise. */
export function verifyAccessToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): AccessTokenClaims {
  const [header, payload, signature, ...rest] = token.split('.');
  if (
    token.length > MAX_TOKEN_LENGTH ||
    header === undefined ||
    payload === undefined ||
    signature === undefined ||
    rest.length > 0 ||
    ![header, payload, signature].every((segment) => BASE64URL_SEGMENT.test(segment))
  ) {
    throw invalidToken();
  }

  const decodedHeader = decodeJson(header);
  if (!isRecord(decodedHeader) || decodedHeader['alg'] !== 'HS256') {
    throw invalidToken();
  }
  const expected = hmac(`${header}.${payload}`, secret);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw invalidToken();
  }

  const claims = decodeJson(payload);
  if (!isClaims(claims)) {
    throw invalidToken();
  }
  if (claims.exp <= Math.floor(nowMs / 1000)) {
    throw new UnauthorizedError('The bearer token has expired.');
  }
  return { sub: claims.sub, tid: claims.tid, role: claims.role, iat: claims.iat, exp: claims.exp };
}
