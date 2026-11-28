import { Module } from '@nestjs/common';
import { PasswordHasher } from '../../common/security/password-hasher.service.js';
import { UserAccessPolicy } from './users.access-policy.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController],
  providers: [UsersService, UsersRepository, UserAccessPolicy, PasswordHasher],
  exports: [UsersService, PasswordHasher],
})
export class UsersModule {}
