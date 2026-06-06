import type { Container } from '../../src/container';
import { InMemoryStorage } from '../../src/storage/memoryStorage';
import { InMemoryRepositories } from '../../src/repositories/memory';
import { MemoryStore } from '../../src/services/memoryStore';
import { MemoryGenerator } from '../../src/services/memoryGenerator';
import { MockProvider } from '../../src/llm/mockProvider';
import type { MemoryProvider } from '../../src/llm/types';

/** Build a fully in-memory container for unit/e2e tests (no DB, no S3, no API). */
export function buildTestContainer(provider: MemoryProvider = new MockProvider()): Container & {
  repos: InMemoryRepositories;
  store: MemoryStore;
} {
  const repos = new InMemoryRepositories();
  const store = new MemoryStore(new InMemoryStorage());
  const generator = new MemoryGenerator(store, provider);
  return {
    transcripts: repos,
    jobs: repos,
    memoryStore: store,
    generator,
    repos,
    store,
  };
}
