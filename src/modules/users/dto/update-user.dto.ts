import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Profile fields a user may change. Email, password, isActive and the base
 * columns are intentionally absent: with `forbidNonWhitelisted` a request
 * that sends them is rejected (mass-assignment protection).
 *
 * `@ValidateIf(v !== undefined)` instead of `@IsOptional()`: a field may be
 * left out, but `null` is rejected (IsOptional would let null through).
 * `phone` is the exception: `null` clears it.
 */
export class UpdateUserDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName?: string;

  /** E.164 format, or null to remove the phone number */
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @Matches(/^\+[1-9]\d{6,14}$/, { message: 'phone must be in E.164 format' })
  phone?: string | null;
}
