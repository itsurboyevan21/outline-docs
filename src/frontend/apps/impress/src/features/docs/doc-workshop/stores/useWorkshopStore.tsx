import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { WorkshopSettings, WorkshopTrial } from '../types';

interface UseWorkshopStore {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export const useWorkshopStore = create<UseWorkshopStore>((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
}));

interface UseWorkshopCacheStore {
  /**
   * The last settings seen from the server, per user: a feature the writer
   * turned off must not flash on while a page loads, nor come back offline.
   */
  settings: Record<string, WorkshopSettings>;
  remember: (userId: string, settings: WorkshopSettings) => void;
}

export const useWorkshopCacheStore = create<UseWorkshopCacheStore>()(
  persist(
    (set) => ({
      settings: {},
      remember: (userId, settings) =>
        set((state) => ({
          settings: { ...state.settings, [userId]: settings },
        })),
    }),
    { name: 'docs-workshop-settings' },
  ),
);

export const SAFE_MODE_PARAM = 'safe-mode';

interface UseWorkshopSessionStore {
  /**
   * Settings being tried: they replace the saved ones in this tab only, and
   * are gone with it unless the writer keeps them.
   */
  trial: WorkshopTrial | null;
  startTrial: (trial: WorkshopTrial) => void;
  endTrial: () => void;
  /** Every package off, whatever the settings say: the way out of trouble. */
  safeMode: boolean;
  setSafeMode: (safeMode: boolean) => void;
}

export const useWorkshopSessionStore = create<UseWorkshopSessionStore>()(
  persist(
    (set) => ({
      trial: null,
      startTrial: (trial) => set({ trial }),
      endTrial: () => set({ trial: null }),
      safeMode: false,
      setSafeMode: (safeMode) => set({ safeMode }),
    }),
    {
      name: 'docs-workshop-session',
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
);

/** `?safe-mode=1` in the address starts safe mode, `?safe-mode=0` ends it. */
export const readSafeModeParam = (search: string) => {
  const value = new URLSearchParams(search).get(SAFE_MODE_PARAM);
  return value === null ? undefined : value !== '0' && value !== 'false';
};
