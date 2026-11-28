import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  API_KEY_HEADER,
  securityConfig,
  type SecurityConfig,
} from '../../config/security.config.js';
import { isPublicRoute } from '../auth/route-access.js';
import { ApiKeyMatcher } from '../security/api-key-matcher.js';

/**
 * First global guard: decides whether a request may reach the API at all.
 *
 * Web vs mobile
 * -------------
 * CORS is a *browser-only* protection. It tells a browser which pages may
 * read our responses; it does nothing against curl, scripts, or a native
 * mobile app, which never send a preflight and ignore CORS headers. That is
 * why non-browser clients (the mobile app) must present an `x-api-key`.
 *
 * Rules
 * -----
 * 1. Routes marked `@Public()` pass.
 * 2. Requests whose `Origin` is in CORS_ALLOWED_ORIGINS pass (web app).
 * 3. Everything else (no Origin, or an unknown one) must send a valid
 *    `x-api-key`, otherwise 401.
 *
 * Limits — read before relying on this guard
 * ------------------------------------------
 * - A key shipped inside a mobile binary can be extracted by anyone who
 *   downloads the app. It is a basic gate that filters casual/automated
 *   traffic, NOT user authentication.
 * - The `Origin` header is only trustworthy when a browser sets it. A
 *   non-browser client can forge an allowed Origin and skip rule 2. Real
 *   protection of user data therefore comes from the authentication guard
 *   (JWT) that runs after this one, plus per-object ownership checks.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);
  private readonly allowedOrigins: ReadonlySet<string>;
  private readonly apiKeys: ApiKeyMatcher;

  constructor(
    private readonly reflector: Reflector,
    @Inject(securityConfig.KEY) config: SecurityConfig,
  ) {
    this.allowedOrigins = new Set(config.corsAllowedOrigins);
    this.apiKeys = new ApiKeyMatcher(config.mobileApiKeys);
  }

  canActivate(context: ExecutionContext): boolean {
    if (isPublicRoute(this.reflector, context)) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.headers.origin;
    if (origin !== undefined && this.allowedOrigins.has(origin)) return true;

    const apiKey = request.headers[API_KEY_HEADER];
    if (typeof apiKey === 'string' && this.apiKeys.matches(apiKey)) return true;

    this.logger.warn({
      msg: 'API key rejected',
      reason: apiKey === undefined ? 'missing' : 'invalid',
      origin: origin ?? null,
      method: request.method,
      path: request.path,
      ip: request.ip,
    });
    throw new UnauthorizedException('Invalid or missing API key');
  }
}
