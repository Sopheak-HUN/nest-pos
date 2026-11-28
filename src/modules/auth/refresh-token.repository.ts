import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface NewRefreshToken {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  createdByIp: string | null;
  userAgent: string | null;
}

const RECORD_SELECT = {
  id: true,
  userId: true,
  familyId: true,
  expiresAt: true,
  revokedAt: true,
} as const;

@Injectable()
export class RefreshTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: NewRefreshToken): Promise<void> {
    await this.prisma.client.refreshToken.create({
      data: {
        user: { connect: { id: data.userId } },
        familyId: data.familyId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
        createdByIp: data.createdByIp,
        userAgent: data.userAgent?.slice(0, 512) ?? null,
      },
    });
  }

  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.prisma.client.refreshToken.findUnique({
      where: { tokenHash },
      select: RECORD_SELECT,
    });
  }

  /**
   * Marks the token used. Conditional on `revokedAt IS NULL`, so of two
   * concurrent refreshes with the same token exactly one wins; the loser
   * gets `false` and is treated as reuse.
   */
  async consume(id: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.client.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now },
    });
    return count === 1;
  }

  async revokeFamily(familyId: string, now: Date): Promise<void> {
    await this.prisma.client.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}
