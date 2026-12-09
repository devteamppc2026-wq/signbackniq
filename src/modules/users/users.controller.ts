import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { routeId } from '../../common/input-fields.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { TrackAudit } from '../audit/audit.interceptor.js';
import { SessionGuard } from '../auth/session.guard.js';
import {
  createUserInput,
  userPasswordInput,
  userPermissionsInput,
  type CreateUserInput,
  type UserPasswordInput,
  type UserPermissionsInput,
} from './users.dto.js';
import { UsersService } from './users.service.js';

@Controller('api/admin/users')
@UseGuards(SessionGuard, AdminGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  @TrackAudit('user.create')
  create(@Body(new ZodValidationPipe(createUserInput)) input: CreateUserInput) {
    return this.users.create(input);
  }

  @Put(':id/permissions')
  @TrackAudit('user.permissions')
  @HttpCode(204)
  setPermissions(
    @Param('id', new ZodValidationPipe(routeId)) id: number,
    @Body(new ZodValidationPipe(userPermissionsInput)) input: UserPermissionsInput,
  ) {
    return this.users.setPermissions(id, input);
  }

  @Put(':id/password')
  @TrackAudit('user.password.reset')
  @HttpCode(204)
  setPassword(
    @Param('id', new ZodValidationPipe(routeId)) id: number,
    @Body(new ZodValidationPipe(userPasswordInput)) input: UserPasswordInput,
  ) {
    return this.users.setPassword(id, input.password);
  }
}
