import type { ExecutionContext } from '@nestjs/common';
import { registerAs } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { AUTH_THROTTLE_KEY } from '../common/decorators/auth-throttle.decorator.js';
import { parseInteger } from './env.parsers.js';

export const throttlerConfig = registerAs('throttler', () => ({
  ttlMs: parseInteger(process.env.THROTTLE_TTL_MS, 60_000),
  limit: parseInteger(process.env.THROTTLE_LIMIT, 100),
  authLimit: parseInteger(process.env.AUTH_THROTTLE_LIMIT, 5),
}));

export type ThrottlerConfig = ReturnType<typeof throttlerConfig>;

const reflector = new Reflector();

const isAuthRoute = (context: ExecutionContext): boolean =>
  reflector.getAllAndOverride<boolean | undefined>(AUTH_THROTTLE_KEY, [
    context.getHandler(),
    context.getClass(),
  ]) === true;

/**
 * Two budgets, both per client IP and route:
 * - `default`: every route (THROTTLE_LIMIT per THROTTLE_TTL_MS).
 * - `auth`: only routes marked @AuthThrottle() (AUTH_THROTTLE_LIMIT), to slow
 *   down credential stuffing and sign-up abuse. Its 429 carries
 *   `Retry-After-auth`.
 *
 * Counts live in process memory: with several instances, plug in shared
 * storage (e.g. Redis) so limits hold across replicas. Behind a proxy,
 * TRUST_PROXY must be set or every client shares the proxy's IP.
 */
export const createThrottlerOptions = (
  config: ThrottlerConfig,
): ThrottlerModuleOptions => ({
  throttlers: [
    { name: 'default', ttl: config.ttlMs, limit: config.limit },
    {
      name: 'auth',
      ttl: config.ttlMs,
      limit: config.authLimit,
      skipIf: (context) => !isAuthRoute(context),
    },
  ],
});
