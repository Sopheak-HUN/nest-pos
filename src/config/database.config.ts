import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.parsers.js';
import { isVerboseLevel, resolveLogLevel } from './log-level.js';

export const databaseConfig = registerAs('database', () => ({
  url: process.env.DATABASE_URL ?? '',
  /** Max connections per app instance. Instances x poolMax must stay below the server limit. */
  poolMax: parseInteger(process.env.DATABASE_POOL_MAX, 10),
  connectionTimeoutMs: 5_000,
  idleTimeoutMs: 30_000,
  /** Server-side cap per statement, so one slow query cannot hold a connection forever. */
  statementTimeoutMs: parseInteger(
    process.env.DATABASE_STATEMENT_TIMEOUT_MS,
    10_000,
  ),
  /** Log every SQL statement (text + duration, never parameters) at debug level. */
  logQueries: isVerboseLevel(
    resolveLogLevel(process.env.NODE_ENV, process.env.LOG_LEVEL),
  ),
}));

export type DatabaseConfig = ReturnType<typeof databaseConfig>;
