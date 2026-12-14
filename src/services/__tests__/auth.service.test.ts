import { UserModel } from '../../models/User.model';
import { seedUser } from '../../test/fixtures';
import { verifyAccessToken } from '../../utils/jwt';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../utils/app-error';
import { authService } from '../auth.service';

const TENANT = 'tenant-a';
const PASSWORD = 'correct-horse-battery';

async function expectRejected(userId: string, password: string): Promise<void> {
  await expect(authService.logIn(TENANT, { userId, password })).rejects.toThrow(
    new UnauthorizedError('Invalid user ID or password.'),
  );
}

describe('authService.logIn', () => {
  it('signs a token for the stored role on the given tenant', async (): Promise<void> => {
    await seedUser(TENANT, { userId: 'staff-1', role: 'STAFF', password: PASSWORD });

    const token = await authService.logIn(TENANT, { userId: 'staff-1', password: PASSWORD });
    const claims = verifyAccessToken(token.accessToken, env.jwtSecret);

    expect(token.tokenType).toBe('Bearer');
    expect(token.expiresIn).toBe(env.jwtTtlSeconds);
    expect(claims).toMatchObject({ sub: 'staff-1', tid: TENANT, role: 'STAFF' });
  });

  it('rejects a wrong password', async (): Promise<void> => {
    await seedUser(TENANT, { userId: 'student-1', password: PASSWORD });

    await expectRejected('student-1', `${PASSWORD}!`);
  });

  it('rejects an unknown user with the same error', async (): Promise<void> => {
    await expectRejected('nobody', PASSWORD);
  });

  it('rejects a user who has no password', async (): Promise<void> => {
    await seedUser(TENANT, { userId: 'student-1' });

    await expectRejected('student-1', PASSWORD);
  });

  it('never signs in a user of another tenant', async (): Promise<void> => {
    await seedUser('tenant-b', { userId: 'student-1', password: PASSWORD });

    await expectRejected('student-1', PASSWORD);
  });

  it('rejects a stored hash in an unknown format', async (): Promise<void> => {
    await UserModel.create({
      _id: 'student-1',
      tenantId: TENANT,
      name: 'Legacy User',
      email: 'legacy@campushub.example',
      role: 'STUDENT',
      passwordHash: 'md5$deadbeef',
    });

    await expectRejected('student-1', PASSWORD);
  });
});
