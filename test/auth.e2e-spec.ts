import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { asAccount, registerAccount, TEST_PASSWORD } from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './database.js';
import { TEST_API_KEY } from './test-env.js';

describe('Auth (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string) =>
    request(app.getHttpServer()).post(path).set('x-api-key', TEST_API_KEY);
  const login = (email: string, password: string) =>
    post('/auth/login').send({ email, password });
  const refresh = (refreshToken: string) =>
    post('/auth/refresh').send({ refreshToken });

  describe('register', () => {
    it('creates the account and returns a token pair (201)', async () => {
      const res = await post('/auth/register')
        .send({
          email: 'new@example.com',
          password: TEST_PASSWORD,
          firstName: 'N',
          lastName: 'U',
        })
        .expect(201);

      expect(res.body.user).toMatchObject({
        email: 'new@example.com',
        role: 'USER',
      });
      expect(res.body.tokens).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: 900,
      });
    });

    it('stores only a hash of the refresh token', async () => {
      const account = await registerAccount(app, 'hash@example.com');
      const rows = await prisma.withDeleted.refreshToken.findMany({
        where: { userId: account.id },
      });

      expect(rows).toHaveLength(1);
      expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(rows[0].tokenHash).not.toBe(account.refreshToken);
    });

    it.each([
      ['a role', { role: 'ADMIN' }],
      ['isActive', { isActive: true }],
    ])('rejects self-assigned %s (400)', async (_label, extra) => {
      await post('/auth/register')
        .send({
          email: 'x@example.com',
          password: TEST_PASSWORD,
          firstName: 'X',
          lastName: 'Y',
          ...extra,
        })
        .expect(400);
    });

    it.each([
      'short',
      'alllowercase1234',
      'NoDigitsInHereXX',
      'x'.repeat(129) + 'A1',
    ])('enforces the password policy (%s)', async (password) => {
      await post('/auth/register')
        .send({
          email: 'x@example.com',
          password,
          firstName: 'X',
          lastName: 'Y',
        })
        .expect(400);
    });
  });

  describe('login', () => {
    it('signs in with 200 (not 201)', async () => {
      await registerAccount(app, 'alice@example.com');
      const res = await login('ALICE@example.com', TEST_PASSWORD).expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
    });

    it('answers identically for an unknown email and a wrong password (no enumeration)', async () => {
      await registerAccount(app, 'alice@example.com');

      const [unknown, wrong] = await Promise.all([
        login('nobody@example.com', TEST_PASSWORD).expect(401),
        login('alice@example.com', 'Wr0ngPassword!').expect(401),
      ]);

      expect(unknown.body.message).toBe('Invalid credentials');
      expect(wrong.body.message).toBe(unknown.body.message);
    });

    it('locks the account after repeated failures, then rejects even the right password', async () => {
      await registerAccount(app, 'alice@example.com');

      await [1, 2, 3].reduce(
        (previous) =>
          previous.then(() =>
            login('alice@example.com', 'Wr0ngPassword!')
              .expect(401)
              .then(() => undefined),
          ),
        Promise.resolve(),
      );

      const res = await login('alice@example.com', TEST_PASSWORD).expect(401);
      expect(res.body.message).toBe('Invalid credentials');

      const row = await prisma.withDeleted.user.findUniqueOrThrow({
        where: { email: 'alice@example.com' },
      });
      expect(row.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('refresh token rotation', () => {
    it('rotates: the new pair works, the old refresh token does not', async () => {
      const account = await registerAccount(app, 'alice@example.com');

      const rotated = await refresh(account.refreshToken).expect(200);
      expect(rotated.body.refreshToken).not.toBe(account.refreshToken);

      await asAccount(request(app.getHttpServer()).get('/users/me'), {
        ...account,
        accessToken: rotated.body.accessToken,
      }).expect(200);
    });

    it('detects reuse of a rotated token and revokes the whole family', async () => {
      const account = await registerAccount(app, 'alice@example.com');
      const rotated = await refresh(account.refreshToken).expect(200);

      // An attacker replays the stolen, already-used token...
      await refresh(account.refreshToken).expect(401);
      // ...which also kills the legitimate client's current token.
      await refresh(rotated.body.refreshToken).expect(401);
    });

    it('logout revokes the session', async () => {
      const account = await registerAccount(app, 'alice@example.com');
      await post('/auth/logout')
        .send({ refreshToken: account.refreshToken })
        .expect(204);
      await refresh(account.refreshToken).expect(401);
    });

    it.each([
      ['malformed', 'not-a-token', 400],
      ['unknown', 'A'.repeat(43), 401],
    ])('rejects a %s refresh token', async (_label, token, status) => {
      await refresh(token).expect(status);
    });
  });

  describe('access tokens', () => {
    it.each([
      ['garbage', 'Bearer garbage'],
      [
        'a forged signature',
        'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl',
      ],
      ['an alg=none token', 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.'],
    ])('rejects %s (401)', async (_label, authorization) => {
      await request(app.getHttpServer())
        .get('/users/me')
        .set('x-api-key', TEST_API_KEY)
        .set('Authorization', authorization)
        .expect(401);
    });

    it('still requires the API key on auth routes', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'a@example.com', password: TEST_PASSWORD })
        .expect(401);
    });
  });
});
