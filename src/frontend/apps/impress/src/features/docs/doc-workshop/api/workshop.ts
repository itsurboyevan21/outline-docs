/** The settings file of the current user: which features they kept on. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { APIError, errorCauses, fetchAPI } from '@/api';

import { WorkshopProfile, WorkshopSettings } from '../types';

export const KEY_WORKSHOP_PROFILE = 'workshop-profile';

const PATH = 'workshop/profile/';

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
    WorkshopSettings,
    { previous?: WorkshopProfile }
  >({
    mutationFn: async (settings) =>
      read(
        await fetchAPI(PATH, {
          method: 'PUT',
          body: JSON.stringify({ settings }),
        }),
      ),
    onMutate: async (settings) => {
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
    },
  });
};
