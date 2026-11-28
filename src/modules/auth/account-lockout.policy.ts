import { Inject, Injectable } from '@nestjs/common';
import { authConfig, type AuthConfig } from '../../config/auth.config.js';

const MS_PER_MINUTE = 60_000;

/**
 * Pure lockout rules: after AUTH_MAX_FAILED_LOGINS consecutive failures the
 * account is locked for AUTH_LOCKOUT_MINUTES. A lock is temporary on purpose:
 * a permanent one would let anyone lock out any user whose email they know.
 */
@Injectable()
export class AccountLockoutPolicy {
  constructor(@Inject(authConfig.KEY) private readonly config: AuthConfig) {}

  isLocked(lockedUntil: Date | null, now: Date): boolean {
    return lockedUntil !== null && lockedUntil.getTime() > now.getTime();
  }

  shouldLock(failedAttempts: number): boolean {
    return failedAttempts >= this.config.lockout.maxFailedAttempts;
  }

  lockExpiry(now: Date): Date {
    return new Date(
      now.getTime() + this.config.lockout.durationMinutes * MS_PER_MINUTE,
    );
  }
}
