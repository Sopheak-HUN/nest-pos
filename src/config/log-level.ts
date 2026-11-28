import { Environment } from './env.validation.js';

export const LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

const DEPLOYED: ReadonlySet<string> = new Set([
  Environment.Staging,
  Environment.Production,
]);

/**
 * LOG_LEVEL wins when set. Otherwise: `debug` on developer machines (and in
 * tests unless they set their own), `info` in staging/production, where
 * debug output is refused at boot because it may carry sensitive data.
 */
export const resolveLogLevel = (
  nodeEnv: string | undefined,
  raw: string | undefined,
): LogLevel => {
  const explicit = LOG_LEVELS.find((level) => level === raw);
  if (explicit !== undefined) return explicit;
  return DEPLOYED.has(nodeEnv ?? '') ? 'info' : 'debug';
};

/** True for levels that print debug lines (debug, trace). */
export const isVerboseLevel = (level: LogLevel): boolean =>
  level === 'debug' || level === 'trace';
