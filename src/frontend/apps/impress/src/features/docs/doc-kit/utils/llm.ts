/**
 * One call to the writer's own LLM, with their own key, straight from their
 * browser: the instance never sees the key and never pays for the call.
 */
import type { LLMProvider } from '@/docs/doc-outline/stores/useOutlineStore';
import { DEFAULT_MODELS } from '@/docs/doc-outline/utils/weave';

export class LLMError extends Error {}

export interface LLMRequest {
  provider: LLMProvider;
  apiKey: string;
  model?: string;
  system: string;
  prompt: string;
  signal?: AbortSignal;
}

const askClaude = async ({
  apiKey,
  model,
  system,
  prompt,
  signal,
}: LLMRequest) => {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  // Streamed: a chart is a long answer, and may take more than a plain
  // request is allowed to last
  const message = await client.beta.messages
    .stream(
      {
        model: model || DEFAULT_MODELS.anthropic,
        max_tokens: 32000,
        system,
        output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        messages: [{ role: 'user', content: prompt }],
      },
      { signal },
    )
    .finalMessage();

  if (message.stop_reason === 'refusal') {
    throw new LLMError('The model declined this request.');
  }
  if (message.stop_reason === 'max_tokens') {
    throw new LLMError('The answer was too long and got cut off.');
  }
  return message.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('');
};

const askOpenAI = async ({
  apiKey,
  model,
  system,
  prompt,
  signal,
}: LLMRequest) => {
  const [{ createOpenAI }, { generateText }] = await Promise.all([
    import('@ai-sdk/openai'),
    import('ai'),
  ]);
  const openai = createOpenAI({ apiKey });
  const { text } = await generateText({
    model: openai(model || DEFAULT_MODELS.openai),
    system,
    prompt,
    abortSignal: signal,
  });
  return text;
};

export const askLLM = async (request: LLMRequest): Promise<string> => {
  if (!request.apiKey) {
    throw new LLMError('Add your API key in the outline settings first.');
  }
  const text = (
    request.provider === 'openai'
      ? await askOpenAI(request)
      : await askClaude(request)
  ).trim();
  if (!text) {
    throw new LLMError('The model returned no text.');
  }
  return text;
};
