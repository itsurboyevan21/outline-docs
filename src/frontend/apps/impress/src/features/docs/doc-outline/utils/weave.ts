import type { LLMProvider } from '../stores/useOutlineStore';
import { OutlineItem } from '../types';

export const DEFAULT_MODELS: Record<LLMProvider, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5-mini',
};

const SYSTEM_PROMPT = `You help a writer weave a point from their own outline into the draft they are writing.
You get the passage they are writing and one item of their outline (a data point, an argument, or a chart).
Write the next one to three sentences of the draft: they must follow on from the passage and carry the item, in the writer's voice, tense and register.
Keep every number, name and claim of the item exact; add no facts of your own.
For a chart, write the sentence that introduces it; the chart is inserted right after your text.
Answer with the sentences only: no preamble, no quotes, no markdown.`;

export const buildWeavePrompt = (passage: string, item: OutlineItem) =>
  [
    `<passage>\n${passage || '(the writer has not started this passage yet)'}\n</passage>`,
    `<outline_item kind="${item.kind}">\n${item.text || '(a chart without caption)'}\n</outline_item>`,
    item.context
      ? `<outline_section>\n${item.context}\n</outline_section>`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

interface WeaveOptions {
  provider: LLMProvider;
  apiKey: string;
  model?: string;
  passage: string;
  item: OutlineItem;
  signal?: AbortSignal;
}

export class WeaveError extends Error {}

const weaveWithClaude = async ({
  apiKey,
  model,
  passage,
  item,
  signal,
}: WeaveOptions) => {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // The writer's own key, called from their browser: it never reaches our server
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const response = await client.beta.messages.create(
    {
      model: model || DEFAULT_MODELS.anthropic,
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [{ role: 'user', content: buildWeavePrompt(passage, item) }],
    },
    { signal },
  );

  if (response.stop_reason === 'refusal') {
    throw new WeaveError('The model declined to write this passage.');
  }

  return response.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('')
    .trim();
};

const weaveWithOpenAI = async ({
  apiKey,
  model,
  passage,
  item,
  signal,
}: WeaveOptions) => {
  const [{ createOpenAI }, { generateText }] = await Promise.all([
    import('@ai-sdk/openai'),
    import('ai'),
  ]);
  const openai = createOpenAI({ apiKey });
  const { text } = await generateText({
    model: openai(model || DEFAULT_MODELS.openai),
    system: SYSTEM_PROMPT,
    prompt: buildWeavePrompt(passage, item),
    abortSignal: signal,
  });
  return text.trim();
};

/** Ask the writer's own LLM for the sentences that carry the item. */
export const weaveItem = async (options: WeaveOptions): Promise<string> => {
  if (!options.apiKey) {
    throw new WeaveError('Add your API key in the outline settings first.');
  }
  const text =
    options.provider === 'openai'
      ? await weaveWithOpenAI(options)
      : await weaveWithClaude(options);

  if (!text) {
    throw new WeaveError('The model returned no text.');
  }
  return text;
};
