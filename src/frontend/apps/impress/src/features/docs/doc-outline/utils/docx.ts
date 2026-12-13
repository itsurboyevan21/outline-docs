/**
 * A small .docx reader for outlines: headings, (nested) list items,
 * paragraphs, tables and inline images, turned into simple HTML that the
 * editor parses. It reads the file in the browser, so an outline written in
 * Word or exported from Google Docs needs no conversion service.
 */
import JSZip from 'jszip';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
};

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const parseXml = (xml: string) =>
  new DOMParser().parseFromString(xml, 'application/xml');

const children = (node: Element, name: string) =>
  Array.from(node.children).filter(
    (child) => child.namespaceURI === W && child.localName === name,
  );

const child = (node: Element | undefined, name: string) =>
  node ? children(node, name)[0] : undefined;

const val = (node: Element | undefined) =>
  node?.getAttributeNS(W, 'val') ?? node?.getAttribute('w:val') ?? '';

interface DocxContext {
  /** Style id → heading level (0 when the style is not a heading). */
  headingLevels: Map<string, number>;
  listStyles: Set<string>;
  /** Relationship id → image as a data URI. */
  images: Map<string, string>;
}

const readStyles = (xml: string | undefined) => {
  const headingLevels = new Map<string, number>();
  const listStyles = new Set<string>();
  if (!xml) {
    return { headingLevels, listStyles };
  }
  for (const style of Array.from(
    parseXml(xml).getElementsByTagNameNS(W, 'style'),
  )) {
    const id =
      style.getAttributeNS(W, 'styleId') ?? style.getAttribute('w:styleId');
    const name = val(child(style, 'name')).toLowerCase();
    if (!id) {
      continue;
    }
    // Style ids are localized ("Titre1"), style names are not ("heading 1")
    const heading = /^heading (\d)$/.exec(name);
    if (heading) {
      headingLevels.set(id, Math.min(Number(heading[1]), 3));
    } else if (name === 'title') {
      headingLevels.set(id, 1);
    } else if (name === 'subtitle') {
      headingLevels.set(id, 2);
    } else if (name.startsWith('list ')) {
      listStyles.add(id);
    }
  }
  return { headingLevels, listStyles };
};

const readImages = async (zip: JSZip) => {
  const images = new Map<string, string>();
  const rels = await zip.file('word/_rels/document.xml.rels')?.async('string');
  if (!rels) {
    return images;
  }
  for (const rel of Array.from(
    parseXml(rels).getElementsByTagName('Relationship'),
  )) {
    const target = rel.getAttribute('Target') || '';
    const id = rel.getAttribute('Id');
    const type = IMAGE_TYPES[target.toLowerCase().split('.').pop() || ''];
    if (!id || !type || !/\/image$/.test(rel.getAttribute('Type') || '')) {
      continue;
    }
    const path = target.startsWith('/') ? target.slice(1) : `word/${target}`;
    const data = await zip.file(path)?.async('base64');
    if (data) {
      images.set(id, `data:${type};base64,${data}`);
    }
  }
  return images;
};

/** Text of a paragraph as HTML, and the images it holds. */
const readRuns = (paragraph: Element, context: DocxContext) => {
  let html = '';
  const images: string[] = [];

  const visit = (node: Element) => {
    for (const element of Array.from(node.children)) {
      if (element.namespaceURI === W && element.localName === 'r') {
        const props = child(element, 'rPr');
        const isOn = (name: string) => {
          const flag = child(props, name);
          return !!flag && !['0', 'false'].includes(val(flag));
        };
        let text = '';
        for (const part of Array.from(element.children)) {
          if (part.localName === 't') {
            text += escapeHtml(part.textContent || '');
          } else if (part.localName === 'tab') {
            text += ' ';
          } else if (part.localName === 'br') {
            text += '<br>';
          }
        }
        if (text) {
          if (isOn('b')) {
            text = `<strong>${text}</strong>`;
          }
          if (isOn('i')) {
            text = `<em>${text}</em>`;
          }
          html += text;
        }
        for (const blip of Array.from(
          element.getElementsByTagNameNS(A, 'blip'),
        )) {
          const image = context.images.get(
            blip.getAttributeNS(R, 'embed') || '',
          );
          if (image) {
            images.push(image);
          }
        }
      } else if (
        element.namespaceURI === W &&
        ['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent'].includes(
          element.localName,
        )
      ) {
        visit(element);
      }
    }
  };
  visit(paragraph);

  return { html, images };
};

const imagesHtml = (images: string[]) =>
  images.map((src) => `<img src="${src}">`).join('');

const tableHtml = (table: Element, context: DocxContext) => {
  const rows = children(table, 'tr').map((row) => {
    const cells = children(row, 'tc').map((cell) => {
      const text = children(cell, 'p')
        .map((paragraph) => readRuns(paragraph, context).html)
        .filter(Boolean)
        .join('<br>');
      return `<td>${text}</td>`;
    });
    return `<tr>${cells.join('')}</tr>`;
  });
  return `<table>${rows.join('')}</table>`;
};

/** Convert a .docx file to HTML. Images are embedded as data URIs. */
export const docxToHtml = async (file: Blob): Promise<string> => {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const documentXml = await zip.file('word/document.xml')?.async('string');
  if (!documentXml) {
    throw new Error('This file is not a Word document.');
  }
  const context: DocxContext = {
    ...readStyles(await zip.file('word/styles.xml')?.async('string')),
    images: await readImages(zip),
  };
  const body = parseXml(documentXml).getElementsByTagNameNS(W, 'body')[0];
  if (!body) {
    throw new Error('This Word document is empty.');
  }

  const out: string[] = [];
  // Depth of the list being written: -1 outside of a list
  let depth = -1;
  const closeListsTo = (target: number) => {
    while (depth > target) {
      out.push('</li></ul>');
      depth -= 1;
    }
  };

  for (const node of Array.from(body.children)) {
    if (node.namespaceURI !== W) {
      continue;
    }
    if (node.localName === 'tbl') {
      closeListsTo(-1);
      out.push(tableHtml(node, context));
      continue;
    }
    if (node.localName !== 'p') {
      continue;
    }

    const props = child(node, 'pPr');
    const styleId = val(child(props, 'pStyle'));
    const numbering = child(props, 'numPr');
    const { html, images } = readRuns(node, context);
    const headingLevel = context.headingLevels.get(styleId) || 0;

    if (headingLevel && html) {
      closeListsTo(-1);
      out.push(`<h${headingLevel}>${html}</h${headingLevel}>`);
    } else if ((numbering || context.listStyles.has(styleId)) && html) {
      const level = Number(val(child(numbering, 'ilvl'))) || 0;
      if (level > depth) {
        // Word lets a list start deep: open one list per missing level
        while (depth < level) {
          out.push('<ul><li>');
          depth += 1;
        }
        out.push(html);
      } else {
        closeListsTo(level);
        out.push(`</li><li>${html}`);
      }
      // An image in a list item is a chart of its own, right after the list
      if (images.length) {
        closeListsTo(-1);
        out.push(imagesHtml(images));
      }
      continue;
    } else if (html) {
      closeListsTo(-1);
      out.push(`<p>${html}</p>`);
    }

    if (images.length) {
      closeListsTo(-1);
      out.push(imagesHtml(images));
    }
  }
  closeListsTo(-1);

  return out.join('');
};
