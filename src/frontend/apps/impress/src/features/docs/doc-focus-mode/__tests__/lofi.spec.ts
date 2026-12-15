import { describe, expect, test } from 'vitest';

import { BEATS_PER_BAR, LofiPlayer, buildBar } from '../utils/lofi';

describe('buildBar', () => {
  test('is the same for the same bar and seed', () => {
    expect(buildBar(3, 42)).toEqual(buildBar(3, 42));
  });

  test('keeps every note inside the bar, in order', () => {
    for (let bar = 0; bar < 32; bar++) {
      const events = buildBar(bar, 5);
      const beats = events.map((event) => event.beat);

      expect(Math.min(...beats)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...beats)).toBeLessThan(BEATS_PER_BAR);
      expect(beats).toEqual([...beats].sort((a, b) => a - b));
    }
  });

  test('always has a chord, a bass note and the backbeat', () => {
    for (let bar = 0; bar < 16; bar++) {
      const events = buildBar(bar);
      const at = (kind: string, beat: number) =>
        events.some((event) => event.kind === kind && event.beat === beat);

      expect(at('chord', 0)).toBe(true);
      expect(at('bass', 0)).toBe(true);
      expect(at('kick', 0)).toBe(true);
      expect(at('snare', 1)).toBe(true);
      expect(at('snare', 3)).toBe(true);
    }
  });

  test('lets the melody rest one bar in four', () => {
    expect(buildBar(3).some((event) => event.kind === 'melody')).toBe(false);
    expect(buildBar(7).some((event) => event.kind === 'melody')).toBe(false);
  });
});

describe('LofiPlayer', () => {
  test('stays silent, without failing, where there is no Web Audio', () => {
    const player = new LofiPlayer();

    expect(() => {
      player.setVolume(0.5);
      player.setMuted(true);
      player.start();
      player.stop();
    }).not.toThrow();
    expect(player.isPlaying).toBe(false);
  });
});
