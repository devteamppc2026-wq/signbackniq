import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolConnection } from 'mysql2/promise';

const scope = new AsyncLocalStorage<{ pool: Pool; connection: PoolConnection }>();

function activeConnection(pool: Pool) {
  const transaction = scope.getStore();
  return transaction?.pool === pool ? transaction.connection : undefined;
}

export function mysqlExecutor(pool: Pool) {
  return activeConnection(pool) ?? pool;
}

export async function mysqlTransaction<T>(pool: Pool, run: (db: PoolConnection) => Promise<T>) {
  const active = activeConnection(pool);
  if (active) return run(active);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await scope.run({ pool, connection }, () => run(connection));
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      connection.destroy();
    }
    throw error;
  } finally {
    connection.release();
  }
}
