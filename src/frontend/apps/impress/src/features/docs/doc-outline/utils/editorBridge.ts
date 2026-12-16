import { ANALYZE_URL } from '@/docs/doc-editor/conf';
import { DocsBlockNoteEditor } from '@/docs/doc-editor/types';

import { OutlineBlock } from '../types';

import { blockText } from './outlineItems';

const MIN_QUERY_WORDS = 8;

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * What the writer is working on: the selected text if any, else the
 * paragraph at the cursor, with the one before it when it is too short to
 * say much (a fresh line, a half-written sentence).
 */
export const getCursorQuery = (editor: DocsBlockNoteEditor): string => {
  const selected = editor.getSelectedText().trim();
  if (selected) {
    return selected;
  }

  const { block, prevBlock } = editor.getTextCursorPosition();
  const current = blockText(block);
  if (wordCount(current) >= MIN_QUERY_WORDS || !prevBlock) {
    return current;
  }

  const previous = blockText(prevBlock);
  return [previous, current].filter(Boolean).join('\n');
};

/**
 * An image uploaded while importing the outline may still be under analysis
 * (antivirus): insert it as the upload loader, which swaps in the image once
 * the file is cleared, as for any upload in the editor.
 */
export const toEditorBlock = (block: OutlineBlock): OutlineBlock => {
  const props = block.props || {};
  const url = props.url;
  if (typeof url === 'string' && url.includes(ANALYZE_URL)) {
    return {
      type: 'uploadLoader',
      props: {
        information: '',
        type: 'loading',
        blockUploadName: typeof props.name === 'string' ? props.name : '',
        blockUploadType: block.type,
        blockUploadUrl: url,
        blockUploadShowPreview: Boolean(props.showPreview ?? true),
        blockUploadCaption:
          typeof props.caption === 'string' ? props.caption : '',
        blockUploadTextAlignment:
          typeof props.textAlignment === 'string'
            ? props.textAlignment
            : 'left',
      },
    };
  }
  return block;
};

const isEmptyParagraph = (block: OutlineBlock) =>
  block.type === 'paragraph' && !blockText(block) && !block.children?.length;

/**
 * Insert blocks after the block at the cursor, or in place of it when it is
 * an empty line, and put the cursor on a fresh line after them so writing
 * goes on. Returns the ids of the inserted blocks.
 */
export const insertBlocksAtCursor = (
  editor: DocsBlockNoteEditor,
  blocks: OutlineBlock[],
): string[] => {
  if (!blocks.length) {
    return [];
  }
  const editorBlocks = blocks.map(toEditorBlock) as Parameters<
    DocsBlockNoteEditor['insertBlocks']
  >[0];
  const { block } = editor.getTextCursorPosition();

  const inserted = isEmptyParagraph(block)
    ? editor.replaceBlocks([block.id], editorBlocks).insertedBlocks
    : editor.insertBlocks(editorBlocks, block.id, 'after');
  const insertedIds = inserted.map((insertedBlock) => insertedBlock.id);

  const last = inserted[inserted.length - 1];
  if (!last) {
    return insertedIds;
  }
  try {
    // Open a line after the pull: the writer goes on in their own words
    const [paragraph] = editor.insertBlocks(
      [{ type: 'paragraph' }],
      last.id,
      'after',
    );
    editor.setTextCursorPosition(paragraph.id, 'start');
    editor.focus();
  } catch {
    // The cursor is a convenience: never fail the insertion for it
  }
  return insertedIds;
};
