import { createApp } from './app';
import { buildContainer } from './container';
import { config } from './config';
import { closePool } from './db/pool';
import { logger } from './lib/logger';

/** API process entrypoint. */
function main(): void {
  const deps = buildContainer();
  const app = createApp(deps);

  const server = app.listen(config.port, () => {
    logger.info('api listening', { port: config.port, llmProvider: config.llm.provider });
  });

  const shutdown = (signal: string) => {
    logger.info('api shutting down', { signal });
    server.close(() => {
      void closePool().then(() => process.exit(0));
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main();
