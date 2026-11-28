import { SetMetadata } from '@nestjs/common';

export const IS_ANONYMOUS_KEY = 'isAnonymous';

/**
 * The route needs no signed-in user, but is still behind the app-level gate
 * (API key or allowed Origin) and rate limits. For sign-in, sign-up and
 * token refresh. Compare with @Public(), which skips every guard.
 */
export const Anonymous = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_ANONYMOUS_KEY, true);
