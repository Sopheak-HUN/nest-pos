import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { throttlerConfig } from '../src/config/throttler.config.js';
import { TEST_PASSWORD } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './database.js';
import { TEST_API_KEY } from './test-env.js';

const AUTH_LIMIT = 3;

describe('Security hardening (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder
        .overrideProvider(throttlerConfig.KEY)
        .useValue({ ttlMs: 60_000, limit: 10_000, authLimit: AUTH_LIMIT }),
    );
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('rate limiting', () => {
    it('applies the strict auth limit to login and answers 429 with Retry-After-auth', async () => {
      const attempt = () =>
        http()
          .post('/auth/login')
          .set('x-api-key', TEST_API_KEY)
          .send({ email: 'nobody@example.com', password: TEST_PASSWORD });

      const statuses = await Array.from({ length: AUTH_LIMIT }).reduce<
        Promise<number[]>
      >(
        (previous) =>
          previous.then(async (acc) => [...acc, (await attempt()).status]),
        Promise.resolve([]),
      );
      expect(statuses).toEqual(Array.from({ length: AUTH_LIMIT }, () => 401));

      const limited = await attempt().expect(429);
      expect(limited.headers['retry-after-auth']).toEqual(expect.any(String));
      expect(limited.body.statusCode).toBe(429);
    });

    it('does not apply the auth limit to ordinary routes', async () => {
      const responses = await Promise.all(
        Array.from({ length: AUTH_LIMIT + 2 }, () =>
          http().get('/').set('x-api-key', TEST_API_KEY),
        ),
      );
      expect(responses.every((res) => res.status === 200)).toBe(true);
    });
  });

  describe('error responses', () => {
    it('uses one generic shape with a request id and no internals', async () => {
      const res = await http()
        .get('/users/me')
        .set('x-api-key', TEST_API_KEY)
        .expect(401);

      expect(Object.keys(res.body).sort()).toEqual(
        [
          'error',
          'message',
          'path',
          'requestId',
          'statusCode',
          'timestamp',
        ].sort(),
      );
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
      expect(JSON.stringify(res.body)).not.toMatch(
        /stack|at .*\.ts|prisma|SELECT/i,
      );
    });

    it('adopts a well-formed incoming x-request-id and replaces a malformed one', async () => {
      const id = '0b5f3c1e-2d4a-4b6c-8e9f-1a2b3c4d5e6f';
      const adopted = await http().get('/health').set('x-request-id', id);
      expect(adopted.headers['x-request-id']).toBe(id);

      const replaced = await http()
        .get('/health')
        .set('x-request-id', 'evil" injected=1');
      expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('rejects a body above the size limit with 413', async () => {
      await http()
        .post('/auth/login')
        .set('x-api-key', TEST_API_KEY)
        .set('Content-Type', 'application/json')
        .send(
          JSON.stringify({
            email: 'a@example.com',
            password: 'x'.repeat(20_000),
          }),
        )
        .expect(413);
    });

    it('answers malformed JSON with a generic 400', async () => {
      const res = await http()
        .post('/auth/register')
        .set('x-api-key', TEST_API_KEY)
        .set('Content-Type', 'application/json')
        .send('{"email": ')
        .expect(400);
      expect(res.body.message).toBe('Malformed request body');
    });

    it('returns 404 in the same shape for unknown routes', async () => {
      const res = await http()
        .get('/definitely-not-a-route')
        .set('x-api-key', TEST_API_KEY)
        .expect(404);
      expect(res.body).toHaveProperty('requestId');
    });
  });

  describe('headers', () => {
    it('sends a strict CSP, no x-powered-by, no-referrer', async () => {
      const res = await http().get('/health');
      expect(res.headers['content-security-policy']).toContain(
        "frame-ancestors 'none'",
      );
      expect(res.headers['content-security-policy']).toContain(
        "object-src 'none'",
      );
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['referrer-policy']).toBe('no-referrer');
    });
  });
});
