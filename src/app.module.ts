import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';
import { ApiKeyGuard } from './common/guards/api-key.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor.js';
import { appConfig, type AppConfig } from './config/app.config.js';
import { authConfig } from './config/auth.config.js';
import { databaseConfig } from './config/database.config.js';
import { validateEnv } from './config/env.validation.js';
import { createLoggerOptions } from './config/logger.config.js';
import { securityConfig } from './config/security.config.js';
import { swaggerConfig } from './config/swagger.config.js';
import {
  createThrottlerOptions,
  throttlerConfig,
  type ThrottlerConfig,
} from './config/throttler.config.js';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard.js';
import { UsersModule } from './modules/users/users.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      load: [
        appConfig,
        authConfig,
        databaseConfig,
        securityConfig,
        swaggerConfig,
        throttlerConfig,
      ],
    }),
    LoggerModule.forRootAsync({
      inject: [appConfig.KEY],
      useFactory: (config: AppConfig) =>
        createLoggerOptions(config, config.logLevel),
    }),
    ThrottlerModule.forRootAsync({
      inject: [throttlerConfig.KEY],
      useFactory: (config: ThrottlerConfig) => createThrottlerOptions(config),
    }),
    PrismaModule,
    HealthModule,
    UsersModule,
    AuthModule,
  ],
  controllers: [AppController],
  providers: [
    // ---- Global guards: run in this exact order, deny by default ----------
    // 1. Rate limit first, so failed credential attempts are counted too.
    ThrottlerGuard,
    { provide: APP_GUARD, useExisting: ThrottlerGuard },
    // 2. App-level gate: API key (mobile) or allowed Origin (web).
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    // 3. User authentication (JWT) unless @Public() / @Anonymous().
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    // 4. Role checks for routes with @Roles(...).
    { provide: APP_GUARD, useClass: RolesGuard },

    // ---- Errors: catch-all first, then the more specific Prisma filter ----
    // (Nest tries global filters from the last registered to the first.)
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },

    { provide: APP_INTERCEPTOR, useClass: TimeoutInterceptor },
  ],
})
export class AppModule {}
