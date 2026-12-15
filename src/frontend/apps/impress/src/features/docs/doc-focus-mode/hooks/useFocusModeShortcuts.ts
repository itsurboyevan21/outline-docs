import { useEffect } from 'react';

import { useFocusModeStore } from '../stores/useFocusModeStore';

/** What Esc should close first, before it leaves the focus mode. */
const OPEN_LAYER_SELECTOR =
  '[role="dialog"], [role="menu"], [role="listbox"], .bn-suggestion-menu';

/**
 * Ctrl+Alt+F (Cmd+Alt+F on macOS) turns the focus mode on and off, and Esc
 * leaves it.
 */
export const useFocusModeShortcuts = (enabled: boolean) => {
  const isOn = useFocusModeStore((state) => state.isOn);
  const toggle = useFocusModeStore((state) => state.toggle);
  const exit = useFocusModeStore((state) => state.exit);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const isShortcut =
        (event.ctrlKey || event.metaKey) &&
        event.altKey &&
        !event.shiftKey &&
        // On macOS, Alt+F types "ƒ", so `event.key` cannot be used here.
        event.code === 'KeyF';
      if (!isShortcut) {
        return;
      }
      event.preventDefault();
      toggle();
    };

    // Capture phase, so the editor's own key handlers cannot swallow it.
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [enabled, toggle]);

  useEffect(() => {
    if (!isOn) {
      return;
    }
    // In full screen the browser keeps Esc for itself and the store hears
    // about it through `fullscreenchange`; this is for the windowed case.
    // Capture phase: the editor consumes Esc, and a menu that Esc is about to
    // close must still be there to be seen.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        document.querySelector(OPEN_LAYER_SELECTOR)
      ) {
        return;
      }
      exit();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOn, exit]);
};
