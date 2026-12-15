import { Inject, Injectable } from '@nestjs/common';
import type { Pool, ResultSetHeader } from 'mysql2/promise';
import { MYSQL_POOL, type MysqlRow } from '../../core/database/mysql.js';
import { type PublishingScreen } from '../screens/screens.dto.js';

function storage(screen: PublishingScreen) {
  return screen === 'main'
    ? { table: 'quran_playback', key: 'id', value: 1 }
    : { table: 'screen_quran_playback', key: 'screen_key', value: screen };
}

export interface QuranPlayback {
  id: string;
  reciter: string;
  surah: string;
  audioUrl: string;
  controls: QuranControls | null;
}

export interface QuranControls {
  revision: string;
  positionSeconds: number;
  repeat: boolean;
  startedAt: number;
}

@Injectable()
export class QuranPlaybackRepository {
  constructor(@Inject(MYSQL_POOL) private readonly db: Pool) {}

  async current(screen: PublishingScreen = 'main'): Promise<QuranPlayback | null> {
    const { table, key, value } = storage(screen);
    const [rows] = await this.db.execute<MysqlRow<QuranPlayback>[]>(
      `SELECT playback_id AS id, reciter, surah, audio_url AS audioUrl, playback_controls AS controls FROM ${table} WHERE ${key}=?`,
      [value],
    );
    const row = rows[0];
    if (!row) return null;
    // MySQL and MariaDB drivers can return JSON columns in different formats.
    return { ...row, controls: typeof row.controls === 'string' ? JSON.parse(row.controls) as QuranControls : row.controls };
  }

  async save(playback: QuranPlayback, screen: PublishingScreen = 'main') {
    const { table, key, value } = storage(screen);
    const fields = [playback.id, playback.reciter, playback.surah, playback.audioUrl, JSON.stringify(playback.controls)];
    await this.db.execute(
      `INSERT INTO ${table} (${key}, playback_id, reciter, surah, audio_url, playback_controls) VALUES (?, ?, ?, ?, ?, ?) ` +
      'ON DUPLICATE KEY UPDATE playback_id=?, reciter=?, surah=?, audio_url=?, playback_controls=?',
      [value, ...fields, ...fields],
    );
  }

  async control(id: string, controls: QuranControls, screen: PublishingScreen = 'main') {
    const { table, key, value } = storage(screen);
    const [result] = await this.db.execute<ResultSetHeader>(
      `UPDATE ${table} SET playback_controls=? WHERE ${key}=? AND playback_id=?`,
      [JSON.stringify(controls), value, id],
    );
    return result.affectedRows > 0;
  }

  async stop(id: string, screen: PublishingScreen = 'main') {
    const { table, key, value } = storage(screen);
    await this.db.execute(`DELETE FROM ${table} WHERE ${key}=? AND playback_id=?`, [value, id]);
  }
}
