import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { IS_ANONYMOUS_KEY } from '../decorators/anonymous.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

const hasFlag = (
  reflector: Reflector,
  key: string,
  context: ExecutionContext,
): boolean =>
  reflector.getAllAndOverride<boolean | undefined>(key, [
    context.getHandler(),
    context.getClass(),
  ]) === true;

export const isPublicRoute = (
  reflector: Reflector,
  context: ExecutionContext,
): boolean => hasFlag(reflector, IS_PUBLIC_KEY, context);

/** True when the route needs no signed-in user (@Public or @Anonymous). */
export const isUserAuthOptional = (
  reflector: Reflector,
  context: ExecutionContext,
): boolean =>
  isPublicRoute(reflector, context) ||
  hasFlag(reflector, IS_ANONYMOUS_KEY, context);
