/**
 * The writing kit of the current user: shelf, logo bank, chart library,
 * style packs, agent tokens and the source trail of a draft.
 */
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { APIError, errorCauses, fetchAPI } from '@/api';

import {
  AgentToken,
  Chart,
  Logo,
  ShelfSource,
  ShelfSourceInput,
  StylePack,
  Trail,
  TrailEntry,
} from '../types';

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetchAPI(path, init);
  if (!response.ok) {
    throw new APIError(`Request failed: ${path}`, await errorCauses(response));
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};

const send = <T>(path: string, method: string, body?: unknown) =>
  request<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** The first cause of an API error, as a sentence for a toast. */
export const errorMessage = (error: unknown) =>
  error instanceof APIError && error.cause?.length
    ? error.cause.join(' ')
    : error instanceof Error
      ? error.message
      : String(error);

export const KEY_SHELF = 'kit-shelf';
export const KEY_LOGOS = 'kit-logos';
export const KEY_CHARTS = 'kit-charts';
export const KEY_STYLE_PACKS = 'kit-style-packs';
export const KEY_AGENT_TOKENS = 'kit-agent-tokens';
export const KEY_TRAIL = 'kit-trail';

const STALE = 5 * 60 * 1000;

/** The sources of a post and those of the permanent library. */
export const useShelf = (docId: string, enabled = true) =>
  useQuery<ShelfSource[], APIError>({
    queryKey: [KEY_SHELF, docId],
    queryFn: () => request(`shelf/?document=${docId}&library=1`),
    staleTime: STALE,
    enabled,
  });

export const useLogos = (enabled = true) =>
  useQuery<Logo[], APIError>({
    queryKey: [KEY_LOGOS],
    queryFn: () => request('logos/'),
    staleTime: STALE,
    enabled,
  });

/**
 * The logo bank, the style packs and the shelf, loaded if they are not yet:
 * a chart can be asked for, or come back from an agent, right as a post opens.
 */
export const loadLogos = (queryClient: QueryClient) =>
  queryClient.ensureQueryData<Logo[]>({
    queryKey: [KEY_LOGOS],
    queryFn: () => request('logos/'),
  });

export const loadStylePacks = (queryClient: QueryClient) =>
  queryClient.ensureQueryData<StylePack[]>({
    queryKey: [KEY_STYLE_PACKS],
    queryFn: () => request('style-packs/'),
  });

/** Every chart of the writer: the library spans their posts. */
export const useCharts = (enabled = true) =>
  useQuery<Chart[], APIError>({
    queryKey: [KEY_CHARTS],
    queryFn: () => request('charts/'),
    staleTime: STALE,
    enabled,
  });

export const useStylePacks = (enabled = true) =>
  useQuery<StylePack[], APIError>({
    queryKey: [KEY_STYLE_PACKS],
    queryFn: () => request('style-packs/'),
    staleTime: STALE,
    enabled,
  });

export const activePack = (packs: StylePack[] | undefined) =>
  packs?.find((pack) => pack.is_active) ?? packs?.[0];

export const useAgentTokens = () =>
  useQuery<AgentToken[], APIError>({
    queryKey: [KEY_AGENT_TOKENS],
    queryFn: () => request('agent-tokens/'),
  });

export const useTrail = (docId: string, enabled = true) =>
  useQuery<Trail, APIError>({
    queryKey: [KEY_TRAIL, docId],
    queryFn: () => request(`documents/${docId}/trail/`),
    staleTime: Infinity,
    enabled,
  });

const useInvalidating = <TInput, TResult>(
  key: string,
  mutationFn: (input: TInput) => Promise<TResult>,
) => {
  const queryClient = useQueryClient();
  return useMutation<TResult, APIError, TInput>({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [key] }),
  });
};

export const useCreateSource = () =>
  useInvalidating(KEY_SHELF, (source: ShelfSourceInput) =>
    send<ShelfSource>('shelf/', 'POST', source),
  );

export const useUpdateSource = () =>
  useInvalidating(
    KEY_SHELF,
    ({ id, ...changes }: Partial<ShelfSourceInput> & { id: string }) =>
      send<ShelfSource>(`shelf/${id}/`, 'PATCH', changes),
  );

export const useDeleteSource = () =>
  useInvalidating(KEY_SHELF, (id: string) =>
    send<void>(`shelf/${id}/`, 'DELETE'),
  );

export const useSaveLogo = () =>
  useInvalidating(
    KEY_LOGOS,
    ({ id, ...logo }: Partial<Omit<Logo, 'id'>> & { id?: string }) =>
      id
        ? send<Logo>(`logos/${id}/`, 'PATCH', logo)
        : send<Logo>('logos/', 'POST', logo),
  );

export const useDeleteLogo = () =>
  useInvalidating(KEY_LOGOS, (id: string) =>
    send<void>(`logos/${id}/`, 'DELETE'),
  );

export const useSaveStylePack = () =>
  useInvalidating(
    KEY_STYLE_PACKS,
    ({ id, ...pack }: Partial<Omit<StylePack, 'id'>> & { id?: string }) =>
      id
        ? send<StylePack>(`style-packs/${id}/`, 'PATCH', pack)
        : send<StylePack>('style-packs/', 'POST', pack),
  );

export const useDeleteStylePack = () =>
  useInvalidating(KEY_STYLE_PACKS, (id: string) =>
    send<void>(`style-packs/${id}/`, 'DELETE'),
  );

export const useCreateAgentToken = () =>
  useInvalidating(KEY_AGENT_TOKENS, (name: string) =>
    send<AgentToken>('agent-tokens/', 'POST', { name }),
  );

export const useDeleteAgentToken = () =>
  useInvalidating(KEY_AGENT_TOKENS, (id: string) =>
    send<void>(`agent-tokens/${id}/`, 'DELETE'),
  );

export const useDeleteChart = () =>
  useInvalidating(KEY_CHARTS, (id: string) =>
    send<void>(`charts/${id}/`, 'DELETE'),
  );

/* Charts are also driven outside React, by the chart maker. */

export const createChart = (chart: Partial<Chart>) =>
  send<Chart>('charts/', 'POST', chart);

export const updateChart = (id: string, changes: Partial<Chart>) =>
  send<Chart>(`charts/${id}/`, 'PATCH', changes);

export const getChart = (id: string) => request<Chart>(`charts/${id}/`);

export const refreshCharts = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: [KEY_CHARTS] });

/**
 * Add entries to the source trail of a draft. The cache is the reference:
 * entries added in a row are all kept, and the server copy follows.
 */
export const appendTrail = async (
  queryClient: QueryClient,
  docId: string,
  entries: Omit<TrailEntry, 'id' | 'at'>[],
) => {
  if (!entries.length) {
    return;
  }
  const key = [KEY_TRAIL, docId];
  const current =
    queryClient.getQueryData<Trail>(key) ??
    (await queryClient
      .fetchQuery<Trail>({
        queryKey: key,
        queryFn: () => request(`documents/${docId}/trail/`),
      })
      .catch(() => ({ id: null, entries: [] })));
  const next: Trail = {
    ...current,
    entries: [
      ...current.entries,
      ...entries.map((entry) => ({
        ...entry,
        label: entry.label.slice(0, 500),
        text: entry.text.slice(0, 20000),
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
      })),
    ],
  };
  queryClient.setQueryData(key, next);
  try {
    await send(`documents/${docId}/trail/`, 'PUT', { entries: next.entries });
  } catch (error) {
    // The trail is a help, never a reason to interrupt the writer
    console.warn('Source trail not saved', error);
  }
};
