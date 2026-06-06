import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Container } from '../container';
import { BadRequest } from '../lib/errors';
import { serializeMemory } from '../domain/memory';

/**
 * Unix-style REST surface over the memory file tree.
 *
 *   GET /memories/ls?path=people                  -> directory listing
 *   GET /memories/cat?path=people/jane-doe.md     -> a single memory (parsed)
 *   GET /memories/cat?path=...&raw=true           -> raw file bytes
 *   GET /memories/grep?pattern=deadline&i=true    -> line matches across the tree
 *
 * `path` defaults to the tree root, mirroring `ls` with no argument.
 */
export function memoryRoutes(deps: Container): Router {
  const router = Router();
  const store = deps.memoryStore;

  router.get('/ls', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const path = strParam(req, 'path') ?? '';
      const entries = await store.ls(path);
      res.json({ path: '/' + path.replace(/^\/+/, ''), entries });
    } catch (err) {
      next(err);
    }
  });

  router.get('/cat', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const path = strParam(req, 'path');
      if (!path) throw BadRequest('Query parameter "path" is required');
      const memory = await store.cat(path);
      if (req.query.raw === 'true') {
        res.type('text/markdown').send(serializeMemory(memory.frontmatter, memory.body));
        return;
      }
      res.json(memory);
    } catch (err) {
      next(err);
    }
  });

  router.get('/grep', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pattern = strParam(req, 'pattern') ?? strParam(req, 'q');
      if (!pattern) throw BadRequest('Query parameter "pattern" (or "q") is required');
      const ignoreCase = req.query.i === 'true' || req.query.ignoreCase === 'true';
      const path = strParam(req, 'path');
      const maxResults = req.query.max ? Number(req.query.max) : undefined;
      const matches = await store.grep(pattern, { ignoreCase, path, maxResults });
      res.json({ pattern, count: matches.length, matches });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

function strParam(req: Request, name: string): string | undefined {
  const v = req.query[name];
  return typeof v === 'string' ? v : undefined;
}
