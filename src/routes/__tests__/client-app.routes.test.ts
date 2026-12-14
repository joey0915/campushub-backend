import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import request from 'supertest';

import { createApp } from '../../app';
import { env } from '../../config/env';
import { expectBody, isErrorResponse } from '../../test/contract-guards';

const API = `/api/${env.apiVersion}`;
const INDEX_HTML = '<!doctype html><title>CampusHub</title>';

describe('serving the built client', () => {
  let clientDir: string;

  beforeAll((): void => {
    clientDir = mkdtempSync(join(tmpdir(), 'campushub-client-'));
    writeFileSync(join(clientDir, 'index.html'), INDEX_HTML);
    writeFileSync(join(clientDir, '.env'), 'SECRET=never-served');
  });

  afterAll((): void => {
    rmSync(clientDir, { recursive: true, force: true });
  });

  it('serves index.html at / when CLIENT_DIST_DIR is set', async (): Promise<void> => {
    jest.replaceProperty(env, 'clientDistDir', clientDir);

    const res = await request(createApp()).get('/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toBe(INDEX_HTML);
  });

  it('keeps the API and its JSON 404 in front of the static files', async (): Promise<void> => {
    jest.replaceProperty(env, 'clientDistDir', clientDir);
    const app = createApp();

    const health = await request(app).get(`${API}/health`);
    const unknown = await request(app).get('/no-such-page');

    expect(health.status).toBe(200);
    expect(unknown.status).toBe(404);
    expect(expectBody(unknown.body, isErrorResponse).code).toBe('NOT_FOUND');
  });

  it('never serves dotfiles from the client directory', async (): Promise<void> => {
    jest.replaceProperty(env, 'clientDistDir', clientDir);

    const res = await request(createApp()).get('/.env');

    expect(res.status).toBe(404);
  });

  it('serves no page at / without CLIENT_DIST_DIR', async (): Promise<void> => {
    jest.replaceProperty(env, 'clientDistDir', null);

    const res = await request(createApp()).get('/');

    expect(res.status).toBe(404);
  });
});
