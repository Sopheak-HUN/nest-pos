import type { CorsOptions } from '@nestjs/common';
import { registerAs } from '@nestjs/config';
import type { HelmetOptions } from 'helmet';
import { parseList } from './env.parsers.js';

export const API_KEY_HEADER = 'x-api-key';
export const REQUEST_ID_HEADER = 'x-request-id';

export const securityConfig = registerAs('security', () => ({
  corsAllowedOrigins: parseList(process.env.CORS_ALLOWED_ORIGINS),
  mobileApiKeys: parseList(process.env.MOBILE_API_KEYS),
}));

export type SecurityConfig = ReturnType<typeof securityConfig>;

/**
 * CORS for web clients: only exact origins from CORS_ALLOWED_ORIGINS get
 * Access-Control-Allow-* headers. Unknown origins get none, so the browser
 * refuses to expose the response. `credentials: true` is never combined with
 * `*`: the allowed origin is reflected one at a time from the allowlist.
 */
export const createCorsOptions = (
  allowedOrigins: readonly string[],
): CorsOptions => {
  const allowlist = new Set(allowedOrigins);

  return {
    origin: (origin, callback) =>
      callback(null, origin !== undefined && allowlist.has(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      API_KEY_HEADER,
      REQUEST_ID_HEADER,
    ],
    exposedHeaders: [REQUEST_ID_HEADER, 'Retry-After', 'Retry-After-auth'],
    maxAge: 600,
  };
};

/**
 * helmet with a strict Content-Security-Policy. The API serves JSON, so the
 * only HTML it ever renders is Swagger UI, which needs `self` scripts, inline
 * style attributes and data: images. HSTS and upgrade-insecure-requests are
 * enabled in deployed environments (staging, production), where TLS is
 * terminated in front of the app; never on a developer's plain-HTTP localhost.
 */
export const createHelmetOptions = (tlsEnforced: boolean): HelmetOptions => ({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: tlsEnforced ? [] : null,
    },
  },
  hsts: tlsEnforced
    ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
    : false,
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginResourcePolicy: { policy: 'same-site' },
  hidePoweredBy: true,
});
