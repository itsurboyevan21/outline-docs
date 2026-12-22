import {
  BlockNoteEditor,
  BlockNoteSchema,
  defaultBlockSpecs,
} from '@blocknote/core';
import { afterEach, describe, expect, it } from 'vitest';

import type { DocsBlockNoteEditor } from '../../../types';
import {
  ColumnBlock,
  ColumnListBlock,
  emptyColumns,
  insertColumns,
  resizedShare,
  safeColumnWidth,
} from '../ColumnsBlock';

const editors: { _tiptapEditor: { destroy: () => void } }[] = [];

afterEach(() => {
  // A mounted editor keeps timers that outlive the test environment
  editors.splice(0).forEach((editor) => editor._tiptapEditor.destroy());
});

const createEditor = () => {
  const editor = BlockNoteEditor.create({
    schema: BlockNoteSchema.create({
      blockSpecs: {
        ...defaultBlockSpecs,
        column: ColumnBlock(),
        columnList: ColumnListBlock(),
      },
    }),
  });
  editor.mount(document.createElement('div'));
  editors.push(editor);
  return editor;
};

const shape = (blocks: unknown): unknown =>
  (blocks as { type: string; children: unknown[] }[]).map((block) =>
    block.children.length
      ? { [block.type]: shape(block.children) }
      : block.type,
  );

describe('columns block', () => {
  it('inserts a layout in place of an empty paragraph', () => {
    const editor = createEditor();

    insertColumns(editor as unknown as DocsBlockNoteEditor, 3);

    expect((shape(editor.document) as unknown[])[0]).toEqual({
      columnList: [
        { column: ['paragraph'] },
        { column: ['paragraph'] },
        { column: ['paragraph'] },
      ],
    });
    expect(
      (editor.document as { type: string }[]).filter(
        (block) => block.type === 'columnList',
      ),
    ).toHaveLength(1);
  });

  it('inserts a layout after a paragraph holding text', () => {
    const editor = createEditor();
    editor.replaceBlocks(editor.document, [
      { type: 'paragraph', content: 'Hello' },
    ]);
    editor.setTextCursorPosition(editor.document[0].id, 'end');

    insertColumns(editor as unknown as DocsBlockNoteEditor, 2);

    expect((shape(editor.document) as unknown[]).slice(0, 2)).toEqual([
      'paragraph',
      { columnList: [{ column: ['paragraph'] }, { column: ['paragraph'] }] },
    ]);
  });

  it('reads a document written with widths and keeps them', () => {
    const editor = createEditor();
    editor.replaceBlocks(editor.document, [
      {
        type: 'columnList',
        children: [
          {
            type: 'column',
            props: { width: 1.4 },
            children: [{ type: 'paragraph', content: 'Left' }],
          },
          {
            type: 'column',
            props: { width: 0.6 },
            children: [{ type: 'heading', content: 'Right' }],
          },
        ],
      } as never,
    ]);

    const [list] = editor.document as unknown as {
      children: { props: { width: number }; children: { type: string }[] }[];
    }[];
    expect(list.children.map((column) => column.props.width)).toEqual([
      1.4, 0.6,
    ]);
    expect(list.children[1].children[0].type).toBe('heading');
  });

  it('exports the columns side by side in HTML', () => {
    const editor = createEditor();
    editor.replaceBlocks(editor.document, [emptyColumns(2)]);

    const html = editor.blocksToHTMLLossy(editor.document);

    expect(html).toContain('data-docs-column-list');
    expect(html.match(/data-docs-column=""/g)).toHaveLength(2);
  });

  it('resizes two columns by dragging their border', () => {
    const editor = createEditor();
    editor.replaceBlocks(editor.document, [emptyColumns(2)]);
    const list =
      editor.domElement?.querySelector<HTMLElement>('.docs-column-list');
    const [left, right] = Array.from(
      list?.querySelectorAll<HTMLElement>('.docs-column') ?? [],
    );
    // jsdom has no layout: two columns of 300px with a gap of 24px
    left.getBoundingClientRect = () =>
      ({ left: 0, right: 300, width: 300 }) as DOMRect;
    right.getBoundingClientRect = () =>
      ({ left: 324, right: 624, width: 300 }) as DOMRect;

    const pointer = (type: string, clientX: number) =>
      new MouseEvent(type, { clientX, button: 0, bubbles: true });
    left.dispatchEvent(pointer('pointerdown', 298));
    window.dispatchEvent(pointer('pointermove', 448));
    window.dispatchEvent(pointer('pointerup', 448));

    const [columnList] = editor.document as unknown as {
      children: { props: { width: number } }[];
    }[];
    expect(columnList.children.map((column) => column.props.width)).toEqual([
      1.5, 0.5,
    ]);
  });

  it('keeps a resized column readable', () => {
    expect(resizedShare(300, 300, 150)).toBe(0.75);
    expect(resizedShare(300, 300, 5000)).toBe(0.85);
    expect(resizedShare(300, 300, -5000)).toBe(0.15);
    expect(resizedShare(0, 0, 10)).toBe(0.5);
  });

  it('falls back to an even width for a broken one', () => {
    expect(safeColumnWidth(0)).toBe(1);
    expect(safeColumnWidth(Number.NaN)).toBe(1);
    expect(safeColumnWidth('2')).toBe(1);
    expect(safeColumnWidth(1.5)).toBe(1.5);
  });
});
