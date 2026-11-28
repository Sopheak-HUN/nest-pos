import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { Role } from '../../generated/prisma/enums.js';
import { UserAccessPolicy } from './users.access-policy.js';
import { UsersRepository, type PublicUser } from './users.repository.js';
import { UsersService } from './users.service.js';

const user: PublicUser = {
  id: '6f1c2a8e-4b9d-4c3e-9a1f-2b3c4d5e6f70',
  email: 'alice@example.com',
  firstName: 'Alice',
  lastName: 'Doe',
  phone: null,
  isActive: true,
  role: Role.USER,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  deletedAt: null,
};

const owner: AuthenticatedUser = { id: user.id, role: Role.USER };
const stranger: AuthenticatedUser = {
  id: '0b5f3c1e-2d4a-4b6c-8e9f-1a2b3c4d5e6f',
  role: Role.USER,
};
const admin: AuthenticatedUser = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  role: Role.ADMIN,
};

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('boom', {
    code,
    clientVersion: 'test',
  });

describe('UsersService', () => {
  let service: UsersService;
  const repository = {
    create: vi.fn(),
    findPage: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
  };
  const hasher = { hash: vi.fn().mockResolvedValue('$argon2id$hashed') };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        UserAccessPolicy,
        { provide: UsersRepository, useValue: repository },
        { provide: PasswordHasher, useValue: hasher },
      ],
    }).compile();
    service = moduleRef.get(UsersService);
  });

  describe('create', () => {
    const dto = {
      email: 'alice@example.com',
      password: 'Sup3rSecretPass',
      firstName: 'Alice',
      lastName: 'Doe',
    };

    it('hashes the password and maps fields explicitly', async () => {
      repository.create.mockResolvedValue(user);

      const result = await service.create(dto);

      expect(hasher.hash).toHaveBeenCalledWith(dto.password);
      expect(repository.create).toHaveBeenCalledWith({
        email: dto.email,
        passwordHash: '$argon2id$hashed',
        firstName: 'Alice',
        lastName: 'Doe',
        phone: null,
      });
      expect(result).not.toHaveProperty('passwordHash');
      expect(result).not.toHaveProperty('deletedAt');
    });

    it('propagates a unique violation (P2002 -> 409 in the filter)', async () => {
      repository.create.mockRejectedValue(prismaError('P2002'));
      await expect(service.create(dto)).rejects.toMatchObject({
        code: 'P2002',
      });
    });
  });

  it('returns a page with { data, meta }', async () => {
    repository.findPage.mockResolvedValue([[user], 41]);
    const query = Object.assign(new PaginationQueryDto(), {
      page: 3,
      limit: 20,
    });

    const result = await service.findAll(query);

    expect(repository.findPage).toHaveBeenCalledWith({ skip: 40, take: 20 });
    expect(result.meta).toEqual({
      page: 3,
      limit: 20,
      total: 41,
      totalPages: 3,
    });
    expect(result.data.map((item) => item.id)).toEqual([user.id]);
  });

  describe('findOne', () => {
    it.each([
      ['the owner', owner],
      ['an admin', admin],
    ])('returns the user to %s', async (_label, actor) => {
      repository.findById.mockResolvedValue(user);
      await expect(service.findOne(actor, user.id)).resolves.toMatchObject({
        id: user.id,
      });
    });

    it('throws NotFound when missing or soft-deleted', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(service.findOne(owner, user.id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('object-level authorization (IDOR)', () => {
    it.each([
      ['findOne', () => service.findOne(stranger, user.id)],
      ['update', () => service.update(stranger, user.id, { lastName: 'X' })],
      ['remove', () => service.remove(stranger, user.id)],
    ])(
      '%s on another user is forbidden and never touches the DB',
      async (_label, call) => {
        await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
        expect(repository.findById).not.toHaveBeenCalled();
        expect(repository.update).not.toHaveBeenCalled();
        expect(repository.softDelete).not.toHaveBeenCalled();
      },
    );
  });

  it.each([
    [
      'update',
      () => service.update(owner, user.id, { lastName: 'X' }),
      'update',
    ],
    ['remove', () => service.remove(owner, user.id), 'softDelete'],
  ] as const)(
    '%s propagates P2025 (-> 404 in the filter)',
    async (_label, call, method) => {
      repository[method].mockRejectedValue(prismaError('P2025'));
      await expect(call()).rejects.toMatchObject({ code: 'P2025' });
    },
  );
});
