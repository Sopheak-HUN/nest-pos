import { SetMetadata } from '@nestjs/common';

export const AUTH_THROTTLE_KEY = 'authThrottle';

/**
 * Subjects a route to the strict `auth` rate limit (AUTH_THROTTLE_LIMIT per
 * IP and route) on top of the global one. Use on login, register, token
 * refresh and password reset.
 */
export const AuthThrottle = (): MethodDecorator & ClassDecorator =>
  SetMetadata(AUTH_THROTTLE_KEY, true);
