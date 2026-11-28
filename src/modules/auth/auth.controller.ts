import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Anonymous } from '../../common/decorators/anonymous.decorator.js';
import { AuthThrottle } from '../../common/decorators/auth-throttle.decorator.js';
import { API_KEY_SECURITY_NAME } from '../../config/swagger.config.js';
import { AuthService, type ClientContext } from './auth.service.js';
import {
  AuthTokensResponseDto,
  RegisterResponseDto,
} from './dto/auth-tokens-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';

const clientContext = (request: Request): ClientContext => ({
  ip: request.ip ?? null,
  userAgent: request.headers['user-agent'] ?? null,
});

@ApiTags('auth')
@ApiSecurity(API_KEY_SECURITY_NAME)
@ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' })
@Anonymous()
@AuthThrottle()
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Create an account and sign in' })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiBadRequestResponse({
    description: 'Validation failed (incl. password policy)',
  })
  @ApiConflictResponse({ description: 'Email already registered' })
  register(
    @Body() dto: RegisterDto,
    @Req() request: Request,
  ): Promise<RegisterResponseDto> {
    return this.authService.register(dto, clientContext(request));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ type: AuthTokensResponseDto })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  login(
    @Body() dto: LoginDto,
    @Req() request: Request,
  ): Promise<AuthTokensResponseDto> {
    return this.authService.login(dto, clientContext(request));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate a refresh token into a new token pair' })
  @ApiOkResponse({ type: AuthTokensResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Invalid, expired or reused refresh token',
  })
  refresh(
    @Body() dto: RefreshTokenDto,
    @Req() request: Request,
  ): Promise<AuthTokensResponseDto> {
    return this.authService.refresh(dto.refreshToken, clientContext(request));
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the session behind a refresh token' })
  @ApiNoContentResponse({
    description: 'Session revoked (also returned for unknown tokens)',
  })
  logout(@Body() dto: RefreshTokenDto): Promise<void> {
    return this.authService.logout(dto.refreshToken);
  }
}
