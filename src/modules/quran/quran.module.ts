import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../core/database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { QuranCatalog } from './quran-catalog.service.js';
import { QuranPlaybackRepository } from './quran-playback.repository.js';
import { QuranAdminController, QuranDisplayController } from './quran.controller.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [QuranAdminController, QuranDisplayController],
  providers: [QuranCatalog, QuranPlaybackRepository],
})
export class QuranModule {}
