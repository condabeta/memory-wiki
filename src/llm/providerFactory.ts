import type { MemoryProvider } from './types';
import { MockProvider } from './mockProvider';
import { AnthropicProvider } from './anthropicProvider';
import { config } from '../config';
import { logger } from '../lib/logger';

/** Select the configured memory-generation backend. */
export function createProvider(): MemoryProvider {
  if (config.llm.provider === 'anthropic') {
    logger.info('using anthropic memory provider', { model: config.llm.anthropicModel });
    return new AnthropicProvider();
  }
  logger.info('using mock memory provider (offline, deterministic)');
  return new MockProvider();
}
