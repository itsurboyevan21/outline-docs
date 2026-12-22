/**
 * OpenDocument text (.odt) writer, written for this project. The file is a
 * zip of XML parts following the public OpenDocument 1.2 format.
 */
import JSZip from 'jszip';

import type { Align, ExportNode, ExportPicture, Run } from './model';

/** Width of the text area of an A4 page with 2 cm margins. */
const PAGE_WIDTH_CM = 17;
const INDENT_CM = 0.63;
const PX_TO_CM = 2.54 / 96;

const NAMESPACES = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:xlink="http://www.w3.org/1999/xlink"',
  'xmlns:dc="http://purl.org/dc/elements/1.1/"',
  'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"',
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"',
].join(' ');

export const escapeXml = (value: string): string =>
  value
    // Characters XML 1.0 forbids would make the whole file unreadable.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Text with the whitespace OpenDocument would otherwise collapse. */
const textXml = (value: string): string =>
  escapeXml(value)
    .replace(/\n/g, '<text:line-break/>')
    .replace(/\t/g, '<text:tab/>')
    .replace(/ {2,}/g, (spaces) => ` <text:s text:c="${spaces.length - 1}"/>`)
    .replace(/^ /, '<text:s/>');

const cm = (value: number) => `${Math.round(value * 1000) / 1000}cm`;

const foAlign = (align?: Align) =>
  align === 'center'
    ? 'center'
    : align === 'right'
      ? 'end'
      : align === 'justify'
        ? 'justify'
        : undefined;

interface ParagraphStyle {
  parent?: string;
  left?: number;
  hanging?: number;
  align?: Align;
  background?: string;
  borderLeft?: boolean;
  borderBottom?: boolean;
  pageBreak?: boolean;
  bottom?: number;
  padding?: number;
  mono?: boolean;
  small?: boolean;
}

class OdtBuilder {
  private styles = new Map<string, string>();
  private stylesXml: string[] = [];
  private pictures: { name: string; picture: ExportPicture }[] = [];
  private tables = 0;

  private register(prefix: string, key: string, xml: (name: string) => string) {
    const id = `${prefix}:${key}`;
    let name = this.styles.get(id);
    if (!name) {
      name = `${prefix}${this.styles.size + 1}`;
      this.styles.set(id, name);
      this.stylesXml.push(xml(name));
    }
    return name;
  }

  private paragraphStyle(style: ParagraphStyle) {
    return this.register('P', JSON.stringify(style), (name) => {
      const paragraph = [
        style.left ? `fo:margin-left="${cm(style.left)}"` : '',
        style.hanging ? `fo:text-indent="${cm(-style.hanging)}"` : '',
        foAlign(style.align) ? `fo:text-align="${foAlign(style.align)}"` : '',
        style.background ? `fo:background-color="${style.background}"` : '',
        style.borderLeft ? 'fo:border-left="0.08cm solid #bbbbbb"' : '',
        style.borderBottom ? 'fo:border-bottom="0.02cm solid #bbbbbb"' : '',
        style.pageBreak ? 'fo:break-before="page"' : '',
        style.padding ? `fo:padding="${cm(style.padding)}"` : '',
        `fo:margin-bottom="${cm(style.bottom ?? 0.21)}"`,
      ]
        .filter(Boolean)
        .join(' ');
      const text = [
        style.mono ? 'style:font-name="Courier New" fo:font-size="10pt"' : '',
        style.small ? 'fo:font-size="9pt" fo:font-style="italic"' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return (
        `<style:style style:name="${name}" style:family="paragraph" ` +
        `style:parent-style-name="${style.parent || 'Standard'}">` +
        `<style:paragraph-properties ${paragraph}/>` +
        (text ? `<style:text-properties ${text}/>` : '') +
        `</style:style>`
      );
    });
  }

  private runXml(run: Run) {
    const properties = [
      run.bold ? 'fo:font-weight="bold"' : '',
      run.italic ? 'fo:font-style="italic"' : '',
      run.underline
        ? 'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"'
        : '',
      run.strike ? 'style:text-line-through-style="solid"' : '',
      run.code ? 'style:font-name="Courier New"' : '',
      run.href
        ? 'fo:color="#0563c1"'
        : run.color
          ? `fo:color="${run.color}"`
          : '',
      run.background || run.code
        ? `fo:background-color="${run.background || '#f0f0f0'}"`
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    let xml = textXml(run.text);
    if (properties) {
      const name = this.register(
        'T',
        properties,
        (styleName) =>
          `<style:style style:name="${styleName}" style:family="text">` +
          `<style:text-properties ${properties}/></style:style>`,
      );
      xml = `<text:span text:style-name="${name}">${xml}</text:span>`;
    }
    return run.href
      ? `<text:a xlink:type="simple" xlink:href="${escapeXml(run.href)}">${xml}</text:a>`
      : xml;
  }

  private paragraph(style: ParagraphStyle, inner: string) {
    return `<text:p text:style-name="${this.paragraphStyle(style)}">${inner}</text:p>`;
  }

  private runs(runs: Run[]) {
    return runs.map((run) => this.runXml(run)).join('');
  }

  private pictureXml(picture: ExportPicture, maxWidthCm: number) {
    const extension = picture.mimeType === 'image/jpeg' ? 'jpg' : 'png';
    const name = `Pictures/${this.pictures.length + 1}.${extension}`;
    this.pictures.push({ name, picture });
    const scale = Math.min(1, maxWidthCm / (picture.width * PX_TO_CM || 1));
    return (
      `<draw:frame draw:name="Picture${this.pictures.length}" text:anchor-type="as-char" ` +
      `svg:width="${cm(picture.width * PX_TO_CM * scale)}" ` +
      `svg:height="${cm(picture.height * PX_TO_CM * scale)}">` +
      `<draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>` +
      `</draw:frame>`
    );
  }

  private tableStart(widths: number[], bordered: boolean) {
    this.tables += 1;
    const name = `Table${this.tables}`;
    const total = widths.reduce((sum, width) => sum + width, 0);
    this.stylesXml.push(
      `<style:style style:name="${name}" style:family="table">` +
        `<style:table-properties style:width="${cm(total)}" table:align="left"/></style:style>`,
    );
    const columns = widths
      .map((width) => {
        const column = this.register(
          'Col',
          String(width),
          (styleName) =>
            `<style:style style:name="${styleName}" style:family="table-column">` +
            `<style:table-column-properties style:column-width="${cm(width)}"/></style:style>`,
        );
        return `<table:table-column table:style-name="${column}"/>`;
      })
      .join('');
    void bordered;
    return `<table:table table:name="${name}" table:style-name="${name}">${columns}`;
  }

  private cellStyle(bordered: boolean, background?: string) {
    const properties = [
      bordered ? 'fo:border="0.02cm solid #999999"' : 'fo:border="none"',
      'fo:padding="0.15cm"',
      background ? `fo:background-color="${background}"` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return this.register(
      'Cell',
      properties,
      (name) =>
        `<style:style style:name="${name}" style:family="table-cell">` +
        `<style:table-cell-properties ${properties}/></style:style>`,
    );
  }

  body(nodes: ExportNode[], widthCm: number): string {
    return nodes
      .map((node) => {
        const left = node.depth * INDENT_CM;
        switch (node.kind) {
          case 'paragraph':
            return this.paragraph(
              {
                left,
                align: node.align,
                background: node.background,
              },
              this.runs(node.runs),
            );
          case 'quote':
            return this.paragraph(
              { left: left + INDENT_CM, borderLeft: true, padding: 0.2 },
              this.runs(node.runs),
            );
          case 'heading':
            return `<text:h text:outline-level="${node.level}" text:style-name="${this.paragraphStyle(
              {
                parent: `Heading_20_${node.level}`,
                left,
                align: node.align,
              },
            )}">${this.runs(node.runs)}</text:h>`;
          case 'listItem':
            return this.paragraph(
              {
                left: left + INDENT_CM,
                hanging: INDENT_CM,
                align: node.align,
                bottom: 0.1,
              },
              `${textXml(node.marker)}<text:tab/>${this.runs(node.runs)}`,
            );
          case 'code':
            return this.paragraph(
              { left, background: '#f0f0f0', mono: true, padding: 0.2 },
              textXml(node.text),
            );
          case 'callout':
            return this.paragraph(
              { left, background: node.background, padding: 0.3 },
              `${textXml(node.emoji ? `${node.emoji}  ` : '')}${this.runs(node.runs)}`,
            );
          case 'picture':
            return (
              this.paragraph(
                { left, align: node.align, bottom: node.caption ? 0.05 : 0.21 },
                this.pictureXml(node.picture, widthCm - left),
              ) +
              (node.caption
                ? this.paragraph(
                    { left, align: node.align, small: true },
                    textXml(node.caption),
                  )
                : '')
            );
          case 'table': {
            const widths = Array.from(
              { length: node.columns },
              () => (widthCm - left) / node.columns,
            );
            const rows = node.rows
              .map(
                (row) =>
                  `<table:table-row>${row
                    .map((cell) => {
                      if (!cell) {
                        return '<table:covered-table-cell/>';
                      }
                      const style = this.cellStyle(
                        true,
                        cell.background ||
                          (cell.header ? '#f3f3f3' : undefined),
                      );
                      const runs = cell.header
                        ? cell.runs.map((run) => ({ ...run, bold: true }))
                        : cell.runs;
                      return (
                        `<table:table-cell table:style-name="${style}" office:value-type="string"` +
                        (cell.colspan > 1
                          ? ` table:number-columns-spanned="${cell.colspan}"`
                          : '') +
                        (cell.rowspan > 1
                          ? ` table:number-rows-spanned="${cell.rowspan}"`
                          : '') +
                        `>${this.paragraph({ align: cell.align, bottom: 0 }, this.runs(runs))}</table:table-cell>`
                      );
                    })
                    .join('')}</table:table-row>`,
              )
              .join('');
            return (
              `${this.tableStart(widths, true)}${rows}</table:table>` +
              this.paragraph({}, '')
            );
          }
          case 'columns': {
            const total = node.columns.reduce((sum, c) => sum + c.width, 0);
            const widths = node.columns.map(
              (column) => (widthCm * column.width) / total,
            );
            const style = this.cellStyle(false);
            const cells = node.columns
              .map(
                (column, index) =>
                  `<table:table-cell table:style-name="${style}" office:value-type="string">` +
                  // A cell must hold at least one paragraph.
                  (this.body(column.nodes, widths[index] - 0.3) ||
                    this.paragraph({}, '')) +
                  `</table:table-cell>`,
              )
              .join('');
            return `${this.tableStart(widths, false)}<table:table-row>${cells}</table:table-row></table:table>`;
          }
          case 'divider':
            return this.paragraph({ borderBottom: true }, '');
          case 'pageBreak':
            return this.paragraph({ pageBreak: true, bottom: 0 }, '');
        }
      })
      .join('');
  }

  automaticStyles() {
    return this.stylesXml.join('');
  }

  files() {
    return this.pictures;
  }
}

const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8"?>` +
  `<office:document-styles ${NAMESPACES} office:version="1.2">` +
  `<office:font-face-decls>` +
  `<style:font-face style:name="Arial" svg:font-family="Arial" style:font-family-generic="swiss"/>` +
  `<style:font-face style:name="Courier New" svg:font-family="'Courier New'" style:font-family-generic="modern"/>` +
  `</office:font-face-decls>` +
  `<office:styles>` +
  `<style:default-style style:family="paragraph">` +
  `<style:paragraph-properties style:tab-stop-distance="${cm(INDENT_CM)}"/>` +
  `<style:text-properties style:font-name="Arial" fo:font-size="11pt"/>` +
  `</style:default-style>` +
  `<style:style style:name="Standard" style:family="paragraph"/>` +
  [20, 16, 13, 12, 11, 11]
    .map(
      (size, index) =>
        `<style:style style:name="Heading_20_${index + 1}" style:display-name="Heading ${index + 1}" ` +
        `style:family="paragraph" style:parent-style-name="Standard" style:default-outline-level="${index + 1}">` +
        `<style:paragraph-properties fo:margin-top="0.4cm" fo:margin-bottom="0.2cm" fo:keep-with-next="always"/>` +
        `<style:text-properties fo:font-size="${size}pt" fo:font-weight="bold"/>` +
        `</style:style>`,
    )
    .join('') +
  `</office:styles>` +
  `<office:automatic-styles>` +
  `<style:page-layout style:name="Page">` +
  `<style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" fo:margin="2cm"/>` +
  `</style:page-layout>` +
  `</office:automatic-styles>` +
  `<office:master-styles>` +
  `<style:master-page style:name="Standard" style:page-layout-name="Page"/>` +
  `</office:master-styles>` +
  `</office:document-styles>`;

export const toOdt = async (
  nodes: ExportNode[],
  options: { title: string },
): Promise<Blob> => {
  const builder = new OdtBuilder();
  const body = builder.body(nodes, PAGE_WIDTH_CM);

  const content =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<office:document-content ${NAMESPACES} office:version="1.2">` +
    `<office:font-face-decls>` +
    `<style:font-face style:name="Arial" svg:font-family="Arial" style:font-family-generic="swiss"/>` +
    `<style:font-face style:name="Courier New" svg:font-family="'Courier New'" style:font-family-generic="modern"/>` +
    `</office:font-face-decls>` +
    `<office:automatic-styles>${builder.automaticStyles()}</office:automatic-styles>` +
    `<office:body><office:text>${body}</office:text></office:body>` +
    `</office:document-content>`;

  const meta =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<office:document-meta ${NAMESPACES} office:version="1.2">` +
    `<office:meta><dc:title>${escapeXml(options.title)}</dc:title></office:meta>` +
    `</office:document-meta>`;

  const pictures = builder.files();
  const manifest =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">` +
    `<manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>` +
    `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>` +
    pictures
      .map(
        ({ name, picture }) =>
          `<manifest:file-entry manifest:full-path="${name}" manifest:media-type="${picture.mimeType}"/>`,
      )
      .join('') +
    `</manifest:manifest>`;

  const zip = new JSZip();
  // The format wants the type first in the archive, and not compressed.
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', {
    compression: 'STORE',
  });
  zip.file('META-INF/manifest.xml', manifest);
  zip.file('content.xml', content);
  zip.file('styles.xml', STYLES_XML);
  zip.file('meta.xml', meta);
  pictures.forEach(({ name, picture }) => zip.file(name, picture.data));

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.oasis.opendocument.text',
    compression: 'DEFLATE',
  });
};
