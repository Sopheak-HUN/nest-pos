import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const CREDENTIAL_SELECT = {
  id: true,
  role: true,
  passwordHash: true,
  isActive: true,
  failedLoginAttempts: true,
  lockedUntil: true,
} as const;

export interface UserCredentials {
  id: string;
  role: AuthenticatedUser['role'];
  passwordHash: string;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}

/** Credential and lockout queries. Soft-deleted users are invisible here. */
@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    return this.prisma.client.user.findUnique({
      where: { email },
      select: CREDENTIAL_SELECT,
    });
  }

  /** The user a valid token may act as: exists, not deleted, active. */
  findActiveUser(id: string): Promise<AuthenticatedUser | null> {
    return this.prisma.client.user.findFirst({
      where: { id, isActive: true },
      select: { id: true, role: true },
    });
  }

  /** Atomic increment; returns the new count. */
  async incrementFailedLogins(id: string): Promise<number> {
    const { failedLoginAttempts } = await this.prisma.client.user.update({
      where: { id },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true },
    });
    return failedLoginAttempts;
  }

  async lockUntil(id: string, until: Date): Promise<void> {
    await this.prisma.client.user.update({
      where: { id },
      data: { lockedUntil: until, failedLoginAttempts: 0 },
    });
  }

  async clearFailedLogins(id: string): Promise<void> {
    await this.prisma.client.user.update({
      where: { id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.client.user.update({
      where: { id },
      data: { passwordHash },
    });
  }
}
