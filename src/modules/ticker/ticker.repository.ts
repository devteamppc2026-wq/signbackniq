import type { SettingsInput, TickerInput } from './ticker.dto.js';

export const TICKER_REPOSITORY = Symbol('TickerRepository');
export type Settings = Required<SettingsInput> & { tickerNewsIds: number[] | null; tickerShowNow?: boolean };

export interface TickerRepository {
  settings(screen?: string): Promise<Settings>;
  saveSettings(input: SettingsInput, screen?: string): Promise<void>;
  saveTicker(input: TickerInput, screen?: string): Promise<void>;
}
