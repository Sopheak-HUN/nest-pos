import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.js';
import { Role } from '../../generated/prisma/enums.js';

/**
 * Object-level authorization for user records (prevents IDOR / BOLA):
 * a user may act on their own record only; admins may act on any record.
 * The id in the URL is never trusted on its own.
 */
@Injectable()
export class UserAccessPolicy {
  canAccess(actor: AuthenticatedUser, targetUserId: string): boolean {
    return actor.role === Role.ADMIN || actor.id === targetUserId;
  }

  assertCanAccess(actor: AuthenticatedUser, targetUserId: string): void {
    if (!this.canAccess(actor, targetUserId)) {
      throw new ForbiddenException('You can only access your own account');
    }
  }
}
