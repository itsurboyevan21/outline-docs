import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';

import { toDocx } from '../own/docx';
import { latexToSvg } from '../own/math';
import {
  type ExportContext,
  type ExportNode,
  buildExportModel,
} from '../own/model';
import { toOdt } from '../own/odt';
import { pdfSafeText, toPdfDefinition } from '../own/pdf';

// A 1x1 PNG
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);

const context = (overrides: Partial<ExportContext> = {}): ExportContext => ({
  loadPicture: vi.fn().mockResolvedValue({
    data: PNG,
    mimeType: 'image/png',
    width: 400,
    height: 200,
  }),
  renderMath: vi.fn().mockResolvedValue(undefined),
  renderDiagram: vi.fn().mockResolvedValue(undefined),
  interlinkTitles: new Map([['doc-1', 'Linked doc']]),
  docUrl: (id) => `https://example.com/docs/${id}/`,
  imageUnavailableText: 'This image could not be exported.',
  ...overrides,
});

const text = (value: string, styles = {}) => ({
  type: 'text',
  text: value,
  styles,
});

const DOCUMENT = [
  {
    type: 'heading',
    props: { level: 2, textAlignment: 'center' },
    content: [text('Title & <more>')],
    children: [],
  },
  {
    type: 'paragraph',
    props: { textColor: 'red' },
    content: [
      text('Bold', { bold: true }),
      text(' and '),
      {
        type: 'link',
        href: 'https://example.com/?a=1&b=2',
        content: [text('a link')],
      },
      { type: 'interlinkingLinkInline', props: { docId: 'doc-1' } },
      { type: 'userMentionInline', props: { fullName: 'Ada Lovelace' } },
      { type: 'mentionSearchInline', props: {} },
    ],
    children: [],
  },
  {
    type: 'numberedListItem',
    props: {},
    content: [text('one')],
    children: [
      { type: 'bulletListItem', props: {}, content: [text('nested')] },
    ],
  },
  { type: 'numberedListItem', props: {}, content: [text('two')] },
  { type: 'checkListItem', props: { checked: true }, content: [text('done')] },
  { type: 'codeBlock', props: {}, content: [text('const a = 1;\n  b();')] },
  {
    type: 'callout',
    props: { emoji: '💡', backgroundColor: 'yellow' },
    content: [text('Careful')],
  },
  { type: 'image', props: { url: '/media/a.png', caption: 'A caption' } },
  {
    type: 'table',
    content: {
      type: 'tableContent',
      headerRows: 1,
      rows: [
        {
          cells: [
            {
              type: 'tableCell',
              props: { colspan: 2 },
              content: [text('Wide')],
            },
          ],
        },
        {
          cells: [
            { type: 'tableCell', props: {}, content: [text('A')] },
            { type: 'tableCell', props: {}, content: [text('B')] },
          ],
        },
      ],
    },
  },
  {
    type: 'columnList',
    children: [
      {
        type: 'column',
        props: { width: 2 },
        children: [{ type: 'paragraph', content: [text('Left side')] }],
      },
      {
        type: 'column',
        props: { width: 1 },
        children: [{ type: 'paragraph', content: [text('Right side')] }],
      },
    ],
  },
  { type: 'divider' },
  { type: 'pageBreak' },
  { type: 'mathBlock', props: {}, content: [text('x^2')] },
];

const entry = async (blob: Blob, name: string) => {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  return (await zip.file(name)?.async('string')) ?? '';
};

describe('export model', () => {
  it('reduces the blocks to export nodes', async () => {
    const nodes = await buildExportModel(DOCUMENT, context());

    expect(nodes.map((node) => node.kind)).toEqual([
      'heading',
      'paragraph',
      'listItem',
      'listItem',
      'listItem',
      'listItem',
      'code',
      'callout',
      'picture',
      'table',
      'columns',
      'divider',
      'pageBreak',
      // An invalid or undrawable formula falls back to its source
      'code',
    ]);
  });

  it('numbers the items and restarts after another block', async () => {
    const nodes = await buildExportModel(
      [
        { type: 'numberedListItem', content: [text('a')] },
        { type: 'numberedListItem', content: [text('b')] },
        { type: 'paragraph', content: [text('break')] },
        { type: 'numberedListItem', props: { start: 5 }, content: [text('c')] },
      ],
      context(),
    );

    expect(
      nodes.flatMap((node) => (node.kind === 'listItem' ? [node.marker] : [])),
    ).toEqual(['1.', '2.', '5.']);
  });

  it('nests the children and keeps numbering the parents', async () => {
    const nodes = await buildExportModel(DOCUMENT.slice(2, 5), context());

    expect(
      nodes.map((node) => [node.depth, 'marker' in node && node.marker]),
    ).toEqual([
      [0, '1.'],
      [1, '•'],
      [0, '2.'],
      [0, '☑'],
    ]);
  });

  it('resolves links, interlinks and mentions', async () => {
    const [, paragraph] = await buildExportModel(DOCUMENT, context());

    expect(paragraph.kind === 'paragraph' && paragraph.runs).toEqual([
      { text: 'Bold', bold: true, color: expect.any(String) },
      { text: ' and ', color: expect.any(String) },
      {
        text: 'a link',
        underline: true,
        href: 'https://example.com/?a=1&b=2',
        color: expect.any(String),
      },
      {
        text: 'Linked doc',
        underline: true,
        href: 'https://example.com/docs/doc-1/',
        color: expect.any(String),
      },
      { text: '@Ada Lovelace', bold: true, color: expect.any(String) },
    ]);
  });

  it('lays the table on a full grid with its spans', async () => {
    const nodes = await buildExportModel(DOCUMENT, context());
    const table = nodes.find((node) => node.kind === 'table');

    expect(table?.kind === 'table' && table.columns).toBe(2);
    expect(table?.kind === 'table' && table.rows[0][1]).toBeNull();
    expect(table?.kind === 'table' && table.rows[0][0]).toMatchObject({
      colspan: 2,
      header: true,
    });
    expect(table?.kind === 'table' && table.rows[1][1]).toMatchObject({
      header: false,
      runs: [{ text: 'B' }],
    });
  });

  it('replaces a picture that cannot be fetched by a notice', async () => {
    const nodes = await buildExportModel(
      [{ type: 'image', props: { url: '/media/a.png', name: 'a.png' } }],
      context({ loadPicture: vi.fn().mockResolvedValue(undefined) }),
    );

    expect(nodes).toMatchObject([
      {
        kind: 'paragraph',
        runs: [{ text: '⚠️ This image could not be exported. (a.png)' }],
      },
    ]);
  });

  it('keeps the widths of the columns', async () => {
    const nodes = await buildExportModel(DOCUMENT, context());
    const columns = nodes.find((node) => node.kind === 'columns');

    expect(
      columns?.kind === 'columns' && columns.columns.map((c) => c.width),
    ).toEqual([2, 1]);
  });
});

describe('writers', () => {
  const build = (): Promise<ExportNode[]> =>
    buildExportModel(DOCUMENT, context());

  it('writes a Word file holding the text and the picture', async () => {
    const blob = await toDocx(await build(), { title: 'My doc' });
    const xml = await entry(blob, 'word/document.xml');

    expect(xml).toContain('Title &amp; &lt;more&gt;');
    expect(xml).toContain('Left side');
    expect(xml).toContain('<w:gridSpan w:val="2"/>');
    expect(xml).toContain('<w:br w:type="page"/>');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).some((n) => /media\/.+\.png$/.test(n))).toBe(
      true,
    );
  });

  it('writes an OpenDocument file a reader accepts', async () => {
    const blob = await toOdt(await build(), { title: 'My <doc>' });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());

    // The type comes first in the archive
    expect(Object.keys(zip.files)[0]).toBe('mimetype');
    expect(await entry(blob, 'mimetype')).toBe(
      'application/vnd.oasis.opendocument.text',
    );

    const content = await entry(blob, 'content.xml');
    const parsed = new DOMParser().parseFromString(content, 'text/xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
    expect(content).toContain('Title &amp; &lt;more&gt;');
    expect(content).toContain('table:number-columns-spanned="2"');
    expect(content).toContain('<table:covered-table-cell/>');
    expect(content).toContain('xlink:href="Pictures/1.png"');
    expect(content).toContain('  b();'.replace('  ', ' <text:s text:c="1"/>'));
    expect(await entry(blob, 'meta.xml')).toContain('My &lt;doc&gt;');
    expect(await entry(blob, 'META-INF/manifest.xml')).toContain(
      'Pictures/1.png',
    );
  });

  it('describes the PDF with links, spans and columns', async () => {
    const definition = toPdfDefinition(await build(), { title: 'My doc' });
    const json = JSON.stringify(definition);

    expect(definition.info).toEqual({ title: 'My doc' });
    expect(json).toContain('"link":"https://example.com/docs/doc-1/"');
    expect(json).toContain('"colSpan":2');
    expect(json).toContain('"pageBreak":"after"');
    expect(json).toContain('data:image/png;base64,');
    expect(json).toContain('Right side');
    // No glyph of the embedded font for these
    expect(json).not.toContain('💡');
    expect(json).toContain('[x]');
  });

  it('keeps only what the PDF font can print', () => {
    expect(pdfSafeText('☐ todo 🎉 ok ⚠️')).toBe('[ ] todo  ok ');
  });
});

describe('formulas', () => {
  it('draws LaTeX as an SVG sized in pixels', () => {
    const formula = latexToSvg('\\frac{a}{b} = x^2');

    expect(formula?.svg.startsWith('<svg')).toBe(true);
    expect(formula?.width).toBeGreaterThan(20);
    expect(formula?.svg).toContain(`width="${formula?.width}"`);
  });

  it('returns nothing for LaTeX that does not compile', () => {
    expect(latexToSvg('\\frac{a')).toBeUndefined();
  });
});
