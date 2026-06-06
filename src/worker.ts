import { buildContainer } from './container';
import { runWorkerLoop } from './services/worker';
import { closePool } from './db/pool';
import { logger } from './lib/logger';

/** Worker process entrypoint: continuously drains the job queue. */
async function main(): Promise<void> {
  const deps = buildContainer();
  const stop = runWorkerLoop(deps);

  const shutdown = async (signal: string) => {
    logger.info('worker shutting down', { signal });
    await stop();
    await closePool();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  logger.info('worker started');
}

main().catch((err) => {
  logger.error('worker crashed', { err: (err as Error).message });
  process.exit(1);
});
