import Anthropic from '@anthropic-ai/sdk';
import {
  type MemoryProvider,
  type GenerateParams,
  type GenerateResult,
  GenerateResultSchema,
} from './types';
import { SYSTEM_PROMPT, EMIT_MEMORIES_TOOL, buildUserPrompt } from './prompt';
import { config } from '../config';
import { Internal } from '../lib/errors';
import { logger } from '../lib/logger';

/** Real memory generation backed by the Anthropic Messages API + tool use. */
export class AnthropicProvider implements MemoryProvider {
  readonly name = 'anthropic';
  private readonly client: Anthropic;
  private readonly model: string;

  constructor(client?: Anthropic) {
    if (!config.llm.anthropicApiKey && !client) {
      throw new Error('ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic');
    }
    this.client = client ?? new Anthropic({ apiKey: config.llm.anthropicApiKey });
    this.model = config.llm.anthropicModel;
  }

  async generate(params: GenerateParams): Promise<GenerateResult> {
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      tools: [EMIT_MEMORIES_TOOL],
      tool_choice: { type: 'tool', name: EMIT_MEMORIES_TOOL.name },
      messages: [{ role: 'user', content: buildUserPrompt(params) }],
    });

    const toolUse = response.content.find(
      (block): block is Anthropic.ToolUseBlock =>
        block.type === 'tool_use' && block.name === EMIT_MEMORIES_TOOL.name,
    );

    if (!toolUse) {
      logger.error('anthropic response missing tool_use block', { stop: response.stop_reason });
      throw Internal('LLM did not return structured memories');
    }

    const parsed = GenerateResultSchema.safeParse(toolUse.input);
    if (!parsed.success) {
      logger.error('anthropic tool output failed validation', { issues: parsed.error.issues });
      throw Internal('LLM returned malformed memory operations');
    }
    return parsed.data;
  }
}
