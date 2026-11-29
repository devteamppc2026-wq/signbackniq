import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { defer, lastValueFrom } from 'rxjs';
import { PERMISSIONS, type UserIdentity } from '../auth/identity.js';
import type { AuditAction } from './audit.repository.js';
import { AuditService } from './audit.service.js';

export const TrackAudit = Reflector.createDecorator<AuditAction>();

function positiveId(value: unknown) {
  const id = typeof value === 'string' ? Number(value) : value;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector, private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const action = this.reflector.get(TrackAudit, context.getHandler());
    if (!action) return next.handle();
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response<unknown, {
      user?: UserIdentity;
      auditActor?: Pick<UserIdentity, 'id' | 'email'>;
    }>>();

    return defer(async () => {
      const cookies = response.getHeader('Set-Cookie');
      try {
        return await this.audit.atomic(async () => {
          const result: { id?: number } | undefined = await lastValueFrom(next.handle());
          const actor = response.locals.auditActor ?? response.locals.user;
          if (!actor) throw new Error('Audit actor is missing');
          // Copy only known permission names, never request bodies, headers, or credentials.
          const permissions: unknown = request.body?.permissions;
          await this.audit.record({
            action,
            actorId: actor.id,
            actorEmail: actor.email,
            targetId: positiveId(request.params.id) ?? positiveId(result?.id),
            permissions: (action === 'user.create' || action === 'user.permissions') && Array.isArray(permissions)
              ? PERMISSIONS.filter((permission) => permissions.includes(permission))
              : null,
          });
          return result;
        });
      } catch (error) {
        if (cookies !== undefined) response.setHeader('Set-Cookie', cookies);
        else response.removeHeader('Set-Cookie');
        throw error;
      }
    });
  }
}
