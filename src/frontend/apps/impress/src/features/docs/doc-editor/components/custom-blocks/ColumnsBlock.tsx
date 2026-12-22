/**
 * Side-by-side columns, written for this project on the layout blocks of
 * BlockNote's core.
 *
 * A `columnList` holds two or more `column` blocks, each holding any blocks.
 * The names of the two types and the `width` prop are the ones documents
 * written before this file already use, so those documents keep opening.
 */
import { createBlockSpec } from '@blocknote/core';
import type { TFunction } from 'i18next';
import { createGlobalStyle } from 'styled-components';

import { Icon } from '@/components';

import type { DocsBlockNoteEditor } from '../../types';

export const COLUMN_COUNTS = [2, 3] as const;

/** A column narrower than this share of an even split is not readable. */
const MIN_WIDTH = 0.2;

export const safeColumnWidth = (width: unknown): number =>
  typeof width === 'number' && Number.isFinite(width) && width >= MIN_WIDTH
    ? width
    : 1;

export const ColumnBlock = createBlockSpec(
  {
    type: 'column',
    propSchema: { width: { default: 1 } },
    content: 'none',
    layoutOnly: true,
    placeable: 'namedOnly',
    children: { allow: 'blocks' },
  },
  {
    renderFrame: (block) => {
      const dom = document.createElement('div');
      dom.className = 'docs-column';
      dom.style.flexGrow = String(safeColumnWidth(block.props.width));
      return {
        dom,
        slot: dom,
        update: (next: { props: { width: number } }) => {
          dom.style.flexGrow = String(safeColumnWidth(next.props.width));
        },
      };
    },
    toExternalHTML: (block) => {
      const dom = document.createElement('div');
      dom.setAttribute('data-docs-column', '');
      dom.style.flex = `${safeColumnWidth(block.props.width)} 1 0`;
      dom.style.minWidth = '0';
      return { dom, childrenDOM: dom };
    },
  },
);

/** How far from the gap between two columns the pointer still grabs it. */
const GRAB_PX = 8;

/**
 * The share of the width of two neighbours the left one takes once their
 * border has moved by `deltaPx`, kept away from both ends.
 */
export const resizedShare = (
  leftPx: number,
  rightPx: number,
  deltaPx: number,
): number => {
  const total = leftPx + rightPx;
  if (total <= 0) {
    return 0.5;
  }
  return Math.min(0.85, Math.max(0.15, (leftPx + deltaPx) / total));
};

/**
 * Lets the reader drag the border between two columns. The widths follow the
 * pointer through the styles of the columns, and are written to the document
 * once, when the pointer is released.
 */
const attachColumnResize = (
  dom: HTMLElement,
  editor: {
    isEditable: boolean;
    updateBlock: (id: string, update: { props: { width: number } }) => unknown;
  },
) => {
  const columnsOf = () =>
    Array.from(dom.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && child.classList.contains('docs-column'),
    );

  /** Index of the column left of the border under the pointer, or -1. */
  const borderAt = (x: number) => {
    const columns = columnsOf();
    for (let index = 0; index < columns.length - 1; index += 1) {
      const from = columns[index].getBoundingClientRect().right - GRAB_PX;
      const to = columns[index + 1].getBoundingClientRect().left + GRAB_PX;
      if (x >= from && x <= to) {
        return index;
      }
    }
    return -1;
  };

  let stop: (() => void) | undefined;

  const onHover = (event: PointerEvent) => {
    if (!stop) {
      dom.style.cursor =
        editor.isEditable && borderAt(event.clientX) !== -1 ? 'col-resize' : '';
    }
  };

  const onDown = (event: PointerEvent) => {
    const index = editor.isEditable ? borderAt(event.clientX) : -1;
    if (index === -1 || event.button !== 0) {
      return;
    }
    // Keep the editor from starting a text selection
    event.preventDefault();
    event.stopPropagation();

    const columns = columnsOf();
    const left = columns[index];
    const right = columns[index + 1];
    const leftPx = left.getBoundingClientRect().width;
    const rightPx = right.getBoundingClientRect().width;
    const grow =
      safeColumnWidth(Number(left.style.flexGrow)) +
      safeColumnWidth(Number(right.style.flexGrow));
    const startX = event.clientX;
    let share = leftPx / (leftPx + rightPx);

    const onMove = (move: PointerEvent) => {
      share = resizedShare(leftPx, rightPx, move.clientX - startX);
      left.style.flexGrow = String(grow * share);
      right.style.flexGrow = String(grow * (1 - share));
    };
    const onUp = () => {
      stop?.();
      const round = (value: number) => Math.round(value * 1000) / 1000;
      const leftId = left.getAttribute('data-id');
      const rightId = right.getAttribute('data-id');
      if (leftId && rightId) {
        editor.updateBlock(leftId, { props: { width: round(grow * share) } });
        editor.updateBlock(rightId, {
          props: { width: round(grow * (1 - share)) },
        });
      }
    };

    stop = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      stop = undefined;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  dom.addEventListener('pointermove', onHover);
  dom.addEventListener('pointerdown', onDown, true);

  return () => {
    stop?.();
    dom.removeEventListener('pointermove', onHover);
    dom.removeEventListener('pointerdown', onDown, true);
  };
};

export const ColumnListBlock = createBlockSpec(
  {
    type: 'columnList',
    propSchema: {},
    content: 'none',
    layoutOnly: true,
    children: { allow: ['column'], min: 2 },
  },
  {
    renderFrame: (_block, editor) => {
      const dom = document.createElement('div');
      dom.className = 'docs-column-list';
      const destroy = attachColumnResize(dom, editor);
      return { dom, slot: dom, destroy };
    },
    toExternalHTML: () => {
      const dom = document.createElement('div');
      dom.setAttribute('data-docs-column-list', '');
      dom.style.display = 'flex';
      dom.style.gap = '24px';
      return { dom, childrenDOM: dom };
    },
  },
);

/** The blocks of an empty layout of `count` columns. */
export const emptyColumns = (count: number) => ({
  type: 'columnList' as const,
  children: Array.from({ length: count }, () => ({
    type: 'column' as const,
    children: [{ type: 'paragraph' as const }],
  })),
});

/**
 * Puts an empty layout after the block holding the cursor, or in its place
 * when that block is an empty paragraph, and moves the cursor into the first
 * column.
 */
export const insertColumns = (editor: DocsBlockNoteEditor, count: number) => {
  const { block } = editor.getTextCursorPosition();
  const isEmptyParagraph =
    block.type === 'paragraph' &&
    Array.isArray(block.content) &&
    block.content.length === 0 &&
    block.children.length === 0;

  const [inserted] = editor.insertBlocks(
    // The typed partial block does not describe layout children.
    [emptyColumns(count)],
    block.id,
    'after',
  );
  if (isEmptyParagraph) {
    editor.removeBlocks([block.id]);
  }

  const firstParagraph = inserted?.children?.[0]?.children?.[0];
  if (firstParagraph) {
    editor.setTextCursorPosition(firstParagraph.id, 'start');
  }
};

export const getColumnsSlashMenuItems = (
  editor: DocsBlockNoteEditor,
  t: TFunction<'translation', undefined>,
  group: string,
) =>
  COLUMN_COUNTS.map((count) => ({
    key: `columns_${count}`,
    title:
      count === 2
        ? t('Two Columns', {
            description: 'Slash menu item inserting two columns side by side',
          })
        : t('Three Columns', {
            description: 'Slash menu item inserting three columns side by side',
          }),
    subtext: t('Blocks side by side', {
      description: 'Description of the columns slash menu items',
    }),
    aliases: ['columns', 'column', 'layout', 'side', `${count}`],
    group,
    icon: (
      <Icon
        iconName={count === 2 ? 'view_column_2' : 'view_week'}
        $size="18px"
      />
    ),
    onItemClick: () => insertColumns(editor, count),
  }));

export const ColumnsStyle = createGlobalStyle`
  .--docs--main-editor .docs-column-list {
    display: flex;
    gap: 24px;
    align-items: flex-start;
    width: 100%;
  }
  .--docs--main-editor .docs-column {
    flex-basis: 0;
    flex-shrink: 1;
    min-width: 0;
  }
  @media (max-width: 768px) {
    .--docs--main-editor .docs-column-list {
      flex-direction: column;
      gap: 0;
    }
    .--docs--main-editor .docs-column {
      width: 100%;
    }
  }
`;
