import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../../generated/prisma/enums.js';
import type { AuthenticatedRequest } from '../auth/authenticated-user.js';
import { isUserAuthOptional } from '../auth/route-access.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';

/**
 * Runs after JwtAuthGuard. Routes with @Roles(...) need one of those roles
 * (403 otherwise). Routes without it are open to any signed-in user; the
 * per-object ownership checks then live in the services.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (isUserAuthOptional(this.reflector, context)) return true;

    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (required === undefined || required.length === 0) return true;

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user !== undefined && required.includes(user.role)) return true;

    throw new ForbiddenException('Insufficient permissions');
  }
}
