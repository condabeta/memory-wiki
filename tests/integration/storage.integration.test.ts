import { S3Storage } from '../../src/storage/s3Storage';
import { MemoryStore } from '../../src/services/memoryStore';
import { FrontmatterSchema } from '../../src/domain/memory';

/**
 * Integration test against a real S3-compatible store (MinIO).
 * Requires the docker-compose `minio` service and a created bucket.
 * Enable with:  RUN_INTEGRATION=true npm run test:integration
 */
const RUN = process.env.RUN_INTEGRATION === 'true';
const d = RUN ? describe : describe.skip;

d('S3Storage + MemoryStore (integration)', () => {
  const store = new MemoryStore(new S3Storage());
  const unique = `it-${process.pid}-${Math.floor(process.hrtime()[1])}`;

  it('writes, lists, cats and greps real objects', async () => {
    const fm = FrontmatterSchema.parse({
      title: 'Integration Subject',
      category: 'knowledge',
      tags: ['integration'],
      summary: 'created by integration test',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    });
    const path = `knowledge/${unique}.md`;

    await store.write(path, fm, '- the magic token is xyzzy-' + unique);

    const cat = await store.cat(path);
    expect(cat.frontmatter.title).toBe('Integration Subject');

    const entries = await store.ls('knowledge');
    expect(entries.some((e) => e.name === `${unique}.md`)).toBe(true);

    const matches = await store.grep('xyzzy-' + unique);
    expect(matches).toHaveLength(1);
    expect(matches[0].path).toBe(path);

    await store.delete(path);
    await expect(store.cat(path)).rejects.toMatchObject({ statusCode: 404 });
  });
});
