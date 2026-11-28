import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { Role } from '../../generated/prisma/enums.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import {
  PaginatedUsersResponseDto,
  UserResponseDto,
} from './dto/user-response.dto.js';
import { UsersService } from './users.service.js';

const uuidPipe = new ParseUUIDPipe({ version: '4' });

@ApiTags('users')
@ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' })
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ----- Own account --------------------------------------------------------

  @Get('me')
  @ApiOperation({ summary: 'Get my profile' })
  @ApiOkResponse({ type: UserResponseDto })
  findMe(@CurrentUser() actor: AuthenticatedUser): Promise<UserResponseDto> {
    return this.usersService.findOne(actor, actor.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update my profile' })
  @ApiOkResponse({ type: UserResponseDto })
  updateMe(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.update(actor, actor.id, dto);
  }

  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete my account (soft delete)' })
  @ApiNoContentResponse({ description: 'Deleted' })
  removeMe(@CurrentUser() actor: AuthenticatedUser): Promise<void> {
    return this.usersService.remove(actor, actor.id);
  }

  // ----- Administration / by id ------------------------------------------------

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Create a user (admin)' })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiForbiddenResponse({ description: 'Admin role required' })
  @ApiConflictResponse({ description: 'Email already registered' })
  create(@Body() dto: CreateUserDto): Promise<UserResponseDto> {
    return this.usersService.create(dto);
  }

  @Get()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'List users, paginated (admin)' })
  @ApiOkResponse({ type: PaginatedUsersResponseDto })
  @ApiForbiddenResponse({ description: 'Admin role required' })
  findAll(
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedUsersResponseDto> {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a user by id (self or admin)' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiForbiddenResponse({ description: 'Not your account' })
  @ApiNotFoundResponse({ description: 'User not found' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<UserResponseDto> {
    return this.usersService.findOne(actor, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a user profile (self or admin)' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiForbiddenResponse({ description: 'Not your account' })
  @ApiNotFoundResponse({ description: 'User not found' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.update(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a user (self or admin)' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiForbiddenResponse({ description: 'Not your account' })
  @ApiNotFoundResponse({ description: 'User not found' })
  remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    return this.usersService.remove(actor, id);
  }
}
