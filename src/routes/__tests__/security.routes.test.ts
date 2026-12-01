import { Types } from 'mongoose';
import request from 'supertest';

import { createApp } from '../../app';
import { env } from '../../config/env';
import { ReservationModel } from '../../models/Reservation.model';
import { authHeader } from '../../test/auth';
import { expectBody, isErrorResponse, isReservation } from '../../test/contract-guards';
import { seedReservation, seedResource } from '../../test/fixtures';
import type { AccessToken } from '../../types/reservation';
import { isRecord } from '../../utils/validation';
import { signAccessToken } from '../../utils/jwt';

// Lab 10: every finding in docs/security-audit.md has a regression test here.
const app = createApp();
const API = `/api/${env.apiVersion}`;
const TENANT = env.defaultTenantId;
const START = '2026-12-01T10:00:00.000Z';
const END = '2026-12-01T11:00:00.000Z';
const AS_OWNER = authHeader('student-1');
const AS_OTHER_STUDENT = authHeader('student-9');
const AS_STAFF = authHeader('staff-1', 'STAFF');

function expectError(body: unknown, code: string): void {
  expect(expectBody(body, isErrorResponse).code).toBe(code);
}

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function isAccessToken(value: unknown): value is AccessToken {
  return (
    isRecord(value) &&
    typeof value['accessToken'] === 'string' &&
    value['tokenType'] === 'Bearer' &&
    typeof value['expiresIn'] === 'number'
  );
}

async function seedHeldReservation(tenantId: string = TENANT): Promise<string> {
  const resource = await seedResource(tenantId);
  const reservation = await seedReservation(tenantId, {
    resourceId: resource._id,
    userId: 'student-1',
    startTime: START,
    endTime: END,
  });
  return reservation._id.toHexString();
}

describe('authentication (OWASP A07)', () => {
  const validToken = (): string =>
    signAccessToken({ sub: 'student-1', tid: TENANT, role: 'STUDENT' }, env.jwtSecret, 300);

  it.each([
    ['no Authorization header', undefined],
    ['a non-Bearer scheme', 'Basic c3R1ZGVudC0xOnB3'],
    ['an empty bearer token', 'Bearer '],
    ['a token that is not a JWT', 'Bearer not-a-token'],
    ['a token with four segments', `Bearer ${validToken()}.extra`],
    [
      'a token signed with another secret',
      `Bearer ${signAccessToken({ sub: 'student-1', tid: TENANT, role: 'STUDENT' }, 'x'.repeat(64), 300)}`,
    ],
    [
      'an expired token',
      `Bearer ${signAccessToken({ sub: 'student-1', tid: TENANT, role: 'STUDENT' }, env.jwtSecret, 60, Date.now() - 120_000)}`,
    ],
    [
      'an unsigned alg:none token',
      `Bearer ${encodeJson({ alg: 'none', typ: 'JWT' })}.${encodeJson({ sub: 'student-1', tid: TENANT, role: 'STAFF', iat: 1, exp: 9_999_999_999 })}.`,
    ],
  ])('answers 401 UNAUTHORIZED for %s', async (_label, header): Promise<void> => {
    const req = request(app).get(`${API}/reservations/user/student-1`);
    const res = await (header === undefined ? req : req.set('Authorization', header));

    expect(res.status).toBe(401);
    expectError(res.body, 'UNAUTHORIZED');
  });

  it('answers 401 for a payload edited to escalate the role after signing', async (): Promise<void> => {
    const [header, , signature] = validToken().split('.');
    const forged = encodeJson({
      sub: 'student-1',
      tid: TENANT,
      role: 'STAFF',
      iat: 1,
      exp: 9_999_999_999,
    });

    const res = await request(app)
      .get(`${API}/reservations/user/student-2`)
      .set('Authorization', `Bearer ${String(header)}.${forged}.${String(signature)}`);

    expect(res.status).toBe(401);
  });

  it.each([
    ['POST', '/reservations'],
    ['PATCH', `/reservations/${new Types.ObjectId().toHexString()}/confirm`],
    ['PATCH', `/reservations/${new Types.ObjectId().toHexString()}/cancel`],
  ])('requires a token for %s %s', async (method, path): Promise<void> => {
    const res =
      method === 'POST'
        ? await request(app).post(`${API}${path}`).send({})
        : await request(app).patch(`${API}${path}`);

    expect(res.status).toBe(401);
  });

  it('keeps the resource catalogue public', async (): Promise<void> => {
    const res = await request(app).get(`${API}/resources`);

    expect(res.status).toBe(200);
  });
});

describe('authorization and IDOR (OWASP A01)', () => {
  it('refuses to let a student cancel another student’s reservation', async (): Promise<void> => {
    const id = await seedHeldReservation();

    const res = await request(app).patch(`${API}/reservations/${id}/cancel`).set(AS_OTHER_STUDENT);

    expect(res.status).toBe(403);
    expectError(res.body, 'FORBIDDEN');
    expect((await ReservationModel.findById(id).lean().exec())?.status).toBe('PENDING');
  });

  it('lets the owner cancel their own reservation', async (): Promise<void> => {
    const id = await seedHeldReservation();

    const res = await request(app).patch(`${API}/reservations/${id}/cancel`).set(AS_OWNER);

    expect(res.status).toBe(200);
    expect(expectBody(res.body, isReservation).status).toBe('CANCELLED');
  });

  it('lets STAFF cancel any reservation on their campus', async (): Promise<void> => {
    const id = await seedHeldReservation();

    const res = await request(app).patch(`${API}/reservations/${id}/cancel`).set(AS_STAFF);

    expect(res.status).toBe(200);
  });

  it('refuses to let a student confirm, even their own reservation', async (): Promise<void> => {
    const id = await seedHeldReservation();

    const res = await request(app).patch(`${API}/reservations/${id}/confirm`).set(AS_OWNER);

    expect(res.status).toBe(403);
    expectError(res.body, 'FORBIDDEN');
    expect((await ReservationModel.findById(id).lean().exec())?.status).toBe('PENDING');
  });

  it('refuses to list another student’s reservations', async (): Promise<void> => {
    await seedHeldReservation();

    const res = await request(app).get(`${API}/reservations/user/student-1`).set(AS_OTHER_STUDENT);

    expect(res.status).toBe(403);
    expectError(res.body, 'FORBIDDEN');
  });

  it('refuses to let a student book in another student’s name', async (): Promise<void> => {
    const resource = await seedResource(TENANT);

    const res = await request(app).post(`${API}/reservations`).set(AS_OTHER_STUDENT).send({
      resourceId: resource._id.toHexString(),
      userId: 'student-1',
      startTime: START,
      endTime: END,
    });

    expect(res.status).toBe(403);
    expect(await ReservationModel.countDocuments({}).exec()).toBe(0);
  });

  it('scopes a request to the token’s tenant, not the deployment default', async (): Promise<void> => {
    const id = await seedHeldReservation(TENANT);
    const foreignStaff = authHeader('staff-1', 'STAFF', 'other-campus');

    const cancel = await request(app).patch(`${API}/reservations/${id}/cancel`).set(foreignStaff);
    const list = await request(app).get(`${API}/reservations/user/student-1`).set(foreignStaff);

    expect(cancel.status).toBe(404);
    expect(list.status).toBe(200);
    expect(list.body).toEqual([]);
  });
});

describe('POST /auth/dev-token', () => {
  it('answers 404 while AUTH_DEV_LOGIN is off', async (): Promise<void> => {
    jest.replaceProperty(env, 'authDevLogin', false);

    const res = await request(app).post(`${API}/auth/dev-token`).send({ userId: 'student-1' });

    expect(res.status).toBe(404);
    expectError(res.body, 'NOT_FOUND');
  });

  it('issues an uncacheable STUDENT token that the reservation routes accept', async (): Promise<void> => {
    jest.replaceProperty(env, 'authDevLogin', true);

    const issued = await request(app).post(`${API}/auth/dev-token`).send({ userId: 'student-1' });
    const token = expectBody(issued.body, isAccessToken);
    const own = await request(app)
      .get(`${API}/reservations/user/student-1`)
      .set('Authorization', `Bearer ${token.accessToken}`);
    const confirm = await request(app)
      .patch(`${API}/reservations/${new Types.ObjectId().toHexString()}/confirm`)
      .set('Authorization', `Bearer ${token.accessToken}`);

    expect(issued.status).toBe(200);
    expect(issued.headers['cache-control']).toBe('no-store');
    expect(token.expiresIn).toBe(env.jwtTtlSeconds);
    expect(own.status).toBe(200);
    expect(confirm.status).toBe(403);
  });

  it('issues a STAFF token on request', async (): Promise<void> => {
    jest.replaceProperty(env, 'authDevLogin', true);

    const issued = await request(app)
      .post(`${API}/auth/dev-token`)
      .send({ userId: 'staff-1', role: 'STAFF' });
    const token = expectBody(issued.body, isAccessToken);
    const other = await request(app)
      .get(`${API}/reservations/user/student-1`)
      .set('Authorization', `Bearer ${token.accessToken}`);

    expect(other.status).toBe(200);
  });

  it.each([
    ['no body', undefined],
    ['a malformed userId', { userId: 'student 1' }],
    ['an unknown role', { userId: 'student-1', role: 'ADMIN' }],
    ['a tenant override', { userId: 'student-1', tenantId: 'other-campus' }],
  ])('answers 400 for %s', async (_label, body): Promise<void> => {
    jest.replaceProperty(env, 'authDevLogin', true);

    const res = await request(app).post(`${API}/auth/dev-token`).send(body);

    expect(res.status).toBe(400);
    expectError(res.body, 'VALIDATION_ERROR');
  });
});

describe('request sanitization (OWASP A03)', () => {
  it.each([
    ['a $ne operator', { userId: { $ne: null } }],
    ['a $where operator', { $where: 'sleep(1000)' }],
    ['a dotted key', { 'resourceId.$gt': '' }],
    ['an operator inside an array', { startTime: [{ $gt: '' }] }],
    ['a constructor key', { constructor: { prototype: { admin: true } } }],
  ])('rejects a body with %s before any controller runs', async (_label, body): Promise<void> => {
    const res = await request(app).post(`${API}/reservations`).set(AS_OWNER).send(body);

    expect(res.status).toBe(400);
    expect(expectBody(res.body, isErrorResponse).message).toMatch(/is not allowed\.$/);
  });

  it('rejects a body nested deeper than any contract schema', async (): Promise<void> => {
    let body: unknown = 'leaf';
    for (let depth = 0; depth < 12; depth += 1) {
      body = { inner: body };
    }

    const res = await request(app).post(`${API}/reservations`).set(AS_OWNER).send({ userId: body });

    expect(res.status).toBe(400);
    expectError(res.body, 'VALIDATION_ERROR');
  });

  it.each([
    ['a repeated parameter (HTTP parameter pollution)', '?type=ROOM&type=LAB'],
    ['an operator-named parameter', '?$where=1'],
  ])('rejects a query with %s', async (_label, query): Promise<void> => {
    const res = await request(app).get(`${API}/resources${query}`);

    expect(res.status).toBe(400);
    expectError(res.body, 'VALIDATION_ERROR');
  });

  it('does not parse form-encoded bodies into operator objects', async (): Promise<void> => {
    const res = await request(app)
      .post(`${API}/reservations`)
      .set(AS_OWNER)
      .type('form')
      .send('userId[$ne]=x');

    expect(res.status).toBe(400);
    expectError(res.body, 'VALIDATION_ERROR');
    expect(await ReservationModel.countDocuments({}).exec()).toBe(0);
  });

  it('rejects a body larger than any contract payload', async (): Promise<void> => {
    const res = await request(app)
      .post(`${API}/reservations`)
      .set(AS_OWNER)
      .send({ userId: 'x'.repeat(20_000) });

    expect(res.status).toBe(400);
    expect(expectBody(res.body, isErrorResponse).message).toBe('Request body is too large.');
  });
});
