import { env } from '../config/env';
import type { AccessToken, DevTokenRequest } from '../types/reservation';
import { signAccessToken } from '../utils/jwt';

/**
 * Issues access tokens. Only the development flow exists: CampusHub has no
 * credential store yet, so a token is signed for whichever user asks. Whether
 * that is allowed is decided by the deployment (`AUTH_DEV_LOGIN`), not here.
 */
export const authService = {
  issueDevToken(tenantId: string, request: DevTokenRequest): AccessToken {
    const accessToken = signAccessToken(
      { sub: request.userId, tid: tenantId, role: request.role ?? 'STUDENT' },
      env.jwtSecret,
      env.jwtTtlSeconds,
    );
    return { accessToken, tokenType: 'Bearer', expiresIn: env.jwtTtlSeconds };
  },
} as const;
