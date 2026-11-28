import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Columns never selected for API-facing reads. */
const PUBLIC_OMIT = {
  passwordHash: true,
  failedLoginAttempts: true,
  lockedUntil: true,
} as const satisfies Prisma.UserOmit;

export type PublicUser = Prisma.UserGetPayload<{ omit: typeof PUBLIC_OMIT }>;

export interface PageRequest {
  skip: number;
  take: number;
}

/**
 * All Prisma access for users. Reads go through the soft-delete aware
 * client, so deleted users are invisible here unless asked for explicitly.
 */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.UserCreateInput): Promise<PublicUser> {
    return this.prisma.client.user.create({ data, omit: PUBLIC_OMIT });
  }

  async findPage({ skip, take }: PageRequest): Promise<[PublicUser[], number]> {
    return this.prisma.client.$transaction([
      this.prisma.client.user.findMany({
        skip,
        take,
        omit: PUBLIC_OMIT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.client.user.count(),
    ]);
  }

  findById(id: string): Promise<PublicUser | null> {
    return this.prisma.client.user.findUnique({
      where: { id },
      omit: PUBLIC_OMIT,
    });
  }

  /** Throws Prisma P2025 (-> 404) when the user does not exist or is deleted. */
  update(id: string, data: Prisma.UserUpdateInput): Promise<PublicUser> {
    return this.prisma.client.user.update({
      where: { id },
      data,
      omit: PUBLIC_OMIT,
    });
  }

  /** Soft delete (sets deleted_at). Throws P2025 (-> 404) when already gone. */
  async softDelete(id: string): Promise<void> {
    await this.prisma.client.user.delete({ where: { id } });
  }
}
