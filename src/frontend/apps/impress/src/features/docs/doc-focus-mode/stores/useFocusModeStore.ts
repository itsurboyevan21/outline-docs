import { create } from 'zustand';

import { LofiPlayer } from '../utils/lofi';

const STORAGE_KEY = 'docs-focus-mode';

interface FocusModePreferences {
  isMuted: boolean;
  volume: number;
}

export interface FocusModeState extends FocusModePreferences {
  isOn: boolean;
  /**
   * Starts the music and asks for the full screen, which browsers only allow
   * from a user gesture: call it straight from a click or a key press.
   */
  engage: () => void;
  exit: () => void;
  toggle: () => void;
  setMuted: (isMuted: boolean) => void;
  setVolume: (volume: number) => void;
}

const DEFAULT_PREFERENCES: FocusModePreferences = {
  isMuted: false,
  volume: 0.6,
};

const readPreferences = (): FocusModePreferences => {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? '{}',
    ) as Partial<FocusModePreferences>;
    return {
      isMuted:
        typeof stored.isMuted === 'boolean'
          ? stored.isMuted
          : DEFAULT_PREFERENCES.isMuted,
      volume:
        typeof stored.volume === 'number' && Number.isFinite(stored.volume)
          ? Math.max(0, Math.min(1, stored.volume))
          : DEFAULT_PREFERENCES.volume,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
};

const savePreferences = ({ isMuted, volume }: FocusModePreferences) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ isMuted, volume }));
  } catch {
    // Storage may be blocked: the preference then lasts for this visit only.
  }
};

const player = new LofiPlayer();
/**
 * Whether the current full screen was opened by the focus mode: leaving must
 * not close a full screen the user had opened themselves beforehand.
 */
let ownsFullscreen = false;

export const useFocusModeStore = create<FocusModeState>((set, get) => {
  const handleFullscreenChange = () => {
    // Esc in full screen is taken by the browser: it only tells us this way
    if (!document.fullscreenElement && ownsFullscreen) {
      ownsFullscreen = false;
      get().exit();
    }
  };

  return {
    ...readPreferences(),
    isOn: false,
    engage: () => {
      if (get().isOn) {
        return;
      }
      const { isMuted, volume } = get();
      player.setVolume(volume);
      player.setMuted(isMuted);
      player.start();

      document.addEventListener('fullscreenchange', handleFullscreenChange);
      if (
        !document.fullscreenElement &&
        document.documentElement.requestFullscreen
      ) {
        document.documentElement.requestFullscreen().then(
          () => {
            if (get().isOn) {
              ownsFullscreen = true;
            } else {
              void document.exitFullscreen?.().catch(() => undefined);
            }
          },
          () => {
            // Refused: the focus mode still works in the window.
          },
        );
      }

      set({ isOn: true });
    },
    exit: () => {
      if (!get().isOn) {
        return;
      }
      player.stop();
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      if (ownsFullscreen && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
      ownsFullscreen = false;
      set({ isOn: false });
    },
    toggle: () => {
      if (get().isOn) {
        get().exit();
      } else {
        get().engage();
      }
    },
    setMuted: (isMuted) => {
      player.setMuted(isMuted);
      set({ isMuted });
      savePreferences(get());
    },
    setVolume: (volume) => {
      const clamped = Math.max(0, Math.min(1, volume));
      player.setVolume(clamped);
      // Moving the slider is asking for sound
      const isMuted = clamped === 0 ? get().isMuted : false;
      player.setMuted(isMuted);
      set({ volume: clamped, isMuted });
      savePreferences(get());
    },
  };
});
