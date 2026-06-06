import matter from 'gray-matter';
import { z } from 'zod';

/**
 * The memory file tree.
 *
 * Layout in object storage (bucket root):
 *
 *   tree/<category>/<slug>.md
 *
 * Each file is Markdown with a YAML frontmatter header describing the memory,
 * followed by a human-readable body. Categories are a small, controlled
 * vocabulary so the tree stays navigable and `ls` is meaningful.
 *
 *   tree/
 *     people/        facts about individuals (colleagues, contacts)
 *     projects/      ongoing work, goals, status
 *     preferences/   how the user likes things done
 *     decisions/     choices made and their rationale
 *     tasks/         action items / todos surfaced in conversation
 *     knowledge/     reusable domain facts and references
 *     misc/          anything that doesn't fit the above
 */
export const CATEGORIES = [
  'people',
  'projects',
  'preferences',
  'decisions',
  'tasks',
  'knowledge',
  'misc',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Prefix under which every memory file lives. */
export const TREE_PREFIX = 'tree/';

/**
 * YAML auto-parses ISO-8601 scalars into JS `Date`s on load, so timestamps may
 * come back as either a string or a Date — coerce both to an ISO string.
 */
const IsoTimestamp = z
  .union([z.string(), z.date()])
  .transform((v) => (v instanceof Date ? v.toISOString() : v));

export const FrontmatterSchema = z.object({
  title: z.string().min(1),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string()).default([]),
  summary: z.string().default(''),
  created_at: IsoTimestamp,
  updated_at: IsoTimestamp,
  /** Provenance: which transcripts contributed to this memory. */
  source_transcript_ids: z.array(z.string()).default([]),
  /** Monotonic version, bumped on every write. */
  version: z.number().int().nonnegative().default(1),
});

export type Frontmatter = z.infer<typeof FrontmatterSchema>;

export interface Memory {
  /** Logical path relative to the tree root, e.g. "people/jane-doe.md". */
  path: string;
  frontmatter: Frontmatter;
  body: string;
}

/** Convert a logical memory path into a full object-storage key. */
export function pathToKey(path: string): string {
  return TREE_PREFIX + normalizePath(path);
}

/** Convert a full object-storage key back into a logical memory path. */
export function keyToPath(key: string): string {
  return key.startsWith(TREE_PREFIX) ? key.slice(TREE_PREFIX.length) : key;
}

/** Strip leading/duplicate slashes; logical paths never start with "/". */
export function normalizePath(path: string): string {
  return path.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
}

/** Turn an arbitrary title into a filesystem-safe slug. */
export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 80) || 'untitled'
  );
}

/** Build a canonical path for a memory from its category + title. */
export function buildPath(category: Category, title: string): string {
  return `${category}/${slugify(title)}.md`;
}

/** Serialize a memory into the on-disk Markdown-with-frontmatter format. */
export function serializeMemory(frontmatter: Frontmatter, body: string): string {
  // gray-matter stringifies the frontmatter as YAML and prepends it.
  return matter.stringify(`\n${body.trim()}\n`, frontmatter);
}

/** Parse on-disk content back into a structured memory. Throws on bad data. */
export function parseMemory(path: string, raw: string): Memory {
  const parsed = matter(raw);
  const frontmatter = FrontmatterSchema.parse(parsed.data);
  return { path: normalizePath(path), frontmatter, body: parsed.content.trim() };
}
