/** Browser side of chart making: embed fonts, turn the drawing into a PNG. */
import { PreparedSvg, withFontCss } from './chartPrompt';

const FONT_FETCH_TIMEOUT = 8000;
const MAX_FONT_FILES = 12;

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unreadable file'));
    reader.readAsDataURL(blob);
  });

const fontCache = new Map<string, Promise<string>>();

/**
 * A stylesheet of web fonts with its font files embedded. An image cannot
 * load anything from the network, fonts included, so they travel inside it.
 */
const embedFontStylesheet = (url: string): Promise<string> => {
  const cached = fontCache.get(url);
  if (cached) {
    return cached;
  }
  const loading = (async () => {
    const signal = AbortSignal.timeout(FONT_FETCH_TIMEOUT);
    let css = await (await fetch(url, { signal })).text();
    // Latin is enough for a chart, and keeps the image light
    const faces = css.match(/@font-face\s*{[^}]*}/g) ?? [];
    const latin = faces.filter(
      (face) => !/unicode-range/i.test(face) || /U\+0000-00FF/i.test(face),
    );
    css = (latin.length ? latin : faces).slice(0, MAX_FONT_FILES).join('\n');
    const files = [...new Set(css.match(/https:\/\/[^)'"\s]+/g) ?? [])];
    const embedded = await Promise.all(
      files.map(async (file) => {
        const blob = await (await fetch(file, { signal })).blob();
        return [file, await toDataUrl(blob)] as const;
      }),
    );
    for (const [file, data] of embedded) {
      css = css.split(file).join(data);
    }
    return css;
  })();
  fontCache.set(url, loading);
  loading.catch(() => fontCache.delete(url));
  return loading;
};

/** The drawing with its fonts inside. A font that cannot load is skipped. */
export const embedFonts = async (prepared: PreparedSvg): Promise<string> => {
  const sheets = await Promise.all(
    prepared.fontStylesheets.map((url) =>
      embedFontStylesheet(url).catch(() => ''),
    ),
  );
  return withFontCss(prepared.svg, sheets.filter(Boolean).join('\n'));
};

export const svgToDataUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('The drawing could not be rendered.'));
    image.src = src;
  });

/** Render a self-contained SVG as a PNG, twice its size for sharp screens. */
export const svgToPng = async (
  svg: string,
  width: number,
  height: number,
  scale = 2,
): Promise<Blob> => {
  const image = await loadImage(svgToDataUrl(svg));
  // Embedded fonts are decoded lazily: give them a frame before drawing
  await image.decode?.().catch(() => undefined);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('The drawing could not be rendered.');
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error('The drawing could not be rendered.')),
      'image/png',
    ),
  );
};
