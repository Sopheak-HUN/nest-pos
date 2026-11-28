import { randomUUID } from 'node:crypto';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import { UsersService } from '../users/users.service.js';
import { AccountLockoutPolicy } from './account-lockout.policy.js';
import { AuthRepository, type UserCredentials } from './auth.repository.js';
import type {
  AuthTokensResponseDto,
  RegisterResponseDto,
} from './dto/auth-tokens-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { RefreshTokenRepository } from './refresh-token.repository.js';
import { TokenService } from './token.service.js';

/** Where a request came from; stored with refresh tokens for auditing. */
export interface ClientContext {
  ip: string | null;
  userAgent: string | null;
}

/** One message for every sign-in failure: no hint whether the email exists. */
const INVALID_CREDENTIALS = 'Invalid credentials';
const INVALID_REFRESH_TOKEN = 'Invalid refresh token';

type LoginFailure = 'unknown_email' | 'inactive' | 'locked' | 'wrong_password';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersService,
    private readonly credentials: AuthRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly tokens: TokenService,
    private readonly passwordHasher: PasswordHasher,
    private readonly lockout: AccountLockoutPolicy,
  ) {}

  async register(
    dto: RegisterDto,
    client: ClientContext,
  ): Promise<RegisterResponseDto> {
    const user = await this.users.create(dto);
    const tokens = await this.issueTokens(user.id, randomUUID(), client);
    this.logger.log({ msg: 'User registered', userId: user.id, ip: client.ip });
    return { user, tokens };
  }

  /**
   * Always performs exactly one argon2 verification (against a dummy hash
   * when the email is unknown), so timing does not reveal registered emails.
   */
  async login(
    dto: LoginDto,
    client: ClientContext,
  ): Promise<AuthTokensResponseDto> {
    const now = new Date();
    const user = await this.credentials.findCredentialsByEmail(dto.email);
    const passwordMatches = await this.passwordHasher.verify(
      dto.password,
      user?.passwordHash,
    );

    const failure = this.evaluateLogin(user, passwordMatches, now);
    if (failure !== null || user === null) {
      await this.recordFailure(user, failure ?? 'unknown_email', now, client);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    await this.onSuccessfulLogin(user, dto.password);
    this.logger.log({ msg: 'Login succeeded', userId: user.id, ip: client.ip });
    return this.issueTokens(user.id, randomUUID(), client);
  }

  /**
   * Refresh token rotation with reuse detection:
   * - every refresh token works once; a new one is issued in the same family;
   * - presenting a token that was already used means it was copied: the whole
   *   family is revoked and the legitimate client must sign in again.
   */
  async refresh(
    refreshToken: string,
    client: ClientContext,
  ): Promise<AuthTokensResponseDto> {
    const now = new Date();
    const record = await this.refreshTokens.findByHash(
      this.tokens.hashRefreshToken(refreshToken),
    );
    if (record === null) throw new UnauthorizedException(INVALID_REFRESH_TOKEN);

    const reused =
      record.revokedAt !== null ||
      !(await this.refreshTokens.consume(record.id, now));
    if (reused) {
      await this.refreshTokens.revokeFamily(record.familyId, now);
      this.logger.warn({
        msg: 'Refresh token reuse detected, token family revoked',
        userId: record.userId,
        familyId: record.familyId,
        ip: client.ip,
      });
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    if (record.expiresAt.getTime() <= now.getTime()) {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    const user = await this.credentials.findActiveUser(record.userId);
    if (user === null) {
      await this.refreshTokens.revokeFamily(record.familyId, now);
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN);
    }

    return this.issueTokens(user.id, record.familyId, client);
  }

  /** Revokes the token's whole family (this device's session). Idempotent. */
  async logout(refreshToken: string): Promise<void> {
    const record = await this.refreshTokens.findByHash(
      this.tokens.hashRefreshToken(refreshToken),
    );
    if (record !== null)
      await this.refreshTokens.revokeFamily(record.familyId, new Date());
  }

  private evaluateLogin(
    user: UserCredentials | null,
    passwordMatches: boolean,
    now: Date,
  ): LoginFailure | null {
    if (user === null) return 'unknown_email';
    if (!user.isActive) return 'inactive';
    if (this.lockout.isLocked(user.lockedUntil, now)) return 'locked';
    if (!passwordMatches) return 'wrong_password';
    return null;
  }

  private async recordFailure(
    user: UserCredentials | null,
    reason: LoginFailure,
    now: Date,
    client: ClientContext,
  ): Promise<void> {
    this.logger.warn({
      msg: 'Login failed',
      reason,
      userId: user?.id ?? null,
      ip: client.ip,
    });
    if (user === null || reason !== 'wrong_password') return;

    const attempts = await this.credentials.incrementFailedLogins(user.id);
    if (this.lockout.shouldLock(attempts)) {
      await this.credentials.lockUntil(user.id, this.lockout.lockExpiry(now));
      this.logger.warn({
        msg: 'Account locked after repeated failures',
        userId: user.id,
        ip: client.ip,
      });
    }
  }

  private async onSuccessfulLogin(
    user: UserCredentials,
    password: string,
  ): Promise<void> {
    if (user.failedLoginAttempts > 0 || user.lockedUntil !== null) {
      await this.credentials.clearFailedLogins(user.id);
    }
    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      await this.credentials.updatePasswordHash(
        user.id,
        await this.passwordHasher.hash(password),
      );
    }
  }

  private async issueTokens(
    userId: string,
    familyId: string,
    client: ClientContext,
  ): Promise<AuthTokensResponseDto> {
    const refresh = this.tokens.createRefreshToken();
    const [accessToken] = await Promise.all([
      this.tokens.signAccessToken(userId),
      this.refreshTokens.create({
        userId,
        familyId,
        tokenHash: refresh.tokenHash,
        expiresAt: refresh.expiresAt,
        createdByIp: client.ip,
        userAgent: client.userAgent,
      }),
    ]);

    return {
      tokenType: 'Bearer',
      accessToken,
      expiresIn: this.tokens.accessTokenTtlSeconds,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt,
    };
  }
}
