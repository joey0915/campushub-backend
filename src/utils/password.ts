import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * Password hashing on Node's own scrypt, so no bcrypt/argon2 package joins the
 * allow-list (AGENTS.md §2). Stored form: `scrypt$<salt>$<hash>`, both base64url.
 * scrypt is deliberately slow and memory-hard, which also throttles guessing.
 */

const PREFIX = 'scrypt';
const SALT_BYTES = 16;
const KEY_BYTES = 64;
// Runs scrypt for users without a usable hash, so they answer as slowly as real ones.
const DECOY_SALT = Buffer.alloc(SALT_BYTES);

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

/** Returns the stored form of `password` under a fresh random salt. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt);
  return `${PREFIX}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

/**
 * Whether `password` matches `stored`. A missing or malformed `stored` still runs
 * scrypt against a decoy, so the time taken does not reveal whether the user exists.
 */
export async function verifyPassword(
  password: string,
  stored: string | undefined,
): Promise<boolean> {
  const [prefix, saltText, keyText, ...rest] = (stored ?? '').split('$');
  if (prefix !== PREFIX || saltText === undefined || keyText === undefined || rest.length > 0) {
    await deriveKey(password, DECOY_SALT);
    return false;
  }
  const expected = Buffer.from(keyText, 'base64url');
  const actual = await deriveKey(password, Buffer.from(saltText, 'base64url'));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
