import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './create-test-app.js';
import {
  TEST_ALLOWED_ORIGIN,
  TEST_API_KEY,
  TEST_DISALLOWED_ORIGIN,
  TEST_ROTATED_API_KEY,
} from './test-env.js';

describe('Access control (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('rejects a protected route without an API key (401)', async () => {
    await http().get('/').expect(401);
  });

  it.each([
    ['an empty key', ''],
    ['a wrong key', 'definitely-not-a-valid-key'],
    ['a key prefix', TEST_API_KEY.slice(0, 10)],
  ])('rejects %s (401)', async (_label, key) => {
    await http().get('/').set('x-api-key', key).expect(401);
  });

  it.each([
    ['current key', TEST_API_KEY],
    ['rotated key', TEST_ROTATED_API_KEY],
  ])('accepts the %s (200)', async (_label, key) => {
    await http().get('/').set('x-api-key', key).expect(200);
  });

  it('lets an allowed web origin through with CORS headers', async () => {
    const res = await http()
      .get('/')
      .set('Origin', TEST_ALLOWED_ORIGIN)
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBe(
      TEST_ALLOWED_ORIGIN,
    );
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('answers an allowed preflight that permits x-api-key', async () => {
    const res = await http()
      .options('/')
      .set('Origin', TEST_ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-api-key,content-type')
      .expect(204);

    expect(res.headers['access-control-allow-headers']).toContain('x-api-key');
  });

  it('blocks a disallowed origin: 401 and no CORS headers', async () => {
    const res = await http()
      .get('/')
      .set('Origin', TEST_DISALLOWED_ORIGIN)
      .expect(401);

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('never answers with a wildcard origin', async () => {
    const res = await http()
      .get('/health')
      .set('Origin', TEST_DISALLOWED_ORIGIN);
    expect(res.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('keeps @Public() routes open without a key', async () => {
    await http().get('/health').expect(200, { status: 'ok' });
  });

  it('protects /docs with basic auth, not the API key', async () => {
    await http().get('/docs/').expect(401);
    await http()
      .get('/docs/')
      .auth('docs', 'test-swagger-password')
      .expect(200);
  });

  it('sends security headers and hides x-powered-by', async () => {
    const res = await http().get('/health');
    expect(res.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
