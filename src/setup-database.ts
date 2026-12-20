import { readFile } from 'node:fs/promises';
import type { RowDataPacket } from 'mysql2/promise';
import { loadConfig } from './core/config/app-config.js';
import { createMysqlPool } from './core/database/mysql.js';
import { PERMISSIONS } from './modules/auth/identity.js';
const pool = createMysqlPool(loadConfig().database);

const lock = 'union-display:schema';
const newsDestinationOnly = process.argv.includes('--news-destination-only');
const additions = [
  {
    table: 'news',
    column: 'destination',
    sql: "ALTER TABLE news ADD COLUMN destination ENUM('screens','website','both') NOT NULL DEFAULT 'screens'",
  },
  {
    table: 'news',
    column: 'screen_key',
    sql: 'ALTER TABLE news ADD COLUMN screen_key VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL, ADD CONSTRAINT news_screen_fk FOREIGN KEY (screen_key) REFERENCES display_screens(screen_key)',
  },
  {
    table: 'quran_playback',
    column: 'playback_controls',
    sql: 'ALTER TABLE quran_playback ADD COLUMN playback_controls JSON NULL',
  },
  {
    table: 'news',
    column: 'video_url',
    sql: 'ALTER TABLE news ADD COLUMN video_url VARCHAR(255) NULL',
  },
  {
    table: 'news',
    column: 'video_fullscreen',
    sql: 'ALTER TABLE news ADD COLUMN video_fullscreen TINYINT(1) NOT NULL DEFAULT 0',
  },
  {
    table: 'news',
    column: 'video_sound_enabled',
    sql: 'ALTER TABLE news ADD COLUMN video_sound_enabled TINYINT(1) NOT NULL DEFAULT 0',
  },
  {
    table: 'display_settings',
    column: 'ticker_news_ids',
    sql: 'ALTER TABLE display_settings ADD COLUMN ticker_news_ids JSON NULL',
  },
  {
    table: 'news',
    column: 'starts_at',
    sql: 'ALTER TABLE news ADD COLUMN starts_at DATETIME(3) NULL',
  },
  { table: 'news', column: 'ends_at', sql: 'ALTER TABLE news ADD COLUMN ends_at DATETIME(3) NULL' },
  {
    table: 'news',
    column: 'slide_seconds',
    sql: 'ALTER TABLE news ADD COLUMN slide_seconds SMALLINT UNSIGNED NULL',
  },
  {
    table: 'news',
    column: 'carousel_priority',
    sql: 'ALTER TABLE news ADD COLUMN carousel_priority SMALLINT UNSIGNED NOT NULL DEFAULT 0',
  },
  {
    table: 'news',
    column: 'archived_at',
    sql: 'ALTER TABLE news ADD COLUMN archived_at DATETIME(3) NULL',
  },
] as const;

async function setupDatabase() {
  const db = await pool.getConnection();
  let locked = false;
  try {
    const [result] = await db.execute<RowDataPacket[]>('SELECT GET_LOCK(?, 15) AS acquired', [
      lock,
    ]);
    locked = result[0]?.acquired === 1;
    if (!locked) throw new Error('Could not acquire schema lock');

    if (!newsDestinationOnly) {
      const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
      for (const statement of schema.split(/;\s*(?:\r?\n|$)/)) {
        if (statement.trim()) await db.query(statement);
      }
    }
    const columns = newsDestinationOnly ? additions.filter(({ column }) => column === 'destination') : additions;
    for (const { table, column, sql } of columns) {
      const [rows] = await db.execute<RowDataPacket[]>(
        'SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name=?',
        [table, column],
      );
      if (rows.length === 0) await db.query(sql);
    }
    if (newsDestinationOnly) return;

    const [screenColumns] = await db.execute<RowDataPacket[]>(
      "SELECT IS_NULLABLE AS nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='news' AND column_name='screen_key'",
    );
    if (screenColumns[0]?.nullable === 'NO') {
      await db.query('ALTER TABLE news MODIFY screen_key VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL');
    }
    // Earlier rows were assigned to Main before the dashboard offered any screen selection.
    await db.execute(
      "UPDATE news SET screen_key=NULL, updated_at=CURRENT_TIMESTAMP WHERE screen_key='main' AND UNIX_TIMESTAMP(updated_at) < ?",
      [Date.parse('2026-12-15T09:03:00Z') / 1000],
    );
    const [permissionColumns] = await db.execute<RowDataPacket[]>(
      "SELECT COLUMN_TYPE AS columnType FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='dashboard_permissions' AND column_name='permission'",
    );
    if (PERMISSIONS.some((permission) => !permissionColumns[0]?.columnType.includes(`'${permission}'`))) {
      const values = PERMISSIONS.map((permission) => db.escape(permission)).join(',');
      await db.query(`ALTER TABLE dashboard_permissions MODIFY permission ENUM(${values}) NOT NULL, ALGORITHM=INPLACE, LOCK=NONE`);
    }
    const [displayDefaults] = await db.execute<RowDataPacket[]>(
      "SELECT COLUMN_DEFAULT AS defaultSeconds FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='display_settings' AND column_name='slide_seconds'",
    );
    if (Number(displayDefaults[0]?.defaultSeconds) === 12) {
      await db.execute(
        'UPDATE display_settings SET slide_seconds=5 WHERE id=1 AND slide_seconds=12',
      );
      await db.query('ALTER TABLE display_settings ALTER COLUMN slide_seconds SET DEFAULT 5');
    }
  } finally {
    try {
      if (locked) await db.execute('SELECT RELEASE_LOCK(?)', [lock]);
    } finally {
      db.release();
    }
  }
}

try {
  await setupDatabase();
  console.log(newsDestinationOnly ? 'News destination column is ready.' : 'Union display database schema is ready.');
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;
  console.error(
    'Database setup failed.',
    code || 'Check the database configuration and schema permissions.',
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
