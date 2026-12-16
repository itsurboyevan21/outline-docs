import { useCallback, useEffect, useMemo, useState } from 'react';

import { Outline } from '../types';
import { embedTexts } from '../utils/embeddings';
import {
  RankedItem,
  buildLexicalIndex,
  itemEmbeddingText,
  rankItems,
  withoutPulledText,
} from '../utils/rank';

export type MatcherStatus = 'idle' | 'loading' | 'ready' | 'keyword-only';

/** Item embeddings of the outlines seen in this tab, by outline version. */
const embeddingCache = new Map<string, number[][]>();

/** After a failed model load, keywords only for a while rather than retrying on each render. */
const RETRY_AFTER_FAILURE_MS = 2 * 60 * 1000;
let lastFailureAt = 0;

const cacheKey = (outline: Outline) =>
  `${outline.id}:${outline.updated_at}:${outline.items.length}`;

/** How long a pull waits for the query embedding before keywords only. */
const QUERY_EMBEDDING_TIMEOUT = 2500;

const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });

/**
 * Matches what the writer is typing against their outline.
 *
 * Keyword matching (BM25) works at once. The embedding model loads in the
 * background the first time an outline is used; once its vectors are ready,
 * matching is by meaning. If the model cannot load (offline, old browser),
 * keyword matching keeps working.
 */
export const useOutlineMatcher = (outline: Outline | null | undefined) => {
  const items = useMemo(() => outline?.items ?? [], [outline?.items]);
  const index = useMemo(() => buildLexicalIndex(items), [items]);
  const key = outline ? cacheKey(outline) : '';
  const [itemEmbeddings, setItemEmbeddings] = useState<number[][]>();
  const [status, setStatus] = useState<MatcherStatus>('idle');

  useEffect(() => {
    if (!key || !items.length) {
      setItemEmbeddings(undefined);
      setStatus('idle');
      return;
    }
    const cached = embeddingCache.get(key);
    if (cached) {
      setItemEmbeddings(cached);
      setStatus('ready');
      return;
    }

    if (Date.now() - lastFailureAt < RETRY_AFTER_FAILURE_MS) {
      setItemEmbeddings(undefined);
      setStatus('keyword-only');
      return;
    }

    let cancelled = false;
    setItemEmbeddings(undefined);
    setStatus('loading');
    embedTexts(items.map(itemEmbeddingText))
      .then((vectors) => {
        embeddingCache.set(key, vectors);
        if (!cancelled) {
          setItemEmbeddings(vectors);
          setStatus('ready');
        }
      })
      .catch((error: unknown) => {
        lastFailureAt = Date.now();
        console.warn('Outline: smart matching unavailable', error);
        if (!cancelled) {
          setStatus('keyword-only');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [key, items]);

  const usedIds = outline?.used_item_ids;

  /** Rank by keywords now: instant, for the first paint of the picker. */
  const rankNow = useCallback(
    (query: string): RankedItem[] =>
      rankItems({ items, index, query, usedIds }),
    [items, index, usedIds],
  );

  /** Rank by meaning when the model is ready, else by keywords. */
  const rank = useCallback(
    async (query: string): Promise<RankedItem[]> => {
      // Embed what the writer wrote, not the outline text already pulled in
      const ownText = withoutPulledText(query, items, new Set(usedIds)).trim();
      if (!itemEmbeddings || !ownText) {
        return rankNow(query);
      }
      try {
        const [queryEmbedding] = await withTimeout(
          embedTexts([ownText]),
          QUERY_EMBEDDING_TIMEOUT,
        );
        return rankItems({
          items,
          index,
          query,
          usedIds,
          itemEmbeddings,
          queryEmbedding,
        });
      } catch {
        return rankNow(query);
      }
    },
    [itemEmbeddings, items, index, usedIds, rankNow],
  );

  return { rank, rankNow, status };
};
