import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Role } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_API_KEY } from './test-env.js';

export const TEST_PASSWORD = 'Sup3rSecretPass';

export interface TestAccount {
  id: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

export const registerAccount = async (
  app: INestApplication,
  email: string,
  role: Role = Role.USER,
): Promise<TestAccount> => {
  const res = await request(app.getHttpServer())
    .post('/auth/register')
    .set('x-api-key', TEST_API_KEY)
    .send({
      email,
      password: TEST_PASSWORD,
      firstName: 'Test',
      lastName: 'User',
    })
    .expect(201);

  if (role !== Role.USER) {
    await app
      .get(PrismaService)
      .withDeleted.user.update({
        where: { id: res.body.user.id },
        data: { role },
      });
  }

  return {
    id: res.body.user.id,
    email: res.body.user.email,
    accessToken: res.body.tokens.accessToken,
    refreshToken: res.body.tokens.refreshToken,
  };
};

/** Sets the API key and bearer token, as the mobile app would. */
export const asAccount = <T extends request.Test>(
  req: T,
  account: TestAccount,
): T =>
  req
    .set('x-api-key', TEST_API_KEY)
    .set('Authorization', `Bearer ${account.accessToken}`);
