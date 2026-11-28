import { registerAs } from '@nestjs/config';
import { parseInteger } from './env.parsers.js';

export const authConfig = registerAs('auth', () => ({
  accessToken: {
    secret: process.env.JWT_ACCESS_SECRET ?? '',
    ttlSeconds: parseInteger(process.env.JWT_ACCESS_TTL_SECONDS, 900),
    issuer: process.env.JWT_ISSUER ?? 'free-pos-api',
    audience: process.env.JWT_AUDIENCE ?? 'free-pos-clients',
  },
  refreshToken: {
    ttlDays: parseInteger(process.env.REFRESH_TOKEN_TTL_DAYS, 30),
  },
  lockout: {
    maxFailedAttempts: parseInteger(process.env.AUTH_MAX_FAILED_LOGINS, 5),
    durationMinutes: parseInteger(process.env.AUTH_LOCKOUT_MINUTES, 15),
  },
}));

export type AuthConfig = ReturnType<typeof authConfig>;
