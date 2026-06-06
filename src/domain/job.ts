export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'dead';

export interface Job {
  id: string;
  transcriptId: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  /** Earliest time the job may be claimed (used for retry backoff). */
  runAfter: Date;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Exponential backoff (seconds) for a given attempt number, capped. */
export function backoffSeconds(attempt: number): number {
  return Math.min(300, 2 ** attempt);
}
