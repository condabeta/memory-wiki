/**
 * Centralized, validated configuration loaded from the environment.
 * Importing this module reads `process.env` once and freezes the result.
 */

function str(name: string, fallback?: string): string {
  const v = process.env[name];
  if (v === undefined || v === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v;
}

function int(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  const n = Number.parseInt(v, 10);
  if (Number.isNaN(n)) throw new Error(`Environment variable ${name} must be an integer, got "${v}"`);
  return n;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return v === 'true' || v === '1';
}

export type LlmProviderName = 'anthropic' | 'mock';

function resolveLlmProvider(): LlmProviderName {
  const explicit = process.env.LLM_PROVIDER as LlmProviderName | undefined;
  if (explicit === 'anthropic' || explicit === 'mock') return explicit;
  // Auto-detect: use the real provider only when a key is present.
  return process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'mock';
}

export interface Config {
  port: number;
  logLevel: string;
  databaseUrl: string;
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    forcePathStyle: boolean;
  };
  llm: {
    provider: LlmProviderName;
    anthropicApiKey: string;
    anthropicModel: string;
  };
  worker: {
    pollIntervalMs: number;
    maxAttempts: number;
  };
}

export const config: Config = Object.freeze({
  port: int('PORT', 3000),
  logLevel: str('LOG_LEVEL', 'info'),
  databaseUrl: str('DATABASE_URL', 'postgres://memory:memory@localhost:5432/memory_wiki'),
  s3: {
    endpoint: str('S3_ENDPOINT', 'http://localhost:9000'),
    region: str('S3_REGION', 'us-east-1'),
    bucket: str('S3_BUCKET', 'memories'),
    accessKeyId: str('S3_ACCESS_KEY_ID', 'minioadmin'),
    secretAccessKey: str('S3_SECRET_ACCESS_KEY', 'minioadmin'),
    forcePathStyle: bool('S3_FORCE_PATH_STYLE', true),
  },
  llm: {
    provider: resolveLlmProvider(),
    anthropicApiKey: str('ANTHROPIC_API_KEY', ''),
    anthropicModel: str('ANTHROPIC_MODEL', 'claude-opus-4-8'),
  },
  worker: {
    pollIntervalMs: int('WORKER_POLL_INTERVAL_MS', 1000),
    maxAttempts: int('JOB_MAX_ATTEMPTS', 5),
  },
});
