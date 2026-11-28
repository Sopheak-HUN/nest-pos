import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Anonymous } from './common/decorators/anonymous.decorator.js';
import { API_KEY_SECURITY_NAME } from './config/swagger.config.js';

class ApiInfoDto {
  name: string;
  version: string;
}

/**
 * API root: needs the app-level gate (API key or allowed Origin) but no
 * signed-in user. Handy smoke test for ApiKeyGuard.
 */
@ApiTags('meta')
@ApiSecurity(API_KEY_SECURITY_NAME)
@Anonymous()
@Controller()
export class AppController {
  @Get()
  @ApiOperation({ summary: 'API info (requires API key or allowed Origin)' })
  @ApiOkResponse({ type: ApiInfoDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid API key' })
  info(): ApiInfoDto {
    return { name: 'free-pos-api', version: '1.0' };
  }
}
