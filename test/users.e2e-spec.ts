import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Role } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  asAccount,
  registerAccount,
  TEST_PASSWORD,
  type TestAccount,
} from './auth-helpers.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './database.js';
import { TEST_API_KEY } from './test-env.js';

describe('Users (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let alice: TestAccount;
  let bob: TestAccount;
  let admin: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(app);
    [alice, bob, admin] = await Promise.all([
      registerAccount(app, 'Alice@Example.com'),
      registerAccount(app, 'bob@example.com'),
      registerAccount(app, 'admin@example.com', Role.ADMIN),
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('own account', () => {
    it('returns my profile without secrets, with a normalized email', async () => {
      const res = await asAccount(http().get('/users/me'), alice).expect(200);

      expect(res.body).toMatchObject({
        id: alice.id,
        email: 'alice@example.com',
        role: 'USER',
      });
      [
        'passwordHash',
        'password',
        'deletedAt',
        'failedLoginAttempts',
        'lockedUntil',
      ].forEach((field) => expect(res.body).not.toHaveProperty(field));
    });

    it('stores an argon2id hash, never the password', async () => {
      const row = await prisma.withDeleted.user.findUniqueOrThrow({
        where: { id: alice.id },
      });
      expect(row.passwordHash.startsWith('$argon2id$')).toBe(true);
      expect(row.passwordHash).not.toContain(TEST_PASSWORD);
    });

    it('updates my profile', async () => {
      const res = await asAccount(http().patch('/users/me'), alice)
        .send({ lastName: 'Smith', phone: '+85512345678' })
        .expect(200);
      expect(res.body).toMatchObject({
        lastName: 'Smith',
        phone: '+85512345678',
      });
    });

    it.each([
      ['role escalation', { role: 'ADMIN' }],
      ['deactivation', { isActive: false }],
      ['email change', { email: 'x@example.com' }],
      ['hash injection', { passwordHash: 'x' }],
      ['null required field', { firstName: null }],
    ])(
      'rejects mass assignment / bad input: %s (400)',
      async (_label, body) => {
        await asAccount(http().patch('/users/me'), alice)
          .send(body)
          .expect(400);
        const res = await asAccount(http().get('/users/me'), alice).expect(200);
        expect(res.body.role).toBe('USER');
      },
    );
  });

  describe('object-level authorization (IDOR)', () => {
    it.each([
      ['read', (id: string) => http().get(`/users/${id}`)],
      [
        'update',
        (id: string) =>
          http().patch(`/users/${id}`).send({ lastName: 'Hacked' }),
      ],
      ['delete', (id: string) => http().delete(`/users/${id}`)],
    ])('forbids a user to %s another user (403)', async (_label, call) => {
      await asAccount(call(bob.id), alice).expect(403);
      const row = await prisma.withDeleted.user.findUniqueOrThrow({
        where: { id: bob.id },
      });
      expect(row.lastName).not.toBe('Hacked');
      expect(row.deletedAt).toBeNull();
    });

    it('lets a user access their own record by id', async () => {
      await asAccount(http().get(`/users/${alice.id}`), alice).expect(200);
    });

    it('lets an admin access any record', async () => {
      await asAccount(http().get(`/users/${bob.id}`), admin).expect(200);
      await asAccount(http().patch(`/users/${bob.id}`), admin)
        .send({ lastName: 'B' })
        .expect(200);
    });

    it.each([
      ['list users', () => http().get('/users')],
      [
        'create users',
        () =>
          http()
            .post('/users')
            .send({
              email: 'n@example.com',
              password: TEST_PASSWORD,
              firstName: 'N',
              lastName: 'N',
            }),
      ],
    ])('requires the admin role to %s', async (_label, call) => {
      await asAccount(call(), alice).expect(403);
      await asAccount(call(), admin).expect((res) =>
        expect(res.status).toBeLessThan(300),
      );
    });
  });

  describe('admin listing', () => {
    it('paginates with { data, meta } and caps the limit', async () => {
      const res = await asAccount(
        http().get('/users?page=2&limit=2'),
        admin,
      ).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta).toEqual({
        page: 2,
        limit: 2,
        total: 3,
        totalPages: 2,
      });

      await asAccount(http().get('/users?limit=101'), admin).expect(400);
      await asAccount(http().get('/users?page=abc'), admin).expect(400);
    });

    it('answers 409 on a duplicate email', async () => {
      await asAccount(http().post('/users'), admin)
        .send({
          email: 'BOB@example.com',
          password: TEST_PASSWORD,
          firstName: 'B',
          lastName: 'B',
        })
        .expect(409);
    });
  });

  it('rejects a non-UUID id with 400', async () => {
    await asAccount(http().get('/users/123'), admin).expect(400);
  });

  it('requires a signed-in user even with a valid API key (401)', async () => {
    await http().get('/users/me').set('x-api-key', TEST_API_KEY).expect(401);
  });

  describe('soft delete', () => {
    it('hides deleted rows by default, keeps them in the table', async () => {
      await asAccount(http().delete(`/users/${bob.id}`), admin).expect(204);

      await asAccount(http().get(`/users/${bob.id}`), admin).expect(404);
      await asAccount(http().patch(`/users/${bob.id}`), admin)
        .send({ lastName: 'X' })
        .expect(404);
      await asAccount(http().delete(`/users/${bob.id}`), admin).expect(404);
      const list = await asAccount(http().get('/users'), admin).expect(200);
      expect(list.body.data.map((u: { id: string }) => u.id)).not.toContain(
        bob.id,
      );

      const raw = await prisma.withDeleted.user.findUnique({
        where: { id: bob.id },
      });
      expect(raw?.deletedAt).toBeInstanceOf(Date);
    });

    it('locks a deleted user out immediately, even with a live access token', async () => {
      await asAccount(http().delete('/users/me'), bob).expect(204);
      await asAccount(http().get('/users/me'), bob).expect(401);
      await http()
        .post('/auth/refresh')
        .set('x-api-key', TEST_API_KEY)
        .send({ refreshToken: bob.refreshToken })
        .expect(401);
    });

    it('shows deleted rows only when explicitly included', async () => {
      await prisma.client.user.delete({ where: { id: bob.id } });

      const [hidden, includedViaWhere, onlyDeleted, rawCount] =
        await Promise.all([
          prisma.client.user.count(),
          prisma.client.user.count({ where: { deletedAt: undefined } }),
          prisma.client.user.findMany({ where: { deletedAt: { not: null } } }),
          prisma.withDeleted.user.count(),
        ]);

      expect(hidden).toBe(2);
      expect(includedViaWhere).toBe(3);
      expect(onlyDeleted.map((user) => user.id)).toEqual([bob.id]);
      expect(rawCount).toBe(3);
    });

    it('converts deleteMany into a bulk soft delete', async () => {
      const result = await prisma.client.user.deleteMany({
        where: { role: Role.USER },
      });
      expect(result).toEqual({ count: 2 });
      expect(
        await prisma.withDeleted.user.count({
          where: { deletedAt: { not: null } },
        }),
      ).toBe(2);
    });
  });
});
