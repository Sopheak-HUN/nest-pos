import { IsString, Length, Matches } from 'class-validator';

export class RefreshTokenDto {
  /** Opaque refresh token returned by login / refresh (43 chars, base64url). */
  @IsString()
  @Length(43, 43)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'refreshToken is malformed' })
  refreshToken: string;
}
