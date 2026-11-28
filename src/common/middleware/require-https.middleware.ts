import { ForbiddenException } from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Paths that stay reachable over plain HTTP (in-cluster liveness probes). */
const PLAIN_HTTP_ALLOWED: ReadonlySet<string> = new Set(['/health']);

/**
 * In staging/production, refuses plain-HTTP requests. TLS is terminated by
 * the load balancer, which sets X-Forwarded-Proto; with TRUST_PROXY set,
 * Express exposes it as `req.secure`. Redirecting is wrong for an API (the
 * credentials were already sent in clear), so the request is rejected and
 * HSTS (helmet) keeps browsers on HTTPS afterwards.
 *
 * Mounted as the very first Express middleware (app.setup.ts) so it also
 * covers routes served outside Nest's router, such as Swagger at /docs.
 */
export const requireHttps =
  (enabled: boolean): RequestHandler =>
  (request: Request, _response: Response, next: NextFunction): void => {
    if (!enabled || request.secure || PLAIN_HTTP_ALLOWED.has(request.path)) {
      next();
      return;
    }
    next(new ForbiddenException('HTTPS is required'));
  };
