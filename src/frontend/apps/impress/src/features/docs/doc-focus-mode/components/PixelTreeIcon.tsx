import { SVGProps } from 'react';

/** A small pixel-art pine, drawn on a 12x12 grid. */
const ROWS = [
  [5, 2],
  [4, 4],
  [5, 2],
  [4, 4],
  [3, 6],
  [4, 4],
  [3, 6],
  [2, 8],
  [1, 10],
  [5, 2],
  [5, 2],
];

export const PixelTreeIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 12 12"
    width={18}
    height={18}
    shapeRendering="crispEdges"
    fill="currentColor"
    aria-hidden="true"
    {...props}
  >
    {ROWS.map(([x, width], y) => (
      <rect key={y} x={x} y={y + 0.5} width={width} height={1} />
    ))}
  </svg>
);
