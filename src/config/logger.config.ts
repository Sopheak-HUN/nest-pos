import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { LevelWithSilent } from 'pino';
import { REQUEST_ID_HEADER } from './security.config.js';
import type { AppConfig } from './app.config.js';
import type { LogLevel } from './log-level.js';

/**
 * Anything matching these paths is replaced with "[REDACTED]" before a log
 * line is written: credentials in headers, and secrets in bodies or in
 * objects passed to the logger.
 */
export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers["x-api-key"]',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.accessToken',
  '*.refreshToken',
  '*.token',
  '*.secret',
  '*.apiKey',
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reuses an incoming x-request-id only when it is a well-formed UUID (so a
 * client cannot inject arbitrary text into logs), otherwise mints one. The
 * id is echoed back in the response header and in error bodies.
 */
export const resolveRequestId = (
  req: IncomingMessage,
  res: ServerResponse,
): string => {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id =
    typeof incoming === 'string' && UUID_PATTERN.test(incoming)
      ? incoming
      : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
};

const levelFor = (
  _req: IncomingMessage,
  res: ServerResponse,
  error?: Error,
): LevelWithSilent => {
  if (error !== undefined || res.statusCode >= 500) return 'error';
  if (res.statusCode >= 400) return 'warn';
  return 'info';
};

/** Structured JSON logs (pino). Pretty output only on a developer machine. */
export const createLoggerOptions = (
  app: AppConfig,
  level: LogLevel,
): Params => ({
  pinoHttp: {
    level,
    genReqId: resolveRequestId,
    customLogLevel: levelFor,
    redact: { paths: [...REDACTED_PATHS], censor: '[REDACTED]' },
    // Liveness probes would drown the logs.
    autoLogging: { ignore: (req) => req.url === '/health' },
    serializers: {
      req: (req: {
        id: string;
        method: string;
        url: string;
        headers: Record<string, unknown>;
      }) => ({
        id: req.id,
        method: req.method,
        url: req.url,
        headers: req.headers,
      }),
    },
    transport:
      app.nodeEnv === 'development'
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
  },
});
