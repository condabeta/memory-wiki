import { getPool } from './db/pool';
import { PgTranscriptRepository, PgJobQueue } from './repositories/pg';
import type { TranscriptRepository, JobQueue } from './repositories/types';
import { S3Storage } from './storage/s3Storage';
import { MemoryStore } from './services/memoryStore';
import { MemoryGenerator } from './services/memoryGenerator';
import { createProvider } from './llm/providerFactory';

/** The set of collaborators the API and worker depend on. */
export interface Container {
  transcripts: TranscriptRepository;
  jobs: JobQueue;
  memoryStore: MemoryStore;
  generator: MemoryGenerator;
}

/** Production wiring: Postgres + S3/MinIO + configured LLM provider. */
export function buildContainer(): Container {
  const pool = getPool();
  const memoryStore = new MemoryStore(new S3Storage());
  const generator = new MemoryGenerator(memoryStore, createProvider());
  return {
    transcripts: new PgTranscriptRepository(pool),
    jobs: new PgJobQueue(pool),
    memoryStore,
    generator,
  };
}
