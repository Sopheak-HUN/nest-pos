import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { authConfig, type AuthConfig } from '../../config/auth.config.js';

export interface AccessTokenClaims {
  sub: string;
}

export interface IssuedRefreshToken {
  /** Sent to the client once; never stored. */
  token: string;
  /** SHA-256 hex digest; the only form persisted. */
  tokenHash: string;
  expiresAt: Date;
}

const MS_PER_DAY = 86_400_000;

/**
 * Token primitives:
 * - Access token: short-lived HS256 JWT carrying only the user id. Issuer,
 *   audience and algorithm are pinned on both sign and verify.
 * - Refresh token: 256 random bits, opaque. Its entropy makes a fast SHA-256
 *   digest sufficient for storage (a slow KDF is only needed for low-entropy
 *   secrets such as passwords) and allows a unique-index lookup.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(authConfig.KEY) private readonly config: AuthConfig,
  ) {}

  get accessTokenTtlSeconds(): number {
    return this.config.accessToken.ttlSeconds;
  }

  signAccessToken(userId: string): Promise<string> {
    const claims: AccessTokenClaims = { sub: userId };
    return this.jwt.signAsync(claims, {
      algorithm: 'HS256',
      expiresIn: this.config.accessToken.ttlSeconds,
      issuer: this.config.accessToken.issuer,
      audience: this.config.accessToken.audience,
    });
  }

  /** Resolves the claims, or rejects on a bad signature, expiry, iss or aud. */
  verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    return this.jwt.verifyAsync<AccessTokenClaims>(token, {
      algorithms: ['HS256'],
      issuer: this.config.accessToken.issuer,
      audience: this.config.accessToken.audience,
    });
  }

  createRefreshToken(now: Date = new Date()): IssuedRefreshToken {
    const token = randomBytes(32).toString('base64url');
    return {
      token,
      tokenHash: this.hashRefreshToken(token),
      expiresAt: new Date(
        now.getTime() + this.config.refreshToken.ttlDays * MS_PER_DAY,
      ),
    };
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }
}
