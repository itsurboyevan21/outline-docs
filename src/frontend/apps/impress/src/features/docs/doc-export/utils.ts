import type { QueryClient } from '@tanstack/react-query';
import { Canvg } from 'canvg';

import { KEY_DOC, getDoc } from '@/docs/doc-management/api/useDoc';

const WINDOWS_RESERVED_FILENAME =
  /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Text replacing an image that cannot be exported, followed by its caption,
 * else its name, so that the reader knows which image is missing.
 */
export const getImageUnavailableText = (
  unavailableText: string,
  { caption, name }: { caption?: string; name?: string },
): string => {
  const label = caption || name;

  return `⚠️ ${unavailableText}${label ? ` (${label})` : ''}`;
};

/**
 * Recursively collects the distinct doc ids referenced by
 * `interlinkingLinkInline` inline content nodes across a block tree,
 * including nested blocks (lists, callouts) and table cells. A link with a
 * label shows it instead of the title, its doc is not needed.
 */
export function collectInterlinkingDocIds(blocks: unknown[]): string[] {
  const docIds = new Set<string>();

  const collectFromInlineContent = (content: unknown) => {
    if (!Array.isArray(content)) {
      return;
    }
    content.forEach((item) => {
      if (!isRecord(item) || item.type !== 'interlinkingLinkInline') {
        return;
      }
      const props = item.props;
      if (
        isRecord(props) &&
        typeof props.docId === 'string' &&
        props.docId &&
        !props.label
      ) {
        docIds.add(props.docId);
      }
    });
  };

  const walkBlocks = (items: unknown[]) => {
    items.forEach((block) => {
      if (!isRecord(block)) {
        return;
      }

      const content = block.content;
      if (Array.isArray(content)) {
        collectFromInlineContent(content);
      } else if (isRecord(content) && Array.isArray(content.rows)) {
        // Table content: { type: "tableContent", rows: [{ cells: [...] }] }
        content.rows.forEach((row) => {
          if (!isRecord(row) || !Array.isArray(row.cells)) {
            return;
          }
          row.cells.forEach((cell) => {
            collectFromInlineContent(isRecord(cell) ? cell.content : cell);
          });
        });
      }

      if (Array.isArray(block.children)) {
        walkBlocks(block.children);
      }
    });
  };

  walkBlocks(blocks);

  return Array.from(docIds);
}

/**
 * Resolves the titles of every doc referenced by an `interlinkingLinkInline`
 * node in a block tree. Export mappings call inline content mappings
 * synchronously, so this must run once up front rather than inside the
 * mapping functions themselves; a doc with no title, or that fails to
 * resolve (deleted, no access, ...), falls back to its relative URL, same
 * as the live editor's `LinkSelected` display.
 *
 * A doc already in the query cache is not requested again: the editor has
 * loaded every interlink it displays, and the export reuses the titles shown
 * to the user, even when they are stale.
 */
export async function resolveInterlinkTitles(
  blocks: unknown[],
  queryClient: QueryClient,
): Promise<Map<string, string>> {
  const docIds = collectInterlinkingDocIds(blocks);
  const titleMap = new Map<string, string>();

  await Promise.all(
    docIds.map(async (docId) => {
      const href = `/docs/${docId}/`;
      try {
        // A static stale time returns the cached doc as it is, stale or not
        const linkedDoc = await queryClient.query({
          queryKey: [KEY_DOC, { id: docId }],
          queryFn: () => getDoc({ id: docId }),
          staleTime: 'static',
        });
        titleMap.set(docId, linkedDoc.title || href);
      } catch {
        titleMap.set(docId, href);
      }
    }),
  );

  return titleMap;
}

/**
 * Converts a document title into a safe filename for exported files.
 */
export function getExportFilename(title: string): string {
  const filename = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[<>:"/\\|?*]/g, '-')
    .split('')
    .map((character) => (character.charCodeAt(0) < 32 ? '-' : character))
    .join('')
    .replace(/[. ]+$/g, '');

  if (!filename) {
    return 'document';
  }

  return WINDOWS_RESERVED_FILENAME.test(filename) ? `_${filename}` : filename;
}

/**
 * Triggers a browser download of a Blob with the given filename.
 *
 * @param blob - The data to download.
 * @param filename - The name the downloaded file should have.
 */
export function downloadFile(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

/**
 * Converts an SVG string into a PNG image and returns it as a data URL with dimensions.
 *
 * This function creates a canvas, parses the SVG, calculates the appropriate height
 * to preserve the aspect ratio, and renders the SVG onto the canvas using Canvg.
 *
 * @param {string} svgText - The raw SVG markup to convert.
 * @param {number} width - The desired width of the output PNG (height is auto-calculated to preserve aspect ratio).
 * @returns {Promise<{ png: string; width: number; height: number }>} A Promise that resolves to an object containing the PNG data URL and its dimensions.
 *
 * @throws Will throw an error if the canvas context cannot be initialized.
 */
export async function convertSvgToPng(
  svgText: string,
  width?: number,
): Promise<{ png: string; width: number; height: number }> {
  // Create a canvas and render the SVG onto it
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {
    alpha: true,
  });

  if (!ctx) {
    throw new Error('Canvas context is null');
  }

  // Parse SVG to get original dimensions
  const parser = new DOMParser();
  const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgElement = svgDoc.documentElement;

  // Get viewBox or fallback to width/height attributes
  let calculatedHeight: number | undefined;
  const svgWidth = svgElement.getAttribute?.('width');
  const svgHeight = svgElement.getAttribute?.('height');
  const viewBox = svgElement.getAttribute('viewBox')?.split(' ').map(Number);

  const originalWidth = svgWidth ? parseInt(svgWidth) : viewBox?.[2];
  const originalHeight = svgHeight ? parseInt(svgHeight) : viewBox?.[3];

  const svg = Canvg.fromString(ctx, svgText);

  const FALLBACK_WIDTH = 536;

  // Resize if width provided, preserving aspect ratio
  if (originalWidth && originalHeight && width) {
    const aspectRatio = originalHeight / originalWidth;
    calculatedHeight = Math.round(width * aspectRatio);
    svg.resize(width, calculatedHeight, true);
  } else if (!width && !originalWidth) {
    svg.resize(FALLBACK_WIDTH, undefined, true);
  }

  await svg.render();

  const returnWidth = width || originalWidth || FALLBACK_WIDTH;
  const returnHeight = calculatedHeight || originalHeight || returnWidth;

  return {
    png: canvas.toDataURL('image/png'),
    width: returnWidth,
    height: returnHeight,
  };
}

/**
 * Converts any raster format (PNG, WebP, JPEG, ...) into a PNG data URL via canvas.
 *
 * This function creates a canvas, draws the image to it, and returns its data URL and size.
 *
 * @param {Blob} blob - The raw raster image to convert.
 * @param {number} width - The desired width of the output PNG (height is auto-calculated to preserve aspect ratio).
 * @returns {Promise<{ png: string; width: number; height: number }>} A Promise that resolves to an object containing the PNG data URL and its dimensions.
 *
 * @throws Will throw an error if the canvas context cannot be initialized.
 */
// Convert any raster format (PNG, WebP, JPEG, …) to a PNG data URL via
// canvas, so that formats the Typst engine of the PDF export cannot decode
// (e.g. WebP) are transcoded to PNG, which it embeds.
export async function convertBlobToPng(
  blob: Blob,
  width?: number,
): Promise<{ png: string; width: number; height: number } | undefined> {
  if (typeof window === 'undefined') {
    return;
  }
  const bmp = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');

    let calculatedHeight: number | undefined;
    // Resize if width provided, preserving aspect ratio
    if (width) {
      canvas.width = width;
      const aspectRatio = bmp.height / bmp.width;
      calculatedHeight = Math.round(width * aspectRatio);
      canvas.height = calculatedHeight;
    } else {
      canvas.width = bmp.width;
      canvas.height = bmp.height;
    }

    const ctx = canvas.getContext('2d', {
      alpha: true,
    });
    if (!ctx) {
      throw new Error('Canvas context is null');
    }
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return {
      png: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    bmp.close();
  }
}
