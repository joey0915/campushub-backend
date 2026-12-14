import request from 'supertest';

import { createApp } from '../../app';
import { env } from '../../config/env';
import { expectBody, isAccessToken, isErrorResponse } from '../../test/contract-guards';
import { seedUser } from '../../test/fixtures';

const app = createApp();
const API = `/api/${env.apiVersion}`;
const PASSWORD = 'correct-horse-battery';

describe('POST /auth/login', () => {
  it('answers 200 with an uncacheable token the reservation routes accept', async (): Promise<void> => {
    await seedUser(env.defaultTenantId, { userId: 'student-1', password: PASSWORD });

    const res = await request(app)
      .post(`${API}/auth/login`)
      .send({ userId: 'student-1', password: PASSWORD });
    const token = expectBody(res.body, isAccessToken);
    const own = await request(app)
      .get(`${API}/reservations/user/student-1`)
      .set('Authorization', `Bearer ${token.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(own.status).toBe(200);
  });

  it('works while development tokens are disabled', async (): Promise<void> => {
    jest.replaceProperty(env, 'authDevLogin', false);
    await seedUser(env.defaultTenantId, { userId: 'student-1', password: PASSWORD });

    const res = await request(app)
      .post(`${API}/auth/login`)
      .send({ userId: 'student-1', password: PASSWORD });

    expect(res.status).toBe(200);
  });

  it('answers 401 UNAUTHORIZED for a wrong password', async (): Promise<void> => {
    await seedUser(env.defaultTenantId, { userId: 'student-1', password: PASSWORD });

    const res = await request(app)
      .post(`${API}/auth/login`)
      .send({ userId: 'student-1', password: 'not-the-password' });

    expect(res.status).toBe(401);
    expect(expectBody(res.body, isErrorResponse)).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Invalid user ID or password.',
    });
  });

  it.each([
    ['no body', undefined],
    ['a non-object body', ['student-1', PASSWORD]],
    ['a malformed userId', { userId: 'student 1', password: PASSWORD }],
    ['a missing password', { userId: 'student-1' }],
    ['an empty password', { userId: 'student-1', password: '' }],
    ['a non-string password', { userId: 'student-1', password: 12345 }],
    ['a password over 128 characters', { userId: 'student-1', password: 'x'.repeat(129) }],
    ['a role override', { userId: 'student-1', password: PASSWORD, role: 'STAFF' }],
  ])('answers 400 VALIDATION_ERROR for %s', async (_label, body): Promise<void> => {
    const res = await request(app).post(`${API}/auth/login`).send(body);

    expect(res.status).toBe(400);
    expect(expectBody(res.body, isErrorResponse).code).toBe('VALIDATION_ERROR');
  });
});
