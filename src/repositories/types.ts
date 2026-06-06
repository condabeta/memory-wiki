import type { Transcript, TranscriptStatus } from '../domain/transcript';
import type { Job } from '../domain/job';

export interface NewTranscript {
  title: string | null;
  messages: { role: string; content: string }[];
  metadata: Record<string, unknown>;
}

export interface TranscriptRepository {
  /**
   * Persist a transcript AND enqueue its processing job atomically (outbox
   * pattern), so a transcript is never stored without a job and vice-versa.
   */
  createWithJob(input: NewTranscript): Promise<Transcript>;
  get(id: string): Promise<Transcript | null>;
  updateStatus(
    id: string,
    status: TranscriptStatus,
    fields?: { memoryPaths?: string[]; error?: string | null },
  ): Promise<void>;
}

export interface ClaimedJob {
  job: Job;
  transcript: Transcript;
}

export interface JobQueue {
  /** Atomically claim the next runnable job, marking it `processing`. */
  claimNext(): Promise<ClaimedJob | null>;
  /** Mark a job (and its transcript) successfully completed. */
  complete(jobId: string, memoryPaths: string[]): Promise<void>;
  /**
   * Record a failure: either schedule a retry with backoff, or move the job to
   * `dead` once max attempts are exhausted (failing the transcript too).
   */
  fail(jobId: string, error: string): Promise<{ retried: boolean }>;
}
