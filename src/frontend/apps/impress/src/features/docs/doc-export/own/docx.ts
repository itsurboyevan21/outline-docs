/**
 * Word (.docx) writer, written for this project on the MIT `docx` library.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ParagraphChild,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

import type { Align, ExportNode, ExportPicture, Run } from './model';

/** Twips (1/20 pt) of one level of nesting. */
const INDENT = 360;
/** Width of the text area of an A4 page with 2.54 cm margins, in twips. */
const PAGE_WIDTH = 9026;
/** The same width in CSS pixels, pictures never get wider. */
const PAGE_WIDTH_PX = 600;

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

const hex = (color?: string) => color?.replace('#', '');

const alignment = (align?: Align) =>
  align === 'center'
    ? AlignmentType.CENTER
    : align === 'right'
      ? AlignmentType.RIGHT
      : align === 'justify'
        ? AlignmentType.JUSTIFIED
        : undefined;

const shading = (color?: string) =>
  color
    ? { type: ShadingType.CLEAR, fill: hex(color), color: 'auto' }
    : undefined;

const textRuns = (run: Run): TextRun[] =>
  // A line break inside a paragraph is its own instruction in Word
  run.text.split('\n').map(
    (text, index) =>
      new TextRun({
        text,
        break: index ? 1 : undefined,
        bold: run.bold,
        italics: run.italic,
        underline: run.underline ? {} : undefined,
        strike: run.strike,
        font: run.code ? 'Courier New' : undefined,
        color: run.href ? '0563C1' : hex(run.color),
        shading: shading(run.background || (run.code ? '#f0f0f0' : undefined)),
      }),
  );

const children = (runs: Run[]): ParagraphChild[] =>
  runs.flatMap((run): ParagraphChild[] =>
    run.href
      ? [new ExternalHyperlink({ link: run.href, children: textRuns(run) })]
      : textRuns(run),
  );

/** Fits a picture in `maxWidth` CSS pixels, keeping its proportions. */
export const fitPicture = (picture: ExportPicture, maxWidth: number) => {
  const scale = Math.min(1, maxWidth / Math.max(1, picture.width));
  return {
    width: Math.max(1, Math.round(picture.width * scale)),
    height: Math.max(1, Math.round(picture.height * scale)),
  };
};

const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const noBorders = {
  top: noBorder,
  bottom: noBorder,
  left: noBorder,
  right: noBorder,
};

const toBlocks = (
  nodes: ExportNode[],
  widthTwips: number,
): (Paragraph | Table)[] => {
  const blocks: (Paragraph | Table)[] = [];
  const widthPx = (widthTwips / PAGE_WIDTH) * PAGE_WIDTH_PX;

  for (const node of nodes) {
    const left = node.depth * INDENT;
    switch (node.kind) {
      case 'paragraph':
        blocks.push(
          new Paragraph({
            children: children(node.runs),
            alignment: alignment(node.align),
            shading: shading(node.background),
            indent: { left },
            spacing: { after: 120 },
          }),
        );
        break;
      case 'quote':
        blocks.push(
          new Paragraph({
            children: children(node.runs),
            indent: { left: left + INDENT },
            border: {
              left: { style: BorderStyle.SINGLE, size: 18, color: 'BBBBBB' },
            },
            spacing: { after: 120 },
          }),
        );
        break;
      case 'heading':
        blocks.push(
          new Paragraph({
            children: children(node.runs),
            heading: HEADINGS[node.level - 1],
            alignment: alignment(node.align),
            indent: { left },
            spacing: { before: 240, after: 120 },
          }),
        );
        break;
      case 'listItem':
        blocks.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${node.marker}\t` }),
              ...children(node.runs),
            ],
            alignment: alignment(node.align),
            indent: { left: left + INDENT, hanging: INDENT },
            tabStops: [{ type: 'left', position: left + INDENT }],
            spacing: { after: 60 },
          }),
        );
        break;
      case 'code':
        node.text.split('\n').forEach((line) =>
          blocks.push(
            new Paragraph({
              children: [
                new TextRun({ text: line, font: 'Courier New', size: 20 }),
              ],
              shading: shading('#f0f0f0'),
              indent: { left },
            }),
          ),
        );
        blocks.push(new Paragraph({ children: [] }));
        break;
      case 'callout':
        blocks.push(
          new Paragraph({
            children: [
              new TextRun({ text: node.emoji ? `${node.emoji}  ` : '' }),
              ...children(node.runs),
            ],
            shading: shading(node.background),
            indent: { left },
            spacing: { before: 120, after: 120 },
          }),
        );
        break;
      case 'picture': {
        const size = fitPicture(node.picture, widthPx - (left / INDENT) * 24);
        blocks.push(
          new Paragraph({
            children: [
              new ImageRun({
                type: node.picture.mimeType === 'image/jpeg' ? 'jpg' : 'png',
                data: node.picture.data,
                transformation: size,
              }),
            ],
            alignment: alignment(node.align),
            indent: { left },
          }),
        );
        if (node.caption) {
          blocks.push(
            new Paragraph({
              children: [
                new TextRun({ text: node.caption, italics: true, size: 18 }),
              ],
              alignment: alignment(node.align),
              indent: { left },
              spacing: { after: 120 },
            }),
          );
        }
        break;
      }
      case 'table':
        blocks.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: node.rows.map(
              (row) =>
                new TableRow({
                  children: row.flatMap((cell) =>
                    cell
                      ? [
                          new TableCell({
                            columnSpan: cell.colspan,
                            rowSpan: cell.rowspan,
                            shading: shading(
                              cell.background ||
                                (cell.header ? '#f3f3f3' : undefined),
                            ),
                            children: [
                              new Paragraph({
                                children: children(
                                  cell.header
                                    ? cell.runs.map((run) => ({
                                        ...run,
                                        bold: true,
                                      }))
                                    : cell.runs,
                                ),
                                alignment: alignment(cell.align),
                              }),
                            ],
                          }),
                        ]
                      : [],
                  ),
                }),
            ),
          }),
          new Paragraph({ children: [] }),
        );
        break;
      case 'columns': {
        const total = node.columns.reduce((sum, c) => sum + c.width, 0);
        const widths = node.columns.map((column) =>
          Math.floor((widthTwips * column.width) / total),
        );
        blocks.push(
          new Table({
            layout: TableLayoutType.FIXED,
            width: { size: widthTwips, type: WidthType.DXA },
            columnWidths: widths,
            borders: {
              ...noBorders,
              insideHorizontal: noBorder,
              insideVertical: noBorder,
            },
            rows: [
              new TableRow({
                children: node.columns.map(
                  (column, index) =>
                    new TableCell({
                      width: { size: widths[index], type: WidthType.DXA },
                      borders: noBorders,
                      // A cell must hold at least one paragraph.
                      children: [
                        ...toBlocks(column.nodes, widths[index] - 200),
                        new Paragraph({ children: [] }),
                      ],
                    }),
                ),
              }),
            ],
          }),
        );
        break;
      }
      case 'divider':
        blocks.push(
          new Paragraph({
            children: [],
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 6, color: 'BBBBBB' },
            },
            spacing: { after: 120 },
          }),
        );
        break;
      case 'pageBreak':
        blocks.push(new Paragraph({ children: [new PageBreak()] }));
        break;
    }
  }
  return blocks;
};

export const toDocx = async (
  nodes: ExportNode[],
  options: { title: string },
): Promise<Blob> => {
  const document = new Document({
    title: options.title,
    styles: {
      default: {
        document: { run: { font: 'Arial', size: 22 } },
      },
    },
    sections: [{ children: toBlocks(nodes, PAGE_WIDTH) }],
  });
  return Packer.toBlob(document);
};
