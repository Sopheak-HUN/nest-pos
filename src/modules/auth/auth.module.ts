import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { authConfig, type AuthConfig } from '../../config/auth.config.js';
import { UsersModule } from '../users/users.module.js';
import { AccountLockoutPolicy } from './account-lockout.policy.js';
import { AuthController } from './auth.controller.js';
import { AuthRepository } from './auth.repository.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RefreshTokenRepository } from './refresh-token.repository.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      inject: [authConfig.KEY],
      useFactory: (config: AuthConfig) => ({
        secret: config.accessToken.secret,
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthRepository,
    RefreshTokenRepository,
    TokenService,
    AccountLockoutPolicy,
    JwtAuthGuard,
  ],
  // The guard is registered globally (APP_GUARD) by AppModule, in order.
  exports: [JwtAuthGuard],
})
export class AuthModule {}
