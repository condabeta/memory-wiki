import { getPool, closePool } from '../../src/db/pool';
import { migrate } from '../../src/db/migrate';
import { PgTranscriptRepository, PgJobQueue } from '../../src/repositories/pg';

/**
 * Integration test against a real Postgres.
 * Requires the docker-compose `postgres` service.
 * Enable with:  RUN_INTEGRATION=true npm run test:integration
 */
const RUN = process.env.RUN_INTEGRATION === 'true';
const d = RUN ? describe : describe.skip;

d('Postgres repositories (integration)', () => {
  let transcripts: PgTranscriptRepository;
  let jobs: PgJobQueue;

  beforeAll(async () => {
    await migrate();
    const pool = getPool();
    transcripts = new PgTranscriptRepository(pool);
    jobs = new PgJobQueue(pool);
  });

  afterAll(async () => {
    await closePool();
  });

  it('runs the full ingest -> claim -> complete lifecycle', async () => {
    const t = await transcripts.createWithJob({
      title: 'pg integration',
      messages: [{ role: 'user', content: 'remember this fact' }],
      metadata: { source: 'integration' },
    });
    expect(t.status).toBe('pending');

    const claimed = await jobs.claimNext();
    expect(claimed).not.toBeNull();
    expect(claimed!.transcript.id).toBe(t.id);

    await jobs.complete(claimed!.job.id, ['knowledge/some-fact.md']);
    const done = await transcripts.get(t.id);
    expect(done?.status).toBe('completed');
    expect(done?.memoryPaths).toEqual(['knowledge/some-fact.md']);
  });

  it('enforces one job per transcript (idempotent ingestion)', async () => {
    const t = await transcripts.createWithJob({
      title: 'unique-job',
      messages: [{ role: 'user', content: 'x' }],
      metadata: {},
    });
    const pool = getPool();
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM jobs WHERE transcript_id = $1', [t.id]);
    expect(rows[0].n).toBe(1);
  });
});
