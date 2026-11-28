import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.js';
import {
  type Paginated,
  PaginationQueryDto,
  toPaginated,
} from '../../common/dto/pagination.dto.js';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import { UserAccessPolicy } from './users.access-policy.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly accessPolicy: UserAccessPolicy,
  ) {}

  /** Creates a regular user. Used by admins (POST /users) and sign-up. */
  async create(dto: CreateUserDto): Promise<UserResponseDto> {
    const passwordHash = await this.passwordHasher.hash(dto.password);

    // Explicit field mapping: the request body is never handed to Prisma as-is.
    const user = await this.users.create({
      email: dto.email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone ?? null,
    });

    return UserResponseDto.fromEntity(user);
  }

  /** Admin-only listing (enforced by @Roles on the route). */
  async findAll(
    query: PaginationQueryDto,
  ): Promise<Paginated<UserResponseDto>> {
    const [users, total] = await this.users.findPage({
      skip: query.skip,
      take: query.take,
    });
    return toPaginated(
      users.map((user) => UserResponseDto.fromEntity(user)),
      total,
      query,
    );
  }

  async findOne(
    actor: AuthenticatedUser,
    id: string,
  ): Promise<UserResponseDto> {
    this.accessPolicy.assertCanAccess(actor, id);
    const user = await this.users.findById(id);
    if (user === null) throw new NotFoundException('User not found');
    return UserResponseDto.fromEntity(user);
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    this.accessPolicy.assertCanAccess(actor, id);
    const user = await this.users.update(id, {
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
    });
    return UserResponseDto.fromEntity(user);
  }

  async remove(actor: AuthenticatedUser, id: string): Promise<void> {
    this.accessPolicy.assertCanAccess(actor, id);
    await this.users.softDelete(id);
  }
}
