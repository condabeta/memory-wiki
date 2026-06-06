import { Pool } from 'pg';
import { config } from '../config';

/** Shared connection pool. Lazily created so unit tests need no database. */
let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({ connectionString: config.databaseUrl, max: 10 });
    pool.on('error', (err) => {
      // Background idle-client errors should not crash the process.
      // eslint-disable-next-line no-console
      console.error(JSON.stringify({ level: 'error', msg: 'pg pool error', err: err.message }));
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
