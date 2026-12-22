import { z } from 'zod';
import { selectedId, slideSeconds } from '../../common/input-fields.js';

export const maxTickerTextLength = 1500;
export const maxTickerHeadlines = 100;
const headlineIds = z.array(selectedId).max(maxTickerHeadlines)
  .refine(values => new Set(values).size === values.length);

const tickerConfiguration = z.object({
  text: z.string().trim().max(maxTickerTextLength),
  newsIds: headlineIds.refine(ids => ids.length > 0).nullable(),
  showNow: z.boolean().optional(),
  immediateIds: headlineIds.optional(),
}).refine(config => config.immediateIds?.every(id => config.newsIds?.includes(id)) ?? true, {
  path: ['immediateIds'],
});
export const tickerInput = tickerConfiguration.safeExtend({ expected: tickerConfiguration.optional() });
export const tickerCustomInput = z.object({
  text: z.string().trim().min(1).max(maxTickerTextLength).regex(/^[^\r\n]+$/u),
  priority: z.number().int().min(1).max(5),
});
export const tickerHeadlinesInput = z.object({
  add: headlineIds,
  remove: z.array(selectedId).max(maxTickerHeadlines * 2),
  showNow: z.boolean(),
}).refine(input => input.add.every(id => !input.remove.includes(id)));
export const settingsInput = z.object({
  ticker: z.string().trim().min(1).max(1500).optional(),
  slideSeconds,
});
export type TickerInput = z.infer<typeof tickerInput>;
export type TickerConfiguration = z.infer<typeof tickerConfiguration>;
export type TickerCustomInput = z.infer<typeof tickerCustomInput>;
export type TickerHeadlinesInput = z.infer<typeof tickerHeadlinesInput>;
export type SettingsInput = z.infer<typeof settingsInput>;
