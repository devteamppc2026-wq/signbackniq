import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { routeId } from '../../common/input-fields.js';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { AUDIT_PERMISSION } from '../auth/identity.js';
import { PermissionsGuard, RequireAnyPermission } from '../auth/permissions.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { auditActions } from './audit.repository.js';
import { AuditService } from './audit.service.js';

const auditQuery = z.strictObject({
  before: routeId.optional(),
  action: z.enum(auditActions).optional(),
});

@Controller('api/admin/audit')
@UseGuards(SessionGuard, PermissionsGuard)
@RequireAnyPermission([AUDIT_PERMISSION])
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query(new ZodValidationPipe(auditQuery)) query: z.infer<typeof auditQuery>) {
    return this.audit.page(query.before, query.action);
  }
}
