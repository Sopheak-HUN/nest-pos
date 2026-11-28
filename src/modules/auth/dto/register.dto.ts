import { CreateUserDto } from '../../users/dto/create-user.dto.js';

/**
 * Self-service sign-up. Same fields and password policy as CreateUserDto;
 * role and isActive are not accepted (forbidNonWhitelisted rejects them).
 */
export class RegisterDto extends CreateUserDto {}
