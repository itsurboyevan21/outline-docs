/**
 * Hand a finished draft over to Substack: clean HTML that pastes well in its
 * editor, with footnotes numbered, the paywall marked and images embedded.
 */

/** Typed on its own line, it marks where the paywall goes. */
export const PAYWALL_MARKER = '[paywall]';

/** Width Substack displays a full-width image at, doubled for sharp screens. */
export const SUBSTACK_IMAGE_WIDTH = 1456;

const ALLOWED = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'ul',
  'ol',
  'li',
  'blockquote',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'a',
  'img',
  'hr',
  'br',
  'code',
  'pre',
  'sup',
  'sub',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);
const KEPT_ATTRIBUTES: Record<string, string[]> = {
  a: ['href'],
  img: ['src', 'alt'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan'],
};

const FOOTNOTE_DEFINITION = /^\s*\[\^([\w-]+)\]:\s*/;
const FOOTNOTE_REFERENCE = /\[\^([\w-]+)\]/g;

export interface SubstackExport {
  html: string;
  text: string;
  footnotes: number;
  hasPaywall: boolean;
  images: string[];
  /** Things Substack will not take as they are. */
  warnings: ('table' | 'missing-footnote')[];
}

const clean = (node: Element, doc: Document) => {
  for (const child of Array.from(node.children)) {
    clean(child, doc);
    const name = child.tagName.toLowerCase();
    if (!ALLOWED.has(name)) {
      // Keep the words, drop the wrapper
      const block = /^(div|section|article|header|footer)$/.test(name);
      const hasBlocks = child.querySelector(
        'p,h1,h2,h3,h4,ul,ol,blockquote,figure,table,hr,img',
      );
      if (block && !hasBlocks && child.textContent?.trim()) {
        const paragraph = doc.createElement('p');
        paragraph.append(...Array.from(child.childNodes));
        child.replaceWith(paragraph);
      } else {
        child.replaceWith(...Array.from(child.childNodes));
      }
      continue;
    }
    for (const attribute of Array.from(child.attributes)) {
      if (!KEPT_ATTRIBUTES[name]?.includes(attribute.name)) {
        child.removeAttribute(attribute.name);
      }
    }
    if (
      name === 'a' &&
      !/^(https?:|mailto:)/i.test(child.getAttribute('href') ?? '')
    ) {
      child.replaceWith(...Array.from(child.childNodes));
    }
  }
};

/**
 * Turn the HTML of the editor into HTML for Substack.
 *
 * - `[^1]` in the text and a line starting with `[^1]:` become a numbered
 *   footnote, listed under "Notes" at the end of the post.
 * - A line holding only `[paywall]` becomes a visible marker: Substack's own
 *   paywall is inserted there by hand.
 */
export const toSubstackHtml = (editorHtml: string): SubstackExport => {
  const doc = new DOMParser().parseFromString(
    `<body>${editorHtml}</body>`,
    'text/html',
  );
  const body = doc.body;
  clean(body, doc);

  // Empty paragraphs are spacing in the editor, noise once pasted
  for (const paragraph of Array.from(body.querySelectorAll('p'))) {
    // The editor leaves an object replacement character in an empty block
    const text = (paragraph.textContent ?? '').replace(/\uFFFC/g, '').trim();
    if (!text && !paragraph.querySelector('img')) {
      paragraph.remove();
    }
  }

  let hasPaywall = false;
  const definitions = new Map<string, string>();
  for (const paragraph of Array.from(body.querySelectorAll('p'))) {
    const text = paragraph.textContent ?? '';
    if (text.trim().toLowerCase() === PAYWALL_MARKER) {
      const marker = doc.createElement('p');
      const strong = doc.createElement('strong');
      strong.textContent = hasPaywall
        ? '[Second paywall marker: remove]'
        : '[Paywall: insert the Substack paywall here and delete this line]';
      marker.append(strong);
      paragraph.replaceWith(doc.createElement('hr'), marker);
      hasPaywall = true;
      continue;
    }
    const definition = text.match(FOOTNOTE_DEFINITION);
    if (definition) {
      const first = paragraph.firstChild;
      if (first?.nodeType === 3) {
        first.textContent = (first.textContent ?? '').replace(
          FOOTNOTE_DEFINITION,
          '',
        );
      }
      definitions.set(definition[1], paragraph.innerHTML);
      paragraph.remove();
    }
  }

  const order: string[] = [];
  const warnings = new Set<SubstackExport['warnings'][number]>();
  const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode as Text);
  }
  for (const node of textNodes) {
    const text = node.textContent ?? '';
    if (!text.includes('[^')) {
      continue;
    }
    const fragment = doc.createDocumentFragment();
    let last = 0;
    for (const match of text.matchAll(FOOTNOTE_REFERENCE)) {
      const key = match[1];
      if (!definitions.has(key)) {
        warnings.add('missing-footnote');
        continue;
      }
      if (!order.includes(key)) {
        order.push(key);
      }
      fragment.append(text.slice(last, match.index));
      const sup = doc.createElement('sup');
      sup.textContent = String(order.indexOf(key) + 1);
      fragment.append(sup);
      last = (match.index ?? 0) + match[0].length;
    }
    if (last) {
      fragment.append(text.slice(last));
      node.replaceWith(fragment);
    }
  }

  if (order.length) {
    const heading = doc.createElement('h4');
    heading.textContent = 'Notes';
    const list = doc.createElement('ol');
    for (const key of order) {
      const item = doc.createElement('li');
      item.innerHTML = definitions.get(key) ?? '';
      list.append(item);
    }
    body.append(doc.createElement('hr'), heading, list);
  }

  if (body.querySelector('table')) {
    warnings.add('table');
  }

  return {
    html: body.innerHTML,
    text: body.textContent ?? '',
    footnotes: order.length,
    hasPaywall,
    images: Array.from(body.querySelectorAll('img'))
      .map((image) => image.getAttribute('src') ?? '')
      .filter(Boolean),
    warnings: [...warnings],
  };
};

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unreadable image'));
    reader.readAsDataURL(blob);
  });

/** Fetch an image of the draft and fit it to Substack's width, as a PNG. */
export const fetchImageForSubstack = async (url: string): Promise<Blob> => {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Image not available (${response.status})`);
  }
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  if (bitmap.width <= SUBSTACK_IMAGE_WIDTH && blob.type === 'image/png') {
    return blob;
  }
  const scale = Math.min(1, SUBSTACK_IMAGE_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (result) =>
        result ? resolve(result) : reject(new Error('Unreadable image')),
      'image/png',
    ),
  );
};

/** Replace the images of an export by embedded copies, so they paste along. */
export const embedImages = async (
  html: string,
  images: Map<string, Blob>,
): Promise<string> => {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    'text/html',
  );
  for (const image of Array.from(doc.body.querySelectorAll('img'))) {
    const blob = images.get(image.getAttribute('src') ?? '');
    if (blob) {
      image.setAttribute('src', await blobToDataUrl(blob));
    }
  }
  return doc.body.innerHTML;
};
