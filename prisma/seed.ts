/**
 * Development seed: `pnpm prisma:seed` (runs `prisma db seed`).
 * Idempotent (upsert by email). Refuses to run in production.
 *
 * Optional env: SEED_USER_EMAIL, SEED_USER_PASSWORD. Without a password a
 * random one is generated and printed once.
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import { PrismaClient } from '../src/generated/prisma/client.js';

const main = async (): Promise<void> => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed a production database');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  const email = (
    process.env.SEED_USER_EMAIL ?? 'dev@free-pos.local'
  ).toLowerCase();
  const generated = process.env.SEED_USER_PASSWORD === undefined;
  const password =
    process.env.SEED_USER_PASSWORD ??
    `Dev-${randomBytes(12).toString('base64url')}1a`;
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  try {
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, passwordHash, firstName: 'Dev', lastName: 'User' },
      select: { id: true, email: true },
    });
    console.log(`Seeded user ${user.email} (${user.id})`);
    if (generated) console.log(`Generated password (shown once): ${password}`);
  } finally {
    await prisma.$disconnect();
  }
};

await main();
