import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Container } from '../container';
import { TranscriptInputSchema, type Transcript } from '../domain/transcript';
import { BadRequest, NotFound } from '../lib/errors';

function toView(t: Transcript) {
  return {
    id: t.id,
    title: t.title,
    messages: t.messages,
    metadata: t.metadata,
    status: t.status,
    memoryPaths: t.memoryPaths,
    error: t.error,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

export function transcriptRoutes(deps: Container): Router {
  const router = Router();

  // POST /transcripts — ingest a transcript, enqueue memory generation.
  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = TranscriptInputSchema.safeParse(req.body);
      if (!parsed.success) {
        throw BadRequest('Invalid transcript payload', parsed.error.flatten());
      }
      const { title, messages, metadata } = parsed.data;
      const transcript = await deps.transcripts.createWithJob({
        title: title ?? null,
        messages,
        metadata: metadata ?? {},
      });
      res.status(202).json({
        id: transcript.id,
        status: transcript.status,
        message: 'Transcript accepted; memory generation queued.',
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /transcripts/:id — retrieve a stored transcript + processing status.
  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const transcript = await deps.transcripts.get(req.params.id);
      if (!transcript) throw NotFound(`No transcript with id ${req.params.id}`);
      res.json(toView(transcript));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
