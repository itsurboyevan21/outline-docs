import {
  UseQueryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { APIError, errorCauses, fetchAPI } from '@/api';

import { Outline, OutlineItem } from '../types';

export const KEY_OUTLINE = 'doc-outline';

/** The outline of the current user, or null when none was uploaded yet. */
export const getOutline = async (docId: string): Promise<Outline | null> => {
  const response = await fetchAPI(`documents/${docId}/outline/`);

  if (response.status === 204) {
    return null;
  }
  if (!response.ok) {
    throw new APIError(
      'Failed to get the outline',
      await errorCauses(response),
    );
  }

  return response.json() as Promise<Outline>;
};

export function useOutline(
  docId: string,
  queryConfig?: Omit<
    UseQueryOptions<Outline | null, APIError, Outline | null>,
    'queryKey'
  >,
) {
  return useQuery<Outline | null, APIError, Outline | null>({
    queryKey: [KEY_OUTLINE, docId],
    queryFn: () => getOutline(docId),
    staleTime: Infinity,
    ...queryConfig,
  });
}

interface SaveOutlineParams {
  docId: string;
  items: OutlineItem[];
  sourceName: string;
}

export const saveOutline = async ({
  docId,
  items,
  sourceName,
}: SaveOutlineParams): Promise<Outline> => {
  const response = await fetchAPI(`documents/${docId}/outline/`, {
    method: 'PUT',
    body: JSON.stringify({ items, source_name: sourceName.slice(0, 255) }),
  });

  if (!response.ok) {
    throw new APIError(
      'Failed to save the outline',
      await errorCauses(response),
    );
  }

  return response.json() as Promise<Outline>;
};

export const markOutlineItemsUsed = async ({
  docId,
  usedItemIds,
}: {
  docId: string;
  usedItemIds: string[];
}): Promise<Outline> => {
  const response = await fetchAPI(`documents/${docId}/outline/`, {
    method: 'PATCH',
    body: JSON.stringify({ used_item_ids: usedItemIds }),
  });

  if (!response.ok) {
    throw new APIError(
      'Failed to update the outline',
      await errorCauses(response),
    );
  }

  return response.json() as Promise<Outline>;
};

export const deleteOutline = async (docId: string): Promise<void> => {
  const response = await fetchAPI(`documents/${docId}/outline/`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new APIError(
      'Failed to delete the outline',
      await errorCauses(response),
    );
  }
};

export const useSaveOutline = () => {
  const queryClient = useQueryClient();
  return useMutation<Outline, APIError, SaveOutlineParams>({
    mutationFn: saveOutline,
    onSuccess: (outline, { docId }) => {
      queryClient.setQueryData([KEY_OUTLINE, docId], outline);
    },
  });
};

export const useDeleteOutline = () => {
  const queryClient = useQueryClient();
  return useMutation<void, APIError, string>({
    mutationFn: deleteOutline,
    onSuccess: (_, docId) => {
      queryClient.setQueryData([KEY_OUTLINE, docId], null);
    },
  });
};

/**
 * Mark an item used. The cache is updated first so the picker reacts at once;
 * the server copy follows.
 */
export const useMarkOutlineItemUsed = (docId: string) => {
  const queryClient = useQueryClient();
  return useMutation<Outline, APIError, string>({
    mutationFn: (itemId) => {
      const outline = queryClient.getQueryData<Outline | null>([
        KEY_OUTLINE,
        docId,
      ]);
      const usedItemIds = [
        ...new Set([...(outline?.used_item_ids || []), itemId]),
      ];
      if (outline) {
        queryClient.setQueryData([KEY_OUTLINE, docId], {
          ...outline,
          used_item_ids: usedItemIds,
        });
      }
      return markOutlineItemsUsed({ docId, usedItemIds });
    },
    onSuccess: (outline) => {
      queryClient.setQueryData([KEY_OUTLINE, docId], outline);
    },
  });
};
