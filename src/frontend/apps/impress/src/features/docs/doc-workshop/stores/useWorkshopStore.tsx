import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { WorkshopSettings } from '../types';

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
