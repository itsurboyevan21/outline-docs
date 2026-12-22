/**
 * The export model: a document reduced to what a Word, OpenDocument or PDF
 * file can hold. The three writers of this folder only read this model, they
 * know nothing of the editor.
 *
 * Written for this project. It reads the block JSON of the editor, a
 * documented data format, and nothing else.
 */
import { COLORS_DEFAULT } from '@blocknote/core';

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  /** Hex colors, with the leading `#`. */
  color?: string;
  background?: string;
  href?: string;
}

export type Align = 'left' | 'center' | 'right' | 'justify';

export interface ExportPicture {
  /** PNG or JPEG bytes. */
  data: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
  /** Display size, in CSS pixels. */
  width: number;
  height: number;
}

interface Base {
  /** Nesting under other blocks: 0 at the root of the page or of a column. */
  depth: number;
}

export interface TextNode extends Base {
  kind: 'paragraph' | 'quote';
  runs: Run[];
  align?: Align;
  background?: string;
}
export interface HeadingNode extends Base {
  kind: 'heading';
  level: 1 | 2 | 3 | 4 | 5 | 6;
  runs: Run[];
  align?: Align;
}
export interface ListItemNode extends Base {
  kind: 'listItem';
  /** What stands before the item: "•", "3.", "☐" or "☑". */
  marker: string;
  runs: Run[];
  align?: Align;
}
export interface CodeNode extends Base {
  kind: 'code';
  text: string;
}
export interface CalloutNode extends Base {
  kind: 'callout';
  emoji: string;
  runs: Run[];
  background: string;
}
export interface PictureNode extends Base {
  kind: 'picture';
  picture: ExportPicture;
  caption?: string;
  align?: Align;
}
export interface TableCell {
  runs: Run[];
  header: boolean;
  colspan: number;
  rowspan: number;
  background?: string;
  align?: Align;
}
export interface TableNode extends Base {
  kind: 'table';
  /**
   * A full grid: every row has `columns` entries, `null` where a cell of a
   * previous column or row spans over the position.
   */
  rows: (TableCell | null)[][];
  columns: number;
}
export interface ColumnsNode extends Base {
  kind: 'columns';
  columns: { width: number; nodes: ExportNode[] }[];
}
export interface RuleNode extends Base {
  kind: 'divider' | 'pageBreak';
}

export type ExportNode =
  | TextNode
  | HeadingNode
  | ListItemNode
  | CodeNode
  | CalloutNode
  | PictureNode
  | TableNode
  | ColumnsNode
  | RuleNode;

export interface ExportContext {
  /** The picture behind a url, or `undefined` when it cannot be fetched. */
  loadPicture: (
    url: string,
    width?: number,
  ) => Promise<ExportPicture | undefined>;
  /** A formula as a picture, or `undefined` when the LaTeX is invalid. */
  renderMath: (latex: string) => Promise<ExportPicture | undefined>;
  /** A Mermaid diagram as a picture, or `undefined` when it is invalid. */
  renderDiagram: (source: string) => Promise<ExportPicture | undefined>;
  /** Titles of the linked docs, by doc id. */
  interlinkTitles: Map<string, string>;
  /** Absolute url of a doc, for the links between docs. */
  docUrl: (docId: string) => string;
  /** "This image could not be exported." */
  imageUnavailableText: string;
}

type Loose = Record<string, unknown>;

const isRecord = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null;

const str = (value: unknown): string =>
  typeof value === 'string' ? value : '';

const namedColor = (
  name: unknown,
  kind: 'text' | 'background',
): string | undefined => {
  if (typeof name !== 'string' || name === 'default' || name === '') {
    return undefined;
  }
  const palette = (COLORS_DEFAULT as Record<string, Record<string, string>>)[
    name
  ];
  if (palette?.[kind]) {
    return palette[kind];
  }
  return /^#[0-9a-f]{6}$/i.test(name) ? name : undefined;
};

const alignOf = (props: Loose): Align | undefined => {
  const value = props.textAlignment;
  return value === 'center' || value === 'right' || value === 'justify'
    ? value
    : undefined;
};

/** The styled text of a block or of a table cell as runs. */
export const toRuns = (content: unknown, context: ExportContext): Run[] => {
  if (typeof content === 'string') {
    return content ? [{ text: content }] : [];
  }
  if (!Array.isArray(content)) {
    return [];
  }

  const runs: Run[] = [];
  const pushText = (item: Loose, href?: string) => {
    const text = str(item.text);
    if (!text) {
      return;
    }
    const styles = isRecord(item.styles) ? item.styles : {};
    runs.push({
      text,
      ...(styles.bold ? { bold: true } : {}),
      ...(styles.italic ? { italic: true } : {}),
      ...(styles.underline || href ? { underline: true } : {}),
      ...(styles.strike ? { strike: true } : {}),
      ...(styles.code ? { code: true } : {}),
      ...(namedColor(styles.textColor, 'text')
        ? { color: namedColor(styles.textColor, 'text') }
        : {}),
      ...(namedColor(styles.backgroundColor, 'background')
        ? { background: namedColor(styles.backgroundColor, 'background') }
        : {}),
      ...(href ? { href } : {}),
    });
  };

  for (const item of content) {
    if (!isRecord(item)) {
      continue;
    }
    const props = isRecord(item.props) ? item.props : {};
    switch (item.type) {
      case 'text':
        pushText(item);
        break;
      case 'link':
        if (Array.isArray(item.content)) {
          item.content.forEach(
            (child) => isRecord(child) && pushText(child, str(item.href)),
          );
        }
        break;
      case 'interlinkingLinkInline': {
        const docId = str(props.docId);
        if (docId) {
          const href = context.docUrl(docId);
          const text =
            str(props.label) || context.interlinkTitles.get(docId) || href;
          runs.push({ text, underline: true, href });
        }
        break;
      }
      case 'userMentionInline':
        if (str(props.fullName)) {
          runs.push({ text: `@${str(props.fullName)}`, bold: true });
        }
        break;
      case 'math':
        // Inline formulas stay readable as their LaTeX source.
        if (str(props.latex) || str(props.code)) {
          runs.push({ text: str(props.latex) || str(props.code), code: true });
        }
        break;
      default:
        // Search fields and unknown inline content hold nothing to export.
        break;
    }
  }
  return runs;
};

const plainText = (content: unknown): string => {
  if (typeof content === 'string') {
    return content;
  }
  if (!Array.isArray(content)) {
    return '';
  }
  return content.map((item) => (isRecord(item) ? str(item.text) : '')).join('');
};

const toTable = (
  content: unknown,
  depth: number,
  context: ExportContext,
): TableNode | undefined => {
  if (!isRecord(content) || !Array.isArray(content.rows)) {
    return undefined;
  }
  const headerRows = Number(content.headerRows) || 0;
  const headerCols = Number(content.headerCols) || 0;

  // Place every cell on a grid, skipping the positions already spanned.
  const grid: (TableCell | null | undefined)[][] = [];
  content.rows.forEach((row, rowIndex) => {
    grid[rowIndex] = grid[rowIndex] || [];
    const cells = isRecord(row) && Array.isArray(row.cells) ? row.cells : [];
    let column = 0;
    cells.forEach((cell) => {
      while (grid[rowIndex][column] !== undefined) {
        column += 1;
      }
      const props = isRecord(cell) && isRecord(cell.props) ? cell.props : {};
      const colspan = Math.max(1, Number(props.colspan) || 1);
      const rowspan = Math.max(1, Number(props.rowspan) || 1);
      for (let r = 0; r < rowspan; r += 1) {
        grid[rowIndex + r] = grid[rowIndex + r] || [];
        for (let c = 0; c < colspan; c += 1) {
          grid[rowIndex + r][column + c] = null;
        }
      }
      grid[rowIndex][column] = {
        runs: toRuns(isRecord(cell) ? cell.content : cell, context),
        header: rowIndex < headerRows || column < headerCols,
        colspan,
        rowspan,
        background: namedColor(props.backgroundColor, 'background'),
        align: alignOf(props),
      };
      column += colspan;
    });
  });

  // A span may reach under the last row: only the rows of the table count.
  const rowsCount = content.rows.length;
  const columns = Math.max(
    0,
    ...grid.slice(0, rowsCount).map((row) => row.length),
  );
  if (!rowsCount || !columns) {
    return undefined;
  }

  const empty = (): TableCell => ({
    runs: [],
    header: false,
    colspan: 1,
    rowspan: 1,
  });
  const rows = grid.slice(0, rowsCount).map((row, rowIndex) =>
    Array.from({ length: columns }, (_, column) => {
      const cell = row[column];
      if (cell === undefined) {
        return empty();
      }
      if (cell) {
        // Spans never leave the table.
        cell.rowspan = Math.min(cell.rowspan, rowsCount - rowIndex);
        cell.colspan = Math.min(cell.colspan, columns - column);
      }
      return cell;
    }),
  );

  return { kind: 'table', depth, rows, columns };
};

/**
 * Turns the blocks of a document into the export model. Pictures are fetched
 * and formulas and diagrams drawn here, so the writers stay synchronous.
 */
export const buildExportModel = async (
  blocks: unknown[],
  context: ExportContext,
  depth = 0,
): Promise<ExportNode[]> => {
  const nodes: ExportNode[] = [];
  // Position of the current item in each numbered list, by depth.
  let numbered = 0;

  const unavailable = (props: Loose): TextNode => {
    const label = str(props.caption) || str(props.name);
    return {
      kind: 'paragraph',
      depth,
      runs: [
        {
          text: `⚠️ ${context.imageUnavailableText}${label ? ` (${label})` : ''}`,
          italic: true,
        },
      ],
    };
  };

  for (const block of blocks) {
    if (!isRecord(block)) {
      continue;
    }
    const props = isRecord(block.props) ? block.props : {};
    const type = str(block.type);
    const children = Array.isArray(block.children) ? block.children : [];
    let childrenDone = false;

    if (type !== 'numberedListItem') {
      numbered = 0;
    }

    switch (type) {
      case 'paragraph':
      case 'quote':
        nodes.push({
          kind: type,
          depth,
          runs: toRuns(block.content, context).map((run) => ({
            ...run,
            color: run.color || namedColor(props.textColor, 'text'),
          })),
          align: alignOf(props),
          background: namedColor(props.backgroundColor, 'background'),
        });
        break;
      case 'heading': {
        const level = Math.min(6, Math.max(1, Number(props.level) || 1));
        nodes.push({
          kind: 'heading',
          depth,
          level: level as HeadingNode['level'],
          runs: toRuns(block.content, context),
          align: alignOf(props),
        });
        break;
      }
      case 'bulletListItem':
      case 'toggleListItem':
      case 'checkListItem':
      case 'numberedListItem': {
        let marker = '•';
        if (type === 'checkListItem') {
          marker = props.checked ? '☑' : '☐';
        } else if (type === 'numberedListItem') {
          numbered = numbered ? numbered + 1 : Number(props.start) || 1;
          marker = `${numbered}.`;
        }
        nodes.push({
          kind: 'listItem',
          depth,
          marker,
          runs: toRuns(block.content, context),
          align: alignOf(props),
        });
        break;
      }
      case 'codeBlock':
        nodes.push({ kind: 'code', depth, text: plainText(block.content) });
        break;
      case 'callout':
        nodes.push({
          kind: 'callout',
          depth,
          emoji: str(props.emoji),
          runs: toRuns(block.content, context),
          background:
            namedColor(props.backgroundColor, 'background') || '#f3f3f3',
        });
        break;
      case 'image': {
        const width = Number(props.previewWidth) || undefined;
        const picture = str(props.url)
          ? await context.loadPicture(str(props.url), width)
          : undefined;
        nodes.push(
          picture
            ? {
                kind: 'picture',
                depth,
                picture,
                caption: str(props.caption) || undefined,
                align: alignOf(props),
              }
            : unavailable(props),
        );
        break;
      }
      case 'mathBlock':
      case 'diagram': {
        const source = str(props.latex) || plainText(block.content);
        if (!source.trim()) {
          break;
        }
        const picture =
          type === 'mathBlock'
            ? await context.renderMath(source)
            : await context.renderDiagram(source);
        nodes.push(
          picture
            ? { kind: 'picture', depth, picture, align: 'center' }
            : { kind: 'code', depth, text: source },
        );
        break;
      }
      case 'file':
      case 'audio':
      case 'video':
      case 'pdf': {
        const url = str(props.url);
        const label = str(props.caption) || str(props.name) || url;
        if (label) {
          nodes.push({
            kind: 'paragraph',
            depth,
            runs: [
              url
                ? { text: label, underline: true, href: url }
                : { text: label },
            ],
          });
        }
        break;
      }
      case 'table': {
        const table = toTable(block.content, depth, context);
        if (table) {
          nodes.push(table);
        }
        break;
      }
      case 'divider':
        nodes.push({ kind: 'divider', depth });
        break;
      case 'pageBreak':
        nodes.push({ kind: 'pageBreak', depth });
        break;
      case 'columnList': {
        const columns = [];
        for (const column of children) {
          if (!isRecord(column)) {
            continue;
          }
          const columnProps = isRecord(column.props) ? column.props : {};
          const width = Number(columnProps.width);
          columns.push({
            width: Number.isFinite(width) && width > 0 ? width : 1,
            nodes: await buildExportModel(
              Array.isArray(column.children) ? column.children : [],
              context,
            ),
          });
        }
        if (columns.length) {
          nodes.push({ kind: 'columns', depth, columns });
        }
        childrenDone = true;
        break;
      }
      default: {
        // An unknown block still exports the text it holds.
        const runs = toRuns(block.content, context);
        if (runs.length) {
          nodes.push({ kind: 'paragraph', depth, runs });
        }
        break;
      }
    }

    if (!childrenDone && children.length) {
      nodes.push(...(await buildExportModel(children, context, depth + 1)));
    }
  }

  return nodes;
};
