import type { MemoryStore } from './memoryStore';
import type { MemoryProvider, ExistingMemoryContext, TranscriptInput } from '../llm/types';
import {
  type Frontmatter,
  type Memory,
  buildPath,
  normalizePath,
  FrontmatterSchema,
} from '../domain/memory';
import { logger } from '../lib/logger';

export interface GenerationOutcome {
  writtenPaths: string[];
}

/**
 * Turns a transcript into memory-file writes:
 *   1. retrieve existing memories relevant to the transcript (for merge/update)
 *   2. ask the provider for a set of memory operations
 *   3. apply each operation, managing frontmatter + provenance deterministically
 *
 * Frontmatter (timestamps, version, source ids) is owned by this layer, never
 * the LLM — so re-processing the same transcript is convergent and provenance
 * is always accurate.
 */
export class MemoryGenerator {
  constructor(
    private readonly store: MemoryStore,
    private readonly provider: MemoryProvider,
  ) {}

  async processTranscript(transcript: TranscriptInput): Promise<GenerationOutcome> {
    const all = await this.store.listAllMemories();
    const relevant = selectRelevant(transcript, all);
    const treeOutline = buildOutline(all);

    logger.info('generating memories', {
      transcriptId: transcript.id,
      provider: this.provider.name,
      existingMemories: all.length,
      relevant: relevant.length,
    });

    const result = await this.provider.generate({ transcript, relevant, treeOutline });

    const writtenPaths: string[] = [];
    for (const op of result.operations) {
      const path = normalizePath(op.path && op.path.trim() ? op.path : buildPath(op.category, op.title));
      const existing = await this.store.read(path);
      const now = new Date().toISOString();

      const frontmatter: Frontmatter = FrontmatterSchema.parse({
        title: op.title,
        category: op.category,
        tags: dedupe(op.tags),
        summary: op.summary,
        created_at: existing?.frontmatter.created_at ?? now,
        updated_at: now,
        source_transcript_ids: dedupe([
          ...(existing?.frontmatter.source_transcript_ids ?? []),
          transcript.id,
        ]),
        version: (existing?.frontmatter.version ?? 0) + 1,
      });

      await this.store.write(path, frontmatter, op.content);
      writtenPaths.push(path);
      logger.info('wrote memory', {
        path,
        operation: existing ? 'update' : 'create',
        version: frontmatter.version,
      });
    }

    return { writtenPaths };
  }
}

/**
 * Cheap keyword-overlap retrieval: rank existing memories by how many distinct
 * transcript keywords they mention, and return the top matches as context.
 * Good enough to surface the right files to update without a vector store.
 */
function selectRelevant(
  transcript: TranscriptInput,
  all: Memory[],
  limit = 8,
): ExistingMemoryContext[] {
  const keywords = keywordSet(
    `${transcript.title ?? ''} ${transcript.messages.map((m) => m.content).join(' ')}`,
  );

  const scored = all.map((m) => {
    const text = `${m.frontmatter.title} ${m.frontmatter.tags.join(' ')} ${m.body}`.toLowerCase();
    let score = 0;
    for (const k of keywords) if (text.includes(k)) score++;
    return { m, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ m }) => ({
      path: m.path,
      title: m.frontmatter.title,
      category: m.frontmatter.category,
      tags: m.frontmatter.tags,
      summary: m.frontmatter.summary,
      body: m.body,
    }));
}

function buildOutline(all: Memory[]): string {
  if (all.length === 0) return '';
  const byDir = new Map<string, string[]>();
  for (const m of all) {
    const dir = m.path.includes('/') ? m.path.slice(0, m.path.lastIndexOf('/')) : '.';
    const line = `  ${m.path} — ${m.frontmatter.title}`;
    byDir.set(dir, [...(byDir.get(dir) ?? []), line]);
  }
  return [...byDir.entries()]
    .sort()
    .map(([dir, lines]) => `${dir}/\n${lines.sort().join('\n')}`)
    .join('\n');
}

const STOP = new Set(
  'the a an and or but to of in on for with i you we they it is are was were be have has my your our this that will would can could should about have just like get got'.split(
    ' ',
  ),
);

function keywordSet(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? []) {
    if (!STOP.has(w)) out.add(w);
  }
  return out;
}

function dedupe(arr: string[]): string[] {
  return [...new Set(arr.map((s) => s.trim()).filter(Boolean))];
}
