import { validateEnv } from './env.validation.js';

const validEnv = {
  NODE_ENV: 'development',
  PORT: '3000',
  MOBILE_API_KEYS: 'a'.repeat(32),
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
  SWAGGER_ENABLED: 'false',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_ACCESS_SECRET: 's'.repeat(32),
};

const productionEnv = {
  ...validEnv,
  NODE_ENV: 'production',
  CORS_ALLOWED_ORIGINS: 'https://app.example.com',
  JWT_ACCESS_SECRET: 's'.repeat(64),
  TRUST_PROXY: '1',
};

describe('validateEnv', () => {
  it('accepts a valid environment and applies types and defaults', () => {
    const env = validateEnv(validEnv);
    expect(env.PORT).toBe(3000);
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.MOBILE_API_KEYS).toEqual(['a'.repeat(32)]);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(env.AUTH_THROTTLE_LIMIT).toBe(5);
  });

  it.each([
    ['missing API keys', { MOBILE_API_KEYS: undefined }],
    ['short API key', { MOBILE_API_KEYS: 'short' }],
    ['wildcard origin', { CORS_ALLOWED_ORIGINS: '*' }],
    ['bad NODE_ENV', { NODE_ENV: 'prod' }],
    ['bad port', { PORT: 'abc' }],
    ['non-postgres DATABASE_URL', { DATABASE_URL: 'mysql://x' }],
    [
      'swagger on without password',
      { SWAGGER_ENABLED: 'true', SWAGGER_USER: 'docs' },
    ],
    ['missing JWT secret', { JWT_ACCESS_SECRET: undefined }],
    ['short JWT secret', { JWT_ACCESS_SECRET: 'too-short' }],
    ['long-lived access tokens', { JWT_ACCESS_TTL_SECONDS: '86400' }],
    ['bad body limit', { BODY_LIMIT: 'lots' }],
  ])('fails fast on %s', (_label, override) => {
    expect(() => validateEnv({ ...validEnv, ...override })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it('accepts a hardened production environment', () => {
    expect(() => validateEnv(productionEnv)).not.toThrow();
  });

  it.each([
    [
      'an http:// origin',
      { CORS_ALLOWED_ORIGINS: 'http://app.example.com' },
      /https/,
    ],
    [
      'a weak Swagger password',
      {
        SWAGGER_ENABLED: 'true',
        SWAGGER_USER: 'd',
        SWAGGER_PASSWORD: 'x'.repeat(12),
      },
      /SWAGGER_PASSWORD/,
    ],
    [
      'a 32-char JWT secret',
      { JWT_ACCESS_SECRET: 's'.repeat(32) },
      /JWT_ACCESS_SECRET/,
    ],
    ['no trusted proxy', { TRUST_PROXY: '0' }, /TRUST_PROXY/],
    ['debug logging', { LOG_LEVEL: 'debug' }, /LOG_LEVEL/],
  ])('rejects production with %s', (_label, override, message) => {
    expect(() => validateEnv({ ...productionEnv, ...override })).toThrow(
      message,
    );
  });
});
