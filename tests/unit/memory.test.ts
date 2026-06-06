import {
  slugify,
  buildPath,
  serializeMemory,
  parseMemory,
  normalizePath,
  pathToKey,
  keyToPath,
  FrontmatterSchema,
  type Frontmatter,
} from '../../src/domain/memory';

describe('memory domain', () => {
  describe('slugify', () => {
    it('lowercases and dasherizes', () => {
      expect(slugify('Jane Doe')).toBe('jane-doe');
    });
    it('strips punctuation and collapses separators', () => {
      expect(slugify('  Project: Apollo!!  v2 ')).toBe('project-apollo-v2');
    });
    it('falls back to "untitled" for empty input', () => {
      expect(slugify('***')).toBe('untitled');
    });
  });

  describe('paths', () => {
    it('builds <category>/<slug>.md', () => {
      expect(buildPath('people', 'Jane Doe')).toBe('people/jane-doe.md');
    });
    it('normalizes leading and duplicate slashes', () => {
      expect(normalizePath('/people//jane.md')).toBe('people/jane.md');
    });
    it('round-trips path <-> key', () => {
      const p = 'projects/apollo.md';
      expect(keyToPath(pathToKey(p))).toBe(p);
    });
  });

  describe('serialize/parse', () => {
    const fm: Frontmatter = FrontmatterSchema.parse({
      title: 'Jane Doe',
      category: 'people',
      tags: ['engineer', 'team-lead'],
      summary: 'Engineer on the platform team.',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z',
      source_transcript_ids: ['t1'],
      version: 2,
    });

    it('round-trips frontmatter and body', () => {
      const raw = serializeMemory(fm, '- Works on the platform team\n- Prefers async comms');
      const mem = parseMemory('people/jane-doe.md', raw);
      expect(mem.frontmatter).toEqual(fm);
      expect(mem.body).toContain('platform team');
      expect(mem.path).toBe('people/jane-doe.md');
    });

    it('rejects invalid category', () => {
      expect(() =>
        FrontmatterSchema.parse({
          title: 'x',
          category: 'nonsense',
          created_at: 'a',
          updated_at: 'b',
        }),
      ).toThrow();
    });
  });
});
