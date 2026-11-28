import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';

/**
 * Removes every row, soft-deleted ones included, through the raw client.
 * Tagged-template $executeRaw is parameterized; the table list is static.
 */
export const resetDatabase = async (app: INestApplication): Promise<void> => {
  const prisma = app.get(PrismaService);
  await prisma.withDeleted
    .$executeRaw`TRUNCATE TABLE "refresh_tokens", "users" CASCADE`;
};
