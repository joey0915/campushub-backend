import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

import dotenv from 'dotenv';

dotenv.config();

/**
 * The single place in the codebase allowed to read `process.env`
 * (AGENTS.md §4). Everything else imports the typed `env` object, so a missing
 * or malformed variable fails at boot instead of at request time.
 */
export interface AppEnv {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly port: number;
  readonly apiVersion: string;
  readonly mongodbUri: string;
  /** Tenant of the public operations, and of the development tokens `POST /auth/dev-token` signs. */
  readonly defaultTenantId: string;
  /** HMAC key that signs and verifies access tokens. Never logged. */
  readonly jwtSecret: string;
  readonly jwtTtlSeconds: number;
  /** Whether `POST /auth/dev-token` issues tokens; never true in production. */
  readonly authDevLogin: boolean;
  /** Password `npm run seed` gives the demo accounts; `null` seeds them without one. Never logged. */
  readonly seedDemoPassword: string | null;
  /** Absolute path of the built client (`client/dist`) to serve at `/`; `null` serves only the API. */
  readonly clientDistDir: string | null;
}

const MIN_JWT_SECRET_LENGTH = 32;
const MAX_JWT_TTL_SECONDS = 86_400;
const MIN_SEED_PASSWORD_LENGTH = 12;

function readRequired(key: string): string {
  const value = process.env[key];
  if (value === undefined || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${key}. See .env.example.`);
  }
  return value.trim();
}

function readOptional(key: string, fallback: string): string {
  const value = process.env[key];
  return value === undefined || value.trim() === '' ? fallback : value.trim();
}

function readPort(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error(
      `Environment variable ${key} must be a port between 1 and 65535, got "${raw}".`,
    );
  }
  return parsed;
}

function readNodeEnv(): AppEnv['nodeEnv'] {
  const raw = readOptional('NODE_ENV', 'development');
  if (raw === 'development' || raw === 'test' || raw === 'production') {
    return raw;
  }
  throw new Error(`NODE_ENV must be "development", "test" or "production", got "${raw}".`);
}

function readBoolean(key: string): boolean {
  const raw = readOptional(key, 'false');
  if (raw === 'true' || raw === 'false') {
    return raw === 'true';
  }
  throw new Error(`Environment variable ${key} must be "true" or "false", got "${raw}".`);
}

function readTtlSeconds(key: string, fallback: number): number {
  const raw = readOptional(key, String(fallback));
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_JWT_TTL_SECONDS) {
    throw new Error(
      `Environment variable ${key} must be 1-${String(MAX_JWT_TTL_SECONDS)} seconds, got "${raw}".`,
    );
  }
  return parsed;
}

/**
 * Production must be given a strong secret. Elsewhere an unset secret becomes a
 * random one per process, so no default key ever exists in source or in `.env.example`;
 * the cost is that development tokens stop working when the server restarts.
 */
function readJwtSecret(nodeEnv: AppEnv['nodeEnv']): string {
  const configured = readOptional('JWT_SECRET', '');
  if (configured === '') {
    if (nodeEnv === 'production') {
      throw new Error('Missing required environment variable: JWT_SECRET. See .env.example.');
    }
    return randomBytes(MIN_JWT_SECRET_LENGTH).toString('hex');
  }
  if (configured.length < MIN_JWT_SECRET_LENGTH) {
    // The message names the rule, never the value.
    throw new Error(`JWT_SECRET must be at least ${String(MIN_JWT_SECRET_LENGTH)} characters.`);
  }
  return configured;
}

function readAuthDevLogin(nodeEnv: AppEnv['nodeEnv']): boolean {
  const enabled = readBoolean('AUTH_DEV_LOGIN');
  if (enabled && nodeEnv === 'production') {
    throw new Error(
      'AUTH_DEV_LOGIN must not be true in production: it issues tokens without a password.',
    );
  }
  return enabled;
}

function readSeedDemoPassword(): string | null {
  const configured = readOptional('SEED_DEMO_PASSWORD', '');
  if (configured === '') {
    return null;
  }
  if (configured.length < MIN_SEED_PASSWORD_LENGTH || configured.length > 128) {
    throw new Error(
      `SEED_DEMO_PASSWORD must be ${String(MIN_SEED_PASSWORD_LENGTH)}-128 characters.`,
    );
  }
  return configured;
}

function readOptionalPath(key: string): string | null {
  const configured = readOptional(key, '');
  return configured === '' ? null : resolve(configured);
}

const nodeEnv = readNodeEnv();

export const env: AppEnv = {
  nodeEnv,
  port: readPort('PORT', 3000),
  apiVersion: readOptional('API_VERSION', 'v1'),
  mongodbUri: readRequired('MONGODB_URI'),
  defaultTenantId: readOptional('DEFAULT_TENANT_ID', 'default'),
  jwtSecret: readJwtSecret(nodeEnv),
  jwtTtlSeconds: readTtlSeconds('JWT_TTL_SECONDS', 3600),
  authDevLogin: readAuthDevLogin(nodeEnv),
  seedDemoPassword: readSeedDemoPassword(),
  clientDistDir: readOptionalPath('CLIENT_DIST_DIR'),
};
