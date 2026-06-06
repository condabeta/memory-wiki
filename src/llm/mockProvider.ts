import {
  type MemoryProvider,
  type GenerateParams,
  type GenerateResult,
  type MemoryOperation,
} from './types';
import { type Category, buildPath } from '../domain/memory';

/**
 * Deterministic, offline memory generator.
 *
 * Lets the entire system run and be tested end-to-end with no API key. It uses
 * simple heuristics to bucket content into categories and emit greppable
 * bullet-point memories. It is intentionally NOT clever — the real intelligence
 * lives in {@link AnthropicProvider}; this exists for local dev and tests.
 */
export class MockProvider implements MemoryProvider {
  readonly name = 'mock';

  async generate(params: GenerateParams): Promise<GenerateResult> {
    const { transcript, relevant } = params;
    const ops: MemoryOperation[] = [];

    const facts = extractFacts(transcript.messages.map((m) => m.content).join('\n'));
    if (facts.length === 0) return { operations: [] };

    const category = detectCategory(transcript, facts);
    const title =
      transcript.title?.trim() ||
      capitalize(facts[0].replace(/[.?!]+$/, '').split(/\s+/).slice(0, 6).join(' ')) ||
      'Conversation notes';

    const path = buildPath(category, title);
    const tags = topKeywords(facts.join(' '), 5);

    // Demonstrate merge: if a memory already exists at this path, fold the new
    // bullets into the old body and mark the op as an update.
    const existing = relevant.find((r) => r.path === path);
    const bullets = facts.map((f) => `- ${f}`);
    let body: string;
    let operation: 'create' | 'update' = 'create';

    if (existing) {
      operation = 'update';
      const existingBullets = new Set(
        existing.body
          .split('\n')
          .filter((l) => l.startsWith('- '))
          .map((l) => l.trim()),
      );
      const merged = [...existingBullets];
      for (const b of bullets) if (!existingBullets.has(b)) merged.push(b);
      body = `${stripBullets(existing.body)}\n\n${merged.join('\n')}`.trim();
    } else {
      body = `Notes captured from conversation.\n\n${bullets.join('\n')}`;
    }

    ops.push({
      path,
      operation,
      category,
      title,
      tags,
      summary: facts[0].slice(0, 140),
      content: body,
    });

    return { operations: ops };
  }
}

const CATEGORY_HINTS: Record<Category, string[]> = {
  people: ['my name is', "i'm ", 'i am ', 'colleague', 'manager', 'teammate', 'contact'],
  projects: ['project', 'launch', 'milestone', 'deadline', 'sprint', 'roadmap', 'release'],
  preferences: ['i prefer', 'i like', 'i hate', "i don't like", 'please always', 'please never'],
  decisions: ['we decided', 'decision', 'we chose', 'agreed to', 'going with'],
  tasks: ['todo', 'need to', 'action item', 'follow up', 'remind me', 'i will', 'assign'],
  knowledge: ['how to', 'works by', 'is defined as', 'documentation', 'api', 'note that'],
  misc: [],
};

function detectCategory(t: GenerateParams['transcript'], facts: string[]): Category {
  const haystack = (t.title + ' ' + facts.join(' ')).toLowerCase();
  let best: Category = 'misc';
  let bestScore = 0;
  for (const cat of Object.keys(CATEGORY_HINTS) as Category[]) {
    const score = CATEGORY_HINTS[cat].reduce((s, h) => s + (haystack.includes(h) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = cat;
    }
  }
  return best;
}

/** Pull out sentence-ish, content-bearing lines worth keeping. */
function extractFacts(text: string): string[] {
  const sentences = text
    .replace(/\r/g, '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const facts: string[] = [];
  for (const s of sentences) {
    const cleaned = s.replace(/^(user|assistant|system)\s*:\s*/i, '').trim();
    if (cleaned.length < 8) continue; // drop greetings / filler
    if (/^(hi|hello|hey|thanks|thank you|ok|okay|sure|great)\b/i.test(cleaned)) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    facts.push(cleaned.length > 240 ? cleaned.slice(0, 237) + '…' : cleaned);
    if (facts.length >= 20) break;
  }
  return facts;
}

const STOPWORDS = new Set(
  'the a an and or but to of in on for with i you we they it is are was were be have has my your our this that will would can could should'.split(
    ' ',
  ),
);

function topKeywords(text: string, n: number): string[] {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) ?? []) {
    if (STOPWORDS.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([w]) => w);
}

function stripBullets(body: string): string {
  return body
    .split('\n')
    .filter((l) => !l.startsWith('- '))
    .join('\n')
    .trim();
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
