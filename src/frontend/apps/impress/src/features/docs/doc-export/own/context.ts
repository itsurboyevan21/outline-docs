/**
 * What the export model needs from the browser: pictures fetched and turned
 * into PNG, formulas and diagrams drawn.
 */
import { renderDiagramToImage } from '@blocknote/diagram-block';

import { exportCorsResolveFileUrl } from '../api/exportResolveFileUrl';
import { convertSvgToPng } from '../utils';

import { latexToSvg } from './math';
import type { ExportContext, ExportPicture } from './model';

/** Wider pictures are scaled down: they would only make the file heavier. */
const MAX_PIXELS = 1600;
/** Width of the text column of the editor, a picture is never shown wider. */
const MAX_DISPLAY_WIDTH = 760;

const dataUrlToBytes = (dataUrl: string): Uint8Array =>
  Uint8Array.from(atob(dataUrl.split(',')[1]), (char) => char.charCodeAt(0));

const rasterToPng = async (
  blob: Blob,
  displayWidth?: number,
): Promise<ExportPicture | undefined> => {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, MAX_PIXELS / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return undefined;
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const width = Math.min(displayWidth || bitmap.width, MAX_DISPLAY_WIDTH);
    return {
      data: dataUrlToBytes(canvas.toDataURL('image/png')),
      mimeType: 'image/png',
      width,
      height: Math.round((width * bitmap.height) / bitmap.width),
    };
  } finally {
    bitmap.close();
  }
};

export const createExportContext = (
  docId: string,
  options: Pick<ExportContext, 'interlinkTitles' | 'imageUnavailableText'>,
): ExportContext => ({
  ...options,
  docUrl: (id) => `${window.location.origin}/docs/${id}/`,
  loadPicture: async (url, width) => {
    try {
      const blob = await exportCorsResolveFileUrl(docId, url);
      if (typeof blob === 'string') {
        return undefined;
      }
      if (blob.type.includes('svg')) {
        const svg = await convertSvgToPng(await blob.text(), width);
        return {
          data: dataUrlToBytes(svg.png),
          mimeType: 'image/png',
          width: Math.min(svg.width, MAX_DISPLAY_WIDTH),
          height: Math.round(
            (Math.min(svg.width, MAX_DISPLAY_WIDTH) * svg.height) / svg.width,
          ),
        };
      }
      return await rasterToPng(blob, width);
    } catch (error) {
      console.error(`Failed to export image: ${url}`, error);
      return undefined;
    }
  },
  renderMath: async (latex) => {
    try {
      const formula = latexToSvg(latex);
      if (!formula) {
        return undefined;
      }
      // Drawn at twice its size, so it stays sharp when printed.
      const png = await convertSvgToPng(formula.svg, formula.width * 2);
      return {
        data: dataUrlToBytes(png.png),
        mimeType: 'image/png',
        width: formula.width,
        height: formula.height,
      };
    } catch {
      return undefined;
    }
  },
  renderDiagram: async (source) => {
    try {
      const result = await renderDiagramToImage(source);
      if (result.error !== undefined) {
        return undefined;
      }
      return {
        data: result.image.data,
        mimeType: 'image/png',
        width: Math.min(result.image.width, MAX_DISPLAY_WIDTH),
        height: Math.round(
          (Math.min(result.image.width, MAX_DISPLAY_WIDTH) *
            result.image.height) /
            result.image.width,
        ),
      };
    } catch {
      return undefined;
    }
  },
});
