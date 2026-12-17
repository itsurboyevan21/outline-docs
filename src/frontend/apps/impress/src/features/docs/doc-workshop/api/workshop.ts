/** The settings file of the current user: which features they kept on. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { APIError, errorCauses, fetchAPI } from '@/api';

import {
  ProposalInput,
  WorkshopChange,
  WorkshopProfile,
  WorkshopProposal,
  WorkshopSettings,
} from '../types';

export const KEY_WORKSHOP_PROFILE = 'workshop-profile';
export const KEY_WORKSHOP_CHANGES = 'workshop-changes';
export const KEY_WORKSHOP_PROPOSALS = 'workshop-proposals';

const PATH = 'workshop/profile/';
const CHANGES_PATH = 'workshop/changes/';
const PROPOSALS_PATH = 'workshop/proposals/';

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
        ...previous,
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

const checked = async (response: Response, what: string) => {
  if (!response.ok) {
    throw new APIError(`${what} failed`, await errorCauses(response));
  }
  return response;
};

/**
 * The proposals waiting for the writer. An agent can add one at any time, so
 * they are asked for again now and then while someone looks.
 */
export const useWorkshopProposals = (enabled = true, watch = false) =>
  useQuery<WorkshopProposal[], APIError>({
    queryKey: [KEY_WORKSHOP_PROPOSALS],
    queryFn: async () =>
      (await (
        await checked(await fetchAPI(PROPOSALS_PATH), 'The proposals request')
      ).json()) as WorkshopProposal[],
    staleTime: 60 * 1000,
    refetchInterval: watch ? 10 * 1000 : false,
    enabled,
  });

/** Note a proposal made by the interview of the editor. */
export const useCreateWorkshopProposal = () => {
  const queryClient = useQueryClient();
  return useMutation<WorkshopProposal, APIError, ProposalInput>({
    mutationFn: async (proposal) =>
      (await (
        await checked(
          await fetchAPI(PROPOSALS_PATH, {
            method: 'POST',
            body: JSON.stringify(proposal),
          }),
          'Saving the proposal',
        )
      ).json()) as WorkshopProposal,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: [KEY_WORKSHOP_PROPOSALS] }),
  });
};

/** Keep a proposal, which changes the setup, or drop it. */
export const useAnswerWorkshopProposal = () => {
  const queryClient = useQueryClient();
  return useMutation<
    WorkshopProfile | undefined,
    APIError,
    { id: string; action: 'keep' | 'drop' }
  >({
    mutationFn: async ({ id, action }) => {
      const response = await checked(
        await fetchAPI(`${PROPOSALS_PATH}${id}/${action}/`, { method: 'POST' }),
        'Answering the proposal',
      );
      return action === 'keep'
        ? ((await response.json()) as WorkshopProfile)
        : undefined;
    },
    onSuccess: (profile) => {
      if (profile) {
        queryClient.setQueryData([KEY_WORKSHOP_PROFILE], profile);
      }
      void queryClient.invalidateQueries({ queryKey: [KEY_WORKSHOP_CHANGES] });
      void queryClient.invalidateQueries({
        queryKey: [KEY_WORKSHOP_PROPOSALS],
      });
    },
  });
};

/** Save the "how I write" text. It is not a change of the setup. */
export const useSaveWorkshopAbout = () => {
  const queryClient = useQueryClient();
  return useMutation<WorkshopProfile, APIError, string>({
    mutationFn: async (about) =>
      read(
        await fetchAPI(PATH, {
          method: 'PATCH',
          body: JSON.stringify({ about }),
        }),
      ),
    onSuccess: (profile) =>
      queryClient.setQueryData([KEY_WORKSHOP_PROFILE], profile),
  });
};
