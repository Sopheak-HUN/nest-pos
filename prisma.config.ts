// Prisma CLI configuration (Prisma 7+). The connection URL lives here, not in
// schema.prisma. The app itself connects through the PrismaPg driver adapter
// in src/prisma/prisma.service.ts.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // process.env (not env()) so `prisma generate` works in a Docker build
    // stage where no database URL is available.
    url: process.env['DATABASE_URL'],
  },
});
