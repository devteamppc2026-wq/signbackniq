import { randomUUID } from 'node:crypto';
import { Body, Controller, Delete, Get, HttpCode, Param, Put, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { PermissionsGuard, RequireAnyPermission } from '../auth/permissions.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { QuranCatalog } from './quran-catalog.service.js';
import { QuranPlaybackRepository } from './quran-playback.repository.js';

const selection = z.object({
  reciterId: z.number().int().positive(),
  editionId: z.number().int().positive(),
  surahId: z.number().int().min(1).max(114),
}).strict();

@Controller('api/admin/quran')
@UseGuards(SessionGuard, PermissionsGuard)
@RequireAnyPermission(['news.create'])
export class QuranAdminController {
  constructor(private readonly catalog: QuranCatalog, private readonly playback: QuranPlaybackRepository) {}

  @Get('catalog')
  list() {
    return this.catalog.list();
  }

  @Put('playback')
  async play(@Body(new ZodValidationPipe(selection)) input: z.infer<typeof selection>) {
    const audio = await this.catalog.resolve(input.reciterId, input.editionId, input.surahId);
    const playback = { id: randomUUID(), ...audio };
    await this.playback.save(playback);
    return playback;
  }

  @Delete('playback/:id')
  @HttpCode(204)
  stop(@Param('id', new ZodValidationPipe(z.uuid())) id: string) {
    return this.playback.stop(id);
  }
}

@Controller('api/quran')
export class QuranDisplayController {
  constructor(private readonly playback: QuranPlaybackRepository) {}

  @Get('playback')
  async current() {
    return { playback: await this.playback.current() };
  }
}
