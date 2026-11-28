import { plainToInstance, Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
  ValidateIf,
} from 'class-validator';
import { parseBoolean, parseList } from './env.parsers.js';

export enum Environment {
  Development = 'development',
  Test = 'test',
  Staging = 'staging',
  Production = 'production',
}

const toNumber = ({ value }: { value: unknown }): unknown =>
  value === undefined || value === '' ? undefined : Number(value);

const toList = ({ value }: { value: unknown }): string[] =>
  parseList(typeof value === 'string' ? value : undefined);

const toBoolean = ({ value }: { value: unknown }): boolean =>
  parseBoolean(value as string | boolean | undefined);

/**
 * Schema for every environment variable the app reads.
 * Validation runs once at boot: a missing or malformed variable stops the
 * process before it can serve a single request (fail fast).
 */
class EnvironmentVariables {
  // ----- App ------------------------------------------------------------------
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  /** Number of reverse-proxy hops in front of the app (0 = none). Drives req.ip / req.secure. */
  @Transform(toNumber)
  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY = 0;

  @Transform(toNumber)
  @IsInt()
  @Min(1_000)
  @Max(120_000)
  REQUEST_TIMEOUT_MS = 15_000;

  @IsString()
  @Matches(/^\d+(b|kb|mb)$/i, {
    message: 'BODY_LIMIT must look like 100kb or 1mb',
  })
  BODY_LIMIT = '100kb';

  /**
   * Optional. Unset: debug in development/test, info in staging/production
   * (see log-level.ts). No class default, so nothing is written back to
   * process.env and the environment-based default stays in charge.
   */
  @IsOptional()
  @IsIn(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  LOG_LEVEL?: string;

  // ----- Access control ---------------------------------------------------------
  /** Comma-separated. Several keys may be active at once to allow rotation. */
  @Transform(toList)
  @IsArray()
  @ArrayNotEmpty()
  @MinLength(32, {
    each: true,
    message: 'each MOBILE_API_KEYS entry must be at least 32 characters',
  })
  MOBILE_API_KEYS: string[];

  /** Comma-separated exact origins, e.g. https://app.example.com */
  @Transform(toList)
  @IsArray()
  @Matches(/^https?:\/\/[^\s/,*]+$/, {
    each: true,
    message:
      'each CORS_ALLOWED_ORIGINS entry must be an exact origin (scheme://host[:port]), wildcards are not allowed',
  })
  CORS_ALLOWED_ORIGINS: string[] = [];

  // ----- Swagger ------------------------------------------------------------------
  @Transform(toBoolean)
  @IsBoolean()
  SWAGGER_ENABLED = false;

  @ValidateIf((env: EnvironmentVariables) => env.SWAGGER_ENABLED)
  @IsString()
  @IsNotEmpty()
  SWAGGER_USER?: string;

  @ValidateIf((env: EnvironmentVariables) => env.SWAGGER_ENABLED)
  @IsString()
  @MinLength(12)
  SWAGGER_PASSWORD?: string;

  // ----- Database -----------------------------------------------------------------
  @IsString()
  @Matches(/^postgres(ql)?:\/\//, {
    message: 'DATABASE_URL must be a postgresql:// connection string',
  })
  DATABASE_URL: string;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  DATABASE_POOL_MAX = 10;

  @Transform(toNumber)
  @IsInt()
  @Min(100)
  @Max(300_000)
  DATABASE_STATEMENT_TIMEOUT_MS = 10_000;

  // ----- Authentication ----------------------------------------------------------
  /** HS256 signing key. At least 32 bytes: openssl rand -base64 48 */
  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET: string;

  /** Access tokens are short-lived: 5 to 60 minutes. */
  @Transform(toNumber)
  @IsInt()
  @Min(60)
  @Max(3_600)
  JWT_ACCESS_TTL_SECONDS = 900;

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER = 'free-pos-api';

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE = 'free-pos-clients';

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(90)
  REFRESH_TOKEN_TTL_DAYS = 30;

  @Transform(toNumber)
  @IsInt()
  @Min(3)
  @Max(20)
  AUTH_MAX_FAILED_LOGINS = 5;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(1_440)
  AUTH_LOCKOUT_MINUTES = 15;

  // ----- Rate limiting -------------------------------------------------------------
  @Transform(toNumber)
  @IsInt()
  @Min(1_000)
  THROTTLE_TTL_MS = 60_000;

  @Transform(toNumber)
  @IsInt()
  @Min(1)
  THROTTLE_LIMIT = 100;

  /** Per IP and route, for login / register / refresh. */
  @Transform(toNumber)
  @IsInt()
  @Min(1)
  @Max(1_000)
  AUTH_THROTTLE_LIMIT = 5;
}

/**
 * Rules that only apply to deployed environments (staging + production).
 * Development stays convenient; anything internet-facing must be strict.
 */
const deployedEnvironmentRules = (env: EnvironmentVariables): string[] => {
  const deployed = [Environment.Staging, Environment.Production].includes(
    env.NODE_ENV,
  );
  if (!deployed) return [];

  const rules: Array<[boolean, string]> = [
    [
      env.CORS_ALLOWED_ORIGINS.every((origin) => origin.startsWith('https://')),
      'CORS_ALLOWED_ORIGINS must all be https:// outside development',
    ],
    [
      !env.SWAGGER_ENABLED || (env.SWAGGER_PASSWORD ?? '').length >= 20,
      'SWAGGER_PASSWORD must be at least 20 characters when Swagger is enabled outside development',
    ],
    [
      env.JWT_ACCESS_SECRET.length >= 43,
      'JWT_ACCESS_SECRET must be at least 43 characters (256 bits base64) outside development',
    ],
    [
      env.TRUST_PROXY >= 1,
      'TRUST_PROXY must be >= 1 outside development: TLS is terminated by the proxy, and req.ip / req.secure depend on it',
    ],
    [
      env.LOG_LEVEL !== 'debug' && env.LOG_LEVEL !== 'trace',
      'LOG_LEVEL debug/trace is not allowed outside development',
    ],
  ];

  return rules.filter(([ok]) => !ok).map(([, message]) => message);
};

export const validateEnv = (
  config: Record<string, unknown>,
): EnvironmentVariables => {
  const validated = plainToInstance(EnvironmentVariables, config, {
    exposeDefaultValues: true,
  });

  const fieldErrors = validateSync(validated, {
    skipMissingProperties: false,
  }).flatMap((error) => Object.values(error.constraints ?? {}));
  const errors =
    fieldErrors.length > 0 ? fieldErrors : deployedEnvironmentRules(validated);

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n  - ${errors.join('\n  - ')}`,
    );
  }

  return validated;
};
