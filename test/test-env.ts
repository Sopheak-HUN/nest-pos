/**
 * Deterministic environment for e2e tests. Kept in one place so specs can
 * import the same keys and origins they assert against.
 */
export const TEST_API_KEY = 'test-api-key-0123456789abcdef0123456789';
export const TEST_ROTATED_API_KEY = 'test-api-key-rotated-abcdef0123456789abcd';
export const TEST_ALLOWED_ORIGIN = 'http://allowed.test';
export const TEST_DISALLOWED_ORIGIN = 'http://evil.test';

export const testEnv: Record<string, string> = {
  NODE_ENV: 'test',
  PORT: '3999',
  MOBILE_API_KEYS: `${TEST_API_KEY},${TEST_ROTATED_API_KEY}`,
  CORS_ALLOWED_ORIGINS: TEST_ALLOWED_ORIGIN,
  SWAGGER_ENABLED: 'true',
  SWAGGER_USER: 'docs',
  SWAGGER_PASSWORD: 'test-swagger-password',
  JWT_ACCESS_SECRET: 'e2e-test-secret-e2e-test-secret-e2e-test-0123',
  // High global budgets so suites don't trip over each other; the 429 test
  // overrides the throttler config explicitly.
  THROTTLE_LIMIT: '10000',
  AUTH_THROTTLE_LIMIT: '1000',
  AUTH_MAX_FAILED_LOGINS: '3',
  LOG_LEVEL: 'silent',
  BODY_LIMIT: '10kb',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ??
    'postgresql://postgres:postgres@localhost:5433/free_pos_test?schema=public',
};
