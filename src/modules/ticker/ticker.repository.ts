import type { SettingsInput, TickerInput } from './ticker.dto.js';

export const TICKER_REPOSITORY = Symbol('TickerRepository');
export type Settings = Required<SettingsInput> & {
  tickerNewsIds: number[] | null;
  tickerShowNow?: boolean;
  tickerImmediateIds?: number[];
};

export interface TickerRepository {
  settings(screen?: string, lock?: boolean): Promise<Settings>;
  saveSettings(input: SettingsInput, screen?: string): Promise<void>;
  saveTicker(input: TickerInput, screen?: string): Promise<void>;
}
