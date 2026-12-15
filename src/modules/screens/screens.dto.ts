import { z } from 'zod';

export const MAIN_SCREEN = 'main';
export const publishingScreen = z.enum(['main', 'reception']);
export type PublishingScreen = z.infer<typeof publishingScreen>;
export const publishingTarget = z.union([publishingScreen, z.literal('both')]);
export type PublishingTarget = z.infer<typeof publishingTarget>;
export function targetScreens(target: PublishingTarget): PublishingScreen[] {
  return target === 'both' ? ['main', 'reception'] : [target];
}
export const screenKey = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const screenInput = z.object({ key: screenKey, name: z.string().trim().min(2).max(100) });
export type ScreenInput = z.infer<typeof screenInput>;
