import { Test } from '@nestjs/testing';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { Role } from '../../generated/prisma/enums.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

describe('UsersController', () => {
  let controller: UsersController;
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: service }],
    }).compile();
    controller = moduleRef.get(UsersController);
  });

  const actor: AuthenticatedUser = {
    id: '6f1c2a8e-4b9d-4c3e-9a1f-2b3c4d5e6f70',
    role: Role.USER,
  };
  const otherId = '0b5f3c1e-2d4a-4b6c-8e9f-1a2b3c4d5e6f';
  const dto = { lastName: 'X' };

  it.each([
    [
      'create',
      () =>
        controller.create({
          email: 'a@b.co',
          password: 'p',
          firstName: 'A',
          lastName: 'B',
        }),
      'create',
      [expect.any(Object)],
    ],
    [
      'findAll',
      () => controller.findAll(new PaginationQueryDto()),
      'findAll',
      [expect.any(PaginationQueryDto)],
    ],
    ['findMe', () => controller.findMe(actor), 'findOne', [actor, actor.id]],
    [
      'updateMe',
      () => controller.updateMe(actor, dto),
      'update',
      [actor, actor.id, dto],
    ],
    ['removeMe', () => controller.removeMe(actor), 'remove', [actor, actor.id]],
    [
      'findOne',
      () => controller.findOne(actor, otherId),
      'findOne',
      [actor, otherId],
    ],
    [
      'update',
      () => controller.update(actor, otherId, dto),
      'update',
      [actor, otherId, dto],
    ],
    [
      'remove',
      () => controller.remove(actor, otherId),
      'remove',
      [actor, otherId],
    ],
  ] as const)(
    '%s passes the actor through to the service',
    async (_label, call, method, args) => {
      service[method].mockResolvedValue('result');
      await expect(call()).resolves.toBe('result');
      expect(service[method]).toHaveBeenCalledWith(...args);
    },
  );
});
