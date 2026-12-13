import { OutlineBlock } from '../types';

import { docxToHtml } from './docx';

/** The two parsers of the editor, so this module needs no editor instance. */
export interface OutlineParser {
  tryParseMarkdownToBlocks: (markdown: string) => unknown[];
  tryParseHTMLToBlocks: (html: string) => unknown[];
}

export type UploadFn = (file: File) => Promise<string>;

export const OUTLINE_FILE_ACCEPT =
  '.md,.markdown,.txt,.html,.htm,.docx,text/markdown,text/plain,text/html,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const extension = (name: string) => name.toLowerCase().split('.').pop() || '';

const dataUriToFile = async (uri: string, index: number) => {
  const blob = await (await fetch(uri)).blob();
  const type = blob.type || 'image/png';
  return new File(
    [blob],
    `outline-image-${index}.${type.split('/')[1] || 'png'}`,
    {
      type,
    },
  );
};

/**
 * Embedded images would bloat the outline: upload them as attachments of the
 * document, so a pulled chart is a normal image of the draft.
 */
export const uploadEmbeddedImages = async (
  blocks: OutlineBlock[],
  upload: UploadFn,
): Promise<OutlineBlock[]> => {
  let index = 0;
  const visit = async (block: OutlineBlock): Promise<OutlineBlock> => {
    let props = block.props;
    const url = props?.url;
    if (typeof url === 'string' && url.startsWith('data:')) {
      index += 1;
      try {
        props = {
          ...props,
          url: await upload(await dataUriToFile(url, index)),
        };
      } catch {
        // Keep the rest of the outline when one image fails
        props = { ...props, url: '' };
      }
    }
    const children = block.children?.length
      ? await Promise.all(block.children.map(visit))
      : block.children;
    return { ...block, props, children };
  };

  const result: OutlineBlock[] = [];
  // One upload at a time: an outline can hold dozens of charts
  for (const block of blocks) {
    result.push(await visit(block));
  }
  return result;
};

/** Parse an uploaded outline file into editor blocks. */
export const parseOutlineFile = async (
  file: File,
  parser: OutlineParser,
  upload: UploadFn,
): Promise<OutlineBlock[]> => {
  const ext = extension(file.name);
  let blocks: unknown[];

  if (ext === 'docx') {
    blocks = parser.tryParseHTMLToBlocks(await docxToHtml(file));
  } else if (ext === 'html' || ext === 'htm' || file.type === 'text/html') {
    blocks = parser.tryParseHTMLToBlocks(await file.text());
  } else {
    blocks = parser.tryParseMarkdownToBlocks(await file.text());
  }

  return uploadEmbeddedImages(blocks as OutlineBlock[], upload);
};

/**
 * Parse pasted text. Rich text copied from Google Docs or Word comes with
 * HTML, which keeps the bullets, tables and images.
 */
export const parseOutlinePaste = async (
  { text, html }: { text: string; html?: string },
  parser: OutlineParser,
  upload: UploadFn,
): Promise<OutlineBlock[]> => {
  const blocks = html?.trim()
    ? parser.tryParseHTMLToBlocks(html)
    : parser.tryParseMarkdownToBlocks(text);
  return uploadEmbeddedImages(blocks as OutlineBlock[], upload);
};
