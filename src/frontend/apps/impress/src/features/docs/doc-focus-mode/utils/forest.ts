import { Random, createRandom, pick, randomInt } from './random';

/**
 * Procedural pixel-art night forest, painted in the margins of the page
 * while the focus mode is on.
 *
 * Everything is drawn into a small RGBA buffer (one cell = one "pixel" of the
 * art) that the canvas scales up without smoothing. No image asset is shipped:
 * the forest is generated from a seed, so it fits any margin size.
 */

export type ForestSide = 'left' | 'right';

type Rgb = readonly [number, number, number];

interface Shades {
  dark: Rgb;
  mid: Rgb;
  light: Rgb;
}

interface Star {
  x: number;
  y: number;
  phase: number;
  speed: number;
}

interface Firefly {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  phase: number;
  speed: number;
  blink: number;
}

export interface ForestScene {
  width: number;
  height: number;
  /** The still picture, RGBA. */
  base: Uint8ClampedArray;
  stars: Star[];
  fireflies: Firefly[];
}

export interface ForestOptions {
  width: number;
  height: number;
  side: ForestSide;
  seed?: number;
}

const hex = (value: string): Rgb => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];

const SKY: Rgb[] = [
  '#080d1f',
  '#0b1228',
  '#0e1832',
  '#12203c',
  '#162a46',
  '#1a344f',
  '#1f3f57',
  '#254a5d',
].map(hex);

/** From the farthest ridge, lost in the mist, to the nearest one. */
const RIDGES: Shades[] = [
  { dark: hex('#22404f'), mid: hex('#284a59'), light: hex('#315664') },
  { dark: hex('#1d3a47'), mid: hex('#234551'), light: hex('#2c525c') },
  { dark: hex('#19343f'), mid: hex('#1f404a'), light: hex('#294f55') },
  { dark: hex('#112a2e'), mid: hex('#173738'), light: hex('#204741') },
  { dark: hex('#0b1e1f'), mid: hex('#112b27'), light: hex('#193a30') },
  { dark: hex('#071314'), mid: hex('#0b1d1a'), light: hex('#122a22') },
];

const TRUNK: Shades = {
  dark: hex('#0c0f12'),
  mid: hex('#17181a'),
  light: hex('#2a2a2b'),
};
const BIG_TRUNK: Shades = {
  dark: hex('#0a0b0d'),
  mid: hex('#141414'),
  light: hex('#262423'),
};
const CANOPY: Shades = {
  dark: hex('#050d0c'),
  mid: hex('#0a1815'),
  light: hex('#12271e'),
};
const MOON: Shades = {
  dark: hex('#cfc79f'),
  mid: hex('#ebe3bd'),
  light: hex('#f8f3d6'),
};
const MOON_GLOW = hex('#2b4a63');
const STAR_DIM = hex('#7d8cab');
const STAR_BRIGHT = hex('#f1f4ff');
const FIREFLY = hex('#eaf78c');
const FIREFLY_GLOW = hex('#8aa63c');
const MUSHROOM_CAP = hex('#b5473c');
const MUSHROOM_STEM = hex('#d9cfb8');
const FLOWER = hex('#9fb7d9');
const ROCK: Shades = {
  dark: hex('#14191c'),
  mid: hex('#232b30'),
  light: hex('#36424a'),
};

/** 4x4 ordered dithering, values in [0, 1). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (value) => (value + 0.5) / 16,
);
const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)];

class Canvas {
  readonly data: Uint8ClampedArray;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }

  set(x: number, y: number, color: Rgb) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
      return;
    }
    const index = (y * this.width + x) * 4;
    this.data[index] = color[0];
    this.data[index + 1] = color[1];
    this.data[index + 2] = color[2];
    this.data[index + 3] = 255;
  }

  clear(x: number, y: number) {
    this.data[(y * this.width + x) * 4 + 3] = 0;
  }
}

/** -1 when the light comes from the low x, 1 from the high x. */
type Light = -1 | 1;

const shadeOf = (
  shades: Shades,
  /** -1 (shadow side) to 1 (lit side) */
  exposure: number,
  random: Random,
): Rgb => {
  const noisy = exposure + (random() - 0.5) * 0.5;
  if (noisy > 0.35) {
    return shades.light;
  }
  if (noisy < -0.3) {
    return shades.dark;
  }
  return shades.mid;
};

const drawSky = (canvas: Canvas, horizon: number) => {
  const { width, height } = canvas;
  for (let y = 0; y < height; y++) {
    const t = Math.min(1, y / horizon);
    for (let x = 0; x < width; x++) {
      const level = Math.pow(t, 1.4) * (SKY.length - 1) + bayer(x, y) - 0.5;
      const index = Math.max(0, Math.min(SKY.length - 1, Math.round(level)));
      canvas.set(x, y, SKY[index]);
    }
  }
};

const drawMoon = (canvas: Canvas, cx: number, cy: number, radius: number) => {
  const glow = radius + Math.max(3, Math.round(radius * 0.7));
  for (let y = -glow; y <= glow; y++) {
    for (let x = -glow; x <= glow; x++) {
      const distance = Math.sqrt(x * x + y * y);
      if (distance <= radius + 0.3) {
        // A few craters, away from the lit rim
        const crater =
          (x + radius * 0.3) ** 2 + (y - radius * 0.2) ** 2 <
            (radius * 0.28) ** 2 ||
          (x - radius * 0.35) ** 2 + (y + radius * 0.4) ** 2 <
            (radius * 0.2) ** 2 ||
          (x - radius * 0.2) ** 2 + (y - radius * 0.55) ** 2 <
            (radius * 0.14) ** 2;
        const rim = distance > radius - 1.2 && x + y > 0;
        canvas.set(
          cx + x,
          cy + y,
          crater || rim
            ? MOON.dark
            : x + y < -radius * 0.5
              ? MOON.light
              : MOON.mid,
        );
      } else if (distance <= glow) {
        const strength = 1 - (distance - radius) / (glow - radius);
        if (strength * 0.9 > bayer(cx + x, cy + y)) {
          canvas.set(cx + x, cy + y, MOON_GLOW);
        }
      }
    }
  }
};

const drawPine = (
  canvas: Canvas,
  random: Random,
  cx: number,
  baseY: number,
  height: number,
  shades: Shades,
  trunk: Shades,
  light: Light,
) => {
  const trunkHeight = Math.max(2, Math.round(height * 0.12));
  const trunkHalf = Math.max(0, Math.round(height / 40));
  const crownHeight = height - trunkHeight;
  const maxHalf = height * (0.2 + random() * 0.06);
  const tiers = Math.max(3, Math.round(crownHeight / (4 + height * 0.07)));
  const top = baseY - height;

  for (let y = 0; y < trunkHeight + 2; y++) {
    for (let x = -trunkHalf; x <= trunkHalf; x++) {
      canvas.set(
        cx + x,
        baseY - y,
        x * light > 0 && trunkHalf > 0 ? trunk.light : trunk.dark,
      );
    }
  }

  for (let row = 0; row < crownHeight; row++) {
    const t = row / crownHeight;
    const tierPosition = ((row * tiers) / crownHeight) % 1;
    const half = maxHalf * (0.12 + 0.88 * t) * (0.4 + 0.6 * tierPosition);
    const jitter = height > 18 ? random() - 0.5 : 0;
    const reach = Math.max(0, Math.round(half + jitter));
    for (let x = -reach; x <= reach; x++) {
      const across = reach === 0 ? 0 : (x / reach) * light;
      // The top of a tier sits in the shadow of the one above
      const exposure = across * 0.9 - (tierPosition < 0.2 && row > 2 ? 0.7 : 0);
      canvas.set(cx + x, top + row, shadeOf(shades, exposure, random));
    }
  }
};

const drawRoundTree = (
  canvas: Canvas,
  random: Random,
  cx: number,
  baseY: number,
  height: number,
  shades: Shades,
  trunk: Shades,
  light: Light,
) => {
  const trunkHeight = Math.round(height * 0.5);
  const trunkHalf = Math.max(0, Math.round(height / 34));
  for (let y = 0; y < trunkHeight; y++) {
    for (let x = -trunkHalf; x <= trunkHalf; x++) {
      canvas.set(
        cx + x,
        baseY - y,
        x * light > 0 && trunkHalf > 0 ? trunk.light : trunk.dark,
      );
    }
  }

  const crownRadius = height * 0.3;
  const blobs = randomInt(random, 4, 6);
  for (let blob = 0; blob < blobs; blob++) {
    const radius = crownRadius * (0.55 + random() * 0.4);
    const bx = cx + (random() - 0.5) * crownRadius * 1.3;
    const by = baseY - height + crownRadius + (random() - 0.5) * crownRadius;
    const reach = Math.ceil(radius);
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        const distance = Math.sqrt(x * x + y * y) + (random() - 0.5) * 0.9;
        if (distance > radius) {
          continue;
        }
        const exposure = ((x * light - y) / radius) * 0.7;
        canvas.set(bx + x, by + y, shadeOf(shades, exposure, random));
      }
    }
  }
};

const ridgeLine = (random: Random, width: number, amplitude: number) => {
  const phase = random() * Math.PI * 2;
  const frequency = (Math.PI * 2 * (0.6 + random() * 0.8)) / width;
  const tilt = (random() - 0.5) * amplitude;
  const line: number[] = [];
  let step = 0;
  for (let x = 0; x < width; x++) {
    if (random() < 0.25) {
      step += randomInt(random, -1, 1);
      step = Math.max(-2, Math.min(2, step));
    }
    line.push(
      Math.sin(x * frequency + phase) * amplitude +
        (x / width - 0.5) * tilt +
        step,
    );
  }
  return line;
};

const drawMist = (
  canvas: Canvas,
  y: number,
  thickness: number,
  color: Rgb,
  strength: number,
) => {
  for (let row = -thickness; row <= thickness; row++) {
    const coverage = (1 - Math.abs(row) / (thickness + 1)) * strength;
    for (let x = 0; x < canvas.width; x++) {
      if (coverage > bayer(x + row, y + row)) {
        canvas.set(x, y + row, color);
      }
    }
  }
};

const drawRidge = (
  canvas: Canvas,
  random: Random,
  index: number,
  baseY: number,
  light: Light,
) => {
  const { width, height } = canvas;
  const shades = RIDGES[index];
  const nearness = index / (RIDGES.length - 1);
  // Far away, a trunk is only a slightly darker stroke in the mist
  const trunk: Shades =
    index >= RIDGES.length - 2
      ? TRUNK
      : { dark: RIDGES[index + 1].dark, mid: shades.dark, light: shades.dark };
  const line = ridgeLine(random, width, 1.5 + nearness * 3);

  for (let x = 0; x < width; x++) {
    const top = Math.round(baseY + line[x]);
    for (let y = top; y < height; y++) {
      canvas.set(x, y, y === top && random() < 0.5 ? shades.mid : shades.dark);
    }
  }

  // Bigger and sparser trees as the ridges come closer
  const minHeight = 16 + nearness * nearness * 44;
  const maxHeight = 27 + nearness * nearness * 72;
  let x = -randomInt(random, 0, 4);
  while (x < width + 4) {
    const treeHeight = Math.min(
      minHeight + random() * (maxHeight - minHeight),
      baseY - 4,
    );
    const ground = baseY + line[Math.max(0, Math.min(width - 1, x))] + 1;
    if (index >= 3 && random() < 0.2) {
      drawRoundTree(
        canvas,
        random,
        x,
        ground,
        treeHeight * 0.8,
        shades,
        trunk,
        light,
      );
    } else {
      drawPine(canvas, random, x, ground, treeHeight, shades, trunk, light);
    }
    x += Math.max(3, Math.round(treeHeight * (0.22 + random() * 0.3)));
  }
};

/** A huge trunk on the outer edge, with its foliage hanging over the scene. */
const drawFrameTree = (canvas: Canvas, random: Random, light: Light) => {
  const { width, height } = canvas;
  const trunkWidth = Math.max(5, Math.round(width * 0.13));

  for (let y = 0; y < height; y++) {
    // Flares out at the roots
    const fromGround = height - y;
    const flare = fromGround < 14 ? Math.round((14 - fromGround) / 3) : 0;
    const edge = trunkWidth + flare + (Math.sin(y / 9) > 0.6 ? 1 : 0);
    for (let x = 0; x < edge; x++) {
      const streak = (x * 7 + Math.floor(y / (3 + (x % 3)))) % 5 === 0;
      const lit = light === 1 ? x >= edge - 2 : x <= 1;
      canvas.set(
        x,
        y,
        lit
          ? random() < 0.75
            ? BIG_TRUNK.light
            : BIG_TRUNK.mid
          : streak
            ? BIG_TRUNK.dark
            : BIG_TRUNK.mid,
      );
    }
  }

  // A branch, then leaves hanging from the top
  const branchY = Math.round(height * 0.1);
  const branchLength = Math.round(width * 0.45);
  for (let x = 0; x < branchLength; x++) {
    const y = branchY - Math.round(x * 0.35);
    const thickness = x < branchLength * 0.5 ? 2 : 1;
    for (let dy = 0; dy < thickness; dy++) {
      canvas.set(trunkWidth + x, y + dy, BIG_TRUNK.mid);
    }
  }

  const depth = Math.round(height * 0.13);
  const clusters = Math.round(width / 5);
  for (let cluster = 0; cluster < clusters; cluster++) {
    const along = cluster / clusters;
    const cx = along * width * 0.85 + (random() - 0.5) * 4;
    // Deeper next to the trunk, thinner toward the page
    const reach = depth * (1 - along * 0.75) * (0.6 + random() * 0.5);
    const radius = 3 + random() * 4;
    for (let y = -radius; y <= reach; y++) {
      const spread = y < reach - radius ? radius : reach - y;
      for (let x = -radius; x <= radius; x++) {
        if (Math.abs(x) > spread + random() * 1.2) {
          continue;
        }
        const hanging = y > reach - radius * 1.5;
        if (hanging && bayer(Math.round(cx + x), Math.round(y)) < 0.35) {
          continue;
        }
        const exposure = (x / radius) * light * 0.6 + (hanging ? 0.3 : -0.2);
        canvas.set(cx + x, y, shadeOf(CANOPY, exposure, random));
      }
    }
  }
};

const drawUndergrowth = (canvas: Canvas, random: Random, light: Light) => {
  const { width, height } = canvas;
  const shades = RIDGES[RIDGES.length - 1];
  const floor = height - 5;

  for (let x = 0; x < width; x++) {
    for (let y = floor + (random() < 0.4 ? 1 : 0); y < height; y++) {
      canvas.set(x, y, CANOPY.dark);
    }
  }

  // Rocks
  for (let rock = 0; rock < Math.max(1, Math.round(width / 40)); rock++) {
    const cx = randomInt(random, 8, width - 6);
    const radius = randomInt(random, 2, 4);
    for (let y = -radius; y <= 0; y++) {
      for (let x = -radius - 1; x <= radius + 1; x++) {
        if (
          (x * x) / ((radius + 1) * (radius + 1)) +
            (y * y) / (radius * radius) >
          1
        ) {
          continue;
        }
        const exposure = (x * light - y * 1.5) / (radius * 1.6) - 0.3;
        canvas.set(cx + x, floor + 1 + y, shadeOf(ROCK, exposure, random));
      }
    }
  }

  // Ferns and grass
  for (let x = 0; x < width; x++) {
    if (random() < 0.55) {
      const blade = randomInt(random, 1, 4);
      const lean = pick(random, [-1, 0, 0, 1]);
      for (let y = 0; y < blade; y++) {
        canvas.set(
          x + (y > 1 ? lean : 0),
          floor - y,
          y === blade - 1 && random() < 0.5 ? shades.light : shades.mid,
        );
      }
    }
    if (random() < 0.07) {
      const fronds = randomInt(random, 4, 7);
      for (let frond = 0; frond < fronds; frond++) {
        const direction = frond % 2 === 0 ? 1 : -1;
        const length = randomInt(random, 3, 7);
        for (let step = 0; step < length; step++) {
          const fx = x + direction * step;
          const fy =
            floor - Math.round(Math.sin((step / length) * 2.2) * (2 + frond));
          canvas.set(fx, fy, direction * light > 0 ? shades.light : shades.mid);
        }
      }
    }
  }

  // Mushrooms and night flowers, a little colour in the dark
  for (let x = 6; x < width - 3; x++) {
    const roll = random();
    if (roll < 0.035) {
      canvas.set(x, floor, MUSHROOM_STEM);
      canvas.set(x, floor - 1, MUSHROOM_STEM);
      canvas.set(x - 1, floor - 2, MUSHROOM_CAP);
      canvas.set(x, floor - 2, MUSHROOM_STEM);
      canvas.set(x + 1, floor - 2, MUSHROOM_CAP);
      canvas.set(x, floor - 3, MUSHROOM_CAP);
      x += 4;
    } else if (roll < 0.075) {
      const stem = randomInt(random, 2, 4);
      for (let y = 0; y < stem; y++) {
        canvas.set(x, floor - y, shades.light);
      }
      canvas.set(x, floor - stem, FLOWER);
      x += 2;
    }
  }
};

/** Dithers the picture away toward the page, so it has no hard border. */
const fadeInnerEdge = (canvas: Canvas) => {
  const { width, height } = canvas;
  const fade = Math.max(4, Math.min(18, Math.round(width * 0.18)));
  for (let offset = 0; offset < fade; offset++) {
    const x = width - 1 - offset;
    const coverage = (offset + 0.5) / fade;
    for (let y = 0; y < height; y++) {
      if (coverage < bayer(x, y)) {
        canvas.clear(x, y);
      }
    }
  }
};

const mirror = (canvas: Canvas) => {
  const { width, height, data } = canvas;
  const row = new Uint8ClampedArray(width * 4);
  for (let y = 0; y < height; y++) {
    const start = y * width * 4;
    row.set(data.subarray(start, start + width * 4));
    for (let x = 0; x < width; x++) {
      data.set(
        row.subarray((width - 1 - x) * 4, (width - x) * 4),
        start + x * 4,
      );
    }
  }
};

/**
 * Builds the forest of one margin. The picture is drawn with the page on its
 * right (left margin) and mirrored for the right margin.
 */
export const createForestScene = ({
  width,
  height,
  side,
  seed = 20261215,
}: ForestOptions): ForestScene => {
  width = Math.max(1, Math.floor(width));
  height = Math.max(1, Math.floor(height));
  const random = createRandom(seed + (side === 'left' ? 0 : 7919));
  const canvas = new Canvas(width, height);
  // The moon hangs over the left margin: in the unmirrored drawing it lights
  // the left forest from the page side, and the right one from the page too.
  const light: Light = 1;
  const horizon = Math.max(1, Math.round(height * 0.42));
  const toScreenX = (x: number) => (side === 'left' ? x : width - 1 - x);

  drawSky(canvas, horizon);

  const stars: Star[] = [];
  const starCount = Math.round((width * horizon) / 70);
  for (let star = 0; star < starCount; star++) {
    const x = randomInt(random, 0, width - 1);
    const y = Math.floor(Math.pow(random(), 1.5) * horizon * 0.95);
    const bright = random() < 0.25;
    canvas.set(x, y, bright ? STAR_BRIGHT : STAR_DIM);
    if (bright && random() < 0.4) {
      canvas.set(x - 1, y, STAR_DIM);
      canvas.set(x + 1, y, STAR_DIM);
      canvas.set(x, y - 1, STAR_DIM);
      canvas.set(x, y + 1, STAR_DIM);
    }
    if (random() < 0.4) {
      stars.push({
        x: toScreenX(x),
        y,
        phase: random() * Math.PI * 2,
        speed: 0.4 + random() * 1.2,
      });
    }
  }

  if (side === 'left') {
    const radius = Math.max(4, Math.min(11, Math.round(width * 0.12)));
    drawMoon(
      canvas,
      Math.round(width * 0.58),
      Math.round(height * 0.2),
      radius,
    );
  }

  const firstRidge = horizon;
  const lastRidge = height - 6;
  RIDGES.forEach((shades, index) => {
    const progress = index / (RIDGES.length - 1);
    const baseY = Math.round(
      firstRidge + (lastRidge - firstRidge) * Math.pow(progress, 0.85),
    );
    if (index > 0) {
      drawMist(canvas, baseY - 3, 4, RIDGES[index - 1].light, 0.55);
    }
    drawRidge(canvas, random, index, baseY, light);
  });

  drawUndergrowth(canvas, random, light);
  drawFrameTree(canvas, random, light);
  fadeInnerEdge(canvas);

  const fireflies: Firefly[] = [];
  const fireflyCount = Math.max(3, Math.round((width * height) / 1100));
  for (let firefly = 0; firefly < fireflyCount; firefly++) {
    fireflies.push({
      x: toScreenX(randomInt(random, 4, Math.max(5, width - 8))),
      y: randomInt(random, Math.round(height * 0.5), height - 8),
      radiusX: 2 + random() * 6,
      radiusY: 1 + random() * 4,
      phase: random() * Math.PI * 2,
      speed: 0.15 + random() * 0.35,
      blink: 0.5 + random() * 1.1,
    });
  }

  if (side === 'right') {
    mirror(canvas);
  }

  return { width, height, base: canvas.data, stars, fireflies };
};

/**
 * Paints the scene at a given time into `target` (RGBA, same size as the
 * scene): the still picture, then what moves over it.
 */
export const paintForestFrame = (
  scene: ForestScene,
  seconds: number,
  target: Uint8ClampedArray,
) => {
  const { width, height, base } = scene;
  target.set(base);

  const put = (x: number, y: number, color: Rgb) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= width || y >= height) {
      return;
    }
    const index = (y * width + x) * 4;
    // Never paint over what the edge fade removed
    if (base[index + 3] === 0) {
      return;
    }
    target[index] = color[0];
    target[index + 1] = color[1];
    target[index + 2] = color[2];
  };

  for (const star of scene.stars) {
    if (Math.sin(seconds * star.speed + star.phase) > 0.55) {
      put(star.x, star.y, STAR_BRIGHT);
    }
  }

  for (const firefly of scene.fireflies) {
    const glow = Math.sin(seconds * firefly.blink + firefly.phase);
    if (glow < -0.2) {
      continue;
    }
    const angle = seconds * firefly.speed + firefly.phase;
    const x = firefly.x + Math.cos(angle) * firefly.radiusX;
    const y = firefly.y + Math.sin(angle * 1.7) * firefly.radiusY;
    if (glow > 0.5) {
      put(x - 1, y, FIREFLY_GLOW);
      put(x + 1, y, FIREFLY_GLOW);
      put(x, y - 1, FIREFLY_GLOW);
      put(x, y + 1, FIREFLY_GLOW);
    }
    put(x, y, glow > 0.1 ? FIREFLY : FIREFLY_GLOW);
  }
};
