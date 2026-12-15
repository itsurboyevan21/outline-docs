import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { useFocusModeShortcuts } from '../hooks/useFocusModeShortcuts';
import { useFocusModeStore } from '../stores/useFocusModeStore';

describe('focus mode', () => {
  let fullscreenElement: Element | null = null;
  const requestFullscreen = vi.fn(async () => {
    fullscreenElement = document.documentElement;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  const exitFullscreen = vi.fn(async () => {
    fullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  const flush = () => act(async () => {});

  beforeEach(() => {
    fullscreenElement = null;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    });
    requestFullscreen.mockClear();
    exitFullscreen.mockClear();
    localStorage.clear();
  });

  afterEach(async () => {
    act(() => useFocusModeStore.getState().exit());
    await flush();
    document.body.innerHTML = '';
  });

  test('engaging goes full screen, leaving gives the screen back', async () => {
    act(() => useFocusModeStore.getState().engage());
    await flush();

    expect(useFocusModeStore.getState().isOn).toBe(true);
    expect(requestFullscreen).toHaveBeenCalledTimes(1);

    act(() => useFocusModeStore.getState().exit());
    await flush();

    expect(useFocusModeStore.getState().isOn).toBe(false);
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
  });

  test('leaves when the browser closes the full screen (Esc)', async () => {
    act(() => useFocusModeStore.getState().engage());
    await flush();

    await act(async () => {
      await exitFullscreen();
    });

    expect(useFocusModeStore.getState().isOn).toBe(false);
  });

  test('keeps a full screen the user had opened before', async () => {
    fullscreenElement = document.documentElement;

    act(() => useFocusModeStore.getState().engage());
    await flush();
    act(() => useFocusModeStore.getState().exit());
    await flush();

    expect(requestFullscreen).not.toHaveBeenCalled();
    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  test('still works when the full screen is refused', async () => {
    requestFullscreen.mockRejectedValueOnce(new Error('refused'));

    act(() => useFocusModeStore.getState().engage());
    await flush();

    expect(useFocusModeStore.getState().isOn).toBe(true);
  });

  test('remembers the mute and the volume', () => {
    act(() => useFocusModeStore.getState().setMuted(true));
    expect(useFocusModeStore.getState().isMuted).toBe(true);
    expect(localStorage.getItem('docs-focus-mode')).toContain('"isMuted":true');

    // Moving the slider is asking for sound
    act(() => useFocusModeStore.getState().setVolume(0.3));
    expect(useFocusModeStore.getState()).toMatchObject({
      isMuted: false,
      volume: 0.3,
    });

    act(() => useFocusModeStore.getState().setVolume(4));
    expect(useFocusModeStore.getState().volume).toBe(1);
  });

  describe('shortcuts', () => {
    const press = (init: KeyboardEventInit) =>
      act(() => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, ...init }),
        );
      });

    test('Ctrl+Alt+F toggles the focus mode', () => {
      renderHook(() => useFocusModeShortcuts(true));

      press({ code: 'KeyF', ctrlKey: true, altKey: true });
      expect(useFocusModeStore.getState().isOn).toBe(true);

      press({ code: 'KeyF', metaKey: true, altKey: true });
      expect(useFocusModeStore.getState().isOn).toBe(false);
    });

    test('ignores the shortcut when disabled, and plain keys', () => {
      const { rerender } = renderHook(
        ({ enabled }) => useFocusModeShortcuts(enabled),
        { initialProps: { enabled: false } },
      );

      press({ code: 'KeyF', ctrlKey: true, altKey: true });
      expect(useFocusModeStore.getState().isOn).toBe(false);

      rerender({ enabled: true });
      press({ code: 'KeyF', ctrlKey: true });
      press({ code: 'KeyF', ctrlKey: true, altKey: true, shiftKey: true });
      expect(useFocusModeStore.getState().isOn).toBe(false);
    });

    test('Esc leaves the focus mode', () => {
      renderHook(() => useFocusModeShortcuts(true));
      act(() => useFocusModeStore.getState().engage());

      press({ key: 'Escape' });

      expect(useFocusModeStore.getState().isOn).toBe(false);
    });

    test('Esc first closes an open menu or dialog', () => {
      renderHook(() => useFocusModeShortcuts(true));
      act(() => useFocusModeStore.getState().engage());
      const menu = document.createElement('div');
      menu.setAttribute('role', 'menu');
      document.body.appendChild(menu);

      press({ key: 'Escape' });
      expect(useFocusModeStore.getState().isOn).toBe(true);

      menu.remove();
      press({ key: 'Escape' });
      expect(useFocusModeStore.getState().isOn).toBe(false);
    });
  });
});
