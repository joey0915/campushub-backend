import { env } from '../config/env';
import { UserModel, type UserEntity } from '../models/User.model';
import type { AccessToken, DevTokenRequest, LoginRequest, Role } from '../types/reservation';
import { UnauthorizedError } from '../utils/app-error';
import { signAccessToken } from '../utils/jwt';
import { verifyPassword } from '../utils/password';

type Credentials = Pick<UserEntity, 'role' | 'passwordHash'>;

function issueToken(tenantId: string, userId: string, role: Role): AccessToken {
  const accessToken = signAccessToken(
    { sub: userId, tid: tenantId, role },
    env.jwtSecret,
    env.jwtTtlSeconds,
  );
  return { accessToken, tokenType: 'Bearer', expiresIn: env.jwtTtlSeconds };
}

/**
 * Issues access tokens. `logIn` checks a stored scrypt hash and is the only flow a
 * production deployment offers; `issueDevToken` signs for whichever user asks and is
 * enabled per deployment (`AUTH_DEV_LOGIN`), which the controller decides, not this.
 */
export const authService = {
  async logIn(tenantId: string, request: LoginRequest): Promise<AccessToken> {
    const user = await UserModel.findOne({ _id: request.userId, tenantId })
      .select('+passwordHash')
      .lean<Credentials>()
      .exec();
    // One error for every failure, so the answer never tells which user ids exist.
    const isValid = await verifyPassword(request.password, user?.passwordHash);
    if (user === null || !isValid) {
      throw new UnauthorizedError('Invalid user ID or password.');
    }
    return issueToken(tenantId, request.userId, user.role);
  },

  issueDevToken(tenantId: string, request: DevTokenRequest): AccessToken {
    return issueToken(tenantId, request.userId, request.role ?? 'STUDENT');
  },
} as const;
