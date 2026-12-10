import { randomUUID } from 'node:crypto';
import { Body, ConflictException, Controller, Delete, Get, HttpCode, Param, Put, Query, UseGuards } from '@nestjs/common';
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
const controls = z.object({
  positionSeconds: z.number().min(0).max(86400),
  repeat: z.boolean(),
}).strict();
const start = selection.extend({ controls: controls.optional() });

function playbackControls(input: z.infer<typeof controls> = { positionSeconds: 0, repeat: false }) {
  return { ...input, revision: randomUUID(), startedAt: Date.now() };
}

@Controller('api/admin/quran')
@UseGuards(SessionGuard, PermissionsGuard)
@RequireAnyPermission(['news.create'])
export class QuranAdminController {
  constructor(private readonly catalog: QuranCatalog, private readonly playback: QuranPlaybackRepository) {}

  @Get('catalog')
  list() {
    return this.catalog.list();
  }

  @Get('track')
  track(@Query(new ZodValidationPipe(z.object({
    reciterId: z.coerce.number().int().positive(),
    editionId: z.coerce.number().int().positive(),
    surahId: z.coerce.number().int().min(1).max(114),
  }).strict())) input: z.infer<typeof selection>) {
    return this.catalog.resolve(input.reciterId, input.editionId, input.surahId);
  }

  @Put('playback')
  async play(@Body(new ZodValidationPipe(start)) input: z.infer<typeof start>) {
    const audio = await this.catalog.resolve(input.reciterId, input.editionId, input.surahId);
    const playback = { id: randomUUID(), ...audio, controls: playbackControls(input.controls) };
    await this.playback.save(playback);
    return playback;
  }

  @Put('playback/:id')
  async control(
    @Param('id', new ZodValidationPipe(z.uuid())) id: string,
    @Body(new ZodValidationPipe(controls)) input: z.infer<typeof controls>,
  ) {
    const updated = playbackControls(input);
    if (!await this.playback.control(id, updated)) {
      throw new ConflictException('التلاوة اتغيّرت. حدّث المشغّل وحاول تاني.');
    }
    return updated;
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
