import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../../generated/prisma/enums.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { RolesGuard } from './roles.guard.js';

const contextFor = (user: unknown, roles?: Role[]) => {
  const handler = () => undefined;
  if (roles !== undefined) Reflect.defineMetadata(ROLES_KEY, roles, handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
};

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it.each([
    ['no @Roles: any signed-in user', { id: 'u', role: Role.USER }, undefined],
    ['matching role', { id: 'a', role: Role.ADMIN }, [Role.ADMIN]],
  ])('allows %s', (_label, user, roles) => {
    expect(guard.canActivate(contextFor(user, roles))).toBe(true);
  });

  it.each([
    ['a user on an admin route', { id: 'u', role: Role.USER }],
    ['a missing user', undefined],
  ])('forbids %s', (_label, user) => {
    expect(() => guard.canActivate(contextFor(user, [Role.ADMIN]))).toThrow(
      ForbiddenException,
    );
  });
});
