/// <reference lib="webworker" />
/**
 * Runs a small sentence-embedding model in the browser, off the main thread,
 * so typing never stutters. The model (about 23 MB) is downloaded once from
 * Hugging Face and cached by the browser: matching costs nothing per use and
 * no text leaves the device.
 */
import {
  type FeatureExtractionPipeline,
  env,
  pipeline,
} from '@huggingface/transformers';

export const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';

export type EmbeddingRequest = { id: number; texts: string[] };
export type EmbeddingResponse =
  { id: number; vectors: number[][] } | { id: number; error: string };

env.allowLocalModels = false;
// The WebAssembly runtime is served by the app itself (scripts/copy-ort-wasm.mjs)
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = `${self.location.origin}/assets/ort/`;
}

let extractor: Promise<FeatureExtractionPipeline> | null = null;

const getExtractor = () => {
  if (!extractor) {
    extractor = pipeline<'feature-extraction'>(
      'feature-extraction',
      EMBEDDING_MODEL,
      { dtype: 'q8' },
    );
    extractor.catch(() => {
      extractor = null;
    });
  }
  return extractor;
};

const BATCH_SIZE = 16;

self.onmessage = async (event: MessageEvent<EmbeddingRequest>) => {
  const { id, texts } = event.data;
  try {
    const model = await getExtractor();
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += BATCH_SIZE) {
      const output = await model(texts.slice(start, start + BATCH_SIZE), {
        pooling: 'mean',
        normalize: true,
      });
      vectors.push(...(output.tolist() as number[][]));
    }
    self.postMessage({ id, vectors } satisfies EmbeddingResponse);
  } catch (error) {
    self.postMessage({
      id,
      error: error instanceof Error ? error.message : String(error),
    } satisfies EmbeddingResponse);
  }
};
