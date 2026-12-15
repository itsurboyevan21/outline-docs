import { describe, expect, test } from 'vitest';

import { createForestScene, paintForestFrame } from '../utils/forest';

const alphaAt = (
  scene: { width: number; base: Uint8ClampedArray },
  x: number,
  y: number,
) => scene.base[(y * scene.width + x) * 4 + 3];

describe('createForestScene', () => {
  test('fills a buffer of the requested size', () => {
    const scene = createForestScene({ width: 60, height: 120, side: 'left' });

    expect(scene.width).toBe(60);
    expect(scene.height).toBe(120);
    expect(scene.base).toHaveLength(60 * 120 * 4);
    expect(scene.fireflies.length).toBeGreaterThan(0);
  });

  test('draws the same forest for the same seed', () => {
    const options = { width: 48, height: 96, side: 'left' as const, seed: 7 };

    expect(createForestScene(options).base).toEqual(
      createForestScene(options).base,
    );
    expect(createForestScene({ ...options, seed: 8 }).base).not.toEqual(
      createForestScene(options).base,
    );
  });

  test('is opaque on the outer edge and fades toward the page', () => {
    const left = createForestScene({ width: 60, height: 120, side: 'left' });
    const right = createForestScene({ width: 60, height: 120, side: 'right' });
    const transparent = (scene: typeof left, x: number) =>
      Array.from({ length: scene.height }, (_, y) =>
        alphaAt(scene, x, y),
      ).filter((alpha) => alpha === 0).length;

    // The page is on the right of the left margin, and the other way round
    expect(transparent(left, 0)).toBe(0);
    expect(transparent(left, 59)).toBeGreaterThan(100);
    expect(transparent(right, 59)).toBe(0);
    expect(transparent(right, 0)).toBeGreaterThan(100);
  });

  test('survives a margin too small to draw in', () => {
    expect(() =>
      createForestScene({ width: 1, height: 1, side: 'right' }),
    ).not.toThrow();
  });
});

describe('paintForestFrame', () => {
  test('animates over the still picture without touching it', () => {
    const scene = createForestScene({ width: 60, height: 120, side: 'left' });
    const still = scene.base.slice();
    const first = new Uint8ClampedArray(scene.base.length);
    const later = new Uint8ClampedArray(scene.base.length);

    paintForestFrame(scene, 0, first);
    paintForestFrame(scene, 2.5, later);

    expect(scene.base).toEqual(still);
    expect(first).not.toEqual(later);
  });

  test('never paints over the faded edge', () => {
    const scene = createForestScene({ width: 60, height: 120, side: 'left' });
    const frame = new Uint8ClampedArray(scene.base.length);

    for (const seconds of [0, 1, 2, 3, 4, 5]) {
      paintForestFrame(scene, seconds, frame);
      for (let index = 3; index < frame.length; index += 4) {
        if (scene.base[index] === 0) {
          expect(frame[index]).toBe(0);
          expect(frame[index - 1]).toBe(scene.base[index - 1]);
        }
      }
    }
  });
});
