import { JwtService } from '@nestjs/jwt';
import type { AuthConfig } from '../../config/auth.config.js';
import { TokenService } from './token.service.js';

const config: AuthConfig = {
  accessToken: {
    secret: 'unit-test-secret-unit-test-secret-0123456789',
    ttlSeconds: 900,
    issuer: 'test-issuer',
    audience: 'test-audience',
  },
  refreshToken: { ttlDays: 30 },
  lockout: { maxFailedAttempts: 5, durationMinutes: 15 },
};

const build = (overrides: Partial<AuthConfig['accessToken']> = {}) =>
  new TokenService(
    new JwtService({ secret: overrides.secret ?? config.accessToken.secret }),
    {
      ...config,
      accessToken: { ...config.accessToken, ...overrides },
    },
  );

describe('TokenService', () => {
  const service = build();

  it('round-trips an access token', async () => {
    const token = await service.signAccessToken('user-1');
    await expect(service.verifyAccessToken(token)).resolves.toMatchObject({
      sub: 'user-1',
    });
  });

  it.each([
    [
      'another secret',
      { secret: 'another-secret-another-secret-0123456789ab' },
    ],
    ['another issuer', { issuer: 'evil' }],
    ['another audience', { audience: 'evil' }],
  ])('rejects a token signed with %s', async (_label, overrides) => {
    const foreign = await build(overrides).signAccessToken('user-1');
    await expect(service.verifyAccessToken(foreign)).rejects.toThrow();
  });

  it('rejects an unsigned (alg=none) token', async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'admin',
        iss: 'test-issuer',
        aud: 'test-audience',
      }),
    ).toString('base64url');
    await expect(
      service.verifyAccessToken(`${header}.${payload}.`),
    ).rejects.toThrow();
  });

  it('creates unique 256-bit refresh tokens and stores only their hash', () => {
    const tokens = [service.createRefreshToken(), service.createRefreshToken()];

    expect(new Set(tokens.map((t) => t.token)).size).toBe(2);
    tokens.forEach((t) => {
      expect(t.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(t.tokenHash).toBe(service.hashRefreshToken(t.token));
      expect(t.tokenHash).not.toContain(t.token);
    });
  });
});
