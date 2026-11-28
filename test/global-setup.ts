import { execFileSync } from 'node:child_process';
import { testEnv } from './test-env.js';

/**
 * Runs once before the e2e suite: applies all migrations to the dedicated
 * test database with `migrate deploy` (the same command production uses).
 */
export default function setup(): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: testEnv.DATABASE_URL },
    stdio: 'inherit',
  });
}
