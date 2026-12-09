import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ApiExceptionFilter } from './common/http/api-exception.filter.js';
import { ConfigModule } from './core/config/config.module.js';
import { DatabaseModule } from './core/database/database.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DisplayModule } from './modules/display/display.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { QuranModule } from './modules/quran/quran.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [ConfigModule, DatabaseModule, AuthModule, AuditModule, DisplayModule, MediaModule, UsersModule, QuranModule],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule {}
