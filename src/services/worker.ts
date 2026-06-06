import type { Container } from '../container';
import { config } from '../config';
import { logger } from '../lib/logger';

/**
 * Claim and process a single job, if one is available.
 * Returns true if a job was processed (success or failure), false if idle.
 *
 * Reliability properties:
 *  - At-least-once: a crash mid-processing leaves the job `processing`; it
 *    becomes claimable again (it satisfies the claim predicate) so it retries.
 *  - Idempotent application: re-running a transcript converges to the same
 *    memory files (deterministic paths + version bump), so retries are safe.
 *  - Backoff + dead-letter: repeated failures back off, then move to `dead`.
 */
export async function processOne(deps: Container): Promise<boolean> {
  const claimed = await deps.jobs.claimNext();
  if (!claimed) return false;

  const { job, transcript } = claimed;
  logger.info('processing job', { jobId: job.id, transcriptId: transcript.id, attempt: job.attempts });

  try {
    const { writtenPaths } = await deps.generator.processTranscript({
      id: transcript.id,
      title: transcript.title ?? undefined,
      messages: transcript.messages,
    });
    await deps.jobs.complete(job.id, writtenPaths);
    logger.info('job completed', { jobId: job.id, memories: writtenPaths.length });
  } catch (err) {
    const message = (err as Error).message ?? String(err);
    const { retried } = await deps.jobs.fail(job.id, message);
    logger.warn('job failed', { jobId: job.id, retried, error: message });
  }
  return true;
}

/** Process jobs until the queue is empty (used by tests and one-shot drains). */
export async function drainQueue(deps: Container, maxIterations = 1000): Promise<number> {
  let processed = 0;
  for (let i = 0; i < maxIterations; i++) {
    const did = await processOne(deps);
    if (!did) break;
    processed++;
  }
  return processed;
}

/** Long-running poll loop. Returns a function that stops it gracefully. */
export function runWorkerLoop(deps: Container): () => Promise<void> {
  let running = true;
  let active: Promise<void> = Promise.resolve();

  const tick = async (): Promise<void> => {
    while (running) {
      try {
        const did = await processOne(deps);
        if (!did) await sleep(config.worker.pollIntervalMs);
      } catch (err) {
        logger.error('worker loop error', { err: (err as Error).message });
        await sleep(config.worker.pollIntervalMs);
      }
    }
  };

  active = tick();
  return async () => {
    running = false;
    await active;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
