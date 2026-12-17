/** The settings file of the current user: which features they kept on. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { APIError, errorCauses, fetchAPI } from '@/api';

import { WorkshopChange, WorkshopProfile, WorkshopSettings } from '../types';

export const KEY_WORKSHOP_PROFILE = 'workshop-profile';
export const KEY_WORKSHOP_CHANGES = 'workshop-changes';

const PATH = 'workshop/profile/';
const CHANGES_PATH = 'workshop/changes/';

/** A change of the settings, with the sentence its history entry shows. */
export interface SettingsChange {
  settings: WorkshopSettings;
  summary: string;
}

const read = async (response: Response) => {
  if (!response.ok) {
    throw new APIError(
      'The workshop profile request failed',
      await errorCauses(response),
    );
  }
  return (await response.json()) as WorkshopProfile;
};

export const useWorkshopProfile = (enabled = true) =>
  useQuery<WorkshopProfile, APIError>({
    queryKey: [KEY_WORKSHOP_PROFILE],
    queryFn: async () => read(await fetchAPI(PATH)),
    staleTime: 5 * 60 * 1000,
    enabled,
  });

/** Replace the settings, shown at once and put back if the save fails. */
export const useSaveWorkshopSettings = () => {
  const queryClient = useQueryClient();
  return useMutation<
    WorkshopProfile,
    APIError,
    SettingsChange,
    { previous?: WorkshopProfile }
  >({
    mutationFn: async (change) =>
      read(
        await fetchAPI(PATH, {
          method: 'PUT',
          body: JSON.stringify(change),
        }),
      ),
    onMutate: async ({ settings }) => {
      await queryClient.cancelQueries({ queryKey: [KEY_WORKSHOP_PROFILE] });
      const previous = queryClient.getQueryData<WorkshopProfile>([
        KEY_WORKSHOP_PROFILE,
      ]);
      queryClient.setQueryData<WorkshopProfile>([KEY_WORKSHOP_PROFILE], {
        settings,
        updated_at: previous?.updated_at ?? null,
      });
      return { previous };
    },
    onError: (_error, _settings, context) => {
      queryClient.setQueryData([KEY_WORKSHOP_PROFILE], context?.previous);
    },
    onSuccess: (profile) => {
      queryClient.setQueryData([KEY_WORKSHOP_PROFILE], profile);
      void queryClient.invalidateQueries({ queryKey: [KEY_WORKSHOP_CHANGES] });
    },
  });
};

/** The history of the settings, newest first. */
export const useWorkshopChanges = () =>
  useQuery<WorkshopChange[], APIError>({
    queryKey: [KEY_WORKSHOP_CHANGES],
    queryFn: async () => {
      const response = await fetchAPI(CHANGES_PATH);
      if (!response.ok) {
        throw new APIError(
          'The workshop history request failed',
          await errorCauses(response),
        );
      }
      return (await response.json()) as WorkshopChange[];
    },
  });

/** Undo one change, or restore the setup as a change left it. */
export const useRevertWorkshopChange = () => {
  const queryClient = useQueryClient();
  return useMutation<
    WorkshopProfile,
    APIError,
    { id: string; action: 'undo' | 'restore' }
  >({
    mutationFn: async ({ id, action }) =>
      read(
        await fetchAPI(`${CHANGES_PATH}${id}/${action}/`, { method: 'POST' }),
      ),
    onSuccess: (profile) => {
      queryClient.setQueryData([KEY_WORKSHOP_PROFILE], profile);
      void queryClient.invalidateQueries({ queryKey: [KEY_WORKSHOP_CHANGES] });
    },
  });
};
