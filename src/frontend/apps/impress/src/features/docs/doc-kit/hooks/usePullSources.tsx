import { useMemo } from 'react';

import { useOutline } from '@/docs/doc-outline/api/useOutline';
import { Outline } from '@/docs/doc-outline/types';

import { useCharts, useShelf } from '../api/kit';
import { buildKitItems } from '../utils/kitItems';

/**
 * Everything `+++` can pull for a post: the points of its hidden outline,
 * then the figures of the shelf and the charts of the library. They are
 * handed to the matcher as one list, so the best fit wins whatever its origin.
 */
export const usePullSources = (docId: string) => {
  const { data: outline } = useOutline(docId);
  const { data: sources } = useShelf(docId);
  const { data: charts } = useCharts();

  const kitItems = useMemo(
    () => buildKitItems(sources, charts, docId),
    [sources, charts, docId],
  );

  const pullable = useMemo<Outline | null | undefined>(() => {
    if (!kitItems.length) {
      return outline;
    }
    const stamp = [...(sources ?? []), ...(charts ?? [])]
      .map((entry) => entry.updated_at)
      .sort()
      .pop();
    return {
      id: outline?.id ?? `kit-${docId}`,
      source_name: outline?.source_name ?? '',
      created_at: outline?.created_at ?? '',
      updated_at: `${outline?.updated_at ?? ''}|${stamp ?? ''}|${kitItems.length}`,
      used_item_ids: outline?.used_item_ids ?? [],
      items: [...(outline?.items ?? []), ...kitItems],
    };
  }, [outline, kitItems, sources, charts, docId]);

  return { outline, pullable, sources, charts };
};
