import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { requireHttps } from './common/middleware/require-https.middleware.js';
import { appConfig, type AppConfig } from './config/app.config.js';
import {
  createCorsOptions,
  createHelmetOptions,
  securityConfig,
  type SecurityConfig,
} from './config/security.config.js';
import {
  setupSwagger,
  swaggerConfig,
  type SwaggerConfig,
} from './config/swagger.config.js';

/**
 * Applies the HTTP-level setup shared by main.ts and the e2e tests, so tests
 * exercise exactly what production runs. The app must be created with
 * `{ bodyParser: false, bufferLogs: true }`.
 */
export const configureApp = (app: NestExpressApplication): void => {
  const appCfg = app.get<AppConfig>(appConfig.KEY);
  const securityCfg = app.get<SecurityConfig>(securityConfig.KEY);
  const swaggerCfg = app.get<SwaggerConfig>(swaggerConfig.KEY);

  app.useLogger(app.get(Logger));

  // Number of proxy hops to trust for X-Forwarded-For / -Proto (req.ip, req.secure).
  app.set('trust proxy', appCfg.trustProxy);
  // First middleware: nothing (Swagger included) is served over plain HTTP when deployed.
  app.use(requireHttps(appCfg.isDeployed));
  app.disable('x-powered-by');
  app.use(helmet(createHelmetOptions(appCfg.isDeployed)));

  // CORS protects browsers only. Non-browser clients are gated by ApiKeyGuard.
  app.enableCors(createCorsOptions(securityCfg.corsAllowedOrigins));

  // Small bodies only: limits memory per request (OWASP API4).
  app.useBodyParser('json', { limit: appCfg.bodyLimit });
  app.useBodyParser('urlencoded', { limit: appCfg.bodyLimit, extended: false });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  setupSwagger(app, swaggerCfg);
  app.enableShutdownHooks();
};
