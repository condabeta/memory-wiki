import type { Pool, PoolClient } from 'pg';
import type {
  TranscriptRepository,
  JobQueue,
  NewTranscript,
  ClaimedJob,
} from './types';
import type { Transcript, TranscriptStatus } from '../domain/transcript';
import type { Job } from '../domain/job';
import { backoffSeconds } from '../domain/job';
import { config } from '../config';
import { logger } from '../lib/logger';

/* eslint-disable @typescript-eslint/no-explicit-any */

function mapTranscript(row: any): Transcript {
  return {
    id: row.id,
    title: row.title,
    messages: row.messages,
    metadata: row.metadata ?? {},
    status: row.status,
    memoryPaths: row.memory_paths ?? [],
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapJob(row: any): Job {
  return {
    id: row.id,
    transcriptId: row.transcript_id,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    runAfter: row.run_after,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class PgTranscriptRepository implements TranscriptRepository {
  constructor(private readonly pool: Pool) {}

  async createWithJob(input: NewTranscript): Promise<Transcript> {
    return withTransaction(this.pool, async (client) => {
      const res = await client.query(
        `INSERT INTO transcripts (title, messages, metadata)
         VALUES ($1, $2::jsonb, $3::jsonb)
         RETURNING *`,
        [input.title, JSON.stringify(input.messages), JSON.stringify(input.metadata)],
      );
      const transcript = mapTranscript(res.rows[0]);
      await client.query(
        `INSERT INTO jobs (transcript_id, max_attempts) VALUES ($1, $2)`,
        [transcript.id, config.worker.maxAttempts],
      );
      return transcript;
    });
  }

  async get(id: string): Promise<Transcript | null> {
    const res = await this.pool.query(`SELECT * FROM transcripts WHERE id = $1`, [id]);
    return res.rows[0] ? mapTranscript(res.rows[0]) : null;
  }

  async updateStatus(
    id: string,
    status: TranscriptStatus,
    fields: { memoryPaths?: string[]; error?: string | null } = {},
  ): Promise<void> {
    await this.pool.query(
      `UPDATE transcripts
       SET status = $2,
           memory_paths = COALESCE($3, memory_paths),
           error = $4,
           updated_at = now()
       WHERE id = $1`,
      [id, status, fields.memoryPaths ?? null, fields.error ?? null],
    );
  }
}

export class PgJobQueue implements JobQueue {
  constructor(private readonly pool: Pool) {}

  async claimNext(): Promise<ClaimedJob | null> {
    return withTransaction(this.pool, async (client) => {
      // Atomically pick one runnable job, skipping rows locked by other workers.
      const res = await client.query(
        `UPDATE jobs
         SET status = 'processing', attempts = attempts + 1, updated_at = now()
         WHERE id = (
           SELECT id FROM jobs
           WHERE status IN ('pending', 'processing')
             AND run_after <= now()
           ORDER BY run_after
           FOR UPDATE SKIP LOCKED
           LIMIT 1
         )
         RETURNING *`,
      );
      if (!res.rows[0]) return null;
      const job = mapJob(res.rows[0]);

      const t = await client.query(`SELECT * FROM transcripts WHERE id = $1`, [job.transcriptId]);
      await client.query(
        `UPDATE transcripts SET status = 'processing', updated_at = now() WHERE id = $1`,
        [job.transcriptId],
      );
      return { job, transcript: mapTranscript(t.rows[0]) };
    });
  }

  async complete(jobId: string, memoryPaths: string[]): Promise<void> {
    await withTransaction(this.pool, async (client) => {
      const res = await client.query(
        `UPDATE jobs SET status = 'completed', last_error = NULL, updated_at = now()
         WHERE id = $1 RETURNING transcript_id`,
        [jobId],
      );
      const transcriptId = res.rows[0]?.transcript_id;
      if (transcriptId) {
        await client.query(
          `UPDATE transcripts
           SET status = 'completed', memory_paths = $2, error = NULL, updated_at = now()
           WHERE id = $1`,
          [transcriptId, memoryPaths],
        );
      }
    });
  }

  async fail(jobId: string, error: string): Promise<{ retried: boolean }> {
    return withTransaction(this.pool, async (client) => {
      const res = await client.query(`SELECT * FROM jobs WHERE id = $1 FOR UPDATE`, [jobId]);
      const job = res.rows[0] ? mapJob(res.rows[0]) : null;
      if (!job) return { retried: false };

      const exhausted = job.attempts >= job.maxAttempts;
      if (exhausted) {
        await client.query(
          `UPDATE jobs SET status = 'dead', last_error = $2, updated_at = now() WHERE id = $1`,
          [jobId, error],
        );
        await client.query(
          `UPDATE transcripts SET status = 'failed', error = $2, updated_at = now() WHERE id = $1`,
          [job.transcriptId, error],
        );
        logger.error('job moved to dead-letter', { jobId, attempts: job.attempts, error });
        return { retried: false };
      }

      const delay = backoffSeconds(job.attempts);
      await client.query(
        `UPDATE jobs
         SET status = 'pending', last_error = $2, run_after = now() + ($3 || ' seconds')::interval,
             updated_at = now()
         WHERE id = $1`,
        [jobId, error, String(delay)],
      );
      logger.warn('job scheduled for retry', { jobId, attempt: job.attempts, delaySeconds: delay });
      return { retried: true };
    });
  }
}

async function withTransaction<T>(pool: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
