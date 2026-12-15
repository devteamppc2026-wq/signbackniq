import { mysqlExecutor } from '../../core/database/mysql-transaction.js';
import type { Pool } from 'mysql2/promise';
import type { MysqlRow } from '../../core/database/mysql.js';
import type { SettingsInput, TickerInput } from './ticker.dto.js';
import type { Settings, TickerRepository } from './ticker.repository.js';

function settingsStorage(screen: string) {
  return screen === 'main'
    ? { table: 'display_settings', key: 'id', value: 1 }
    : { table: 'screen_display_settings', key: 'screen_key', value: screen };
}

export class MysqlTickerRepository implements TickerRepository {
  constructor(private readonly db: Pool) {}

  async settings(screen = 'main') {
    const { table, key, value } = settingsStorage(screen);
    const [rows] = await this.db.execute<MysqlRow<Settings>[]>(
      `SELECT ticker,slide_seconds AS slideSeconds,ticker_news_ids AS tickerNewsIds FROM ${table} WHERE ${key}=?`,
      [value],
    );
    if (!rows[0]) throw new Error('Display settings are missing');
    return rows[0];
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
      `UPDATE ${table} SET ticker=?,slide_seconds=?,ticker_news_ids=NULL WHERE ${key}=?`,
      [input.ticker, input.slideSeconds, value],
    );
  }

  async saveTicker(input: TickerInput, screen = 'main') {
    const { table, key, value } = settingsStorage(screen);
    await mysqlExecutor(this.db).execute(`UPDATE ${table} SET ticker=?,ticker_news_ids=? WHERE ${key}=?`, [
      input.text,
      input.newsIds && JSON.stringify(input.newsIds),
      value,
    ]);
  }
}
