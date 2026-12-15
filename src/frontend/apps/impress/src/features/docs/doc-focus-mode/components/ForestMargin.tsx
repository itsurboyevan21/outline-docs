import { useEffect, useRef } from 'react';

import {
  ForestSide,
  createForestScene,
  paintForestFrame,
} from '../utils/forest';

/** Pixel art moves in steps: a few frames a second are enough. */
const FRAME_INTERVAL_MS = 125;

interface ForestMarginProps {
  side: ForestSide;
  /** Size of the margin, in CSS pixels. */
  width: number;
  height: number;
}

export const ForestMargin = ({ side, width, height }: ForestMarginProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Chunkier pixels when there is room for them
  const cell = width >= 220 ? 4 : 3;
  const columns = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) {
      return;
    }

    const scene = createForestScene({ width: columns, height: rows, side });
    const image = context.createImageData(scene.width, scene.height);
    const start = performance.now();
    const paint = () => {
      paintForestFrame(scene, (performance.now() - start) / 1000, image.data);
      context.putImageData(image, 0, 0);
    };
    paint();

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = setInterval(() => {
      if (!document.hidden) {
        paint();
      }
    }, FRAME_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [columns, rows, side]);

  return (
    <canvas
      ref={canvasRef}
      className="--docs--focus-mode-forest"
      data-testid={`focus-mode-forest-${side}`}
      aria-hidden="true"
      width={columns}
      height={rows}
      style={{
        [side]: 0,
        width: columns * cell,
        height: rows * cell,
      }}
    />
  );
};
