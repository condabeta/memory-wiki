import request from 'supertest';
import { createApp } from '../../src/app';
import { drainQueue } from '../../src/services/worker';
import { buildTestContainer } from '../helpers/testContainer';

/**
 * End-to-end happy path with everything in-memory (no DB / S3 / network):
 * ingest a transcript over HTTP, run the worker, then exercise the unix-style
 * memory endpoints. This is the test that proves the whole flow hangs together.
 */
describe('Memory Wiki API (e2e)', () => {
  const deps = buildTestContainer();
  const app = createApp(deps);

  it('ingests a transcript, generates memories, and serves ls/cat/grep', async () => {
    // 1. POST /transcripts -> 202 + id
    const ingest = await request(app)
      .post('/transcripts')
      .send({
        title: 'Apollo kickoff',
        messages: [
          { role: 'user', content: 'The Apollo project launch deadline is March 15.' },
          { role: 'user', content: 'We decided to use Postgres for the data store.' },
        ],
      })
      .expect(202);

    const id = ingest.body.id as string;
    expect(id).toBeTruthy();
    expect(ingest.body.status).toBe('pending');

    // 2. Worker processes the queued job.
    const processed = await drainQueue(deps);
    expect(processed).toBe(1);

    // 3. GET /transcripts/:id reflects completion + memory paths.
    const got = await request(app).get(`/transcripts/${id}`).expect(200);
    expect(got.body.status).toBe('completed');
    expect(got.body.memoryPaths.length).toBeGreaterThan(0);

    // 4. ls at the root shows directories.
    const root = await request(app).get('/memories/ls').expect(200);
    expect(root.body.entries.some((e: { type: string }) => e.type === 'dir')).toBe(true);

    // 5. cat the generated file.
    const path = got.body.memoryPaths[0] as string;
    const cat = await request(app).get('/memories/cat').query({ path }).expect(200);
    expect(cat.body.frontmatter.source_transcript_ids).toContain(id);
    expect(cat.body.body).toContain('deadline');

    // 6. grep finds content across the tree.
    const grep = await request(app).get('/memories/grep').query({ pattern: 'Postgres' }).expect(200);
    expect(grep.body.count).toBeGreaterThan(0);
    expect(grep.body.matches[0]).toHaveProperty('lineNumber');

    // 7. raw cat returns Markdown with frontmatter.
    const raw = await request(app).get('/memories/cat').query({ path, raw: 'true' }).expect(200);
    expect(raw.text).toMatch(/^---/);
  });

  it('returns 400 for an invalid transcript payload', async () => {
    const res = await request(app).post('/transcripts').send({ messages: [] }).expect(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('returns 404 for an unknown transcript', async () => {
    const res = await request(app).get('/transcripts/00000000-0000-0000-0000-000000000000').expect(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('returns 404 for cat of a missing file', async () => {
    await request(app).get('/memories/cat').query({ path: 'people/nobody.md' }).expect(404);
  });

  it('returns 400 for grep with no pattern', async () => {
    await request(app).get('/memories/grep').expect(400);
  });
});
