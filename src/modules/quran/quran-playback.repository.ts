import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'mysql2/promise';
import { MYSQL_POOL, type MysqlRow } from '../../core/database/mysql.js';

export interface QuranPlayback {
  id: string;
  reciter: string;
  surah: string;
  audioUrl: string;
}

@Injectable()
export class QuranPlaybackRepository {
  constructor(@Inject(MYSQL_POOL) private readonly db: Pool) {}

  async current() {
    const [rows] = await this.db.execute<MysqlRow<QuranPlayback>[]>(
      'SELECT playback_id AS id, reciter, surah, audio_url AS audioUrl FROM quran_playback WHERE id=1',
    );
    return rows[0] ?? null;
  }

  async save(playback: QuranPlayback) {
    const fields = [playback.id, playback.reciter, playback.surah, playback.audioUrl];
    await this.db.execute(
      'INSERT INTO quran_playback (id, playback_id, reciter, surah, audio_url) VALUES (1, ?, ?, ?, ?) ' +
      'ON DUPLICATE KEY UPDATE playback_id=?, reciter=?, surah=?, audio_url=?',
      [...fields, ...fields],
    );
  }

  async stop(id: string) {
    await this.db.execute('DELETE FROM quran_playback WHERE id=1 AND playback_id=?', [id]);
  }
}
