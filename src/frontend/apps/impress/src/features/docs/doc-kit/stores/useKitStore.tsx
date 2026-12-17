import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { ChartRoute } from '../types';

/** The tabs of the kit. Each one is a feature a writer can turn off. */
export const KIT_TABS = [
  'shelf',
  'charts',
  'logos',
  'style',
  'agent',
  'check',
  'publish',
] as const;

export type KitTab = (typeof KIT_TABS)[number];

interface UseKitStore {
  isOpen: boolean;
  tab: KitTab;
  open: (tab?: KitTab) => void;
  close: () => void;
  setTab: (tab: KitTab) => void;
}

export const useKitStore = create<UseKitStore>((set) => ({
  isOpen: false,
  tab: 'shelf',
  open: (tab) => set((state) => ({ isOpen: true, tab: tab ?? state.tab })),
  close: () => set({ isOpen: false }),
  setTab: (tab) => set({ tab }),
}));

interface UseKitSettingsStore {
  /** Who draws the charts: the writer's API key, or their own agent. */
  chartRoute: ChartRoute;
  setChartRoute: (route: ChartRoute) => void;
  /**
   * Chart requests waiting for an answer, and the placeholder holding their
   * spot in the draft: an agent may answer after the post was closed.
   */
  pendingCharts: Record<
    string,
    { docId: string; blockId: string; replaces?: string }
  >;
  setPendingChart: (
    chartId: string,
    docId: string,
    blockId: string,
    replaces?: string,
  ) => void;
  clearPendingChart: (chartId: string) => void;
}

export const useKitSettingsStore = create<UseKitSettingsStore>()(
  persist(
    (set) => ({
      chartRoute: 'key',
      setChartRoute: (chartRoute) => set({ chartRoute }),
      pendingCharts: {},
      setPendingChart: (chartId, docId, blockId, replaces) =>
        set((state) => ({
          pendingCharts: {
            ...state.pendingCharts,
            [chartId]: { docId, blockId, replaces },
          },
        })),
      clearPendingChart: (chartId) =>
        set((state) => {
          const pendingCharts = { ...state.pendingCharts };
          delete pendingCharts[chartId];
          return { pendingCharts };
        }),
    }),
    { name: 'docs-kit-settings' },
  ),
);
