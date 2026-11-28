import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user-response.dto.js';

export class AuthTokensResponseDto {
  @ApiProperty({ example: 'Bearer' })
  tokenType: 'Bearer';

  /** Short-lived JWT for the Authorization header */
  accessToken: string;

  /** Access token lifetime in seconds */
  expiresIn: number;

  /** Single-use token to obtain a new pair. Store securely; it rotates on every refresh. */
  refreshToken: string;

  refreshTokenExpiresAt: Date;
}

export class RegisterResponseDto {
  user: UserResponseDto;
  tokens: AuthTokensResponseDto;
}
