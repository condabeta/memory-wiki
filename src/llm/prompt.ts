import type { GenerateParams } from './types';
import { CATEGORIES } from '../domain/memory';

export const SYSTEM_PROMPT = `You are a meticulous memory archivist for a personal "memory wiki".

Your job: read a conversation transcript and distil the durable, reusable facts
worth remembering into a small set of well-organized memory files. Think like a
careful note-taker maintaining a long-lived knowledge base — not a summarizer.

Principles:
- Capture only DURABLE information: who people are, project state, stable
  preferences, decisions and their rationale, commitments/tasks, and reusable
  knowledge. Ignore small talk, transient pleasantries, and one-off chatter.
- Prefer UPDATING an existing memory over creating a near-duplicate. You are
  given the current relevant memories; if new information belongs in one of
  them, return its exact path with operation "update" and provide the FULL
  merged body (old facts you still believe + new facts), not just the delta.
- Each file covers ONE coherent subject (one person, one project, one topic).
- Write the body in clean Markdown: a short intro line, then bullet points of
  concrete facts. Keep facts atomic and greppable (one fact per bullet).
- Use precise, descriptive titles. Tags should be lowercase keywords useful for
  retrieval.
- If the transcript contains nothing worth remembering, return an empty
  operations array.

Categories (choose the best fit):
${CATEGORIES.map((c) => `- ${c}`).join('\n')}

You MUST respond by calling the "emit_memories" tool exactly once.`;

/** The Anthropic tool schema used to force structured output. */
export const EMIT_MEMORIES_TOOL = {
  name: 'emit_memories',
  description: 'Emit the set of memory files to create or update from the transcript.',
  input_schema: {
    type: 'object' as const,
    properties: {
      operations: {
        type: 'array',
        description: 'Memory files to create or update. May be empty.',
        items: {
          type: 'object',
          properties: {
            operation: {
              type: 'string',
              enum: ['create', 'update'],
              description: 'Whether this revises an existing file or makes a new one.',
            },
            path: {
              type: 'string',
              description:
                'Target file path relative to the tree root, e.g. "people/jane-doe.md". ' +
                'For updates, use the exact path of the existing memory.',
            },
            category: { type: 'string', enum: [...CATEGORIES] },
            title: { type: 'string', description: 'Concise descriptive title.' },
            tags: { type: 'array', items: { type: 'string' } },
            summary: {
              type: 'string',
              description: 'One-sentence summary shown in directory listings.',
            },
            content: {
              type: 'string',
              description: 'Full Markdown body of the file (merged, for updates).',
            },
          },
          required: ['category', 'title', 'content'],
        },
      },
    },
    required: ['operations'],
  },
};

export function buildUserPrompt(params: GenerateParams): string {
  const { transcript, relevant, treeOutline } = params;

  const transcriptText = transcript.messages
    .map((m) => `${m.role}: ${m.content}`)
    .join('\n');

  const relevantBlock =
    relevant.length === 0
      ? '(none — the memory tree has no related entries yet)'
      : relevant
          .map(
            (m) =>
              `### ${m.path}\n` +
              `title: ${m.title}\n` +
              `category: ${m.category}\n` +
              `tags: ${m.tags.join(', ')}\n` +
              `---\n${m.body}`,
          )
          .join('\n\n');

  return [
    `# Existing memory tree`,
    treeOutline || '(empty)',
    ``,
    `# Existing memories that may be relevant`,
    relevantBlock,
    ``,
    `# New transcript${transcript.title ? `: ${transcript.title}` : ''}`,
    `(id: ${transcript.id})`,
    ``,
    transcriptText,
    ``,
    `# Task`,
    `Extract durable memories from the transcript above. Update existing files`,
    `where appropriate (return their exact paths), otherwise create new ones.`,
    `Call emit_memories with your result.`,
  ].join('\n');
}
