import { z } from 'zod';
import { CATEGORIES } from '../domain/memory';

/** A single message in a conversation transcript. */
export interface TranscriptMessage {
  role: string; // "user" | "assistant" | "system" | free-form speaker name
  content: string;
}

export interface TranscriptInput {
  id: string;
  title?: string;
  messages: TranscriptMessage[];
}

/**
 * A memory file the generator hands to the LLM as existing context, so it can
 * decide whether to update an existing memory or create a new one.
 */
export interface ExistingMemoryContext {
  path: string;
  title: string;
  category: string;
  tags: string[];
  summary: string;
  body: string;
}

/**
 * The instruction the LLM emits for a single memory file. `content` is the
 * FULL desired body of the file — the LLM is responsible for merging in any
 * existing content we provided, which keeps merge logic in one place (the
 * prompt) and the apply step deterministic.
 */
export const MemoryOperationSchema = z.object({
  /**
   * Path of the target file relative to the tree root. Should be
   * "<category>/<slug>.md". If omitted, the generator derives it from
   * category + title.
   */
  path: z.string().optional(),
  category: z.enum(CATEGORIES),
  title: z.string().min(1),
  tags: z.array(z.string()).default([]),
  summary: z.string().default(''),
  /** Full Markdown body for the file. */
  content: z.string().min(1),
  /** Whether this targets a brand-new file or revises an existing one. */
  operation: z.enum(['create', 'update']).default('create'),
});

export type MemoryOperation = z.infer<typeof MemoryOperationSchema>;

export const GenerateResultSchema = z.object({
  operations: z.array(MemoryOperationSchema),
});

export type GenerateResult = z.infer<typeof GenerateResultSchema>;

export interface GenerateParams {
  transcript: TranscriptInput;
  /** Existing memories considered relevant to this transcript. */
  relevant: ExistingMemoryContext[];
  /** A compact listing of the whole tree, for situational awareness. */
  treeOutline: string;
}

/** Pluggable memory-generation backend. */
export interface MemoryProvider {
  readonly name: string;
  generate(params: GenerateParams): Promise<GenerateResult>;
}
