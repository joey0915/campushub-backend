import { env } from '../config/env';
import type { Role } from '../types/reservation';
import { signAccessToken } from '../utils/jwt';

/** An `Authorization` header the app accepts, signed with the test process's own secret. */
export function authHeader(
  userId: string,
  role: Role = 'STUDENT',
  tenantId: string = env.defaultTenantId,
): { readonly Authorization: string } {
  const token = signAccessToken({ sub: userId, tid: tenantId, role }, env.jwtSecret, 300);
  return { Authorization: `Bearer ${token}` };
}
