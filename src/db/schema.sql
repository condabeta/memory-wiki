-- Idempotent schema for the Memory Wiki service.
-- Safe to run repeatedly and concurrently (guarded by an advisory lock in migrate.ts).

CREATE TABLE IF NOT EXISTS transcripts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title         TEXT,
  messages      JSONB NOT NULL,
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  memory_paths  TEXT[] NOT NULL DEFAULT '{}',
  error         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One job per transcript: guarantees idempotent ingestion.
  transcript_id  UUID NOT NULL UNIQUE REFERENCES transcripts(id) ON DELETE CASCADE,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'dead')),
  attempts       INT NOT NULL DEFAULT 0,
  max_attempts   INT NOT NULL DEFAULT 5,
  run_after      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index the worker's claim query: runnable jobs ordered by readiness.
CREATE INDEX IF NOT EXISTS jobs_claimable_idx
  ON jobs (run_after)
  WHERE status IN ('pending', 'processing');
