import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../../../common/auth/authenticated-user.js';
import { isUserAuthOptional } from '../../../common/auth/route-access.js';
import { AuthRepository } from '../auth.repository.js';
import { TokenService } from '../token.service.js';

const BEARER_PATTERN =
  /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

/**
 * Second global guard (after ApiKeyGuard): every route needs a valid access
 * token unless marked @Public() or @Anonymous().
 *
 * The user is re-loaded from the database on every request, so a deleted or
 * deactivated account loses access immediately, and the role comes from the
 * database, never from token claims.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly users: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (isUserAuthOptional(this.reflector, context)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const match = BEARER_PATTERN.exec(request.headers.authorization ?? '');
    if (match === null) return this.reject(request, 'missing_token');

    const claims = await this.tokens
      .verifyAccessToken(match[1])
      .catch(() => null);
    if (claims === null) return this.reject(request, 'invalid_token');

    const user = await this.users.findActiveUser(claims.sub);
    if (user === null) return this.reject(request, 'inactive_user');

    request.user = user;
    return true;
  }

  private reject(request: AuthenticatedRequest, reason: string): never {
    this.logger.warn({
      msg: 'Access token rejected',
      reason,
      path: request.path,
      ip: request.ip,
    });
    throw new UnauthorizedException('Authentication required');
  }
}
