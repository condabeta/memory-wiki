import { InMemoryStorage } from '../../src/storage/memoryStorage';
import { MemoryStore } from '../../src/services/memoryStore';
import { FrontmatterSchema, type Frontmatter } from '../../src/domain/memory';
import { AppError } from '../../src/lib/errors';

function fm(overrides: Partial<Frontmatter> & { title: string; category: Frontmatter['category'] }): Frontmatter {
  return FrontmatterSchema.parse({
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });
}

describe('MemoryStore', () => {
  let store: MemoryStore;

  beforeEach(async () => {
    store = new MemoryStore(new InMemoryStorage());
    await store.write('people/jane-doe.md', fm({ title: 'Jane Doe', category: 'people', summary: 'Engineer' }), '- Loves TypeScript\n- Works on Apollo');
    await store.write('people/john-roe.md', fm({ title: 'John Roe', category: 'people' }), '- Designer\n- Prefers Figma');
    await store.write('projects/apollo.md', fm({ title: 'Apollo', category: 'projects' }), '- Launch deadline is March\n- Owned by Jane');
  });

  describe('ls', () => {
    it('lists top-level directories at the root', async () => {
      const entries = await store.ls('');
      const names = entries.map((e) => e.name);
      expect(entries.every((e) => e.type === 'dir')).toBe(true);
      expect(names).toEqual(expect.arrayContaining(['people', 'projects']));
    });

    it('lists files within a directory with metadata', async () => {
      const entries = await store.ls('people');
      expect(entries.map((e) => e.name)).toEqual(['jane-doe.md', 'john-roe.md']);
      const jane = entries.find((e) => e.name === 'jane-doe.md');
      expect(jane?.type).toBe('file');
      expect(jane?.title).toBe('Jane Doe');
      expect(jane?.summary).toBe('Engineer');
    });

    it('throws NotFound for a missing directory', async () => {
      await expect(store.ls('nope')).rejects.toBeInstanceOf(AppError);
    });
  });

  describe('cat', () => {
    it('returns a parsed memory', async () => {
      const mem = await store.cat('people/jane-doe.md');
      expect(mem.frontmatter.title).toBe('Jane Doe');
      expect(mem.body).toContain('Loves TypeScript');
    });

    it('throws NotFound for a missing file', async () => {
      await expect(store.cat('people/ghost.md')).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('grep', () => {
    it('finds matching lines with path + line number', async () => {
      const matches = await store.grep('deadline');
      expect(matches).toHaveLength(1);
      expect(matches[0].path).toBe('projects/apollo.md');
      expect(matches[0].line).toContain('deadline');
    });

    it('supports case-insensitive search', async () => {
      const sensitive = await store.grep('FIGMA');
      const insensitive = await store.grep('FIGMA', { ignoreCase: true });
      expect(sensitive).toHaveLength(0);
      expect(insensitive).toHaveLength(1);
    });

    it('can scope to a subdirectory', async () => {
      const matches = await store.grep('Jane', { path: 'projects' });
      expect(matches.every((m) => m.path.startsWith('projects/'))).toBe(true);
    });

    it('rejects invalid regex with a 400', async () => {
      await expect(store.grep('(')).rejects.toMatchObject({ statusCode: 400 });
    });
  });
});
