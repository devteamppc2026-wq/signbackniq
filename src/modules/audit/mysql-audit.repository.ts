import type { Pool } from 'mysql2/promise';
import type { MysqlRow } from '../../core/database/mysql.js';
import { mysqlExecutor, mysqlTransaction } from '../../core/database/mysql-transaction.js';
import type { AuditAction, AuditEntry, AuditEvent, AuditRepository } from './audit.repository.js';

export class MysqlAuditRepository implements AuditRepository {
  constructor(private readonly pool: Pool) {}

  atomic<T>(run: () => Promise<T>) {
    return mysqlTransaction(this.pool, run);
  }

  async append(entry: AuditEntry) {
    await mysqlExecutor(this.pool).execute(
      'INSERT INTO audit_events (action,actor_id,actor_email,target_id,permissions,occurred_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP(3))',
      [entry.action, entry.actorId, entry.actorEmail, entry.targetId,
        entry.permissions === null ? null : JSON.stringify(entry.permissions)],
    );
  }

  async list(limit: number, before?: number, action?: AuditAction) {
    const filters = [];
    const values: (number | string)[] = [];
    if (before !== undefined) {
      filters.push('id < ?');
      values.push(before);
    }
    if (action !== undefined) {
      filters.push('action = ?');
      values.push(action);
    }
    const where = filters.length ? 'WHERE ' + filters.join(' AND ') : '';
    const [rows] = await this.pool.execute<MysqlRow<AuditEvent>[]>(
      `SELECT id,action,actor_id AS actorId,actor_email AS actorEmail,target_id AS targetId,
              permissions,occurred_at AS occurredAt FROM audit_events ${where} ORDER BY id DESC LIMIT ?`,
      [...values, limit],
    );
    return rows;
  }
}
