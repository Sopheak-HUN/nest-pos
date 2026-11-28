import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import { authConfig } from '../../config/auth.config.js';
import { Role } from '../../generated/prisma/enums.js';
import { UsersService } from '../users/users.service.js';
import { AccountLockoutPolicy } from './account-lockout.policy.js';
import { AuthRepository, type UserCredentials } from './auth.repository.js';
import { AuthService, type ClientContext } from './auth.service.js';
import {
  RefreshTokenRepository,
  type RefreshTokenRecord,
} from './refresh-token.repository.js';
import { TokenService } from './token.service.js';

const client: ClientContext = { ip: '203.0.113.7', userAgent: 'vitest' };
const credentials: UserCredentials = {
  id: '6f1c2a8e-4b9d-4c3e-9a1f-2b3c4d5e6f70',
  role: Role.USER,
  passwordHash: '$argon2id$stored',
  isActive: true,
  failedLoginAttempts: 0,
  lockedUntil: null,
};
const login = { email: 'alice@example.com', password: 'Sup3rSecretPass' };
const inFuture = () => new Date(Date.now() + 60_000);
const inPast = () => new Date(Date.now() - 60_000);

describe('AuthService', () => {
  let service: AuthService;

  const users = { create: vi.fn() };
  const authRepo = {
    findCredentialsByEmail: vi.fn(),
    findActiveUser: vi.fn(),
    incrementFailedLogins: vi.fn(),
    lockUntil: vi.fn(),
    clearFailedLogins: vi.fn(),
    updatePasswordHash: vi.fn(),
  };
  const refreshRepo = {
    create: vi.fn(),
    findByHash: vi.fn(),
    consume: vi.fn(),
    revokeFamily: vi.fn(),
  };
  const hasher = {
    verify: vi.fn(),
    hash: vi.fn(),
    needsRehash: vi.fn().mockReturnValue(false),
  };
  const tokens = {
    accessTokenTtlSeconds: 900,
    signAccessToken: vi.fn().mockResolvedValue('access.jwt.token'),
    createRefreshToken: vi.fn().mockReturnValue({
      token: 'new-refresh',
      tokenHash: 'new-hash',
      expiresAt: inFuture(),
    }),
    hashRefreshToken: vi.fn().mockReturnValue('presented-hash'),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        AccountLockoutPolicy,
        {
          provide: authConfig.KEY,
          useValue: { lockout: { maxFailedAttempts: 3, durationMinutes: 15 } },
        },
        { provide: UsersService, useValue: users },
        { provide: AuthRepository, useValue: authRepo },
        { provide: RefreshTokenRepository, useValue: refreshRepo },
        { provide: PasswordHasher, useValue: hasher },
        { provide: TokenService, useValue: tokens },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  describe('login', () => {
    it('issues a token pair and clears previous failures', async () => {
      authRepo.findCredentialsByEmail.mockResolvedValue({
        ...credentials,
        failedLoginAttempts: 2,
      });
      hasher.verify.mockResolvedValue(true);

      const result = await service.login(login, client);

      expect(result).toMatchObject({
        tokenType: 'Bearer',
        accessToken: 'access.jwt.token',
        refreshToken: 'new-refresh',
      });
      expect(authRepo.clearFailedLogins).toHaveBeenCalledWith(credentials.id);
      expect(refreshRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: credentials.id,
          tokenHash: 'new-hash',
          createdByIp: client.ip,
        }),
      );
    });

    it('verifies against a dummy hash when the email is unknown (no timing oracle)', async () => {
      authRepo.findCredentialsByEmail.mockResolvedValue(null);
      hasher.verify.mockResolvedValue(false);

      await expect(service.login(login, client)).rejects.toThrow(
        'Invalid credentials',
      );
      expect(hasher.verify).toHaveBeenCalledWith(login.password, undefined);
    });

    it.each([
      ['unknown email', null, false],
      ['wrong password', credentials, false],
      ['inactive account', { ...credentials, isActive: false }, true],
      [
        'locked account, even with the right password',
        { ...credentials, lockedUntil: inFuture() },
        true,
      ],
    ])(
      'fails with the same generic message for %s',
      async (_label, user, passwordOk) => {
        authRepo.findCredentialsByEmail.mockResolvedValue(user);
        hasher.verify.mockResolvedValue(passwordOk);
        authRepo.incrementFailedLogins.mockResolvedValue(1);

        await expect(service.login(login, client)).rejects.toEqual(
          new UnauthorizedException('Invalid credentials'),
        );
        expect(tokens.signAccessToken).not.toHaveBeenCalled();
      },
    );

    it('locks the account once the failure threshold is reached', async () => {
      authRepo.findCredentialsByEmail.mockResolvedValue(credentials);
      hasher.verify.mockResolvedValue(false);
      authRepo.incrementFailedLogins.mockResolvedValue(3);

      await expect(service.login(login, client)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(authRepo.lockUntil).toHaveBeenCalledWith(
        credentials.id,
        expect.any(Date),
      );
    });

    it('lets a user in again after the lock expired', async () => {
      authRepo.findCredentialsByEmail.mockResolvedValue({
        ...credentials,
        lockedUntil: inPast(),
      });
      hasher.verify.mockResolvedValue(true);

      await expect(service.login(login, client)).resolves.toMatchObject({
        tokenType: 'Bearer',
      });
      expect(authRepo.clearFailedLogins).toHaveBeenCalled();
    });

    it('upgrades an outdated password hash on successful sign-in', async () => {
      authRepo.findCredentialsByEmail.mockResolvedValue(credentials);
      hasher.verify.mockResolvedValue(true);
      hasher.needsRehash.mockReturnValueOnce(true);
      hasher.hash.mockResolvedValue('$argon2id$new');

      await service.login(login, client);
      expect(authRepo.updatePasswordHash).toHaveBeenCalledWith(
        credentials.id,
        '$argon2id$new',
      );
    });
  });

  describe('refresh', () => {
    const record: RefreshTokenRecord = {
      id: 'token-id',
      userId: credentials.id,
      familyId: 'family-1',
      expiresAt: inFuture(),
      revokedAt: null,
    };

    it('rotates: consumes the old token and issues a new one in the same family', async () => {
      refreshRepo.findByHash.mockResolvedValue(record);
      refreshRepo.consume.mockResolvedValue(true);
      authRepo.findActiveUser.mockResolvedValue({
        id: credentials.id,
        role: Role.USER,
      });

      const result = await service.refresh('presented', client);

      expect(refreshRepo.consume).toHaveBeenCalledWith(
        'token-id',
        expect.any(Date),
      );
      expect(refreshRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ familyId: 'family-1' }),
      );
      expect(result.refreshToken).toBe('new-refresh');
    });

    it.each([
      ['already used token', { ...record, revokedAt: inPast() }, true],
      ['lost a concurrent race', record, false],
    ])(
      'revokes the whole family on reuse (%s)',
      async (_label, found, consumed) => {
        refreshRepo.findByHash.mockResolvedValue(found);
        refreshRepo.consume.mockResolvedValue(consumed);

        await expect(
          service.refresh('presented', client),
        ).rejects.toBeInstanceOf(UnauthorizedException);
        expect(refreshRepo.revokeFamily).toHaveBeenCalledWith(
          'family-1',
          expect.any(Date),
        );
        expect(refreshRepo.create).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['unknown token', null, true, { id: credentials.id }],
      [
        'expired token',
        { ...record, expiresAt: inPast() },
        true,
        { id: credentials.id },
      ],
      ['deleted / inactive user', record, true, null],
    ])('rejects an %s', async (_label, found, consumed, activeUser) => {
      refreshRepo.findByHash.mockResolvedValue(found);
      refreshRepo.consume.mockResolvedValue(consumed);
      authRepo.findActiveUser.mockResolvedValue(activeUser);

      await expect(service.refresh('presented', client)).rejects.toThrow(
        'Invalid refresh token',
      );
      expect(refreshRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the family of a known token', async () => {
      refreshRepo.findByHash.mockResolvedValue({ familyId: 'family-1' });
      await service.logout('presented');
      expect(refreshRepo.revokeFamily).toHaveBeenCalledWith(
        'family-1',
        expect.any(Date),
      );
    });

    it('is a silent no-op for an unknown token', async () => {
      refreshRepo.findByHash.mockResolvedValue(null);
      await expect(service.logout('presented')).resolves.toBeUndefined();
      expect(refreshRepo.revokeFamily).not.toHaveBeenCalled();
    });
  });
});
