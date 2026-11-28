import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.parsers.js';
import { Environment } from './env.validation.js';

export const appConfig = registerAs('app', () => {
  const nodeEnv = (process.env.NODE_ENV ??
    Environment.Development) as Environment;

  return {
    nodeEnv,
    /** staging + production: HTTPS required, strict config rules. */
    isDeployed:
      nodeEnv === Environment.Production || nodeEnv === Environment.Staging,
    port: parseInteger(process.env.PORT, 3000),
    trustProxy: parseInteger(process.env.TRUST_PROXY, 0),
    requestTimeoutMs: parseInteger(process.env.REQUEST_TIMEOUT_MS, 15_000),
    bodyLimit: process.env.BODY_LIMIT ?? '100kb',
    logLevel: process.env.LOG_LEVEL ?? 'info',
  };
});

export type AppConfig = ReturnType<typeof appConfig>;
