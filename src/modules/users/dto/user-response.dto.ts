import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto.js';
import { Role } from '../../../generated/prisma/enums.js';
import type { PublicUser } from '../users.repository.js';

/**
 * The only shape a user leaves the API in. Built field by field from an
 * explicit allowlist, so `passwordHash` (or any column added later) can never
 * leak by accident; the repository also omits the hash at query level.
 */
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  email: string;
  firstName: string;
  lastName: string;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  isActive: boolean;

  @ApiProperty({ enum: Role, enumName: 'Role' })
  role: Role;

  createdAt: Date;
  updatedAt: Date;

  static fromEntity(user: PublicUser): UserResponseDto {
    return Object.assign(new UserResponseDto(), {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      isActive: user.isActive,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  }
}

export class PaginatedUsersResponseDto {
  @ApiProperty({ type: [UserResponseDto] })
  data: UserResponseDto[];

  meta: PaginationMetaDto;
}
