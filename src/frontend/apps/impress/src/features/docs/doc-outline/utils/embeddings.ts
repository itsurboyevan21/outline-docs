import type { EmbeddingRequest, EmbeddingResponse } from './embeddingWorker';

type Pending = {
  resolve: (vectors: number[][]) => void;
  reject: (error: Error) => void;
};

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, Pending>();

const getWorker = () => {
  if (worker) {
    return worker;
  }
  worker = new Worker(new URL('./embeddingWorker.ts', import.meta.url), {
    type: 'module',
  });
  worker.onmessage = (event: MessageEvent<EmbeddingResponse>) => {
    const request = pending.get(event.data.id);
    if (!request) {
      return;
    }
    pending.delete(event.data.id);
    if ('error' in event.data) {
      request.reject(new Error(event.data.error));
    } else {
      request.resolve(event.data.vectors);
    }
  };
  worker.onerror = (event) => {
    const error = new Error(event.message || 'Embedding worker failed');
    pending.forEach((request) => request.reject(error));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
};

/** Embed texts with the in-browser model. Rejects when it cannot load. */
export const embedTexts = (texts: string[]): Promise<number[][]> => {
  if (!texts.length) {
    return Promise.resolve([]);
  }
  if (typeof Worker === 'undefined') {
    return Promise.reject(new Error('Web workers are not available'));
  }
  return new Promise((resolve, reject) => {
    nextId += 1;
    pending.set(nextId, { resolve, reject });
    getWorker().postMessage({ id: nextId, texts } satisfies EmbeddingRequest);
  });
};
