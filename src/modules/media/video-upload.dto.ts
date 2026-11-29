import { z } from 'zod';
import type { VideoUploadTicket } from './media.storage.js';

const videoBytes = z.number().int().min(1).max(100 * 1024 * 1024);

export const prepareVideoInput = z.strictObject({ bytes: videoBytes });
export const confirmVideoInput: z.ZodType<VideoUploadTicket> = z.strictObject({
  id: z.uuid(),
  bytes: videoBytes,
  timestamp: z.number().int().positive(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
