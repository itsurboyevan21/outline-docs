import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UseOutlinePullStore {
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
}

export const useOutlinePullStore = create<UseOutlinePullStore>((set) => ({
  isSettingsOpen: false,
  openSettings: () => set({ isSettingsOpen: true }),
  closeSettings: () => set({ isSettingsOpen: false }),
}));

export type LLMProvider = 'anthropic' | 'openai';

interface UseWeaveSettingsStore {
  provider: LLMProvider;
  apiKey: string;
  model: string;
  setSettings: (
    settings: Partial<
      Pick<UseWeaveSettingsStore, 'provider' | 'apiKey' | 'model'>
    >,
  ) => void;
  clear: () => void;
}

/**
 * The writer's own LLM key, for the optional "weave in". It stays in this
 * browser (local storage) and goes straight to the provider: our server never
 * sees it, and never pays for the calls.
 */
export const useWeaveSettingsStore = create<UseWeaveSettingsStore>()(
  persist(
    (set) => ({
      provider: 'anthropic',
      apiKey: '',
      model: '',
      setSettings: (settings) => set(settings),
      clear: () => set({ apiKey: '', model: '' }),
    }),
    { name: 'docs-outline-weave-settings' },
  ),
);
