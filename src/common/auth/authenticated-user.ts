import type { Request } from 'express';
import type { Role } from '../../generated/prisma/enums.js';

/**
 * The caller, as loaded from the database by JwtAuthGuard on every request
 * (never taken from token claims alone, so role changes and deactivation
 * apply immediately).
 */
export interface AuthenticatedUser {
  id: string;
  role: Role;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}
