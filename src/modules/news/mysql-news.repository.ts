import { mysqlExecutor } from '../../core/database/mysql-transaction.js';
import type { Pool, ResultSetHeader } from 'mysql2/promise';
import type { MysqlRow } from '../../core/database/mysql.js';
import type { NewsInput } from './news.dto.js';
import type { News, NewsHeadline, NewsRepository, WebsiteNews } from './news.repository.js';

const published = "status='published' AND archived_at IS NULL";
const started = `${published} AND (starts_at IS NULL OR starts_at<=?)`;
const visible = `${started} AND (ends_at IS NULL OR ends_at>?)`;
const screenDestinations = "destination IN ('screens','both')";
function screenFilter(screen: string) {
  const assignment = screen === 'main' || screen === 'reception' ? '(screen_key=? OR screen_key IS NULL)' : 'screen_key=?';
  return `${screenDestinations} AND ${assignment}`;
}
// Keep existing panel videos (1) and store true full-screen videos as 2.
const videoDisplayModes = ['standard', 'panel', 'fullscreen'] as const;
const newsColumns =
  'id,title,body,source,category,status,destination,screen_key AS screenKey,image_url AS imageUrl,video_url AS videoUrl,video_fullscreen AS videoFullscreen,video_sound_enabled AS videoSoundEnabled,slide_seconds AS slideSeconds,carousel_priority AS priority,starts_at AS startsAt,ends_at AS endsAt,created_at AS publishedAt,archived_at AS archivedAt';

type NewsRow = Omit<News, 'videoFullscreen' | 'videoSoundEnabled'> & {
  videoFullscreen: number;
  videoSoundEnabled: number;
};

export class MysqlNewsRepository implements NewsRepository {
  constructor(private readonly db: Pool) {}

  async listNews(at?: Date, screenKey?: string) {
    const conditions = [at ? visible : '', screenKey ? screenFilter(screenKey) : ''].filter(Boolean);
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const [rows] = await this.db.execute<MysqlRow<NewsRow>[]>(
      `SELECT ${newsColumns} FROM news ${where} ORDER BY carousel_priority DESC,id ASC`,
      [...(at ? [at, at] : []), ...(screenKey ? [screenKey] : [])],
    );
    return rows.map((row) => ({
      ...row,
      videoFullscreen: row.videoFullscreen === 1,
      videoDisplayMode: videoDisplayModes[row.videoFullscreen] ?? 'standard',
      videoSoundEnabled: row.videoSoundEnabled === 1,
    }));
  }

  async listWebsiteNews(at: Date) {
    const [rows] = await this.db.execute<MysqlRow<WebsiteNews>[]>(
      `SELECT id,title,body,source,image_url AS imageUrl,video_url AS videoUrl,created_at AS publishedAt
       FROM news WHERE destination IN ('website','both') AND ${started} ORDER BY created_at DESC,id DESC LIMIT 100`,
      [at],
    );
    return rows;
  }

  async saveNews(input: NewsInput, id?: number) {
    const values = [
      input.title,
      input.body,
      input.source,
      input.category,
      input.status,
      input.imageUrl,
      input.videoUrl,
      input.slideSeconds,
      input.startsAt,
      input.endsAt,
    ];
    const mode = input.videoDisplayMode ?? (
      input.videoFullscreen === undefined ? undefined : input.videoFullscreen ? 'panel' : 'standard'
    );
    const displayMode = !input.videoUrl || !input.endsAt
      ? 0
      : mode === undefined ? null : videoDisplayModes.indexOf(mode);
    if (id === undefined) {
      const [result] = await mysqlExecutor(this.db).execute<ResultSetHeader>(
        'INSERT INTO news (title,body,source,category,status,image_url,video_url,slide_seconds,starts_at,ends_at,carousel_priority,video_fullscreen,video_sound_enabled,screen_key,destination) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [...values, input.priority ?? 0, displayMode ?? 0, input.videoSoundEnabled ?? false, input.screenKey ?? null, input.destination ?? 'screens'],
      );
      return result.insertId;
    }
    const sound = input.videoUrl ? input.videoSoundEnabled ?? null : false;
    const [result] = await mysqlExecutor(this.db).execute<ResultSetHeader>(
      'UPDATE news SET title=?,body=?,source=?,category=?,status=?,image_url=?,video_url=?,slide_seconds=?,starts_at=?,ends_at=?,carousel_priority=COALESCE(?,carousel_priority),video_fullscreen=COALESCE(?,video_fullscreen),video_sound_enabled=COALESCE(?,video_sound_enabled),screen_key=IF(?, ?, screen_key),destination=COALESCE(?,destination) WHERE id=?',
      [...values, input.priority ?? null, displayMode, sound, input.screenKey !== undefined, input.screenKey ?? null, input.destination ?? null, id],
    );
    return result.affectedRows ? id : null;
  }

  async archiveNews(id: number, archivedAt: Date | null) {
    const [result] = await mysqlExecutor(this.db).execute<ResultSetHeader>(
      'UPDATE news SET archived_at=? WHERE id=?',
      [archivedAt, id],
    );
    return result.affectedRows > 0;
  }

  async removeNews(id: number) {
    const [result] = await mysqlExecutor(this.db).execute<ResultSetHeader>('DELETE FROM news WHERE id=?', [id]);
    return result.affectedRows > 0;
  }

  async listHeadlines() {
    const [rows] = await this.db.execute<MysqlRow<NewsHeadline>[]>(
      `SELECT id,title,starts_at AS startsAt,ends_at AS endsAt FROM news
       WHERE ${screenDestinations} AND ${published} ORDER BY created_at DESC,id DESC`,
    );
    return rows;
  }

  async headlines(ids: number[], at?: Date) {
    if (!ids.length) return new Map<number, string>();
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await mysqlExecutor(this.db).execute<MysqlRow<Pick<NewsHeadline, 'id' | 'title'>>[]>(
      `SELECT id,title FROM news WHERE ${screenDestinations} AND ${at ? visible : published} AND id IN (${placeholders})`,
      [...(at ? [at, at] : []), ...ids],
    );
    return new Map(rows.map((row) => [row.id, row.title]));
  }
}
