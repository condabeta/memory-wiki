import express, { type Request, type Response, type NextFunction } from 'express';
import type { Container } from './container';
import { transcriptRoutes } from './routes/transcripts';
import { memoryRoutes } from './routes/memories';
import { AppError } from './lib/errors';
import { logger } from './lib/logger';

/** Build the Express application around an injected dependency container. */
export function createApp(deps: Container): express.Express {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.use('/transcripts', transcriptRoutes(deps));
  app.use('/memories', memoryRoutes(deps));

  // 404 for anything unmatched.
  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: { code: 'not_found', message: `Cannot ${req.method} ${req.path}` } });
  });

  // Centralized error handler — maps AppError to its status, everything else 500.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: { code: err.code, message: err.message, details: err.details },
      });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: { code: 'bad_request', message: 'Malformed JSON body' } });
      return;
    }
    logger.error('unhandled error', { err: (err as Error).message, stack: (err as Error).stack });
    res.status(500).json({ error: { code: 'internal_error', message: 'Internal server error' } });
  });

  return app;
}
