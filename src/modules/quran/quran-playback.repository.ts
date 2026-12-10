import { Inject, Injectable } from '@nestjs/common';
import type { Pool, ResultSetHeader } from 'mysql2/promise';
import { MYSQL_POOL, type MysqlRow } from '../../core/database/mysql.js';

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

  async current() {
    const [rows] = await this.db.execute<MysqlRow<QuranPlayback>[]>(
      'SELECT playback_id AS id, reciter, surah, audio_url AS audioUrl, playback_controls AS controls FROM quran_playback WHERE id=1',
    );
    const row = rows[0];
    if (!row) return null;
    // MySQL and MariaDB drivers can return JSON columns in different formats.
    return { ...row, controls: typeof row.controls === 'string' ? JSON.parse(row.controls) as QuranControls : row.controls };
  }

  async save(playback: QuranPlayback) {
    const fields = [playback.id, playback.reciter, playback.surah, playback.audioUrl, JSON.stringify(playback.controls)];
    await this.db.execute(
      'INSERT INTO quran_playback (id, playback_id, reciter, surah, audio_url, playback_controls) VALUES (1, ?, ?, ?, ?, ?) ' +
      'ON DUPLICATE KEY UPDATE playback_id=?, reciter=?, surah=?, audio_url=?, playback_controls=?',
      [...fields, ...fields],
    );
  }

  async control(id: string, controls: QuranControls) {
    const [result] = await this.db.execute<ResultSetHeader>(
      'UPDATE quran_playback SET playback_controls=? WHERE id=1 AND playback_id=?',
      [JSON.stringify(controls), id],
    );
    return result.affectedRows > 0;
  }

  async stop(id: string) {
    await this.db.execute('DELETE FROM quran_playback WHERE id=1 AND playback_id=?', [id]);
  }
}
