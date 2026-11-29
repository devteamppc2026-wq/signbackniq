import { Body, Controller, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ZodValidationPipe } from '../../common/http/zod-validation.pipe.js';
import type { UserIdentity } from '../auth/identity.js';
import { SessionGuard } from '../auth/session.guard.js';
import { PermissionsGuard, RequireAnyPermission } from '../auth/permissions.guard.js';
import { MediaService } from './media.service.js';
import type { VideoUploadTicket } from './media.storage.js';
import { UploadFilePipe } from './upload-file.pipe.js';
import { confirmVideoInput, prepareVideoInput } from './video-upload.dto.js';

const imageFile = new UploadFilePipe(
  ['image/jpeg', 'image/png', 'image/webp'],
  'اختار صورة JPEG أو PNG أو WebP.',
);
const videoFile = new UploadFilePipe(
  ['video/mp4', 'video/quicktime', 'video/webm'],
  'اختار فيديو MP4 أو MOV أو WebM.',
);

@Controller('api/admin/uploads')
@UseGuards(SessionGuard, PermissionsGuard)
@RequireAnyPermission(['news.create', 'news.update'])
export class UploadController {
  constructor(private readonly media: MediaService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('image', { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } }),
  )
  photo(@UploadedFile(imageFile) buffer: Buffer) {
    return this.media.storeImage(buffer);
  }

  @Post('video')
  @UseInterceptors(
    FileInterceptor('video', { limits: { fileSize: 25 * 1024 * 1024, files: 1, fields: 0 } }),
  )
  video(@UploadedFile(videoFile) buffer: Buffer) {
    return this.media.storeVideo(buffer);
  }

  @Post('video/direct')
  prepareVideo(
    @Body(new ZodValidationPipe(prepareVideoInput)) body: { bytes: number },
    @Res({ passthrough: true }) response: Response<unknown, { user: UserIdentity }>,
  ) {
    return this.media.prepareVideoUpload(response.locals.user.id, body.bytes);
  }

  @Post('video/direct/complete')
  confirmVideo(
    @Body(new ZodValidationPipe(confirmVideoInput)) ticket: VideoUploadTicket,
    @Res({ passthrough: true }) response: Response<unknown, { user: UserIdentity }>,
  ) {
    return this.media.confirmVideoUpload(response.locals.user.id, ticket);
  }
}
