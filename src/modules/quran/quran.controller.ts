import { randomUUID } from 'node:crypto';
import { Body, ConflictException, Controller, Delete, Get, HttpCode, Param, Put, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import { PermissionsGuard, RequireAnyPermission } from '../auth/permissions.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { QuranCatalog } from './quran-catalog.service.js';
import { QuranPlaybackRepository } from './quran-playback.repository.js';
import { publishingScreen, publishingTarget, type PublishingScreen, type PublishingTarget } from '../screens/screens.dto.js';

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
const targetScreen = new ZodValidationPipe(publishingScreen.default('main'));
const adminTarget = new ZodValidationPipe(publishingTarget.default('main'));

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

  @Put('playlist')
  async playPlaylist(
    @Body(new ZodValidationPipe(z.object({ tracks: z.array(selection).min(1).max(114), autoplay: z.boolean() }).strict()))
    input: { tracks: z.infer<typeof selection>[]; autoplay: boolean },
    @Query('screen', adminTarget) screen: PublishingTarget,
  ) {
    const tracks = await Promise.all(input.tracks.map(track =>
      this.catalog.resolve(track.reciterId, track.editionId, track.surahId),
    ));
    const [first] = tracks;
    const playback = {
      id: randomUUID(), ...first!,
      controls: { ...playbackControls(), playlist: { tracks, autoplay: input.autoplay } },
    };
    await this.playback.save(playback, screen);
    return playback;
  }

  @Put('playback')
  async play(@Body(new ZodValidationPipe(start)) input: z.infer<typeof start>, @Query('screen', adminTarget) screen: PublishingTarget) {
    const audio = await this.catalog.resolve(input.reciterId, input.editionId, input.surahId);
    const playback = { id: randomUUID(), ...audio, controls: playbackControls(input.controls) };
    await this.playback.save(playback, screen);
    return playback;
  }

  @Put('playback/:id')
  async control(
    @Param('id', new ZodValidationPipe(z.uuid())) id: string,
    @Body(new ZodValidationPipe(controls)) input: z.infer<typeof controls>,
    @Query('screen', adminTarget) screen: PublishingTarget,
  ) {
    const updated = playbackControls(input);
    if (!await this.playback.control(id, updated, screen)) {
      throw new ConflictException('التلاوة اتغيّرت. حدّث المشغّل وحاول تاني.');
    }
    return updated;
  }

  @Delete('playback/:id')
  @HttpCode(204)
  stop(@Param('id', new ZodValidationPipe(z.uuid())) id: string, @Query('screen', adminTarget) screen: PublishingTarget) {
    return this.playback.stop(id, screen);
  }
}

@Controller('api/quran')
export class QuranDisplayController {
  constructor(private readonly playback: QuranPlaybackRepository) {}

  @Get('playback')
  async current(@Query('screen', targetScreen) screen: PublishingScreen) {
    return { screen, playback: await this.playback.current(screen) };
  }
}
