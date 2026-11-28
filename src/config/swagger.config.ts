import type { INestApplication } from '@nestjs/common';
import { registerAs } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import basicAuth from 'express-basic-auth';
import { parseBoolean } from './env.parsers.js';
import { API_KEY_HEADER } from './security.config.js';

export const SWAGGER_PATH = 'docs';
export const API_KEY_SECURITY_NAME = 'api-key';
export const BEARER_SECURITY_NAME = 'access-token';

export const swaggerConfig = registerAs('swagger', () => ({
  enabled: parseBoolean(process.env.SWAGGER_ENABLED),
  user: process.env.SWAGGER_USER ?? '',
  password: process.env.SWAGGER_PASSWORD ?? '',
}));

export type SwaggerConfig = ReturnType<typeof swaggerConfig>;

/**
 * Mounts Swagger UI at /docs and the JSON document at /docs-json.
 *
 * - Disabled entirely when SWAGGER_ENABLED=false (the production default).
 * - When enabled, both paths sit behind HTTP basic auth.
 * - SwaggerModule serves these routes as raw Express handlers, outside Nest's
 *   router, so the global ApiKeyGuard never runs for them: /docs is excluded
 *   from the API-key check by construction, and protected by basic auth instead.
 * - `addSecurityRequirements` applies `api-key` AND `access-token` to every
 *   operation (the global equivalent of `@ApiSecurity('api-key')` plus
 *   `@ApiBearerAuth()`), so "Authorize" in the UI sends both on "Try it out".
 *   Routes that need only the API key (sign-in, sign-up) override it with
 *   `@ApiSecurity('api-key')`.
 */
export const setupSwagger = (
  app: INestApplication,
  config: SwaggerConfig,
): boolean => {
  if (!config.enabled) return false;

  app.use(
    [`/${SWAGGER_PATH}`, `/${SWAGGER_PATH}-json`, `/${SWAGGER_PATH}-yaml`],
    basicAuth({
      users: { [config.user]: config.password },
      challenge: true,
      realm: 'api-docs',
    }),
  );

  const document = new DocumentBuilder()
    .setTitle('Free POS API')
    .setDescription('Free POS backend API')
    .setVersion('1.0')
    .addApiKey(
      { type: 'apiKey', name: API_KEY_HEADER, in: 'header' },
      API_KEY_SECURITY_NAME,
    )
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      BEARER_SECURITY_NAME,
    )
    .addSecurityRequirements({
      [API_KEY_SECURITY_NAME]: [],
      [BEARER_SECURITY_NAME]: [],
    })
    .build();

  SwaggerModule.setup(
    SWAGGER_PATH,
    app,
    () => SwaggerModule.createDocument(app, document),
    { swaggerOptions: { persistAuthorization: true } },
  );

  return true;
};
