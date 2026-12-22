/**
 * PDF writer, written for this project on the MIT `pdfmake` library.
 *
 * `toPdfDefinition` is pure, so it is tested without a browser; `toPdf`
 * loads pdfmake and its font only when a PDF is asked for.
 */
import emojiRegex from 'emoji-regex';

import type { Align, ExportNode, ExportPicture, Run } from './model';

type Pdf = Record<string, unknown>;

/** Points of one level of nesting. */
const INDENT = 18;
/** Width of the text area of an A4 page with the margins below, in points. */
const PAGE_WIDTH = 595.28 - 2 * 56;
const PX_TO_PT = 0.75;
const HEADING_SIZES = [22, 17, 14, 12, 11, 11];

const EMOJI = emojiRegex();

/**
 * The font embedded in the PDF has no emoji and no box glyphs: without this
 * they would print as empty squares.
 */
export const pdfSafeText = (text: string): string =>
  text
    .replace(/☑/g, '[x]')
    .replace(/☐/g, '[ ]')
    .replace(EMOJI, '')
    .replace(/[\uFE0F\u200D]/g, '');

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
};

const pictureUrl = (picture: ExportPicture) =>
  `data:${picture.mimeType};base64,${toBase64(picture.data)}`;

const runPdf = (run: Run): Pdf => ({
  text: pdfSafeText(run.text),
  ...(run.bold ? { bold: true } : {}),
  ...(run.italic ? { italics: true } : {}),
  ...(run.underline || run.strike
    ? {
        decoration: [
          ...(run.underline ? ['underline'] : []),
          ...(run.strike ? ['lineThrough'] : []),
        ],
      }
    : {}),
  ...(run.href
    ? { link: run.href, color: '#0563c1' }
    : run.color
      ? { color: run.color }
      : {}),
  ...(run.background || run.code
    ? { background: run.background || '#f0f0f0' }
    : {}),
});

const runsPdf = (runs: Run[]): Pdf[] =>
  runs.length ? runs.map(runPdf) : [{ text: '' }];

const alignment = (align?: Align) => (align ? { alignment: align } : {});

/** A one-cell table: the way to give a block a background or a side rule. */
const box = (
  inner: Pdf,
  left: number,
  options: { fill?: string; rule?: boolean },
): Pdf => ({
  margin: [left, 2, 0, 8],
  table: { widths: ['*'], body: [[{ ...inner, fillColor: options.fill }]] },
  layout: {
    hLineWidth: () => 0,
    vLineWidth: (index: number) => (options.rule && index === 0 ? 3 : 0),
    vLineColor: () => '#bbbbbb',
    paddingLeft: () => 8,
    paddingRight: () => 8,
    paddingTop: () => (options.fill ? 6 : 2),
    paddingBottom: () => (options.fill ? 6 : 2),
  },
});

const toContent = (nodes: ExportNode[], width: number): Pdf[] => {
  const content: Pdf[] = [];

  for (const node of nodes) {
    const left = node.depth * INDENT;
    switch (node.kind) {
      case 'paragraph': {
        const runs = node.background
          ? node.runs.map((run) => ({
              ...run,
              background: run.background || node.background,
            }))
          : node.runs;
        content.push({
          text: runsPdf(runs),
          margin: [left, 0, 0, 6],
          ...alignment(node.align),
        });
        break;
      }
      case 'quote':
        content.push(
          box({ text: runsPdf(node.runs), color: '#555555' }, left, {
            rule: true,
          }),
        );
        break;
      case 'heading':
        content.push({
          text: runsPdf(node.runs),
          fontSize: HEADING_SIZES[node.level - 1],
          bold: true,
          margin: [left, 10, 0, 6],
          ...alignment(node.align),
        });
        break;
      case 'listItem':
        content.push({
          columns: [
            { width: 'auto', text: pdfSafeText(node.marker) },
            { width: '*', text: runsPdf(node.runs), ...alignment(node.align) },
          ],
          columnGap: 6,
          margin: [left + 4, 0, 0, 3],
        });
        break;
      case 'code':
        content.push(
          box(
            {
              text: pdfSafeText(node.text),
              fontSize: 9,
              preserveLeadingSpaces: true,
            },
            left,
            { fill: '#f0f0f0' },
          ),
        );
        break;
      case 'callout':
        content.push(
          box({ text: runsPdf(node.runs) }, left, { fill: node.background }),
        );
        break;
      case 'picture': {
        const natural = node.picture.width * PX_TO_PT;
        content.push({
          image: pictureUrl(node.picture),
          width: Math.max(1, Math.min(natural, width - left)),
          margin: [left, 4, 0, node.caption ? 2 : 8],
          ...alignment(node.align),
        });
        if (node.caption) {
          content.push({
            text: pdfSafeText(node.caption),
            italics: true,
            fontSize: 9,
            margin: [left, 0, 0, 8],
            ...alignment(node.align),
          });
        }
        break;
      }
      case 'table':
        content.push({
          margin: [left, 4, 0, 10],
          table: {
            widths: Array.from({ length: node.columns }, () => '*'),
            body: node.rows.map((row) =>
              row.map((cell) =>
                cell
                  ? {
                      text: runsPdf(
                        cell.header
                          ? cell.runs.map((run) => ({ ...run, bold: true }))
                          : cell.runs,
                      ),
                      ...(cell.colspan > 1 ? { colSpan: cell.colspan } : {}),
                      ...(cell.rowspan > 1 ? { rowSpan: cell.rowspan } : {}),
                      fillColor:
                        cell.background ||
                        (cell.header ? '#f3f3f3' : undefined),
                      ...alignment(cell.align),
                    }
                  : // pdfmake wants a placeholder under every span
                    {},
              ),
            ),
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#999999',
            vLineColor: () => '#999999',
          },
        });
        break;
      case 'columns': {
        const gap = 16;
        const total = node.columns.reduce((sum, c) => sum + c.width, 0);
        const usable = width - gap * (node.columns.length - 1);
        content.push({
          columnGap: gap,
          margin: [0, 0, 0, 4],
          columns: node.columns.map((column) => {
            const columnWidth = (usable * column.width) / total;
            return {
              width: columnWidth,
              stack: toContent(column.nodes, columnWidth),
            };
          }),
        });
        break;
      }
      case 'divider':
        content.push({
          margin: [0, 6, 0, 10],
          canvas: [
            {
              type: 'line',
              x1: 0,
              y1: 0,
              x2: width,
              y2: 0,
              lineWidth: 0.5,
              lineColor: '#bbbbbb',
            },
          ],
        });
        break;
      case 'pageBreak':
        content.push({ text: '', pageBreak: 'after' });
        break;
    }
  }
  return content;
};

export const toPdfDefinition = (
  nodes: ExportNode[],
  options: { title: string; lang?: string },
): Pdf => ({
  info: { title: options.title },
  ...(options.lang ? { language: options.lang } : {}),
  pageSize: 'A4',
  pageMargins: [56, 56, 56, 56],
  defaultStyle: { fontSize: 11, lineHeight: 1.25 },
  content: toContent(nodes, PAGE_WIDTH),
});

export const toPdf = async (
  nodes: ExportNode[],
  options: { title: string; lang?: string },
): Promise<Blob> => {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  pdfMake.addVirtualFileSystem(fonts);
  return pdfMake.createPdf(toPdfDefinition(nodes, options)).getBlob();
};
