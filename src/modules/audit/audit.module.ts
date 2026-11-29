import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import type { Pool } from 'mysql2/promise';
import { DatabaseModule } from '../../core/database/database.module.js';
import { MYSQL_POOL } from '../../core/database/mysql.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuditController } from './audit.controller.js';
import { AuditInterceptor } from './audit.interceptor.js';
import { AUDIT_REPOSITORY } from './audit.repository.js';
import { AuditService } from './audit.service.js';
import { MysqlAuditRepository } from './mysql-audit.repository.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [AuditController],
  providers: [
    AuditService,
    { provide: AUDIT_REPOSITORY, inject: [MYSQL_POOL], useFactory: (pool: Pool) => new MysqlAuditRepository(pool) },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AuditModule {}
