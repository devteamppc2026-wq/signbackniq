import { mysqlExecutor } from '../../core/database/mysql-transaction.js';
import type { Pool } from 'mysql2/promise';
import type { MysqlRow } from '../../core/database/mysql.js';
import type { SettingsInput, TickerInput } from './ticker.dto.js';
import type { Settings, TickerRepository } from './ticker.repository.js';

type StoredHeadlines = number[] | { ids: number[]; showNow: true } | { ids: number[]; immediateIds: number[] };
type SettingsRow = Pick<Settings, 'ticker' | 'slideSeconds'> & {
  headlineSelection: StoredHeadlines | string | null;
};

function settingsStorage(screen: string) {
  return screen === 'main'
    ? { table: 'display_settings', key: 'id', value: 1 }
    : { table: 'screen_display_settings', key: 'screen_key', value: screen };
}

export class MysqlTickerRepository implements TickerRepository {
  constructor(private readonly db: Pool) {}

  async settings(screen = 'main', lock = false): Promise<Settings> {
    const { table, key, value } = settingsStorage(screen);
    const [rows] = await mysqlExecutor(this.db).execute<MysqlRow<SettingsRow>[]>(
      `SELECT ticker,slide_seconds AS slideSeconds,ticker_news_ids AS headlineSelection FROM ${table} WHERE ${key}=?${lock ? ' FOR UPDATE' : ''}`,
      [value],
    );
    if (!rows[0]) throw new Error('Display settings are missing');
    const { ticker, slideSeconds, headlineSelection } = rows[0];
    const selection: StoredHeadlines | null = typeof headlineSelection === 'string'
      ? JSON.parse(headlineSelection)
      : headlineSelection;
    if (!selection || Array.isArray(selection)) return { ticker, slideSeconds, tickerNewsIds: selection };
    return { ticker, slideSeconds, tickerNewsIds: selection.ids, ...('showNow' in selection
      ? { tickerShowNow: selection.showNow }
      : { tickerImmediateIds: selection.immediateIds }) };
  }

  async saveSettings(input: SettingsInput, screen = 'main') {
    const { table, key, value } = settingsStorage(screen);
    if (input.ticker === undefined) {
      await mysqlExecutor(this.db).execute(`UPDATE ${table} SET slide_seconds=? WHERE ${key}=?`, [
        input.slideSeconds,
        value,
      ]);
      return;
    }
    await mysqlExecutor(this.db).execute(
      `UPDATE ${table} SET ticker=?,slide_seconds=? WHERE ${key}=?`,
      [input.ticker, input.slideSeconds, value],
    );
  }

  async saveTicker(input: TickerInput, screen = 'main') {
    const { table, key, value } = settingsStorage(screen);
    const { newsIds, showNow, immediateIds } = input;
    let selection: StoredHeadlines | null = newsIds;
    if (newsIds && showNow) selection = { ids: newsIds, showNow: true };
    else if (newsIds && immediateIds?.length) selection = { ids: newsIds, immediateIds };
    await mysqlExecutor(this.db).execute(`UPDATE ${table} SET ticker=?,ticker_news_ids=? WHERE ${key}=?`, [
      input.text,
      selection && JSON.stringify(selection),
      value,
    ]);
  }
}
