import { InMemoryStorage } from '../../src/storage/memoryStorage';
import { MemoryStore } from '../../src/services/memoryStore';
import { MemoryGenerator } from '../../src/services/memoryGenerator';
import { MockProvider } from '../../src/llm/mockProvider';

describe('MemoryGenerator', () => {
  let store: MemoryStore;
  let generator: MemoryGenerator;

  beforeEach(() => {
    store = new MemoryStore(new InMemoryStorage());
    generator = new MemoryGenerator(store, new MockProvider());
  });

  it('writes memory files from a transcript and records provenance', async () => {
    const { writtenPaths } = await generator.processTranscript({
      id: 't1',
      title: 'Apollo planning',
      messages: [
        { role: 'user', content: 'The Apollo project launch deadline is March 15.' },
        { role: 'user', content: 'We decided to use Postgres for storage.' },
      ],
    });

    expect(writtenPaths.length).toBeGreaterThan(0);
    const mem = await store.cat(writtenPaths[0]);
    expect(mem.frontmatter.source_transcript_ids).toContain('t1');
    expect(mem.frontmatter.version).toBe(1);
    expect(mem.frontmatter.created_at).toBe(mem.frontmatter.updated_at);
  });

  it('updates an existing memory on a follow-up transcript (merge + version bump)', async () => {
    const first = await generator.processTranscript({
      id: 't1',
      title: 'Apollo planning',
      messages: [{ role: 'user', content: 'The Apollo project launch deadline is March 15.' }],
    });
    const path = first.writtenPaths[0];

    const second = await generator.processTranscript({
      id: 't2',
      title: 'Apollo planning',
      messages: [{ role: 'user', content: 'The Apollo project budget was approved by finance.' }],
    });

    expect(second.writtenPaths).toContain(path);
    const mem = await store.cat(path);
    expect(mem.frontmatter.version).toBe(2);
    expect(mem.frontmatter.source_transcript_ids).toEqual(expect.arrayContaining(['t1', 't2']));
    // Old and new facts both present after merge.
    expect(mem.body).toContain('launch deadline');
    expect(mem.body).toContain('budget was approved');
  });

  it('produces no writes for an empty/filler transcript', async () => {
    const { writtenPaths } = await generator.processTranscript({
      id: 't3',
      messages: [{ role: 'user', content: 'hi there, thanks!' }],
    });
    expect(writtenPaths).toHaveLength(0);
  });
});
