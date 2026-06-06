import { randomUUID } from 'node:crypto';
import type {
  TranscriptRepository,
  JobQueue,
  NewTranscript,
  ClaimedJob,
} from './types';
import type { Transcript, TranscriptStatus } from '../domain/transcript';
import { type Job, backoffSeconds } from '../domain/job';
import { config } from '../config';

/**
 * In-memory implementation of both the transcript repository and the job queue,
 * sharing one store. Used by unit and e2e tests so the full ingest → process →
 * query flow runs with zero external dependencies.
 */
export class InMemoryRepositories implements TranscriptRepository, JobQueue {
  private readonly transcripts = new Map<string, Transcript>();
  private readonly jobs = new Map<string, Job>();

  async createWithJob(input: NewTranscript): Promise<Transcript> {
    const now = new Date();
    const id = randomUUID();
    const transcript: Transcript = {
      id,
      title: input.title,
      messages: input.messages,
      metadata: input.metadata,
      status: 'pending',
      memoryPaths: [],
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.transcripts.set(id, transcript);

    const job: Job = {
      id: randomUUID(),
      transcriptId: id,
      status: 'pending',
      attempts: 0,
      maxAttempts: config.worker.maxAttempts,
      runAfter: now,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(job.id, job);
    return { ...transcript };
  }

  async get(id: string): Promise<Transcript | null> {
    const t = this.transcripts.get(id);
    return t ? { ...t } : null;
  }

  async updateStatus(
    id: string,
    status: TranscriptStatus,
    fields: { memoryPaths?: string[]; error?: string | null } = {},
  ): Promise<void> {
    const t = this.transcripts.get(id);
    if (!t) return;
    t.status = status;
    if (fields.memoryPaths !== undefined) t.memoryPaths = fields.memoryPaths;
    if (fields.error !== undefined) t.error = fields.error;
    t.updatedAt = new Date();
  }

  async claimNext(): Promise<ClaimedJob | null> {
    const now = Date.now();
    const candidate = [...this.jobs.values()]
      .filter((j) => (j.status === 'pending' || j.status === 'processing') && j.runAfter.getTime() <= now)
      .sort((a, b) => a.runAfter.getTime() - b.runAfter.getTime())[0];
    if (!candidate) return null;

    candidate.status = 'processing';
    candidate.attempts += 1;
    candidate.updatedAt = new Date();
    const transcript = this.transcripts.get(candidate.transcriptId)!;
    transcript.status = 'processing';
    return { job: { ...candidate }, transcript: { ...transcript } };
  }

  async complete(jobId: string, memoryPaths: string[]): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) return;
    job.status = 'completed';
    job.lastError = null;
    await this.updateStatus(job.transcriptId, 'completed', { memoryPaths, error: null });
  }

  async fail(jobId: string, error: string): Promise<{ retried: boolean }> {
    const job = this.jobs.get(jobId);
    if (!job) return { retried: false };

    if (job.attempts >= job.maxAttempts) {
      job.status = 'dead';
      job.lastError = error;
      await this.updateStatus(job.transcriptId, 'failed', { error });
      return { retried: false };
    }
    job.status = 'pending';
    job.lastError = error;
    job.runAfter = new Date(Date.now() + backoffSeconds(job.attempts) * 1000);
    return { retried: true };
  }
}
