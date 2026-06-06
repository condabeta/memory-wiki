import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getPool, closePool } from './pool';
import { logger } from '../lib/logger';

/** Advisory lock key so concurrent migrate runs serialize instead of racing. */
const MIGRATION_LOCK = 873_421;

export async function migrate(): Promise<void> {
  const pool = getPool();
  const sql = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    await client.query(sql);
    logger.info('migrations applied');
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]).catch(() => undefined);
    client.release();
  }
}

// Run directly: `npm run migrate`
if (require.main === module) {
  migrate()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('migration failed', { err: (err as Error).message });
      process.exit(1);
    });
}
