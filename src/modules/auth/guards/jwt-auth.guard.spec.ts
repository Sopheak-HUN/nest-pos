import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_ANONYMOUS_KEY } from '../../../common/decorators/anonymous.decorator.js';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';
import { Role } from '../../../generated/prisma/enums.js';
import type { AuthRepository } from '../auth.repository.js';
import type { TokenService } from '../token.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

const VALID_JWT = 'aaa.bbb.ccc';

const contextFor = (
  request: Record<string, unknown>,
  metadata: Record<string, boolean> = {},
) => {
  const handler = () => undefined;
  Object.entries(metadata).forEach(([key, value]) =>
    Reflect.defineMetadata(key, value, handler),
  );
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
};

describe('JwtAuthGuard', () => {
  const tokens = { verifyAccessToken: vi.fn() };
  const users = { findActiveUser: vi.fn() };
  const guard = new JwtAuthGuard(
    new Reflector(),
    tokens as unknown as TokenService,
    users as unknown as AuthRepository,
  );

  beforeEach(() => vi.clearAllMocks());

  it.each([IS_PUBLIC_KEY, IS_ANONYMOUS_KEY])(
    'skips routes marked %s',
    async (key) => {
      await expect(
        guard.canActivate(contextFor({ headers: {} }, { [key]: true })),
      ).resolves.toBe(true);
      expect(tokens.verifyAccessToken).not.toHaveBeenCalled();
    },
  );

  it('attaches the database user on a valid token', async () => {
    const request: Record<string, unknown> = {
      headers: { authorization: `Bearer ${VALID_JWT}` },
    };
    tokens.verifyAccessToken.mockResolvedValue({ sub: 'user-1' });
    users.findActiveUser.mockResolvedValue({ id: 'user-1', role: Role.ADMIN });

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user).toEqual({ id: 'user-1', role: Role.ADMIN });
  });

  it.each([
    ['no header', {}, () => undefined],
    ['wrong scheme', { authorization: `Basic ${VALID_JWT}` }, () => undefined],
    ['not a JWT', { authorization: 'Bearer abc' }, () => undefined],
    [
      'bad signature / expired',
      { authorization: `Bearer ${VALID_JWT}` },
      () =>
        tokens.verifyAccessToken.mockRejectedValue(new Error('jwt expired')),
    ],
    [
      'deleted or inactive user',
      { authorization: `Bearer ${VALID_JWT}` },
      () => {
        tokens.verifyAccessToken.mockResolvedValue({ sub: 'gone' });
        users.findActiveUser.mockResolvedValue(null);
      },
    ],
  ] as Array<[string, Record<string, string>, () => void]>)(
    'rejects %s with 401',
    async (_label, headers, arrange) => {
      arrange();
      await expect(
        guard.canActivate(contextFor({ headers, path: '/x' })),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    },
  );
});
